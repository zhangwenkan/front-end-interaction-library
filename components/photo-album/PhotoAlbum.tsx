"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createPhotoAlbum,
  type BookController,
} from "./engine";
import styles from "./photo-album.module.css";

const SHEET_COUNT = 4;

export type AlbumOption = {
  id: string;
  name: string;
  cover: string;
  photos: string[];
};

export function PhotoAlbum({ albums = [] }: { albums?: AlbumOption[] }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<BookController | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  /** 每本相册被用户改过的内页清单；没有记录就用该册目录里的图 */
  const overridesRef = useRef(new Map<string, string[]>());
  const startedRef = useRef(false);

  const [activeId, setActiveId] = useState(albums[0]?.id ?? "");
  const active = albums.find((album) => album.id === activeId) ?? null;
  const initialAlbumRef = useRef(active);

  const [ready, setReady] = useState(false);
  const [opened, setOpened] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [hasOverride, setHasOverride] = useState(false);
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

    const initial = initialAlbumRef.current;
    startedRef.current = true;
    try {
      const controller = createPhotoAlbum({
        hostEl,
        dragEl,
        sheetCount: SHEET_COUNT,
        coverUrl: initial?.cover,
        photos: initial?.photos,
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

  const applyPhotos = useCallback(async (list: string[]) => {
    const controller = controllerRef.current;
    if (!controller) return null;
    if (list.length === 0) {
      controller.clearPhotos();
      setPhotoCount(0);
      return { start: 0, written: 0, capacity: 0 };
    }
    const result = await controller.setPhotos(list, "replace");
    setPhotoCount(result.written);
    return result;
  }, []);

  function describeFill(start: number, written: number) {
    if (written === 0) return "内页已满，请先清空";
    const side = (slot: number) =>
      `${Math.floor(slot / 2) + 1}开·${slot % 2 === 0 ? "左" : "右"}`;
    return written === 1
      ? `已放入 ${side(start)}`
      : `已放入 ${side(start)} → ${side(start + written - 1)}`;
  }

  async function handleSelectAlbum(album: AlbumOption) {
    if (album.id === activeId || switching) return;
    setActiveId(album.id);
    setSwitching(true);
    setLastFill("");
    const override = overridesRef.current.get(album.id);
    setHasOverride(!!override);
    try {
      await controllerRef.current?.setCover(album.cover);
      await applyPhotos(override ?? album.photos);
    } finally {
      setSwitching(false);
    }
  }

  async function handleFiles(
    files: FileList | null,
    mode: "append" | "replace",
  ) {
    if (!files?.length || !active) return;
    // FileList 已是选择顺序；保持该顺序写入 左→右→下一开左…
    const picked = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!picked.length) return;

    const urls = picked.map((file) => {
      const url = URL.createObjectURL(file);
      objectUrlsRef.current.push(url);
      return url;
    });

    const base =
      mode === "replace"
        ? []
        : (overridesRef.current.get(active.id) ?? active.photos);
    const next = [...base, ...urls];
    overridesRef.current.set(active.id, next);
    setHasOverride(true);

    const result = await applyPhotos(next);
    if (result) setLastFill(describeFill(result.start, result.written));
  }

  async function handleClear() {
    if (!active) return;
    overridesRef.current.delete(active.id);
    setHasOverride(false);
    await applyPhotos(active.photos);
    setLastFill(
      active.photos.length > 0 ? "已恢复本册目录照片" : "已清空内页照片",
    );
  }

  const hintHidden = !ready || opened || !!error;

  function handleOpen() {
    controllerRef.current?.openBook();
    setOpened(true);
  }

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
            {active ? `${active.name}相册` : "立体对开相册"} · 原书 morph 翻页 ·
            左右各一张照片
          </p>
        </div>

        <div className={styles.actions}>
          <label className={styles.fileBtn}>
            添加照片
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={!ready || switching}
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
              disabled={!ready || switching}
              onChange={(e) => {
                void handleFiles(e.target.files, "replace");
                e.currentTarget.value = "";
              }}
            />
          </label>
          <button
            type="button"
            disabled={!ready || switching || !hasOverride}
            onClick={() => void handleClear()}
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

      {albums.length > 0 ? (
        <div className={styles.shelf} role="tablist" aria-label="选择相册">
          {albums.map((album) => {
            const current = album.id === activeId;
            return (
              <button
                key={album.id}
                type="button"
                role="tab"
                aria-selected={current}
                className={`${styles.shelfItem} ${current ? styles.shelfItemActive : ""}`}
                disabled={!ready || switching}
                onClick={() => void handleSelectAlbum(album)}
              >
                <Image
                  className={styles.shelfThumb}
                  src={album.cover}
                  alt={album.name}
                  width={112}
                  height={150}
                />
                <span className={styles.shelfName}>{album.name}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div
        className={`${styles.hint} ${hintHidden ? styles.hintHidden : ""}`}
        aria-hidden={hintHidden}
      >
        点「打开相册」后翻页；下方书架切换国家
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
