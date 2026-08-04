"use client";

import { useMemo, useRef, useEffect, useLayoutEffect, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  MeshPhysicalMaterial,
  FrontSide,
  type BufferGeometry,
  type Texture,
  type Mesh,
} from "three";
import { PAGE, PAGE_TURN, PAPER_MATERIAL } from "./constants";
import { PAPER_BUMP } from "./textures";
import {
  buildTurningPageGeometry,
  pageLift,
  cornerOffset,
  pageDepth,
} from "./geometry";

export type TurnDirection = 1 | -1;

/**
 * 翻页曲率速度
 */
function turnSpeed(progress: number): number {
  const verticalAngle = Math.PI / 2;
  const verticalWindowSigma = Math.PI * 0.135;
  const t = (progress * Math.PI - verticalAngle) / verticalWindowSigma;
  const verticalFactor = Math.exp(-0.5 * t * t);
  const speed = 1 - (1 - 0.3) * verticalFactor;
  const departure = smoothstep(progress, 0, 0.12);
  const departureFactor = 0.32 + (1 - 0.32) * departure;
  const landing = smoothstep(progress, 0.86, 1);
  const landingFactor = 1 - (1 - 0.3) * landing;
  return (PAGE_TURN.baseAngularVelocity / Math.PI) * speed * departureFactor * landingFactor;
}

