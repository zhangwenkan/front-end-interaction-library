"use client";

import { useMemo, useRef, useEffect, useState, useCallback } from "react";
import { Canvas } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import { PAGE, COVER, LIGHTING, CAMERA, VIEWER_STATE, OPEN_DELAYS, IDLE_TIMING } from "./constants";
import { Page, GutterShade, usePageTexture, SpreadPreload } from "./Page";
import { Cover, OpenCoverBoard, PaperEdge } from "./Cover";
import {
  PageTurnController,
  type TurnDirection,
  type TurnRequest,
} from "./TurningPage";

// ─── 纹理加载 ──────────────────────────────────────

type SpreadData = {
  id: string;
  img: HTMLImageElement;
  placement: { mode: "fill" | "fit"; zoom: number; x: number; y: number };
};

type StickerAsset = {
  id: string;
  img: HTMLImageElement;
  width: number;
  height: number;
};

type CoverSticker = {
  id: string;
  assetId: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  zIndex: number;
};

// ─── 场景 ──────────────────────────────────────────

function Scene({
  spreads,
  stickerAssets,
  coverStickers,
  viewerState,
  index,
  turnRequest,
  onOpen,
  onOpenSettled,
  onIndexChange,
  onTurningChange,
}: {
  spreads: SpreadData[];
  stickerAssets: StickerAsset[];
  coverStickers: CoverSticker[];
  viewerState: number;
  index: number;
  turnRequest: TurnRequest | null;
  onOpen: () => void;
  onOpenSettled: () => void;
  onIndexChange: (i: number) => void;
  onTurningChange: (t: boolean) => void;
}) {
  const opened = viewerState >= VIEWER_STATE.opening;
  const pagesReady = opened && viewerState === VIEWER_STATE.reading;
  const [sceneState, setSceneState] = useState(() => ({
    index,
    turningDirection: null as TurnDirection | null,
  }));
  const sceneIndex = sceneState.index;
  const turningDirection = sceneState.turningDirection;
  const showFrontCover = sceneIndex < 0;
  const currentSpread = spreads[sceneIndex];
  const nextSpread = spreads[sceneIndex + 1];
  const previousSpread = spreads[sceneIndex - 1];
  const currentLeft = usePageTexture(currentSpread, "left");
  const currentRight = usePageTexture(currentSpread, "right");
  const nextLeft = usePageTexture(nextSpread, "left");
  const nextRight = usePageTexture(nextSpread, "right");
  const previousLeft = usePageTexture(previousSpread, "left");
  const previousRight = usePageTexture(previousSpread, "right");
  const staticLeft = turningDirection === -1 ? previousLeft : currentLeft;
  const staticRight = turningDirection === 1 ? nextRight : currentRight;

  const coverWidth = PAGE.width + COVER.overhang;
  const coverHeight = PAGE.height + COVER.overhang * 1.35;

  return (
    <>
      {spreads.map((spread) => (
        <SpreadPreload key={spread.id} spread={spread} />
      ))}
      <color attach="background" args={[LIGHTING.background]} />
      <fog attach="fog" args={[LIGHTING.background, 11, 24]} />

      <ambientLight intensity={LIGHTING.ambient} color="#f2eadc" />
      <hemisphereLight args={["#edf2f2", "#56564f", LIGHTING.sky]} />

      <spotLight
        position={[-3.2, 7.4, 4.5]}
        intensity={LIGHTING.key}
        distance={18}
        decay={2}
        angle={0.82}
        penumbra={0.84}
        color="#fff4e2"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-18e-5}
        shadow-normalBias={0.018}
        shadow-radius={4}
      />
      <directionalLight
        position={[4.5, 4.2, -2.5]}
        intensity={LIGHTING.fill}
        color="#c5ced0"
      />
      <directionalLight
        position={[-1, 3.2, -5.5]}
        intensity={LIGHTING.rim}
        color="#e9dfd0"
      />

      <group rotation={[0, -0.06, 0]} position={[0, -0.12, 0]}>
        <Cover
          coverWidth={coverWidth}
          coverHeight={coverHeight}
          opened={opened}
          pagesReady={pagesReady}
          showOpenFrontCover={showFrontCover}
          stickerAssets={stickerAssets}
          coverStickers={coverStickers}
          onOpen={onOpen}
          onOpenSettled={onOpenSettled}
        />

        <group visible={pagesReady}>
          <OpenCoverBoard
            side={-1}
            coverWidth={coverWidth}
            coverHeight={coverHeight}
          />
          <OpenCoverBoard
            side={1}
            coverWidth={coverWidth}
            coverHeight={coverHeight}
          />
          {!showFrontCover ? (
            <PaperEdge
              side={-1}
              count={sceneIndex + 1}
              total={spreads.length}
            />
          ) : null}
          <PaperEdge
            side={1}
            count={spreads.length - Math.max(0, sceneIndex)}
            total={spreads.length}
          />
          {!showFrontCover ? <Page side="left" texture={staticLeft} /> : null}
          <Page side="right" texture={staticRight} />
          <GutterShade />
          <PageTurnController
            index={sceneIndex}
            count={spreads.length}
            opened={opened}
            request={turnRequest}
            frontForward={currentRight}
            backForward={nextLeft}
            frontBackward={currentLeft}
            backBackward={previousRight}
            onState={(direction) => {
              setSceneState((state) =>
                state.turningDirection === direction
                  ? state
                  : { ...state, turningDirection: direction },
              );
              onTurningChange(direction !== null);
            }}
            onComplete={(direction) => {
              const nextIndex = sceneIndex + direction;
              setSceneState({ index: nextIndex, turningDirection: null });
              onIndexChange(nextIndex);
            }}
          />
        </group>
      </group>

      {/* 地板 */}
      <mesh position={[0, -0.15, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color={LIGHTING.floor} roughness={1} />
      </mesh>

      <CameraController
        viewerState={viewerState}
        opened={opened}
        disabled={turningDirection !== null}
      />
    </>
  );
}

// ─── 相机控制器 ────────────────────────────────────

function CameraController({
  viewerState,
  opened,
  disabled,
}: {
  viewerState: number;
  opened: boolean;
  disabled: boolean;
}) {
  const controlsRef = useRef<CameraControls>(null);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;

    const preset =
      viewerState === VIEWER_STATE.reading
        ? CAMERA.reading
        : viewerState >= VIEWER_STATE.flattening
          ? CAMERA.closedFlat
          : opened
            ? CAMERA.object
            : CAMERA.closed;

    controls.setLookAt(
      preset.position[0],
      preset.position[1],
      preset.position[2],
      preset.target[0],
      preset.target[1],
      preset.target[2],
      true,
    );
  }, [viewerState, opened]);

  return (
    <CameraControls
      ref={controlsRef}
      enabled={!disabled}
      minDistance={3.5}
      maxDistance={8.2}
      minPolarAngle={0.18}
      maxPolarAngle={1.18}
      smoothTime={CAMERA.smoothTime}
      truckSpeed={viewerState === VIEWER_STATE.reading ? 0.8 : 0}
    />
  );
}

