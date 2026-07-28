"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import styles from "./menu-burst.module.css";

const menuItems = [
  { label: "Step 01", title: "Join us", href: "#step-01" },
  { label: "Step 02", title: "Field work", href: "#step-02" },
  { label: "Step 03", title: "Professionals", href: "#step-03" },
  { label: "Step 04", title: "Voices", href: "#step-04" },
];

type MenuItemStyle = CSSProperties & {
  "--item-delay": string;
};

export function MenuBurst() {
  const [isOpen, setIsOpen] = useState(false);
  const [hasEntered, setHasEntered] = useState(false);
  const lockRef = useRef(false);
  const unlockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setHasEntered(true), reduce ? 0 : 30);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("is-menu-open", isOpen);
    return () => document.body.classList.remove("is-menu-open");
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
    };
  }, []);

  function withClickLock(action: () => void) {
    if (lockRef.current) return;
    lockRef.current = true;
    action();
    unlockTimerRef.current = window.setTimeout(() => {
      lockRef.current = false;
    }, 600);
  }

  function toggleMenu() {
    withClickLock(() => setIsOpen((open) => !open));
  }

  function closeMenu() {
    if (!isOpen) return;
    withClickLock(() => setIsOpen(false));
  }

  return (
    <main className={styles.page}>
      <div className={styles.grain} aria-hidden="true" />

      <div className={styles.content}>
        <p className={styles.eyebrow}>Menu burst</p>
        <h1 className={styles.title}>Right-top menu</h1>
        <p className={styles.lead}>
          点击右上角按钮，观察圆形菜单从触点展开与列表错峰入场。
        </p>
      </div>

      <div
        className={`${styles.menuLayer} ${hasEntered ? styles.menuEntered : ""} ${isOpen ? styles.menuOpen : ""}`}
      >
        <div className={styles.menuBackground} aria-hidden="true">
          <div className={styles.menuCircle} />
        </div>

        <div className={styles.menuListWrap}>
          <ul id="menu-burst-navigation" className={styles.menuList} inert={!isOpen}>
            {menuItems.map((item, index) => (
              <li className={styles.menuBox} key={item.label}>
                <Link
                  className={styles.menuItem}
                  href={item.href}
                  onClick={closeMenu}
                  style={{ "--item-delay": `${(index + 1) * 50}ms` } as MenuItemStyle}
                >
                  <div className={styles.menuLabel}>{item.label}</div>
                  <div className={styles.menuPageName}>{item.title}</div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <button
        type="button"
        className={`${styles.menuButton} ${hasEntered ? styles.buttonEntered : ""} ${isOpen ? styles.buttonOpen : ""}`}
        aria-expanded={isOpen}
        aria-controls="menu-burst-navigation"
        aria-label={isOpen ? "关闭菜单" : "打开菜单"}
        onClick={toggleMenu}
      >
        <span className={styles.buttonText} aria-hidden="true">
          <span>Menu</span>
          <span>Close</span>
        </span>
        <span className={styles.buttonFace} aria-hidden="true">
          <span className={styles.buttonLine} />
          <span className={styles.buttonLine} />
        </span>
      </button>
    </main>
  );
}
