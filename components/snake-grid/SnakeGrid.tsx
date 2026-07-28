"use client";

import { useCallback, useRef, useState } from "react";
import {
  createSnakeGrid,
  type SnakeGridController,
} from "./engine";
import styles from "./snake-grid.module.css";

export function SnakeGrid() {
  const controllerRef = useRef<SnakeGridController | null>(null);
  const [ready, setReady] = useState(false);
  const [density, setDensity] = useState(1);
  const densityRef = useRef(1);

  const hostCallbackRef = useCallback((hostEl: HTMLDivElement | null) => {
    controllerRef.current?.destroy();
    controllerRef.current = null;

    if (!hostEl) {
      setReady(false);
      return;
    }

    const canvasEl = hostEl.querySelector("canvas");
    if (!(canvasEl instanceof HTMLCanvasElement)) {
      setReady(false);
      return;
    }

    const controller = createSnakeGrid({
      hostEl,
      canvasEl,
      density: densityRef.current,
    });
    controllerRef.current = controller;
    setReady(true);
  }, []);

  function switchDensity(next: number) {
    densityRef.current = next;
    setDensity(next);
    controllerRef.current?.setDensity(next);
  }

  return (
    <div ref={hostCallbackRef} className={styles.host}>
      <canvas className={styles.canvas} aria-hidden="true" />
      <div className={styles.overlay}>
        <div className={styles.meta}>
          <p className={styles.kicker}>SnakeGrid · Canvas 2D</p>
          <p className={styles.title}>
            彩色格子蛇迹 · 转弯折行 · 黄口吞食 · 碎块爆发
          </p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={density === 1 ? styles.actionActive : undefined}
            disabled={!ready}
            onClick={() => switchDensity(1)}
          >
            标准密度
          </button>
          <button
            type="button"
            className={density >= 2 ? styles.actionActive : undefined}
            disabled={!ready}
            onClick={() => switchDensity(2)}
          >
            高密度
          </button>
          <button
            type="button"
            disabled={!ready}
            onClick={() => controllerRef.current?.replay()}
          >
            再铺一次
          </button>
        </div>
      </div>
    </div>
  );
}
