"use client";

import { useId } from "react";
import styles from "./liquid-glass.module.css";

export type MorphingTabsProps = {
  tabs: string[];
  activeTab: string;
  onChange: (tab: string) => void;
  margin?: number;
  blurStdDeviation?: number;
  className?: string;
};

export function MorphingTabs({
  tabs,
  activeTab,
  onChange,
  margin = 20,
  blurStdDeviation = 6,
  className = "",
}: MorphingTabsProps) {
  const reactId = useId().replace(/:/g, "");
  const filterId = `exclusionTabsGoo-${reactId}`;

  if (!tabs.length) return null;

  return (
    <div
      className={[styles.tabs, className].filter(Boolean).join(" ")}
      style={{ filter: `url("#${filterId}")` }}
    >
      {tabs.map((tab) => {
        const active = activeTab === tab;
        return (
          <button
            key={tab}
            type="button"
            className={[styles.tab, active ? styles.tabActive : ""].filter(Boolean).join(" ")}
            style={{
              margin: `0 ${active ? margin : 0}px`,
            }}
            aria-pressed={active}
            onClick={() => onChange(tab)}
          >
            {tab}
          </button>
        );
      })}

      <svg className={styles.tabsSvg} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <filter
            id={filterId}
            x="-50%"
            y="-50%"
            width="200%"
            height="200%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur
              in="SourceGraphic"
              stdDeviation={blurStdDeviation}
              result="blur"
            />
            <feColorMatrix
              in="blur"
              type="matrix"
              values="
                1 0 0 0 0
                0 1 0 0 0
                0 0 1 0 0
                0 0 0 36 -12"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>
    </div>
  );
}