function smoothstep(t: number, a: number, b: number): number {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

// ─── 顶点更新 ──────────────────────────────────────

/**
 * 更新翻页几何顶点位置
 */
function updateTurnGeo(
  geo: BufferGeometry,
  progress: number,
  direction: TurnDirection,
): void {
  const pos = geo.attributes.position;
  const cols = PAGE.segmentsX + 1;
  const rows = PAGE.segmentsY + 1;
  const half = cols * rows;

  const angle = Math.PI * progress;
  const sinAngle = Math.sin(Math.PI * progress);
  const clearanceSmooth = smoothstep(
    progress,
    PAGE_TURN.clearanceSettleStart,
    1,
  );
  const clearance = lerp(
    PAGE_TURN.turningClearance,
    PAGE_TURN.settledClearance,
    clearanceSmooth,
  );

  for (let side = 0; side < 2; side++) {
    for (let row = 0; row <= PAGE.segmentsY; row++) {
      const lift = pageLift(row);
      const co = 1 - cornerOffset(lift);
      for (let col = 0; col <= PAGE.segmentsX; col++) {
        const xNorm = (col / PAGE.segmentsX) * co;
        const i = side * half + row * cols + col;
        const x = xNorm * PAGE.width;
        const u =
          angle +
          PAGE_TURN.curlStrength *
            Math.sin(Math.PI * xNorm) *
            sinAngle;

        const depth = pageDepth(1 - xNorm, xNorm, lift);

        const px = direction * Math.cos(u) * x;
        const pz =
          depth +
          clearance +
          Math.sin(u) * x * PAGE_TURN.turnLiftScale +
          PAGE_TURN.spineTension *
            Math.sin(Math.PI * xNorm) *
            sinAngle +
          Math.sin(Math.PI * lift) *
            PAGE_TURN.crossPageBow *
            sinAngle;

        pos.setXYZ(i, px, pz, (lift - 0.5) * PAGE.height);
      }
    }
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

// ─── 翻页组件 ──────────────────────────────────────

export function TurningPage({
  direction,
  progress,
  handoffOpacity,
  frontTexture,
  backTexture,
}: {
  direction: TurnDirection;
  progress: { current: number };
  handoffOpacity: { current: number };
  frontTexture: Texture;
  backTexture: Texture;
}) {
  const geo = useMemo(buildTurningPageGeometry, []);
  const ref = useRef<Mesh>(null);

  const materials = useMemo(() => {
    const dir = direction;
    return [
      new MeshPhysicalMaterial({
        map: dir === 1 ? backTexture : frontTexture,
        color: PAPER_MATERIAL.color,
        roughness: PAPER_MATERIAL.roughness,
        bumpMap: PAPER_BUMP,
        bumpScale: PAPER_MATERIAL.bumpScale,
        side: FrontSide,
        transparent: true,
      }),
      new MeshPhysicalMaterial({
        map: dir === 1 ? frontTexture : backTexture,
        color: PAPER_MATERIAL.color,
        roughness: PAPER_MATERIAL.roughness,
        bumpMap: PAPER_BUMP,
        bumpScale: PAPER_MATERIAL.bumpScale,
        side: FrontSide,
        transparent: true,
      }),
    ];
  }, [direction, frontTexture, backTexture]);

  useEffect(() => {
    return () => {
      geo.dispose();
      materials.forEach((m) => m.dispose());
    };
  }, [geo, materials]);

  useFrame(() => {
    updateTurnGeo(geo, progress.current, direction);
    for (const mat of materials) {
      mat.opacity = handoffOpacity.current;
    }
    if (ref.current) {
      ref.current.castShadow = handoffOpacity.current > 0.02;
    }
  });

  return (
    <mesh
      ref={ref}
      geometry={geo}
      material={materials}
      position={[0, 0.095, 0]}
      castShadow
      receiveShadow
    />
  );
}

export type TurnRequest = {
  direction: TurnDirection;
  nonce: number;
  delayMs?: number;
};

type ActiveTextures = {
  direction: TurnDirection;
  front: Texture;
  back: Texture;
};

function damp(current: number, target: number, lambda: number, delta: number) {
  return lerp(current, target, 1 - Math.exp(-lambda * delta));
}

export function PageTurnController({
  index,
  count,
  opened,
  request,
  frontForward,
  backForward,
  frontBackward,
  backBackward,
  onState,
  onComplete,
}: {
  index: number;
  count: number;
  opened: boolean;
  request: TurnRequest | null;
  frontForward: Texture;
  backForward: Texture;
  frontBackward: Texture;
  backBackward: Texture;
  onState: (direction: TurnDirection | null) => void;
  onComplete: (direction: TurnDirection) => void;
}) {
  const { gl } = useThree();
  const [direction, setDirection] = useState<TurnDirection | null>(null);
  const [textures, setTextures] = useState<ActiveTextures | null>(null);
  const progress = useRef(0);
  const handoffOpacity = useRef(1);
  const targetProgress = useRef(0);
  const dragging = useRef(false);
  const pointerStartX = useRef(0);
  const lastNonce = useRef(0);
  const delay = useRef(0);
  const phase = useRef(0);
  const completedIndex = useRef<number | null>(null);

  const canTurn = (nextDirection: TurnDirection) =>
    opened &&
    (nextDirection === 1 ? index < count - 1 : index > 0);

  const startTurn = (
    nextDirection: TurnDirection,
    pointerX?: number,
    delayMs = 0,
  ) => {
    if (direction !== null || !canTurn(nextDirection)) return false;
    setDirection(nextDirection);
    setTextures({
      direction: nextDirection,
      front: nextDirection === 1 ? frontForward : frontBackward,
      back: nextDirection === 1 ? backForward : backBackward,
    });
    onState(nextDirection);
    progress.current = 0;
    handoffOpacity.current = 1;
    targetProgress.current = 0;
    delay.current = delayMs / 1000;
    phase.current = 0;
    completedIndex.current = null;
    if (pointerX !== undefined) {
      dragging.current = true;
      pointerStartX.current = pointerX;
    }
    return true;
  };

  useLayoutEffect(() => {
    if (!request || request.nonce === lastNonce.current) return;
    lastNonce.current = request.nonce;
    if (startTurn(request.direction, undefined, request.delayMs)) {
      dragging.current = false;
      targetProgress.current = 1;
    }
  }, [request]);

  useFrame((_, delta) => {
    if (direction === null) return;
    if (delay.current > 0) {
      delay.current = Math.max(0, delay.current - delta);
      return;
    }
    if (phase.current === 1) {
      completedIndex.current = index + direction;
      onComplete(direction);
      phase.current = 2;
      return;
    }
    if (phase.current === 2) {
      if (index !== completedIndex.current) return;
      phase.current = 3;
      return;
    }
    if (phase.current === 3) {
      handoffOpacity.current = damp(
        handoffOpacity.current,
        0,
        PAGE_TURN.handoffDamping,
        delta,
      );
      if (handoffOpacity.current > 0.01) return;
      handoffOpacity.current = 0;
      progress.current = 0;
      targetProgress.current = 0;
      phase.current = 0;
      completedIndex.current = null;
      setDirection(null);
      setTextures(null);
      onState(null);
      return;
    }
    if (dragging.current) {
      progress.current = damp(
        progress.current,
        targetProgress.current,
        PAGE_TURN.dragFollowDamping,
        delta,
      );
      return;
    }
    if (targetProgress.current === 1) {
      progress.current = Math.min(
        1,
        progress.current +
          turnSpeed(progress.current) *
            Math.min(delta, PAGE_TURN.maxCompletionDelta),
      );
    } else {
      progress.current = damp(
        progress.current,
        targetProgress.current,
        PAGE_TURN.returnDamping,
        delta,
      );
    }
    if (targetProgress.current === 1 && progress.current > 0.995) {
      progress.current = 1;
      phase.current = 1;
    } else if (targetProgress.current === 0 && progress.current < 0.005) {
      setDirection(null);
      setTextures(null);
      onState(null);
    }
  });

  const pointerDown = (nextDirection: TurnDirection) =>
    (event: { stopPropagation: () => void; clientX: number; pointerId: number; target: EventTarget }) => {
      event.stopPropagation();
      if (startTurn(nextDirection, event.clientX)) {
        (event.target as Element).setPointerCapture(event.pointerId);
        gl.domElement.style.cursor = "grabbing";
      }
    };

  const pointerMove = (event: { stopPropagation: () => void; clientX: number }) => {
    if (direction === null || !dragging.current) return;
    event.stopPropagation();
    const distance =
      direction === 1
        ? pointerStartX.current - event.clientX
        : event.clientX - pointerStartX.current;
    targetProgress.current = Math.max(
      0,
      Math.min(1, distance / (window.innerWidth * PAGE_TURN.dragDistance)),
    );
  };

  const pointerUp = (event: { stopPropagation: () => void }) => {
    if (direction === null || !dragging.current) return;
    event.stopPropagation();
    dragging.current = false;
    targetProgress.current =
      targetProgress.current >= PAGE_TURN.completionThreshold ? 1 : 0;
    gl.domElement.style.cursor = "grab";
  };

  return (
    <>
      {direction !== null && textures ? (
        <TurningPage
          direction={textures.direction}
          progress={progress}
          handoffOpacity={handoffOpacity}
          frontTexture={textures.front}
          backTexture={textures.back}
        />
      ) : null}
      <mesh
        position={[PAGE.width / 2 + 0.012, 0.2, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerDown={pointerDown(1)}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerOver={() => {
          gl.domElement.style.cursor = "grab";
        }}
        onPointerOut={() => {
          if (!dragging.current) gl.domElement.style.cursor = "default";
        }}
      >
        <planeGeometry args={[PAGE.width, PAGE.height]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh
        position={[-PAGE.width / 2 - 0.012, 0.2, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerDown={pointerDown(-1)}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerOver={() => {
          gl.domElement.style.cursor = "grab";
        }}
        onPointerOut={() => {
          if (!dragging.current) gl.domElement.style.cursor = "default";
        }}
      >
        <planeGeometry args={[PAGE.width, PAGE.height]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  );
}