// ─── Viewer 主组件 ─────────────────────────────────

export function FieldbookViewer({
  spreads: spreadSeeds,
  stickers: stickerSeeds,
  coverStickers: initialCoverStickers,
  onBack,
}: {
  spreads: { id: string; url: string }[];
  stickers: { id: string; url: string; width: number; height: number }[];
  coverStickers: CoverSticker[];
  onBack: () => void;
}) {
  const [viewerState, setViewerState] = useState<number>(VIEWER_STATE.closed);
  const [index, setIndex] = useState(-1);
  const [turnRequest, setTurnRequest] = useState<TurnRequest | null>(null);
  const [turning, setTurning] = useState(false);
  const [loadedSpreads, setLoadedSpreads] = useState<SpreadData[]>([]);
  const [loadedStickers, setLoadedStickers] = useState<StickerAsset[]>([]);
  const [controlsVisible, setControlsVisible] = useState(true);
  const idleTimer = useRef<number | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  // 加载图片
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      Promise.all(
        spreadSeeds.map(
          (s) =>
            new Promise<SpreadData | null>((resolve) => {
              const img = new Image();
              img.crossOrigin = "anonymous";
              img.onload = () =>
                resolve({
                  id: s.id,
                  img,
                  placement: { mode: "fit" as const, zoom: 1, x: 0, y: 0 },
                });
              img.onerror = () => resolve(null);
              img.src = s.url;
            }),
        ),
      ),
      Promise.all(
        stickerSeeds.map(
          (s) =>
            new Promise<StickerAsset | null>((resolve) => {
              const img = new Image();
              img.crossOrigin = "anonymous";
              img.onload = () =>
                resolve({ id: s.id, img, width: s.width, height: s.height });
              img.onerror = () => resolve(null);
              img.src = s.url;
            }),
        ),
      ),
    ]).then(([spreads, stickers]) => {
      if (cancelled) return;
      setLoadedSpreads(spreads.filter(Boolean) as SpreadData[]);
      setLoadedStickers(stickers.filter(Boolean) as StickerAsset[]);
    });
    return () => {
      cancelled = true;
    };
  }, [spreadSeeds, stickerSeeds]);

  // 状态机
  const handleOpen = useCallback(() => {
    setViewerState((s) => Math.max(s, VIEWER_STATE.flattening));
  }, []);

  const handleOpenSettled = useCallback(() => {
    setViewerState(VIEWER_STATE.introTurn);
    setTurnRequest({
      direction: 1,
      nonce: Date.now() + Math.random(),
      delayMs: OPEN_DELAYS.firstPageTurnDelay,
    });
  }, []);

  const handleIndexChange = useCallback((i: number) => {
    setIndex(i);
  }, []);

  useEffect(() => {
    if (viewerState !== VIEWER_STATE.flattening) return;
    const timer = window.setTimeout(() => {
      setViewerState((state) =>
        state === VIEWER_STATE.flattening ? VIEWER_STATE.opening : state,
      );
    }, OPEN_DELAYS.coverRelease);
    return () => window.clearTimeout(timer);
  }, [viewerState]);

  useEffect(() => {
    if (viewerState === VIEWER_STATE.introTurn && index === 0 && !turning) {
      setViewerState(VIEWER_STATE.reading);
    }
  }, [viewerState, index, turning]);

  // 空闲检测
  const resetIdle = useCallback(() => {
    setControlsVisible(true);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      if (!turning) setControlsVisible(false);
    }, IDLE_TIMING.idleDelay);
  }, [turning]);

  useEffect(() => {
    resetIdle();
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [resetIdle]);

  // 键盘翻页
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (index > 0) handleTurnByRequest(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (index < loadedSpreads.length - 1) handleTurnByRequest(1);
      } else if (e.key === "Escape" && document.fullscreenElement) {
        document.exitFullscreen();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [index, loadedSpreads.length]);

  const handleTurnByRequest = useCallback(
    (dir: TurnDirection) => {
      if (turning || viewerState < VIEWER_STATE.reading) return;
      if (dir === -1 && index === 0) return;
      if (dir === 1 && index >= loadedSpreads.length - 1) return;
      setTurnRequest({ direction: dir, nonce: Date.now() + Math.random() });
    },
    [turning, viewerState, index, loadedSpreads.length],
  );

  // 全屏
  const toggleFullscreen = useCallback(async () => {
    const el = document.getElementById("fieldbook-viewer");
    if (!el) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      setFullscreen(false);
    } else {
      await el.requestFullscreen();
      setFullscreen(true);
    }
  }, []);

  useEffect(() => {
    const handler = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  const hasWebGL = useMemo(() => {
    try {
      return !!document.createElement("canvas").getContext("webgl2");
    } catch {
      return false;
    }
  }, []);

  if (!hasWebGL) {
    return (
      <div className="viewer-error">
        <div>
          <h1>WebGL 2 Is Turned Off.</h1>
          <p>
            Enable hardware acceleration in your browser, then reload the prototype.
          </p>
          <button className="button button--light" onClick={onBack}>
            Return to editor
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      id="fieldbook-viewer"
      className={`viewer ${controlsVisible ? "is-controls-visible" : "is-controls-idle"}`}
      style={{
        "--viewer-chrome-fade-in": `${IDLE_TIMING.fadeIn}ms`,
        "--viewer-chrome-fade-out": `${IDLE_TIMING.fadeOut}ms`,
      } as React.CSSProperties}
      onPointerMove={resetIdle}
      onPointerDown={resetIdle}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [3.65, 4.45, 4.65], fov: 39, near: 0.1, far: 200 }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: "high-performance",
          preserveDrawingBuffer: true,
          toneMappingExposure: 1.03,
        }}
      >
        <Scene
          spreads={loadedSpreads}
          stickerAssets={loadedStickers}
          coverStickers={initialCoverStickers}
          viewerState={viewerState}
          index={index}
          turnRequest={turnRequest}
          onOpen={handleOpen}
          onOpenSettled={handleOpenSettled}
          onIndexChange={handleIndexChange}
          onTurningChange={(t) => setTurning(t)}
        />
      </Canvas>

      {/* 顶栏 */}
      <header className="viewer-topbar viewer-topbar--minimal viewer-chrome">
        <div className="viewer-tools">
          <button
            className="viewer-icon-button"
            type="button"
            aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            aria-pressed={fullscreen}
            onClick={toggleFullscreen}
          >
            {fullscreen ? (
              <svg viewBox="0 0 16 16" fill="currentColor"><path d="M6 2H2v4h1.5V4.5L5.5 6.5 7 5 5 3h1V2zM10 2v1h1l2 2-1.5 1.5L13 7.5 14 7V2h-4zM7 9l-1.5 1.5L4 9H2.5v4H6v-1.5H4.5L6 11l1.5-1.5L9 11l1.5-1.5L12 11v1.5h-2V14h4V9h-4z"/></svg>
            ) : (
              <svg viewBox="0 0 16 16" fill="currentColor"><path d="M2 2v4h1.5V4.5L5.5 6.5 7 5 5 3h1V2H2zM10 2v1h1l2 2-1.5 1.5L13 7.5 14 7V2h-4zM7 9l-1.5 1.5L4 9H2.5v4H6v-1.5H4.5L6 11l1.5-1.5L9 11l1.5-1.5L12 11v1.5h-2V14h4V9h-4z"/></svg>
            )}
          </button>
          <button
            className="viewer-edit"
            type="button"
            aria-label="Edit spreads"
            onClick={onBack}
          >
            <svg viewBox="0 0 16 16" fill="currentColor"><path d="M12.5 0a2.5 2.5 0 012.5 2.5v11a2.5 2.5 0 01-2.5 2.5h-9A2.5 2.5 0 011 13.5v-11A2.5 2.5 0 013.5 0h9zM3 3.5v5h10v-5H3zm0 7v1.5h10v-1.5H3zm0 3V15h1.5v-1.5H3zm3 0V15h1.5v-1.5H6zm3 0V15h1.5v-1.5H9z"/></svg>
            <span>Edit spreads</span>
          </button>
        </div>
      </header>

      {/* 导航 */}
      {viewerState >= VIEWER_STATE.reading && (
        <nav
          className="viewer-navigation viewer-chrome"
          aria-label="Page navigation"
        >
          <button
            type="button"
            aria-label="Previous spread"
            disabled={index === 0 || turning}
            onClick={() => handleTurnByRequest(-1)}
          >
            <svg viewBox="0 0 16 16" fill="currentColor"><path d="M10 2L4 8l6 6 1.5-1.5L7 8l4.5-4.5L10 2z"/></svg>
          </button>
          <div>
            <strong>{String(Math.max(0, index + 1)).padStart(2, "0")}</strong>
            <span />
            <small>{String(spreadSeeds.length).padStart(2, "0")}</small>
          </div>
          <button
            type="button"
            aria-label="Next spread"
            disabled={index >= spreadSeeds.length - 1 || turning}
            onClick={() => handleTurnByRequest(1)}
          >
            <svg viewBox="0 0 16 16" fill="currentColor"><path d="M6 2l6 6-6 6-1.5-1.5L9 8 4.5 3.5 6 2z"/></svg>
          </button>
        </nav>
      )}
    </div>
  );
}