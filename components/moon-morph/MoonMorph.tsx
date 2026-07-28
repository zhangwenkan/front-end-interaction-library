"use client";

import { useCallback, useRef, useState } from "react";
import {
  createMoonMorph,
  type MoonMorphController,
  type MoonMorphShape,
} from "./engine";
import styles from "./moon-morph.module.css";

const SHAPE_META: Record<MoonMorphShape, { title: string }> = {
  "moon-sun": {
    title: "边缘粒子聚拢 → 日月同辉 → 自转变形为文字 → 波浪切开",
  },
  "heart-pulse": {
    title: "边缘粒子聚拢 → 膨胀震动爱心 → 变形为文字 → 波浪切开",
  },
  "starfish-bounce": {
    title: "边缘粒子聚拢 → 跳动海星 → 变形为文字 → 波浪切开",
  },
};

export function MoonMorph() {
  const controllerRef = useRef<MoonMorphController | null>(null);
  const [ready, setReady] = useState(false);
  const [shape, setShape] = useState<MoonMorphShape>("moon-sun");
  const shapeRef = useRef<MoonMorphShape>("moon-sun");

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
      shape: shapeRef.current,
    });
    controllerRef.current = controller;
    setReady(true);
  }, []);

  function switchShape(next: MoonMorphShape) {
    shapeRef.current = next;
    setShape(next);
    controllerRef.current?.setShape(next);
  }

  const meta = SHAPE_META[shape];

  return (
    <div ref={hostCallbackRef} className={styles.host}>
      <canvas className={styles.canvas} aria-hidden="true" />
      <div className={styles.overlay}>
        <div className={styles.meta}>
          <p className={styles.kicker}>MoonMorph · Canvas 2D</p>
          <p className={styles.title}>{meta.title}</p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={shape === "moon-sun" ? styles.actionActive : undefined}
            disabled={!ready}
            onClick={() => switchShape("moon-sun")}
          >
            日月同辉
          </button>
          <button
            type="button"
            className={
              shape === "heart-pulse" ? styles.actionActive : undefined
            }
            disabled={!ready}
            onClick={() => switchShape("heart-pulse")}
          >
            膨胀爱心
          </button>
          <button
            type="button"
            className={
              shape === "starfish-bounce" ? styles.actionActive : undefined
            }
            disabled={!ready}
            onClick={() => switchShape("starfish-bounce")}
          >
            跳动海星
          </button>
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
