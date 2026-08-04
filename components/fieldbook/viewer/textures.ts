import {
  DataTexture,
  RepeatWrapping,
  SRGBColorSpace,
  LinearFilter,
} from "three";

function smoothstep(t: number, a: number, b: number): number {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** 生成纸纹理 */
function makePaperTexture(size = 128, repeatX = 6, repeatY = 8): DataTexture {
  const n = new Uint8Array(size * size * 4);
  let seed = 179;
  for (let i = 0; i < size * size; i++) {
    seed = (seed * 16807) % 2147483647;
    const c = 112 + Math.floor((seed / 2147483647) * 62);
    n[i * 4] = c;
    n[i * 4 + 1] = c;
    n[i * 4 + 2] = c;
    n[i * 4 + 3] = 255;
  }
  const t = new DataTexture(n, size, size);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.needsUpdate = true;
  return t;
}

/** 纸纹理（粗糙 bump） */
export const PAPER_BUMP = makePaperTexture(128, 5, 7);

/** 封面纸纹理 */
export const COVER_BUMP = makePaperTexture(128, 6, 8);

/** 书芯层纹理（256×256） */
function makeBlockEdgeTexture(): DataTexture {
  const n = new Uint8Array(262144);
  let seed = 811;
  for (let i = 0; i < 256; i++) {
    const band = i % 18;
    const offset = band < 2 ? -15 : band < 5 ? -4 : 0;
    const wave = Math.sin(i * 0.16) * 3 + Math.sin(i * 0.047) * 4;
    for (let j = 0; j < 256; j++) {
      seed = (seed * 16807) % 2147483647;
      const noise = (seed / 2147483647 - 0.5) * 7;
      const speck = seed % 997 === 0 ? -18 : 0;
      const v = Math.round(228 + offset + wave + noise + speck);
      const idx = (i * 256 + j) * 4;
      n[idx] = v;
      n[idx + 1] = v - 7;
      n[idx + 2] = v - 19;
      n[idx + 3] = 255;
    }
  }
  const t = new DataTexture(n, 256, 256);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** 沟槽阴影纹理（256×512） */
function makeGutterShadeTexture(): DataTexture {
  const n = new Uint8Array(524288);
  for (let i = 0; i < 512; i++) {
    const u = (i + 0.5) / 512;
    const edge = smoothstep(u, 0, 0.085) * (1 - smoothstep(u, 0.915, 1));
    const ripple =
      0.9 +
      Math.sin(u * Math.PI * 5.5) * 0.06 +
      Math.sin(u * Math.PI * 13) * 0.025;
    for (let j = 0; j < 256; j++) {
      const v = ((j + 0.5) / 256) * 2 - 1;
      const shoulder = Math.exp(-Math.pow((v - 0.08) / 0.3, 2));
      const center = Math.exp(-Math.pow(v / 0.105, 2));
      const alpha = clamp(
        (shoulder * 0.12 + center * 0.025) * edge * ripple,
        0,
        0.16,
      );
      const idx = (i * 256 + j) * 4;
      n[idx] = 58;
      n[idx + 1] = 50;
      n[idx + 2] = 41;
      n[idx + 3] = Math.round(alpha * 255);
    }
  }
  const t = new DataTexture(n, 256, 512);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

export const BLOCK_EDGE = makeBlockEdgeTexture();
export const GUTTER_SHADE = makeGutterShadeTexture();