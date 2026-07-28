"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CLOUDS } from "./clouds";
import styles from "./cloud-intro.module.css";

type Phase = "idle" | "covering" | "covered" | "scattering" | "done";

export function CloudIntro() {
  const [phase, setPhase] = useState<Phase>("idle");
  const timersRef = useRef<number[]>([]);
  const lockRef = useRef(false);

  function clearTimers() {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }

  function queue(fn: () => void, ms: number) {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }

  // First visit: start covered, then scatter open (loading plane, 2s).
  function playInitialOpen() {
    clearTimers();
    lockRef.current = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce) {
      setPhase("done");
      lockRef.current = false;
      return;
    }

    setPhase("covered");
    queue(() => setPhase("scattering"), 700);
    queue(() => {
      setPhase("done");
      lockRef.current = false;
    }, 700 + 2000 + 80);
  }

  // Click: gather/cover (1s) then scatter/open (2s). Matches transition plane.
  function playCoverThenScatter() {
    if (lockRef.current) return;
    clearTimers();
    lockRef.current = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce) {
      setPhase("done");
      lockRef.current = false;
      return;
    }

    // Start outside instantly, then animate in to cover.
    setPhase("idle");
    queue(() => setPhase("covering"), 30);
    queue(() => setPhase("covered"), 30 + 1000);
    queue(() => setPhase("scattering"), 30 + 1000 + 180);
    queue(() => {
      setPhase("done");
      lockRef.current = false;
    }, 30 + 1000 + 180 + 2000 + 80);
  }

  useEffect(() => {
    playInitialOpen();
    return () => clearTimers();
  }, []);

  const planeVisible = phase !== "done";
  const planeClass = [
    styles.cloudPlane,
    phase === "covering" || phase === "covered" ? styles.modeCover : "",
    phase === "scattering" ? styles.modeScatter : "",
    phase === "idle" || phase === "scattering" ? styles.isOutside : "",
    phase === "covering" || phase === "covered" ? styles.isCovered : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <main className={styles.page}>
      <div className={styles.grain} aria-hidden="true" />

      <div className={`${styles.content} ${phase === "done" ? styles.contentEntered : ""}`}>
        <p className={styles.eyebrow}>Cloud intro</p>
        <h1 className={styles.title}>Cloud scatter</h1>
        <p className={styles.lead}>
          点击按钮先合拢遮住画面，再径向散开；首进页则直接从覆盖态散开。
        </p>
        <button
          type="button"
          className={styles.replay}
          onClick={playCoverThenScatter}
          disabled={lockRef.current && phase !== "done"}
        >
          遮住再散开
        </button>
        <p className={styles.phase}>当前阶段：{phase}</p>
      </div>

      {planeVisible && (
        <div className={planeClass} aria-hidden="true">
          {CLOUDS.map((cloud) => (
            <div
              key={cloud.n}
              className={styles.cloud}
              style={
                {
                  zIndex: cloud.z,
                  "--wrap": cloud.wrap,
                  "--svg-w": cloud.svgW,
                  "--svg-h": cloud.svgH,
                  "--hide": cloud.hide,
                } as CSSProperties
              }
            >
              <div className={styles.cloudWrap}>
                <div className={styles.cloudInner}>
                  <div className={styles.cloudSvg}>
                    <svg viewBox={cloud.viewBox} preserveAspectRatio="xMidYMid meet">
                      <path d={cloud.d} fill="#fff" stroke="#EE7602" strokeWidth="0.75" />
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
