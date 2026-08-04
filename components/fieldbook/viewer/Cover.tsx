"use client";

import { useMemo, useRef, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  SRGBColorSpace,
  CanvasTexture,
  type Group,
} from "three";
import {
  PAGE,
  COVER,
  BOOK_CORE,
  SPINE_STRIP,
  BOOKMARK,
  PAPER_MATERIAL,
  PAPER_EDGE,
} from "./constants";
import {
  buildCoverGeometry,
  buildCoverHollowGeometry,
  buildHingeGeometry,
} from "./geometry";
import { COVER_BUMP, PAPER_BUMP, BLOCK_EDGE } from "./textures";

// ─── 封面材质 ──────────────────────────────────────

function CoverMaterial() {
  return (
    <meshPhysicalMaterial
      color="#383a34"
      roughness={0.76}
      metalness={0}
      clearcoat={0.028}
      clearcoatRoughness={0.88}
      sheen={0.24}
      sheenColor="#85877d"
      sheenRoughness={0.9}
      bumpMap={COVER_BUMP}
      bumpScale={0.025}
    />
  );
}

// ─── 封面 ──────────────────────────────────────────

export function Cover({
  coverWidth,
  coverHeight,
  opened,
  pagesReady,
  showOpenFrontCover,
  stickerAssets,
  coverStickers,
  onOpen,
  onOpenSettled,
}: {
  coverWidth: number;
  coverHeight: number;
  opened: boolean;
  pagesReady: boolean;
  showOpenFrontCover: boolean;
  stickerAssets: { id: string; img: HTMLImageElement; width: number; height: number }[];
  coverStickers: { id: string; assetId: string; x: number; y: number; scale: number; rotation: number; zIndex: number }[];
  onOpen: () => void;
  onOpenSettled: () => void;
}) {
  const coverGeo = useMemo(() => buildCoverGeometry(coverWidth, coverHeight), [coverWidth, coverHeight]);
  const hingeGeo = useMemo(buildHingeGeometry, []);
  const coverRef = useRef<Group>(null);
  const backCoverRef = useRef<Group>(null);
  const progress = useRef(COVER.closedProgress);
  const settled = useRef(false);

  useEffect(() => {
    return () => {
      coverGeo.dispose();
      hingeGeo.dispose();
    };
  }, [coverGeo, hingeGeo]);

  useFrame((_, delta) => {
    progress.current = MathUtils.damp(
      progress.current,
      opened ? COVER.openProgress : COVER.closedProgress,
      COVER.damping,
      delta,
    );

    if (opened && progress.current > COVER.settledProgress && !settled.current) {
      settled.current = true;
      onOpenSettled();
    } else if (!opened) {
      settled.current = false;
    }

    if (coverRef.current) {
      const t = MathUtils.clamp(
        (progress.current - COVER.closedProgress) /
          (COVER.openProgress - COVER.closedProgress),
        0,
        1,
      );
      const v = smoothstep(t, COVER.hingeSettleStart, 1);
      coverRef.current.rotation.z = progress.current * Math.PI;
      coverRef.current.position.y = MathUtils.lerp(COVER.closedHingeY, COVER.openHingeY, v);
      coverRef.current.visible = !pagesReady || showOpenFrontCover;
    }

    if (backCoverRef.current) {
      const t = MathUtils.clamp(
        (progress.current - COVER.closedProgress) /
          (COVER.openProgress - COVER.closedProgress),
        0,
        1,
      );
      const v = smoothstep(t, COVER.hingeSettleStart, 1);
      backCoverRef.current.position.y = MathUtils.lerp(0, COVER.openBackCoverY, v);
    }
  });

  return (
    <group>
      {/* 后封面 */}
      <group ref={backCoverRef} visible={!pagesReady}>
        <mesh geometry={coverGeo} position={[PAGE.width / 2 + 0.02, 0, 0]} castShadow receiveShadow>
          <CoverMaterial />
        </mesh>
        {/* 后封面内衬 */}
        <RoundedBox
          args={[coverWidth - 0.04, 0.01, coverHeight - 0.04]}
          radius={0.009}
          smoothness={4}
          position={[PAGE.width / 2 + 0.02, 0.03, 0]}
          castShadow
        >
          <meshStandardMaterial color="#252620" roughness={0.86} bumpMap={COVER_BUMP} bumpScale={0.014} />
        </RoundedBox>
        {/* 书脊装饰条 */}
        <RoundedBox
          args={[SPINE_STRIP.width, SPINE_STRIP.thickness, SPINE_STRIP.length]}
          radius={0.012}
          smoothness={5}
          position={[SPINE_STRIP.x, SPINE_STRIP.backSurfaceY, 0]}
          castShadow
          receiveShadow
        >
          <SpineMaterial />
        </RoundedBox>
      </group>

      {/* 书芯 */}
      {!pagesReady ? <BookCore /> : null}

      {/* 书脊铰链 */}
      <Hinge opened={opened} />

      {/* 书脊装饰条（前） */}
      {!opened && <SpineEdge />}

      {/* 前封面 */}
      <group
        ref={coverRef}
        position={[0, COVER.closedHingeY, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
      >
        <mesh geometry={coverGeo} position={[PAGE.width / 2 + 0.02, 0, 0]} castShadow receiveShadow>
          <CoverMaterial />
        </mesh>
        {/* 贴纸 */}
        {[...coverStickers]
          .sort((a, b) => a.zIndex - b.zIndex)
          .map((st) => {
            const asset = stickerAssets.find((a) => a.id === st.assetId);
            if (!asset) return null;
            return (
              <CoverSticker
                key={st.id}
                sticker={st}
                asset={asset}
                coverWidth={coverWidth}
              />
            );
          })}
        {/* 书脊铰链（前） */}
        <mesh geometry={hingeGeo} position={[0, 0, 0]} castShadow receiveShadow>
          <CoverMaterial />
        </mesh>
        {/* 前封面内衬 */}
        <RoundedBox
          args={[coverWidth - 0.04, 0.01, coverHeight - 0.04]}
          radius={0.009}
          smoothness={4}
          position={[PAGE.width / 2 + 0.02, -0.03, 0]}
          castShadow
        >
          <meshStandardMaterial color="#252620" roughness={0.86} bumpMap={COVER_BUMP} bumpScale={0.014} />
        </RoundedBox>
        {/* 书脊装饰条 */}
        <RoundedBox
          args={[SPINE_STRIP.width, SPINE_STRIP.thickness, SPINE_STRIP.length]}
          radius={0.012}
          smoothness={5}
          position={[SPINE_STRIP.x, SPINE_STRIP.frontSurfaceY, 0]}
          castShadow
          receiveShadow
        >
          <SpineMaterial />
        </RoundedBox>
      </group>

      {/* 书签带 */}
      <Bookmark opened={pagesReady} />
    </group>
  );
}

// ─── 辅助 ──────────────────────────────────────────

const MathUtils = { clamp: MathUtils_clamp, lerp: MathUtils_lerp, damp: damp };

function MathUtils_clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function MathUtils_lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function smoothstep(t: number, a: number, b: number): number {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

// ─── RoundedBox 包装 ───────────────────────────────

function RoundedBox({
  args: [w, h, d] = [1, 1, 1],
  radius = 0.05,
  smoothness = 4,
  children,
  ...props
}: {
  args?: [number, number, number];
  radius?: number;
  smoothness?: number;
  [key: string]: any;
}) {
  const geo = useMemo(() => {
    const g = new RoundedBoxGeometry(w, h, d, smoothness, radius);
    return g;
  }, [w, h, d, radius, smoothness]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} {...props}>
      {children}
    </mesh>
  );
}

export function OpenCoverBoard({
  side,
  coverWidth,
  coverHeight,
}: {
  side: -1 | 1;
  coverWidth: number;
  coverHeight: number;
}) {
  const geometry = useMemo(
    () => buildCoverHollowGeometry(coverWidth, coverHeight),
    [coverWidth, coverHeight],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group
      position={[side * (PAGE.width / 2 + 0.018), COVER.openHingeY, 0]}
    >
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial
          color="#292a27"
          roughness={0.86}
          bumpMap={COVER_BUMP}
          bumpScale={0.016}
        />
      </mesh>
    </group>
  );
}

export function PaperEdge({
  side,
  count,
  total,
}: {
  side: -1 | 1;
  count: number;
  total: number;
}) {
  const ref = useRef<Group>(null);
  const targetThickness =
    PAPER_EDGE.baseThickness +
    (count / Math.max(total, 1)) * PAPER_EDGE.addedThickness;
  const thickness = useRef(targetThickness);

  useFrame((_, delta) => {
    thickness.current = damp(
      thickness.current,
      targetThickness,
      PAPER_EDGE.settleDamping,
      delta,
    );
    if (!ref.current) return;
    ref.current.position.y = 0.035 - thickness.current / 2;
    ref.current.scale.y = thickness.current;
  });

  return (
    <group
      ref={ref}
      position={[
        side * (PAGE.width / 2 + 0.018),
        0.035 - thickness.current / 2,
        0,
      ]}
      scale={[1, thickness.current, 1]}
    >
      <mesh
        position={[side * (PAGE.width / 2 - 0.035), 0, 0]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[0.05, 1, PAGE.height - 0.08]} />
        <meshStandardMaterial
          color={PAPER_EDGE.edgeColor}
          roughness={0.97}
          bumpMap={PAPER_BUMP}
          bumpScale={0.004}
        />
      </mesh>
      {[-1, 1].map((edge) => (
        <mesh
          key={edge}
          position={[0, 0, edge * (PAGE.height / 2 - 0.035)]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[PAGE.width - 0.08, 1, 0.045]} />
          <meshStandardMaterial
            color={PAPER_EDGE.edgeColor}
            roughness={0.97}
            bumpMap={PAPER_BUMP}
            bumpScale={0.004}
          />
        </mesh>
      ))}
      {[-0.25, 0, 0.25].map((layer, index) => (
        <mesh
          key={layer}
          position={[side * (PAGE.width / 2 - 0.061), layer, 0]}
        >
          <boxGeometry args={[0.006, 0.055, PAGE.height - 0.12]} />
          <meshBasicMaterial color={PAPER_EDGE.layerColors[index]} />
        </mesh>
      ))}
    </group>
  );
}

// ─── 书脊材质 ──────────────────────────────────────

function SpineMaterial() {
  return (
    <meshPhysicalMaterial
      color="#151613"
      roughness={0.55}
      clearcoat={0.06}
      clearcoatRoughness={0.72}
      sheen={0.45}
      sheenColor="#77786f"
      sheenRoughness={0.72}
      bumpMap={COVER_BUMP}
      bumpScale={0.012}
    />
  );
}

// ─── 书芯 ──────────────────────────────────────────

function BookCore() {
  const w = PAGE.width - BOOK_CORE.blockInsetX;
  const h = PAGE.height - BOOK_CORE.blockInsetZ;
  const halfW = w / 2;
  const halfH = h / 2;

  return (
    <group position={[PAGE.width / 2 + 0.015, 0, 0]}>
      {/* 书芯主体 */}
      <RoundedBox
        args={[w, BOOK_CORE.blockThickness, h]}
        radius={0.035}
        smoothness={6}
        position={[0, BOOK_CORE.blockCenterY, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color="#ded5c2"
          emissive="#3e392f"
          emissiveIntensity={0.055}
          roughness={0.97}
          bumpMap={PAPER_BUMP}
          bumpScale={0.004}
        />
      </RoundedBox>

      {/* 顶面 */}
      <RoundedBox
        args={[w - 0.025, 0.01, h - 0.025]}
        radius={0.009}
        smoothness={5}
        position={[0, BOOK_CORE.blockCenterY + BOOK_CORE.blockThickness / 2 + 0.002, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          color={PAPER_MATERIAL.color}
          roughness={PAPER_MATERIAL.roughness}
          metalness={0}
          bumpMap={PAPER_BUMP}
          bumpScale={PAPER_MATERIAL.bumpScale}
        />
      </RoundedBox>

      {/* 右侧边缘 */}
      <mesh position={[halfW + 0.009, BOOK_CORE.blockCenterY, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.011, BOOK_CORE.blockThickness - 0.012, h - 0.07]} />
        <meshStandardMaterial
          map={BLOCK_EDGE}
          color="#fff8e9"
          emissive="#4b4437"
          emissiveIntensity={0.045}
          roughness={0.97}
          bumpMap={PAPER_BUMP}
          bumpScale={0.003}
        />
      </mesh>

      {/* 前后边缘 */}
      {[1, -1].map((s) => (
        <mesh key={s} position={[0, BOOK_CORE.blockCenterY, s * (halfH + 0.009)]} castShadow receiveShadow>
          <boxGeometry args={[w - 0.07, BOOK_CORE.blockThickness - 0.012, 0.011]} />
          <meshStandardMaterial
            map={BLOCK_EDGE}
            color="#fff8e9"
            emissive="#4b4437"
            emissiveIntensity={0.045}
            roughness={0.97}
            bumpMap={PAPER_BUMP}
            bumpScale={0.003}
          />
        </mesh>
      ))}

      {/* 纸层线 */}
      {BOOK_CORE.edgeLayers.map((layerY, i) => {
        const color = i % 3 === 0 ? "#bfb49f" : i % 2 === 0 ? "#d8cdb8" : "#eee4d1";
        const inset = (i % 3) * 0.008;
        const y = BOOK_CORE.blockCenterY + layerY;
        return (
          <group key={i}>
            <mesh position={[halfW + 0.015, y, 0]} castShadow>
              <boxGeometry args={[0.003, 0.0015, h - 0.11 - inset]} />
              <meshBasicMaterial color={color} />
            </mesh>
            <mesh position={[0, y, halfH + 0.015]} castShadow>
              <boxGeometry args={[w - 0.11 - inset, 0.0015, 0.003]} />
              <meshBasicMaterial color={color} />
            </mesh>
            <mesh position={[0, y, -halfH - 0.015]} castShadow>
              <boxGeometry args={[w - 0.11 - inset, 0.0015, 0.003]} />
              <meshBasicMaterial color={color} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

// ─── 书脊铰链 ──────────────────────────────────────

function Hinge({ opened }: { opened: boolean }) {
  const hingeGeo = useMemo(buildHingeGeometry, []);
  const ref = useRef<Group>(null);
  const progress = useRef(opened ? 1 : 0);

  useEffect(() => () => hingeGeo.dispose(), [hingeGeo]);

  useFrame((_, delta) => {
    progress.current = damp(progress.current, opened ? 1 : 0, HINGE_DAMPING, delta);
    if (ref.current) {
      ref.current.position.y = MathUtils.lerp(HINGE_CLOSED_Y, HINGE_OPEN_Y, progress.current);
      ref.current.scale.x = MathUtils.lerp(1, HINGE_OPEN_SCALE_X, progress.current);
      ref.current.scale.y = MathUtils.lerp(1, HINGE_OPEN_SCALE_Y, progress.current);
    }
  });

  return (
    <group ref={ref} position={[0, HINGE_CLOSED_Y, 0]}>
      <mesh geometry={hingeGeo} castShadow receiveShadow>
        <CoverMaterial />
      </mesh>
      {/* 装饰线 */}
      <RoundedBox
        args={[0.011, 0.005, HINGE_LENGTH - 0.17]}
        radius={0.003}
        smoothness={3}
        position={[0.108, HINGE_OUTER_HALF_H + 0.004, 0]}
      >
        <meshStandardMaterial color="#171815" roughness={0.94} />
      </RoundedBox>
    </group>
  );
}

const HINGE_DAMPING = 5.4;
const HINGE_CLOSED_Y = 0.194 / 2;
const HINGE_OPEN_Y = -0.012;
const HINGE_OPEN_SCALE_X = 0.28;
const HINGE_OPEN_SCALE_Y = 0.08;
const HINGE_LENGTH = PAGE.height + 0.04;
const HINGE_OUTER_HALF_H = 0.128;

// ─── 书脊装饰条（边缘）──────────────────────────────

function SpineEdge() {
  const halfZ = (PAGE.height + COVER.overhang * 1.35) / 2;
  const centerY = (COVER.closedHingeY + 0.034 - 0.03) / 2;
  const spanY = COVER.closedHingeY + 0.034 + 0.03;

  return (
    <group>
      {[-1, 1].map((s) => (
        <RoundedBox
          key={s}
          args={[SPINE_STRIP.width, spanY, 0.018]}
          radius={0.008}
          smoothness={5}
          position={[SPINE_STRIP.x, centerY, s * halfZ]}
          castShadow
          receiveShadow
        >
          <SpineMaterial />
        </RoundedBox>
      ))}
    </group>
  );
}

// ─── 书签带 ────────────────────────────────────────

function Bookmark({ opened }: { opened: boolean }) {
  const len = PAGE.height + BOOKMARK.exposedLength - BOOKMARK.anchorInset;

  return (
    <RoundedBox
      args={[BOOKMARK.width, BOOKMARK.thickness, len]}
      radius={0.002}
      smoothness={3}
      position={[
        BOOKMARK.x,
        opened ? BOOKMARK.openY : BOOKMARK.closedY,
        (BOOKMARK.anchorInset + BOOKMARK.exposedLength) / 2,
      ]}
      rotation={[0, BOOKMARK.rotationY, 0]}
      castShadow
      receiveShadow
    >
      <meshPhysicalMaterial
        color="#98483f"
        roughness={0.72}
        sheen={0.16}
        sheenColor="#d29383"
        sheenRoughness={0.9}
      />
    </RoundedBox>
  );
}

// ─── 封面贴纸 ──────────────────────────────────────

function CoverSticker({
  sticker,
  asset,
  coverWidth,
}: {
  sticker: { id: string; x: number; y: number; scale: number; rotation: number; zIndex: number };
  asset: { id: string; img: HTMLImageElement; width: number; height: number };
  coverWidth: number;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = asset.img.naturalWidth;
    canvas.height = asset.img.naturalHeight;
    canvas.getContext("2d")!.drawImage(asset.img, 0, 0);
    const nextTexture = new CanvasTexture(canvas);
    nextTexture.colorSpace = SRGBColorSpace;
    nextTexture.anisotropy = 8;
    nextTexture.needsUpdate = true;
    return nextTexture;
  }, [asset.img]);

  useEffect(() => () => texture.dispose(), [texture]);

  const w = sticker.scale * coverWidth;
  const h = w / (asset.width / asset.height);
  const z = sticker.zIndex * 32e-5;

  return (
    <group
      position={[
        PAGE.width / 2 + 0.02 + sticker.x * coverWidth,
        COVER.thickness / 2 + COVER.edgeBevel + 0.0018 + z,
        sticker.y * (PAGE.height + COVER.overhang * 1.35),
      ]}
      rotation={[0, (-sticker.rotation * Math.PI) / 180, 0]}
    >
      {/* 阴影 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -5e-4, 0]} renderOrder={30 + sticker.zIndex}>
        <planeGeometry args={[w * 1.009, h * 1.009]} />
        <meshBasicMaterial
          map={texture}
          color="#b9ae9d"
          transparent
          alphaTest={0.025}
          depthWrite
          toneMapped
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>
      {/* 主体 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 7e-4, 0]} castShadow receiveShadow renderOrder={31 + sticker.zIndex}>
        <planeGeometry args={[w, h]} />
        <meshPhysicalMaterial
          map={texture}
          color="#fffdf8"
          transparent
          alphaTest={0.025}
          roughness={0.62}
          metalness={0}
          clearcoat={0.055}
          clearcoatRoughness={0.78}
          sheen={0.08}
          sheenColor="#fff5e3"
          sheenRoughness={0.9}
          depthWrite
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>
    </group>
  );
}