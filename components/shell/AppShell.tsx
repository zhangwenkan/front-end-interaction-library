import type { ReactNode } from "react";
import { Sidebar } from "./Sidebar";
import styles from "./shell.module.css";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <Sidebar />
      <div className={styles.stage}>{children}</div>
    </div>
  );
}
