"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createPhotoAlbum,
  type BookController,
} from "./engine";
import styles from "./photo-album.module.css";

const SHEET_COUNT = 4;

export function PhotoAlbum() {
  const hostRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<BookController | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const startedRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageCount, setPageCount] = useState(SHEET_COUNT + 1);
  const [photoCount, setPhotoCount] = useState(0);
  const [lastFill, setLastFill] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const revokeObjectUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) URL.revokeObjectURL(url);
    objectUrlsRef.current = [];
  }, []);

  const startEngine = useCallback(() => {
    const hostEl = hostRef.current;
    const dragEl = dragRef.current;
    if (!hostEl || !dragEl || startedRef.current) return;

    startedRef.current = true;
    try {
      const controller = createPhotoAlbum({
        hostEl,
        dragEl,
        sheetCount: SHEET_COUNT,
        onReady: () => {
          setReady(true);
          setPageCount(controller.getPageCount());
          setPageIndex(controller.getPageIndex());
        },
        onPageChange: (index, count) => {
          setPageIndex(index);
          setPageCount(count);
        },
        onError: (message) => setError(message),
      });
      controllerRef.current = controller;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      startedRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    queueMicrotask(() => startEngine());
    return () => {
      controllerRef.current?.destroy();
      controllerRef.current = null;
      startedRef.current = false;
      revokeObjectUrls();
    };
  }, [mounted, startEngine, revokeObjectUrls]);

  function handleOpen() {
    controllerRef.current?.openBook();
    setOpened(true);
  }

  async function handleFiles(
    files: FileList | null,
    mode: "append" | "replace",
  ) {
    if (!files?.length || !controllerRef.current) return;
    // FileList 已是选择顺序；保持该顺序写入 左→右→下一开左…
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;

    if (mode === "replace") {
      revokeObjectUrls();
    }

    const urls: string[] = [];
    for (const file of list) {
      const url = URL.createObjectURL(file);
      urls.push(url);
      objectUrlsRef.current.push(url);
    }

    const result = await controllerRef.current.setPhotos(urls, mode);
    setPhotoCount((prev) =>
      mode === "replace"
        ? result.written
        : Math.min(result.capacity, prev + result.written),
    );
    if (result.written > 0) {
      const from = result.start;
      const to = result.start + result.written - 1;
      const side = (s: number) =>
        `${Math.floor(s / 2) + 1}开·${s % 2 === 0 ? "左" : "右"}`;
      setLastFill(
        result.written === 1
          ? `已放入 ${side(from)}`
          : `已放入 ${side(from)} → ${side(to)}`,
      );
    } else {
      setLastFill("内页已满，请先清空");
    }
  }

  function handleClear() {
    controllerRef.current?.clearPhotos();
    revokeObjectUrls();
    setPhotoCount(0);
    setLastFill("已清空内页照片");
  }

  const hintHidden = !ready || opened || !!error;

  return (
    <div
      ref={hostRef}
      className={styles.host}
      data-mounted={mounted ? "1" : "0"}
      data-ready={ready ? "1" : "0"}
    >
      <div className={styles.dragLayer} aria-hidden={!opened}>
        <div ref={dragRef} className={styles.dragProxy} />
      </div>

      <div className={styles.overlay}>
        <div className={styles.meta}>
          <p className={styles.kicker}>PhotoAlbum · Three.js · GSAP</p>
          <p className={styles.title}>
            立体对开相册 · 原书 morph 翻页 · 左右各一张照片
          </p>
        </div>

        <div className={styles.actions}>
          <label className={styles.fileBtn}>
            添加照片
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={!ready}
              onChange={(e) => {
                void handleFiles(e.target.files, "append");
                e.currentTarget.value = "";
              }}
            />
          </label>
          <label className={styles.fileBtn}>
            重新排版
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={!ready}
              onChange={(e) => {
                void handleFiles(e.target.files, "replace");
                e.currentTarget.value = "";
              }}
            />
          </label>
          <button
            type="button"
            disabled={!ready || photoCount === 0}
            onClick={handleClear}
          >
            清空
          </button>
          <button
            type="button"
            disabled={!ready || !opened}
            onClick={() => controllerRef.current?.prev()}
          >
            上一页
          </button>
          <button
            type="button"
            disabled={!ready || !opened}
            onClick={() => controllerRef.current?.next()}
          >
            下一页
          </button>
          <span className={styles.pageBadge}>
            {pageIndex} / {pageCount}
            {photoCount > 0 ? ` · ${photoCount} 张` : ""}
            {lastFill ? ` · ${lastFill}` : ""}
          </span>
        </div>
      </div>

      <div
        className={`${styles.hint} ${hintHidden ? styles.hintHidden : ""}`}
        aria-hidden={hintHidden}
      >
        点「打开相册」后翻页；添加照片按 左→右 依次填入对开页
      </div>

      <button
        type="button"
        className={`${styles.enterBtn} ${opened || !ready ? styles.enterBtnHidden : ""}`}
        onClick={handleOpen}
        disabled={!ready || opened}
      >
        打开相册
      </button>

      {error ? (
        <div className={styles.errorBanner} role="alert">
          PhotoAlbum 初始化失败：{error}
        </div>
      ) : null}
    </div>
  );
}
