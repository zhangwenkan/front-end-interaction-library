"use client";

import { useEffect, useRef, useState } from "react";
import { createHeroSphere } from "./engine";
import { MODELS } from "./models";
import styles from "./hero-sphere.module.css";

type HeroSphereController = ReturnType<typeof createHeroSphere>;

export function HeroSphere() {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasIntroRef = useRef<HTMLCanvasElement>(null);
  const canvasMainRef = useRef<HTMLCanvasElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const logoStageRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const controllerRef = useRef<HeroSphereController | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const hostEl = hostRef.current;
    const canvasIntroEl = canvasIntroRef.current;
    const canvasMainEl = canvasMainRef.current;
    const backdropEl = backdropRef.current;
    const logoStageEl = logoStageRef.current;
    const pageEl = pageRef.current;
    if (
      !hostEl ||
      !canvasIntroEl ||
      !canvasMainEl ||
      !backdropEl ||
      !logoStageEl ||
      !pageEl
    ) {
      return;
    }

    const controller = createHeroSphere({
      hostEl,
      canvasIntroEl,
      canvasMainEl,
      backdropEl,
      logoStageEl,
      pageEl,
    });
    controllerRef.current = controller;

    let autoIntro = true;
    try {
      autoIntro = sessionStorage.getItem("sx-home-intro-seen-demo") !== "1";
    } catch {
      autoIntro = true;
    }
    controller.start(autoIntro);
    setReady(true);

    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  return (
    <div ref={hostRef} className={styles.host}>
      <div className={styles.hsRoot} aria-hidden="true">
        <div ref={backdropRef} className={styles.hsBackdrop} />
        <canvas
          ref={canvasIntroRef}
          className={`${styles.hsCanvas} ${styles.hsIntro}`}
        />
        <canvas ref={canvasMainRef} className={styles.hsCanvas} />
        <div ref={logoStageRef} className={styles.hsStage} />
      </div>

      <main ref={pageRef} className={styles.page}>
        <section className={styles.hero}>
          <div className={styles.heroKicker}>
            HeroSphere · Canvas 2D · d3-geo
          </div>
          <h1>
            地球自转开场
            <br />
            与模型浮标飞散
          </h1>
          <p>
            Canvas 2D 正射地球自转，AI 模型 logo 贴球漂浮；结束后地图碎片径向飞散并粉末化，页面 reveal 后进入粒子球。
          </p>
          <div className={styles.toolbar}>
            <button
              type="button"
              disabled={!ready}
              onClick={() => controllerRef.current?.replay()}
            >
              再播一次开场
            </button>
            <button
              type="button"
              disabled={!ready}
              onClick={() => controllerRef.current?.skip()}
            >
              跳过 intro
            </button>
          </div>
          <div className={styles.note}>
            模型 {MODELS.length} 个 · 地图数据 /earth/*.lod.json
          </div>
        </section>
      </main>
    </div>
  );
}
