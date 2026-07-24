"use client";

import { useCallback, useRef, type MouseEvent } from "react";
import styles from "./scroll-cue.module.css";

export function ScrollCue() {
  const pageRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLElement>(null);

  const scrollToNext = useCallback((event?: MouseEvent<HTMLAnchorElement>) => {
    event?.preventDefault();
    const page = pageRef.current;
    const next = nextRef.current;
    if (!page || !next) return;

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    page.scrollTo({
      top: next.offsetTop,
      behavior: reduce ? "auto" : "smooth",
    });
  }, []);

  return (
    <div ref={pageRef} className={styles.page}>
      <section className={styles.hero} aria-label="第一屏">
        <div className={styles.panel} aria-hidden="true" />
        <a
          className={styles.scrollCue}
          href="#next"
          aria-label="向下浏览"
          onClick={scrollToNext}
        >
          <span className={styles.scrollTrack}>
            <span className={styles.scrollDot} />
          </span>
        </a>
      </section>

      <section
        id="next"
        ref={nextRef}
        className={styles.next}
        aria-label="第二屏"
      >
        <div className={styles.panel} aria-hidden="true" />
      </section>
    </div>
  );
}
