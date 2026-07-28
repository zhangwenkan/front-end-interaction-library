"use client";

import styles from "./model-cards.module.css";

export function ModelCards() {
  return (
    <div className={styles.page}>
      <div className={styles.card} aria-hidden="true">
        <div className={styles.wave}>
          <div className={`${styles.waveLayer} ${styles.wavePink}`} />
          <div className={`${styles.waveLayer} ${styles.waveBlue}`} />
        </div>
      </div>
    </div>
  );
}
