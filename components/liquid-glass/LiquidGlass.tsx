"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import styles from "./liquid-glass.module.css";

export type LiquidGlassProps = {
  children?: ReactNode;
  radius?: number;
  border?: number;
  lightness?: number;
  displace?: number;
  blend?: string;
  xChannel?: "R" | "G" | "B";
  yChannel?: "R" | "G" | "B";
  alpha?: number;
  blur?: number;
  rOffset?: number;
  gOffset?: number;
  bOffset?: number;
  scale?: number;
  frost?: number;
  className?: string;
  containerClassName?: string;
  style?: CSSProperties;
};

type Size = { width: number; height: number };

function supportsSvgBackdropFilter() {
  if (typeof CSS === "undefined" || typeof CSS.supports !== "function") return false;
  return (
    CSS.supports("backdrop-filter", "url(#x)") ||
    CSS.supports("-webkit-backdrop-filter", "url(#x)")
  );
}

export function LiquidGlass({
  children,
  radius = 16,
  border = 0.07,
  lightness = 50,
  displace = 0.2,
  blend = "difference",
  xChannel = "R",
  yChannel = "B",
  alpha = 0.93,
  blur = 11,
  rOffset = 0,
  gOffset = 10,
  bOffset = 20,
  scale = -180,
  frost = 0.05,
  className = "",
  containerClassName = "",
  style,
}: LiquidGlassProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const reactId = useId().replace(/:/g, "");
  const filterId = `displacementFilter-${reactId}`;
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [useFallback, setUseFallback] = useState(false);

  useEffect(() => {
    setUseFallback(!supportsSvgBackdropFilter());
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const update = (entry: ResizeObserverEntry) => {
      let width = 0;
      let height = 0;
      if (entry.borderBoxSize?.length) {
        width = entry.borderBoxSize[0].inlineSize;
        height = entry.borderBoxSize[0].blockSize;
      } else {
        width = entry.contentRect.width;
        height = entry.contentRect.height;
      }
      setSize({ width, height });
    };

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) update(entry);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  const displacementHref = useMemo(() => {
    if (size.width <= 0 || size.height <= 0) return "";
    const edge = Math.min(size.width, size.height) * (border * 0.5);
    const svg = `
      <svg viewBox="0 0 ${size.width} ${size.height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="red" x1="100%" y1="0%" x2="0%" y2="0%">
            <stop offset="0%" stop-color="#0000"/>
            <stop offset="100%" stop-color="red"/>
          </linearGradient>
          <linearGradient id="blue" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#0000"/>
            <stop offset="100%" stop-color="blue"/>
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="${size.width}" height="${size.height}" fill="black"></rect>
        <rect x="0" y="0" width="${size.width}" height="${size.height}" rx="${radius}" fill="url(#red)" />
        <rect x="0" y="0" width="${size.width}" height="${size.height}" rx="${radius}" fill="url(#blue)" style="mix-blend-mode: ${blend}" />
        <rect
          x="${edge}"
          y="${edge}"
          width="${Math.max(0, size.width - edge * 2)}"
          height="${Math.max(0, size.height - edge * 2)}"
          rx="${radius}"
          fill="hsl(0 0% ${lightness}% / ${alpha})"
          style="filter:blur(${blur}px)"
        />
      </svg>
    `;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }, [size, border, radius, blend, lightness, alpha, blur]);

  const baseStyle: CSSProperties = {
    ...style,
    ["--frost" as string]: frost,
    borderRadius: `${radius}px`,
    backdropFilter: useFallback ? undefined : `url(#${filterId})`,
    WebkitBackdropFilter: useFallback ? undefined : `url(#${filterId})`,
  };

  return (
    <div
      ref={rootRef}
      style={baseStyle}
      className={[
        styles.effect,
        useFallback ? styles.effectFallback : "",
        containerClassName,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className={[styles.slot, className].filter(Boolean).join(" ")}>{children}</div>

      {!useFallback ? (
        <svg className={styles.filterSvg} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <defs>
            <filter id={filterId} colorInterpolationFilters="sRGB">
              <feImage
                x="0"
                y="0"
                width="100%"
                height="100%"
                href={displacementHref || undefined}
                result="map"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="map"
                xChannelSelector={xChannel}
                yChannelSelector={yChannel}
                scale={scale + rOffset}
                result="dispRed"
              />
              <feColorMatrix
                in="dispRed"
                type="matrix"
                values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0"
                result="red"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="map"
                xChannelSelector={xChannel}
                yChannelSelector={yChannel}
                scale={scale + gOffset}
                result="dispGreen"
              />
              <feColorMatrix
                in="dispGreen"
                type="matrix"
                values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0"
                result="green"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="map"
                xChannelSelector={xChannel}
                yChannelSelector={yChannel}
                scale={scale + bOffset}
                result="dispBlue"
              />
              <feColorMatrix
                in="dispBlue"
                type="matrix"
                values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0"
                result="blue"
              />
              <feBlend in="red" in2="green" mode="screen" result="rg" />
              <feBlend in="rg" in2="blue" mode="screen" result="output" />
              <feGaussianBlur stdDeviation={displace} />
            </filter>
          </defs>
        </svg>
      ) : null}
    </div>
  );
}
