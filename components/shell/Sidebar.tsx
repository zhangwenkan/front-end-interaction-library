"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { demos } from "@/lib/demos";
import styles from "./shell.module.css";

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className={styles.sidebar}>
      <div className={styles.brand}>
        <div className={styles.brandMark}>Motion Lab</div>
        <h1 className={styles.brandTitle}>网页动效库</h1>
        <p className={styles.brandDesc}>
          交互动画作品目录。点击左侧条目进入对应动画舞台。
        </p>
      </div>

      <nav className={styles.nav} aria-label="作品目录">
        <div className={styles.navLabel}>目录</div>
        <div className={styles.navList}>
          <Link
            href="/"
            className={`${styles.navItem} ${
              pathname === "/" ? styles.navItemActive : ""
            }`}
          >
            <div className={styles.navItemTop}>
              <span className={styles.navItemTitle}>总览</span>
            </div>
            <span className={styles.navItemSub}>作品列表与扩展入口</span>
          </Link>

          {demos.map((demo) => {
            const active = pathname === demo.href;
            return (
              <Link
                key={demo.slug}
                href={demo.href}
                className={`${styles.navItem} ${
                  active ? styles.navItemActive : ""
                } ${demo.status === "soon" ? styles.navItemSoon : ""}`}
              >
                <div className={styles.navItemTop}>
                  <span className={styles.navItemTitle}>{demo.title}</span>
                  <span className={styles.badge}>
                    {demo.status === "ready" ? "ready" : "soon"}
                  </span>
                </div>
                <span className={styles.navItemSub}>{demo.subtitle}</span>
              </Link>
            );
          })}
        </div>
      </nav>

    </aside>
  );
}
