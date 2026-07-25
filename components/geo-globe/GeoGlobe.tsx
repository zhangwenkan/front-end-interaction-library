"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createGeoGlobe, type GeoGlobeController } from "./engine";
import type { GeoPin } from "./pins";
import styles from "./geo-globe.module.css";

export function GeoGlobe() {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<GeoGlobeController | null>(null);
  const startedRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const [activePin, setActivePin] = useState<GeoPin | null>(null);
  const [isDesktop, setIsDesktop] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia("(min-width: 768px)");
    const apply = () => setIsDesktop(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const startEngine = useCallback((canvasEl: HTMLCanvasElement) => {
    const hostEl = hostRef.current;
    if (!hostEl || startedRef.current) return;

    startedRef.current = true;
    canvasEl.dataset.geoInit = "pending";

    try {
      const controller = createGeoGlobe({
        hostEl,
        canvasEl,
        onReady: () => {
          canvasEl.dataset.geoInit = "ready";
          setReady(true);
        },
        onError: (message) => {
          canvasEl.dataset.geoInit = "error";
          setError(message);
        },
        onPinClick: (pin) => {
          setActivePin(pin);
          controller.setActivePin(pin.id);
        },
      });
      controllerRef.current = controller;
      canvasEl.dataset.geoInit = "running";

      const markInteracted = () => setInteracted(true);
      hostEl.addEventListener("pointerdown", markInteracted, { once: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[GeoGlobe] init failed", err);
      canvasEl.dataset.geoInit = "error";
      setError(message);
      startedRef.current = false;
    }
  }, []);

  const setCanvasNode = useCallback(
    (node: HTMLCanvasElement | null) => {
      canvasRef.current = node;
      if (node) {
        // ref 回调比 useEffect 更早/更稳，避免 hydration 后 effect 未触发
        queueMicrotask(() => startEngine(node));
      }
    },
    [startEngine],
  );

  useEffect(() => {
    return () => {
      const hostEl = hostRef.current;
      controllerRef.current?.destroy();
      controllerRef.current = null;
      startedRef.current = false;
      if (hostEl) {
        // no-op: one-shot listeners cleaned with element unmount
      }
    };
  }, []);

  // 兜底：如果 ref 回调没跑起来，再在 effect 里试一次
  useEffect(() => {
    if (!mounted) return;
    const canvasEl = canvasRef.current;
    if (canvasEl && !startedRef.current) {
      startEngine(canvasEl);
    }
  }, [mounted, startEngine]);

  const hintClass = useMemo(() => {
    const parts = [styles.hint];
    parts.push(isDesktop ? styles.hintDesktop : styles.hintMobile);
    if (!ready || interacted || error) parts.push(styles.hintHidden);
    return parts.join(" ");
  }, [isDesktop, ready, interacted, error]);

  function closePopup() {
    setActivePin(null);
    controllerRef.current?.setActivePin(null);
  }

  return (
    <div
      ref={hostRef}
      className={styles.host}
      data-mounted={mounted ? "1" : "0"}
      data-ready={ready ? "1" : "0"}
    >
      <div className={styles.canvasHost}>
        <canvas ref={setCanvasNode} />
      </div>

      <div
        className={`${styles.cloudLayer} ${ready ? styles.cloudVisible : ""}`}
        aria-hidden="true"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={styles.cloudLeft}
          src="/geo-globe/cloud-left.png"
          alt=""
          draggable={false}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={styles.cloudRight}
          src="/geo-globe/cloud-right.png"
          alt=""
          draggable={false}
        />
      </div>

      <div className={hintClass} aria-hidden={!ready || interacted || !!error}>
        <div className={styles.hintIcon}>
          <svg width="22" height="22" viewBox="0 0 36 37" fill="none">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M18.0009 10.6199C13.6221 10.6199 10.0723 14.1697 10.0723 18.5485C10.0723 22.9273 13.6221 26.4771 18.0009 26.4771C20.5944 26.4771 22.8971 25.2325 24.3447 23.3053L25.3727 24.0775C23.6927 26.3141 21.0159 27.7628 18.0009 27.7628C12.912 27.7628 8.78662 23.6374 8.78662 18.5485C8.78662 13.4596 12.912 9.33423 18.0009 9.33423C20.7024 9.33423 23.1327 10.4975 24.8173 12.3485L27.8965 11.2445L26.5723 18.5485L20.909 13.7497L23.4878 12.8251C22.0629 11.4586 20.13 10.6199 18.0009 10.6199Z"
              fill="currentColor"
            />
          </svg>
        </div>
        <div className={styles.hintText}>拖动旋转地球，点击图标查看故事</div>
      </div>

      {error ? (
        <div className={styles.errorBanner} role="alert">
          GeoGlobe 初始化失败：{error}
        </div>
      ) : null}

      {activePin ? (
        <div className={styles.popupMask} role="dialog" aria-modal="true">
          <div className={styles.popup}>
            <button
              type="button"
              className={styles.popupClose}
              onClick={closePopup}
              aria-label="关闭"
            >
              <svg width="22" height="22" viewBox="0 0 38 38" fill="none">
                <path d="M13.3 13.3L24.7 24.7" stroke="currentColor" strokeWidth="2" />
                <path d="M24.7 13.3L13.3 24.7" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
            <h2 className={styles.popupTitle}>{activePin.popup.title}</h2>
            <div className={styles.popupImage}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={activePin.popup.image} alt={activePin.popup.title} />
            </div>
            <div className={styles.popupBody}>
              <div className={styles.popupTopFade} />
              <p>{activePin.popup.content}</p>
              <div className={styles.popupBottomFade} />
            </div>
            <a
              className={styles.popupLink}
              href={activePin.link}
              target="_blank"
              rel="noreferrer"
            >
              了解更多
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 22 22"
                fill="currentColor"
              >
                <path d="M9.07387 2.04873C9.78471 0.486463 12.0039 0.486463 12.7147 2.04873L14.3286 5.59561C14.6197 6.23542 15.2253 6.67543 15.9237 6.75459L19.7957 7.1934C21.5012 7.38668 22.187 9.49722 20.9208 10.656L18.0462 13.2869C17.5277 13.7615 17.2964 14.4735 17.4369 15.1622L18.2161 18.9803C18.5593 20.662 16.764 21.9664 15.2706 21.1203L11.8802 19.1994C11.2686 18.8529 10.52 18.8529 9.9084 19.1994L6.51797 21.1203C5.02461 21.9664 3.22928 20.662 3.57247 18.9803L4.35165 15.1622C4.4922 14.4735 4.26087 13.7615 3.74233 13.2869L0.867761 10.656C-0.398384 9.49722 0.287372 7.38668 1.99284 7.1934L5.86482 6.75459C6.56328 6.67543 7.16891 6.23542 7.46002 5.59561L9.07387 2.04873Z" />
              </svg>
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}
