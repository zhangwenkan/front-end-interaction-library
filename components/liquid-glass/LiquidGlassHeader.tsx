"use client";

import { useMemo, useState } from "react";
import { LiquidGlass } from "./LiquidGlass";
import { MorphingTabs } from "./MorphingTabs";
import styles from "./liquid-glass.module.css";

const TABS = ["晨光", "潮汐", "星尘", "极光"] as const;
type TabName = (typeof TABS)[number];

type Theme = {
  frost: number;
  scale: number;
  blur: number;
  border: number;
  labels: [string, string, string];
  orbs: Array<{ top: string; left: string; size: number; color: string }>;
};

const THEMES: Record<TabName, Theme> = {
  晨光: {
    frost: 0.1,
    scale: -140,
    blur: 10,
    border: 0.06,
    labels: ["DAWN", "WARM LIGHT", "SOFT EDGE"],
    orbs: [
      { top: "8%", left: "10%", size: 280, color: "rgba(253, 224, 71, 0.72)" },
      { top: "18%", left: "58%", size: 340, color: "rgba(251, 146, 60, 0.65)" },
      { top: "40%", left: "20%", size: 300, color: "rgba(254, 215, 170, 0.7)" },
      { top: "58%", left: "70%", size: 260, color: "rgba(250, 204, 21, 0.6)" },
      { top: "78%", left: "28%", size: 320, color: "rgba(251, 113, 133, 0.45)" },
      { top: "30%", left: "42%", size: 180, color: "rgba(255, 255, 255, 0.55)" },
    ],
  },
  潮汐: {
    frost: 0.07,
    scale: -190,
    blur: 12,
    border: 0.09,
    labels: ["TIDE", "CYAN DRIFT", "WAVE CUT"],
    orbs: [
      { top: "6%", left: "12%", size: 300, color: "rgba(34, 211, 238, 0.7)" },
      { top: "20%", left: "62%", size: 320, color: "rgba(59, 130, 246, 0.68)" },
      { top: "44%", left: "18%", size: 360, color: "rgba(14, 165, 233, 0.62)" },
      { top: "60%", left: "66%", size: 280, color: "rgba(45, 212, 191, 0.6)" },
      { top: "80%", left: "30%", size: 300, color: "rgba(99, 102, 241, 0.5)" },
      { top: "34%", left: "44%", size: 200, color: "rgba(165, 243, 252, 0.55)" },
    ],
  },
  星尘: {
    frost: 0.05,
    scale: -210,
    blur: 14,
    border: 0.1,
    labels: ["STARDUST", "VIOLET FOG", "POINT LIGHT"],
    orbs: [
      { top: "10%", left: "14%", size: 240, color: "rgba(216, 180, 254, 0.7)" },
      { top: "22%", left: "64%", size: 300, color: "rgba(168, 85, 247, 0.62)" },
      { top: "48%", left: "24%", size: 280, color: "rgba(129, 140, 248, 0.58)" },
      { top: "66%", left: "68%", size: 260, color: "rgba(244, 114, 182, 0.55)" },
      { top: "82%", left: "36%", size: 320, color: "rgba(192, 132, 252, 0.5)" },
      { top: "36%", left: "46%", size: 160, color: "rgba(255, 255, 255, 0.7)" },
    ],
  },
  极光: {
    frost: 0.08,
    scale: -160,
    blur: 11,
    border: 0.08,
    labels: ["AURORA", "RGB SPLIT", "BAND SHIFT"],
    orbs: [
      { top: "8%", left: "8%", size: 280, color: "rgba(74, 222, 128, 0.68)" },
      { top: "16%", left: "60%", size: 320, color: "rgba(56, 189, 248, 0.65)" },
      { top: "38%", left: "22%", size: 300, color: "rgba(244, 114, 182, 0.6)" },
      { top: "56%", left: "70%", size: 280, color: "rgba(250, 204, 21, 0.58)" },
      { top: "76%", left: "18%", size: 340, color: "rgba(167, 139, 250, 0.55)" },
      { top: "48%", left: "46%", size: 200, color: "rgba(45, 212, 191, 0.5)" },
    ],
  },
};

const STRIPES = Array.from({ length: 22 }, (_, i) => i);

export function LiquidGlassHeader() {
  const [activeTab, setActiveTab] = useState<TabName>(TABS[0]);
  const theme = useMemo(() => THEMES[activeTab], [activeTab]);
  const themeClass =
    activeTab === "晨光"
      ? styles.themeDawn
      : activeTab === "潮汐"
        ? styles.themeTide
        : activeTab === "星尘"
          ? styles.themeDust
          : styles.themeAurora;

  return (
    <div className={[styles.page, themeClass].filter(Boolean).join(" ")} data-theme={activeTab}>
      <div className={styles.atmosphere} aria-hidden="true">
        <div className={styles.stripes}>
          {STRIPES.map((i) => (
            <span key={i} className={styles.stripe} style={{ ["--i" as string]: i }} />
          ))}
        </div>

        {theme.orbs.map((orb, index) => (
          <span
            key={`${activeTab}-${index}`}
            className={styles.orb}
            style={{
              top: orb.top,
              left: orb.left,
              width: orb.size,
              height: orb.size,
              background: orb.color,
            }}
          />
        ))}

        <div className={styles.grid} />

        <div className={styles.spectrumWall}>
          <div className={`${styles.specRibbon} ${styles.specA}`} />
          <div className={`${styles.specRibbon} ${styles.specB}`} />
          <div className={`${styles.specRibbon} ${styles.specC}`} />
          <div className={`${styles.specRibbon} ${styles.specD}`} />
          <div className={`${styles.specRibbon} ${styles.specE}`} />
        </div>

        <p className={`${styles.wallText} ${styles.wallTextA}`}>{theme.labels[0]}</p>
        <p className={`${styles.wallText} ${styles.wallTextB}`}>{theme.labels[1]}</p>
        <p className={`${styles.wallText} ${styles.wallTextC}`}>{theme.labels[2]}</p>
      </div>

      <header className={styles.headerDock}>
        <LiquidGlass
          key={activeTab}
          containerClassName={styles.headerGlass}
          radius={22}
          border={theme.border}
          frost={theme.frost}
          scale={theme.scale}
          blur={theme.blur}
        >
          <div className={styles.headerInner}>
            <div className={styles.brand}>
              <p className={styles.brandKicker}>Motion Lab</p>
              <p className={styles.brandTitle}>{activeTab}</p>
            </div>

            <MorphingTabs
              tabs={[...TABS]}
              activeTab={activeTab}
              onChange={(tab) => setActiveTab(tab as TabName)}
              margin={16}
              blurStdDeviation={6}
            />

            <span className={styles.chip} aria-hidden="true">
              {activeTab}
            </span>
          </div>
        </LiquidGlass>
      </header>

      <div className={styles.scrollArea} />
    </div>
  );
}
