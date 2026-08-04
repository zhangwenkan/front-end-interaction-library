"use client";

import { useMemo, useEffect, useState } from "react";
import {
  FrontSide,
  SRGBColorSpace,
  LinearFilter,
  LinearMipmapLinearFilter,
  CanvasTexture,
  type Texture,
} from "three";
import { PAGE, PAPER_MATERIAL, TEXTURE_SIZE, SPREAD_WIDTH } from "./constants";
import { buildPageGeometry, buildGutterShadeGeometry } from "./geometry";
import { PAPER_BUMP, GUTTER_SHADE } from "./textures";

// ─── 画布纹理工厂 ──────────────────────────────────

function createBlankCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = TEXTURE_SIZE.width;
  c.height = TEXTURE_SIZE.height;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#eee7d6";
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

function renderSpreadToCanvas(
  img: HTMLImageElement,
  placement: {
    mode: "fill" | "fit";
    zoom: number;
    x: number;
    y: number;
  },
  side: "left" | "right",
): HTMLCanvasElement {
  const c = createBlankCanvas();
  const ctx = c.getContext("2d")!;
  const scale =
    placement.mode === "fill"
      ? Math.max(SPREAD_WIDTH / img.naturalWidth, TEXTURE_SIZE.height / img.naturalHeight)
      : Math.min(SPREAD_WIDTH / img.naturalWidth, TEXTURE_SIZE.height / img.naturalHeight);
  const sw = img.naturalWidth * scale * placement.zoom;
  const sh = img.naturalHeight * scale * placement.zoom;
  const ox = (SPREAD_WIDTH - sw) / 2 + (placement.x / 100) * SPREAD_WIDTH * 0.22;
  const oy = (TEXTURE_SIZE.height - sh) / 2 + (placement.y / 100) * TEXTURE_SIZE.height * 0.22;
  const sx = side === "left" ? 0 : TEXTURE_SIZE.width;
  ctx.drawImage(img, ox - sx, oy, sw, sh);
  return c;
}

// ─── spread 纹理缓存 ───────────────────────────────

const textureCache = new WeakMap<object, Map<string, Texture>>();

function getCached(spread: object, key: string): Texture | undefined {
  return textureCache.get(spread)?.get(key);
}

function setCached(spread: object, key: string, tex: Texture): Texture {
  let m = textureCache.get(spread);
  if (!m) {
    m = new Map();
    textureCache.set(spread, m);
  }
  const existing = m.get(key);
  if (existing) {
    tex.dispose();
    return existing;
  }
  m.set(key, tex);
  return tex;
}

// ─── 单页组件 ──────────────────────────────────────

export type SpreadPageData = {
  id: string;
  img: HTMLImageElement;
  placement: {
    mode: "fill" | "fit";
    zoom: number;
    x: number;
    y: number;
  };
};

function createPageTexture(canvas: HTMLCanvasElement): Texture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function createBlankTexture(): Texture {
  const texture = new CanvasTexture(createBlankCanvas());
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function usePageTexture(
  spread: SpreadPageData | undefined,
  side: "left" | "right",
): Texture {
  const [, refresh] = useState(0);
  const [blankTexture] = useState(createBlankTexture);
  const key = spread
    ? `${side}:${spread.placement.mode}:${spread.placement.zoom}:${spread.placement.x}:${spread.placement.y}`
    : "";
  const cached = spread ? getCached(spread, key) : undefined;

  useEffect(() => {
    if (!spread || cached) return;
    const texture = createPageTexture(
      renderSpreadToCanvas(spread.img, spread.placement, side),
    );
    setCached(spread, key, texture);
    refresh((value) => value + 1);
  }, [cached, key, side, spread]);

  useEffect(() => () => blankTexture.dispose(), [blankTexture]);

  return cached ?? blankTexture;
}

export function SpreadPreload({ spread }: { spread: SpreadPageData }) {
  usePageTexture(spread, "left");
  usePageTexture(spread, "right");
  return null;
}

export function Page({
  side,
  texture,
}: {
  side: "left" | "right";
  texture: Texture;
}) {
  const geo = useMemo(() => buildPageGeometry(side), [side]);
  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <mesh
      geometry={geo}
      position={[side === "left" ? -PAGE.width / 2 : PAGE.width / 2, 0.095, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      receiveShadow
    >
      <meshStandardMaterial
        map={texture}
        color={PAPER_MATERIAL.color}
        roughness={PAPER_MATERIAL.roughness}
        metalness={0}
        bumpMap={PAPER_BUMP}
        bumpScale={PAPER_MATERIAL.bumpScale}
        side={FrontSide}
      />
    </mesh>
  );
}

// ─── 沟槽阴影 ──────────────────────────────────────

export function GutterShade() {
  const geo = useMemo(buildGutterShadeGeometry, []);
  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <mesh
      geometry={geo}
      position={[0, 0.095, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      renderOrder={1}
    >
      <meshBasicMaterial
        map={GUTTER_SHADE}
        transparent
        depthTest={false}
        depthWrite={false}
        opacity={0.78}
        toneMapped={false}
      />
    </mesh>
  );
}