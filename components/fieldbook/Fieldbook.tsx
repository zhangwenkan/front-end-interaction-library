"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { MAX_STICKERS, STICKER_SEEDS, type StickerSeed } from "./stickers";
import { SPREAD_SEEDS } from "./spreads";
import { FieldbookViewer } from "./viewer/FieldbookViewer";
import styles from "./fieldbook.module.css";

type CoverSticker = {
  id: string;
  assetId: string;
  url: string;
  x: number; // 0..1 normalized center relative to cover
  y: number;
  r: number; // rotation in radians
  scale: number; // relative scale; width = coverWidth * 0.22 * scale
  zIndex: number;
};

const STICKER_BASE_RATIO = 0.22;

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function preventDefault(e: Event) {
  e.preventDefault();
}

export function Fieldbook() {
  const [viewerOpen, setViewerOpen] = useState(false);
  const coverRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stickers, setStickers] = useState<CoverSticker[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragGhost, setDragGhost] = useState<{
    url: string;
    x: number;
    y: number;
  } | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);
  const resizeStartRef = useRef<{
    type: "nw" | "ne" | "se" | "sw" | "rotate";
    cx: number;
    cy: number;
    cxCover: number;
    cyCover: number;
    startScale: number;
    startR: number;
    startDist: number;
    startAngle: number;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const zMax = useMemo(
    () => stickers.reduce((m, s) => Math.max(m, s.zIndex), -1),
    [stickers],
  );

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  // Prevent default browser drop handlers so we control the drop zone
  useEffect(() => {
    const handler = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener("dragover", handler);
    window.addEventListener("drop", handler);
    return () => {
      window.removeEventListener("dragover", handler);
      window.removeEventListener("drop", handler);
    };
  }, []);

  // -------- placing stickers from library --------
  function handleLibraryDragStart(
    e: ReactPointerEvent<HTMLButtonElement>,
    seed: StickerSeed,
  ) {
    if (stickers.length >= MAX_STICKERS) {
      showNotice(`The cover can hold up to ${MAX_STICKERS} stickers.`);
      return;
    }
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDragGhost({ url: seed.url, x: e.clientX, y: e.clientY });
    setSelectedId(null);
  }

  function handleLibraryDragMove(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!dragGhost) return;
    setDragGhost({ ...dragGhost, x: e.clientX, y: e.clientY });

    const overCover = coverRef.current?.contains(e.target as Node);
    setDropActive(!!overCover);
  }

  function handleLibraryDragEnd(
    e: ReactPointerEvent<HTMLButtonElement>,
    seed: StickerSeed,
  ) {
    if (!dragGhost) return;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    const rect = coverRef.current?.getBoundingClientRect();
    if (rect) {
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      if (
        px >= 0 &&
        px <= rect.width &&
        py >= 0 &&
        py <= rect.height
      ) {
        placeSticker(seed, px / rect.width, py / rect.height);
      }
    }
    setDragGhost(null);
    setDropActive(false);
  }

  function placeSticker(seed: StickerSeed, x: number, y: number) {
    if (stickers.length >= MAX_STICKERS) {
      showNotice(`The cover can hold up to ${MAX_STICKERS} stickers.`);
      return;
    }
    const id = uid();
    setStickers((list) => [
      ...list,
      {
        id,
        assetId: seed.id,
        url: seed.url,
        x: clamp(x, 0.12, 0.88),
        y: clamp(y, 0.12, 0.88),
        r: (Math.random() - 0.5) * 0.6,
        scale: 1,
        zIndex: zMax + 1,
      },
    ]);
    setSelectedId(id);
  }

  // -------- moving stickers on cover --------
  function startMove(
    e: ReactPointerEvent<HTMLDivElement>,
    st: CoverSticker,
  ) {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDraggingId(st.id);
    setSelectedId(st.id);
    if (stickers.length > 1) {
      setStickers((list) =>
        list.map((s) =>
          s.id === st.id ? { ...s, zIndex: zMax + 1 } : s,
        ),
      );
    }
    const rect = coverRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragOffsetRef.current = {
      dx: e.clientX - (rect.left + st.x * rect.width),
      dy: e.clientY - (rect.top + st.y * rect.height),
    };
  }

  function handleMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingId || !dragOffsetRef.current || !coverRef.current) return;
    const rect = coverRef.current.getBoundingClientRect();
    const nx = (e.clientX - dragOffsetRef.current.dx - rect.left) / rect.width;
    const ny = (e.clientY - dragOffsetRef.current.dy - rect.top) / rect.height;
    setStickers((list) =>
      list.map((s) =>
        s.id === draggingId
          ? { ...s, x: clamp(nx, 0.05, 0.95), y: clamp(ny, 0.05, 0.95) }
          : s,
      ),
    );
  }

  function endMove(e: ReactPointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    }
    setDraggingId(null);
    dragOffsetRef.current = null;
  }

  // -------- resize / rotate --------
  function startResize(
    e: ReactPointerEvent<HTMLButtonElement>,
    st: CoverSticker,
    type: "nw" | "ne" | "se" | "sw" | "rotate",
  ) {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const rect = coverRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + st.x * rect.width;
    const cy = rect.top + st.y * rect.height;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    resizeStartRef.current = {
      type,
      cx,
      cy,
      cxCover: rect.width,
      cyCover: rect.height,
      startScale: st.scale,
      startR: st.r,
      startDist: Math.hypot(dx, dy),
      startAngle: Math.atan2(dy, dx),
    };
  }

  function handleResize(e: ReactPointerEvent<HTMLButtonElement>) {
    const start = resizeStartRef.current;
    if (!start || !selectedId) return;
    const dx = e.clientX - start.cx;
    const dy = e.clientY - start.cy;
    setStickers((list) =>
      list.map((s) => {
        if (s.id !== selectedId) return s;
        if (start.type === "rotate") {
          const a = Math.atan2(dy, dx);
          return { ...s, r: start.startR + (a - start.startAngle) };
        }
        const dist = Math.hypot(dx, dy);
        const ratio = dist / Math.max(1, start.startDist);
        const next = clamp(start.startScale * ratio, 0.4, 3);
        return { ...s, scale: next };
      }),
    );
  }

  function endResize(e: ReactPointerEvent<HTMLButtonElement>) {
    if ((e.target as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    }
    resizeStartRef.current = null;
  }

  // -------- toolbar actions --------
  function bringForward(id: string) {
    setStickers((list) =>
      list.map((s) => (s.id === id ? { ...s, zIndex: zMax + 1 } : s)),
    );
  }

  function sendBackward(id: string) {
    setStickers((list) => {
      const target = list.find((s) => s.id === id);
      if (!target) return list;
      const min = list.reduce((m, s) => Math.min(m, s.zIndex), 0);
      return list.map((s) =>
        s.id === id ? { ...s, zIndex: min - 1 } : s,
      );
    });
  }

  function deleteSticker(id: string) {
    setStickers((list) => list.filter((s) => s.id !== id));
    setSelectedId(null);
  }

  function clearAll() {
    setStickers([]);
    setSelectedId(null);
  }

  const selectedSticker = selectedId
    ? stickers.find((s) => s.id === selectedId) ?? null
    : null;

  return viewerOpen ? (
    <FieldbookViewer
      spreads={SPREAD_SEEDS}
      stickers={STICKER_SEEDS.map((s) => ({ id: s.id, url: s.url, width: 1024, height: 1536 }))}
      coverStickers={stickers.map((s) => ({
        id: s.id,
        assetId: s.assetId,
        x: s.x - 0.5,
        y: s.y - 0.5,
        scale: STICKER_BASE_RATIO * s.scale,
        rotation: s.r * (180 / Math.PI),
        zIndex: s.zIndex,
      }))}
      onBack={() => setViewerOpen(false)}
    />
  ) : (
    <div className={styles.shell}>
      <div
        ref={stageRef}
        className={styles.layout}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) setSelectedId(null);
        }}
      >
        <header className={styles.topbar}>
          <div className={styles.title}>
            <div className={styles.brandMark}>
              <span>F</span>
            </div>
            <h1>Fieldbook — Travel Sketch Journal</h1>
          </div>
          <div className={styles.actions}>
            <span className={styles.saveState}>
              <i /> Saved locally
            </span>
            <button
              type="button"
              className={styles.doneBtn}
              onClick={() => {
                if (stickers.length > 0) clearAll();
              }}
              disabled={stickers.length === 0}
            >
              Clear cover
            </button>
            <button
              type="button"
              className={styles.openBtn}
              onClick={() => setViewerOpen(true)}
              disabled={false}
            >
              <svg viewBox="0 0 16 16" fill="currentColor" style={{width:14,height:14}}>
                <path d="M2 2h4v1.5H4.5l2 2-1 1-2-2V5H2V2zM14 2v4h-1.5V4.5l-2 2-1-1 2-2H11V2h3zM7 9l1.5 1.5-2 2H8V14H4v-4h1.5v1.5l2-2L9 11l1.5-1.5L12 11v1.5h-2V14h4V9h-4z"/>
              </svg>
              Open notebook
            </button>
          </div>
        </header>

        <aside className={styles.library}>
          <div className={styles.libraryHeader}>
            <h2>Sticker Library</h2>
          </div>
          {STICKER_SEEDS.length === 0 ? (
            <div className={styles.libraryEmpty}>
              <p>Your library is empty.</p>
            </div>
          ) : (
            <div className={styles.libraryGrid}>
              {STICKER_SEEDS.map((seed) => (
                <button
                  key={seed.id}
                  type="button"
                  className={styles.libraryItem}
                  onPointerDown={(e) => handleLibraryDragStart(e, seed)}
                  onPointerMove={handleLibraryDragMove}
                  onPointerUp={(e) => handleLibraryDragEnd(e, seed)}
                  onPointerCancel={(e) => handleLibraryDragEnd(e, seed)}
                >
                  <img
                    className={styles.libraryItemImg}
                    src={seed.url}
                    alt={seed.name}
                    draggable={false}
                  />
                  <span className={styles.libraryItemName}>{seed.name}</span>
                </button>
              ))}
            </div>
          )}
        </aside>

        <main className={styles.stage}>
          <p className={styles.stageEyebrow}>Front Cover · Make It Your Own</p>
          <div
            ref={coverRef}
            className={`${styles.cover} ${
              dropActive ? styles.coverDropActive : ""
            }`}
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) setSelectedId(null);
            }}
          >
            <div className={styles.coverGrain} />
            <div className={styles.coverHinge} />

            <div className={styles.coverTitle}>
              <span className={styles.coverTitleEyebrow}>
                Travel Sketch Journal
              </span>
              <span className={styles.coverTitleMain}>
                Fieldbook
              </span>
              <span className={styles.coverTitleSub}>
                Stick memories. Turn pages. Make it yours.
              </span>
            </div>

            <div className={styles.coverFooter}>
              <span className={styles.coverFooterText}>
                Vol. I · Tokyo Days
              </span>
              <span className={styles.coverFooterMark}>F</span>
            </div>

            <div className={styles.dropCue}>
              <span>Drop a sticker here</span>
            </div>

            {stickers.map((st) => {
              const isSelected = st.id === selectedId;
              const coverW =
                coverRef.current?.getBoundingClientRect().width ?? 510;
              const widthPx = coverW * STICKER_BASE_RATIO * st.scale;
              return (
                <div
                  key={st.id}
                  className={`${styles.sticker} ${
                    isSelected ? styles.stickerSelected : ""
                  }`}
                  style={{
                    left: `${st.x * 100}%`,
                    top: `${st.y * 100}%`,
                    width: `${widthPx}px`,
                    transform: `translate(-50%, -50%) rotate(${st.r}rad)`,
                    zIndex: 10 + st.zIndex,
                  }}
                  onPointerDown={(e) => startMove(e, st)}
                  onPointerMove={handleMove}
                  onPointerUp={endMove}
                  onPointerCancel={endMove}
                >
                  <img
                    className={styles.stickerImg}
                    src={st.url}
                    alt=""
                    draggable={false}
                  />
                  {isSelected ? (
                    <>
                      <button
                        type="button"
                        className={`${styles.handle} ${styles.handleNw}`}
                        onPointerDown={(e) => startResize(e, st, "nw")}
                        onPointerMove={handleResize}
                        onPointerUp={endResize}
                        onPointerCancel={endResize}
                      />
                      <button
                        type="button"
                        className={`${styles.handle} ${styles.handleNe}`}
                        onPointerDown={(e) => startResize(e, st, "ne")}
                        onPointerMove={handleResize}
                        onPointerUp={endResize}
                        onPointerCancel={endResize}
                      />
                      <button
                        type="button"
                        className={`${styles.handle} ${styles.handleSe}`}
                        onPointerDown={(e) => startResize(e, st, "se")}
                        onPointerMove={handleResize}
                        onPointerUp={endResize}
                        onPointerCancel={endResize}
                      />
                      <button
                        type="button"
                        className={`${styles.handle} ${styles.handleSw}`}
                        onPointerDown={(e) => startResize(e, st, "sw")}
                        onPointerMove={handleResize}
                        onPointerUp={endResize}
                        onPointerCancel={endResize}
                      />
                      <div className={styles.rotateLine} />
                      <button
                        type="button"
                        className={styles.rotateHandle}
                        onPointerDown={(e) => startResize(e, st, "rotate")}
                        onPointerMove={handleResize}
                        onPointerUp={endResize}
                        onPointerCancel={endResize}
                      >
                        <span className={styles.rotateHandleSpan} />
                      </button>
                      <div
                        className={`${styles.toolbar} ${
                          styles.toolbarVisible
                        }`}
                      >
                        <button
                          type="button"
                          className={styles.toolbarBtn}
                          onClick={() => bringForward(st.id)}
                        >
                          Bring forward
                        </button>
                        <button
                          type="button"
                          className={styles.toolbarBtn}
                          onClick={() => sendBackward(st.id)}
                        >
                          Send backward
                        </button>
                        <button
                          type="button"
                          className={`${styles.toolbarBtn} ${styles.toolbarBtnDanger}`}
                          onClick={() => deleteSticker(st.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>

          <p className={styles.hint}>
            Drag stickers from the left · Tap a sticker to scale, rotate, layer
          </p>
        </main>
      </div>

      {dragGhost ? (
        <div
          style={{
            position: "fixed",
            zIndex: 999,
            left: dragGhost.x - 40,
            top: dragGhost.y - 50,
            width: 80,
            height: 100,
            pointerEvents: "none",
            opacity: 0.85,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={dragGhost.url}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.3))",
            }}
            draggable={false}
          />
        </div>
      ) : null}

      {notice ? (
        <div
          style={{
            position: "fixed",
            zIndex: 100,
            right: 22,
            bottom: 22,
            padding: "13px 16px",
            color: "#fff",
            background: "#343732",
            borderRadius: 9,
            boxShadow: "0 14px 40px rgba(0,0,0,0.22)",
            fontSize: 11,
            lineHeight: 1.45,
          }}
        >
          {notice}
        </div>
      ) : null}

      {viewerOpen ? (
        <FieldbookViewer
          spreads={SPREAD_SEEDS}
          stickers={STICKER_SEEDS.map((s) => ({ id: s.id, url: s.url, width: 1024, height: 1536 }))}
          coverStickers={stickers.map((s) => ({
            id: s.id,
            assetId: s.assetId,
            x: s.x,
            y: s.y,
            scale: s.scale,
            rotation: s.r * (180 / Math.PI),
            zIndex: s.zIndex,
          }))}
          onBack={() => setViewerOpen(false)}
        />
      ) : null}
    </div>
  );
}
