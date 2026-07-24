import Link from "next/link";
import { demos } from "@/lib/demos";
import styles from "@/components/shell/shell.module.css";

export default function HomePage() {
  return (
    <div className={styles.home}>
      <div className={styles.homeInner}>
        <p className={styles.homeKicker}>Interactive Motion Library</p>
        <h1>前端交互动画作品合集</h1>
        <p className={styles.homeLead}>
          按作品分目录浏览。当前包含地球开场、滚动指示与电视机换台等交互动画。
        </p>

        <div className={styles.cardGrid}>
          {demos.map((demo) => (
            <Link key={demo.slug} href={demo.href} className={styles.card}>
              <h2 className={styles.cardTitle}>{demo.title}</h2>
              <p className={styles.cardSub}>{demo.subtitle}</p>
              <div className={styles.cardMeta}>
                <span className={styles.tag}>{demo.source}</span>
                {demo.tags.map((tag) => (
                  <span key={tag} className={styles.tag}>
                    {tag}
                  </span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
