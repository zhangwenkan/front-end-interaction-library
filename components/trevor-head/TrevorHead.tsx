"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createTrevorHead, type TrevorHeadController } from "./engine";
import styles from "./trevor-head.module.css";

export function TrevorHead() {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<TrevorHeadController | null>(null);
  const startedRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const startEngine = useCallback((canvasEl: HTMLCanvasElement) => {
    const hostEl = hostRef.current;
    if (!hostEl || startedRef.current) return;

    startedRef.current = true;
    canvasEl.dataset.trevorInit = "pending";

    try {
      const controller = createTrevorHead({
        // scroll/pin 触发器 = track（不含第二屏）
        hostEl,
        canvasEl,
        onReady: () => {
          canvasEl.dataset.trevorInit = "ready";
          setReady(true);
        },
        onError: (message) => {
          canvasEl.dataset.trevorInit = "error";
          setError(message);
        },
      });
      controllerRef.current = controller;
      canvasEl.dataset.trevorInit = "running";

      const markInteracted = () => setInteracted(true);
      hostEl.addEventListener("pointerdown", markInteracted, { once: true });
      window.addEventListener("wheel", markInteracted, {
        once: true,
        passive: true,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[TrevorHead] init failed", err);
      canvasEl.dataset.trevorInit = "error";
      setError(message);
      startedRef.current = false;
    }
  }, []);

  const setCanvasNode = useCallback(
    (node: HTMLCanvasElement | null) => {
      canvasRef.current = node;
      if (node) queueMicrotask(() => startEngine(node));
    },
    [startEngine],
  );

  useEffect(() => {
    return () => {
      controllerRef.current?.destroy();
      controllerRef.current = null;
      startedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const canvasEl = canvasRef.current;
    if (canvasEl && !startedRef.current) startEngine(canvasEl);
  }, [mounted, startEngine]);

  const hintClass = [
    styles.hint,
    ready ? styles.hintReady : "",
    interacted || error ? styles.hintHidden : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={styles.page}
      data-mounted={mounted ? "1" : "0"}
      data-ready={ready ? "1" : "0"}
    >
      {/* track = sticky 父级；滚完 track 后舞台被推走 */}
      <div
        ref={hostRef}
        className={styles.track}
        data-gl-scene="hero"
        data-trevor-track
      >
        <div className={styles.stage} data-trevor-stage>
          <div className={styles.canvasHost}>
            <canvas ref={setCanvasNode} />
          </div>

          <div className={styles.overlay}>
            <div>
              <p className={styles.kicker}>Trevor Head · OFF+BRAND</p>
              <h1 className={styles.title}>{"撕开脑袋，\n装满想法"}</h1>
            </div>
            <div
              className={hintClass}
              aria-hidden={!ready || interacted || !!error}
            >
              向下滚动：同步撕标签并网上移 → 进入第二屏
            </div>
          </div>

          {error ? (
            <div className={styles.errorBanner} role="alert">
              TrevorHead 初始化失败：{error}
            </div>
          ) : null}
        </div>
      </div>

      {/* 真正的第二屏：在 track 之外，sticky 推走后才进来 */}
      <section className={styles.secondScreen} aria-label="第二屏">
        <strong>第二屏</strong>
        <span>空白承接 · 标签已被撕走</span>
      </section>
    </div>
  );
}
