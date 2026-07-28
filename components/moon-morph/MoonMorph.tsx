"use client";

import { useCallback, useRef, useState } from "react";
import { createMoonMorph, type MoonMorphController } from "./engine";
import styles from "./moon-morph.module.css";

export function MoonMorph() {
  const controllerRef = useRef<MoonMorphController | null>(null);
  const [ready, setReady] = useState(false);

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

    const controller = createMoonMorph({
      hostEl,
      canvasEl,
      text: "DERWYN",
    });
    controllerRef.current = controller;
    setReady(true);
  }, []);

  return (
    <div ref={hostCallbackRef} className={styles.host}>
      <canvas className={styles.canvas} aria-hidden="true" />
      <div className={styles.overlay}>
        <div className={styles.meta}>
          <p className={styles.kicker}>MoonMorph · Canvas 2D</p>
          <p className={styles.title}>
            边缘粒子聚拢 → 日月同辉 → 自转变形为 DERWYN → 波浪切开
          </p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            disabled={!ready}
            onClick={() => controllerRef.current?.replay()}
          >
            再播一次
          </button>
        </div>
      </div>
    </div>
  );
}
