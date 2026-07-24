"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./terminal-demo.module.css";

type LineKind = "cmd" | "ok" | "ask" | "out";

type ScriptLine = {
  kind: LineKind;
  text: string;
  typed: boolean;
  pause: number;
};

type RenderLine = {
  kind: LineKind;
  text: string;
};

const CHAR_MS = 26;
const OUT_CHAR_MS = 48;
const LOOP_GAP_MS = 700;

const SCRIPT: ScriptLine[] = [
  {
    kind: "cmd",
    text: "curl -fsSL https://sui-xiang.com/d/****** | bash",
    typed: true,
    pause: 750,
  },
  {
    kind: "ok",
    text: "检测环境 — Node 22 · OpenClaw 已安装",
    typed: false,
    pause: 460,
  },
  {
    kind: "ask",
    text: "粘贴 API Key › sk-••••••••••••",
    typed: true,
    pause: 520,
  },
  {
    kind: "ask",
    text: "主模型 › claude-opus-4-7",
    typed: false,
    pause: 600,
  },
  {
    kind: "ok",
    text: "配置写入 ~/.openclaw/openclaw.json",
    typed: false,
    pause: 400,
  },
  {
    kind: "ok",
    text: "自检通过 — 接入完成",
    typed: false,
    pause: 950,
  },
  {
    kind: "cmd",
    text: 'openclaw "介绍下你自己"',
    typed: true,
    pause: 650,
  },
  {
    kind: "out",
    text: "你好,我是接入随想 AI 的本地助手,随时可以开工。",
    typed: true,
    pause: 3000,
  },
];

const kindClass: Record<LineKind, string> = {
  cmd: styles.isCmd,
  ok: styles.isOk,
  ask: styles.isAsk,
  out: styles.isOut,
};

export function TerminalDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<RenderLine[]>([]);
  const [cycle, setCycle] = useState(0);
  const [active, setActive] = useState(false);
  const [showCursor, setShowCursor] = useState(false);

  const linesRef = useRef<RenderLine[]>([]);
  const activeRef = useRef(false);
  const lineIdxRef = useRef(0);
  const charIdxRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const wait = (fn: () => void, ms: number) => {
      clearTimer();
      timerRef.current = window.setTimeout(fn, ms);
    };

    const tick = () => {
      if (!activeRef.current) return;

      if (lineIdxRef.current >= SCRIPT.length) {
        wait(() => {
          linesRef.current = [];
          setLines([]);
          lineIdxRef.current = 0;
          charIdxRef.current = 0;
          setCycle((c) => c + 1);
          setShowCursor(true);
          tick();
        }, LOOP_GAP_MS);
        return;
      }

      const step = SCRIPT[lineIdxRef.current];

      if (charIdxRef.current === 0) {
        const next: RenderLine = {
          kind: step.kind,
          text: step.typed ? "" : step.text,
        };
        const updated = [...linesRef.current, next];
        linesRef.current = updated;
        setLines(updated);
        setShowCursor(true);

        if (!step.typed) {
          lineIdxRef.current += 1;
          wait(tick, step.pause);
          return;
        }
      }

      if (charIdxRef.current < step.text.length) {
        charIdxRef.current += 1;
        const partial = step.text.slice(0, charIdxRef.current);
        const updated = [
          ...linesRef.current.slice(0, -1),
          { kind: step.kind, text: partial },
        ];
        linesRef.current = updated;
        setLines(updated);
        wait(tick, step.kind === "out" ? OUT_CHAR_MS : CHAR_MS);
        return;
      }

      lineIdxRef.current += 1;
      charIdxRef.current = 0;
      wait(tick, step.pause);
    };

    const setPlaying = (playing: boolean) => {
      if (activeRef.current === playing) return;
      activeRef.current = playing;
      setActive(playing);
      clearTimer();

      if (playing) {
        // Resume mid-script: keep completed lines, retype remaining current char
        charIdxRef.current = 0;
        if (
          lineIdxRef.current < SCRIPT.length &&
          linesRef.current.length > lineIdxRef.current
        ) {
          linesRef.current = linesRef.current.slice(0, lineIdxRef.current);
          setLines(linesRef.current);
        }
        setShowCursor(true);
        tick();
      } else {
        setShowCursor(false);
      }
    };

    const root = rootRef.current;
    if (!root) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setPlaying(entry.isIntersecting);
        }
      },
      { threshold: 0.3 },
    );
    io.observe(root);

    return () => {
      clearTimer();
      io.disconnect();
    };
  }, []);

  return (
    <div className={styles.page}>
      <div className={styles.stage}>
        <div
          ref={rootRef}
          className={styles.term}
          role="img"
          aria-label="一键接入终端演示动画"
        >
          <div className={styles.termBar}>
            <span className={`${styles.termDot} ${styles.termDotR}`} />
            <span className={`${styles.termDot} ${styles.termDotY}`} />
            <span className={`${styles.termDot} ${styles.termDotG}`} />
            <span className={styles.termBarTitle}>bash — 随想 AI · 一键接入</span>
          </div>

          <div className={styles.termBody}>
            {lines.map((line, index) => {
              const isLast = index === lines.length - 1;
              return (
                <div
                  key={`${cycle}-${index}`}
                  className={`${styles.termLine} ${kindClass[line.kind]}`}
                >
                  {line.kind === "cmd" ? (
                    <span className={styles.termPs}>$</span>
                  ) : line.kind === "ok" ? (
                    <span className={styles.termMarkOk}>✓</span>
                  ) : line.kind === "ask" ? (
                    <span className={styles.termMarkAsk}>?</span>
                  ) : null}
                  <span className={styles.termText}>{line.text}</span>
                  {isLast && showCursor && active ? (
                    <span className={styles.termCursor} aria-hidden="true" />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
