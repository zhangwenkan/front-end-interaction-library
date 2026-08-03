import { readdirSync } from "node:fs";
import path from "node:path";

/**
 * 相册目录约定（public/book-cover/）：
 *   vietnam.png      → 一本相册的封面
 *   vietnam/*.jpg    → 同名目录里的图作为这本相册的内页，按文件名自然序排
 * 加一张封面图就多一本相册，不需要改代码；内页目录可以先不存在。
 */
const ALBUM_DIR = path.join(process.cwd(), "public", "book-cover");
const IMAGE_EXT = /\.(png|jpe?g|webp|avif)$/i;

/** 未登记的封面按文件名生成标题，所以新增国家不必先来这里加一行 */
const DISPLAY_NAMES: Record<string, string> = {
  egypt: "埃及",
  indonesia: "印度尼西亚",
  jordan: "约旦",
  malaysia: "马来西亚",
  myanmar: "缅甸",
  philippines: "菲律宾",
  "saudi araba": "沙特阿拉伯",
  singapore: "新加坡",
  "sri lanka": "斯里兰卡",
  thailand: "泰国",
  vietnam: "越南",
};

export type AlbumSource = {
  id: string;
  name: string;
  cover: string;
  photos: string[];
};

function titleize(base: string) {
  return base
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function byName(a: string, b: string) {
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}

function readPhotos(dirName: string) {
  return readdirSync(path.join(ALBUM_DIR, dirName), { withFileTypes: true })
    .filter((entry) => entry.isFile() && IMAGE_EXT.test(entry.name))
    .map((entry) => entry.name)
    .sort(byName)
    .map((name) => encodeURI(`/book-cover/${dirName}/${name}`));
}

export function getAlbumSources(): AlbumSource[] {
  let entries;
  try {
    entries = readdirSync(ALBUM_DIR, { withFileTypes: true });
  } catch {
    return [];
  }

  const photoDirs = new Set(
    entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name),
  );

  return entries
    .filter((entry) => entry.isFile() && IMAGE_EXT.test(entry.name))
    .map((entry) => {
      const id = entry.name.replace(IMAGE_EXT, "");
      return {
        id,
        name: DISPLAY_NAMES[id.toLowerCase()] ?? titleize(id),
        cover: encodeURI(`/book-cover/${entry.name}`),
        photos: photoDirs.has(id) ? readPhotos(id) : [],
      };
    })
    .sort((a, b) => byName(a.id, b.id));
}
