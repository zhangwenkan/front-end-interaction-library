import gsap from "gsap";
import { Draggable } from "gsap/Draggable";
import { InertiaPlugin } from "gsap/InertiaPlugin";
import {
  AmbientLight,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DirectionalLight,
  DoubleSide,
  LinearFilter,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  SpotLight,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  WebGLRenderer,
  type Material,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

gsap.registerPlugin(Draggable, InertiaPlugin);

const ASSET_BASE = "/photo-album";
const PAGE_FLIP_DURATION = 1;
const COVER_MORPH_HALF = 0.5;

export type PhotoAlbumOptions = {
  hostEl: HTMLElement;
  dragEl: HTMLElement;
  photos?: string[];
  /** 书皮封面图；比例与书皮不一致时自动居中留边，默认用内置 cover.png */
  coverUrl?: string;
  /** interior spreads (= physical sheets that flip after cover) */
  sheetCount?: number;
  onReady?: () => void;
  onPageChange?: (pageIndex: number, pageCount: number) => void;
  onError?: (message: string) => void;
};

export type BookController = {
  destroy: () => void;
  next: () => void;
  prev: () => void;
  goTo: (pageIndex: number) => void;
  getPageIndex: () => number;
  getPageCount: () => number;
  /**
   * 只替换/追加内页照片（不动封面/封底）。
   * append（默认）：接到已有照片后面；单张多次加载会依次填 左→右→下一开左…
   * replace：从第1开左侧重新排
   */
  setPhotos: (
    urls: string[],
    mode?: "append" | "replace",
  ) => Promise<{ start: number; written: number; capacity: number }>;
  clearPhotos: () => void;
  /** 换书皮封面（封底不动）。比例不一致时居中留边，不裁掉标题 */
  setCover: (url: string) => Promise<void>;
  openBook: () => void;
};

type PageSheet = {
  root: Object3D;
  back: Mesh;
  top: Mesh;
};

function disposeMaterial(mat: Material | Material[] | undefined) {
  if (!mat) return;
  const list = Array.isArray(mat) ? mat : [mat];
  for (const m of list) {
    const std = m as MeshStandardMaterial;
    std.map?.dispose();
    m.dispose();
  }
}

/**
 * 封面/封底贴图加载失败时的兜底：带标签的色块，用来直接看出是哪张图没加载上。
 * 内页空槽不走这里，用 makeBlankPageTexture。
 */
function makePlaceholderTexture(
  label: string,
  colors: [string, string],
): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const t = new Texture();
    return t;
  }
  const grad = ctx.createLinearGradient(0, 0, 1024, 1024);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(1, colors[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // soft frame
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 28;
  ctx.strokeRect(48, 48, 928, 928);

  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fillRect(120, 420, 784, 180);
  ctx.fillStyle = "#fff";
  ctx.font = "600 72px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 512, 510);

  const tex = new Texture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  tex.flipY = false;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  return tex;
}

function configurePhotoTexture(tex: Texture, anisotropy: number) {
  tex.colorSpace = SRGBColorSpace;
  tex.flipY = false;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 单页可见面几何：GLB page mesh 为 1.05(x) × 1.2(z)。
 * 注意 UV 是「整幅对开」布局：top 面取 u∈[0,0.5]，back 面取 u∈[0.5,1]，
 * 两者都在 u=0.5 处贴合书脊。因此贴图必须按单页比例绘制，
 * 再用 repeat.x=2 / offset.x 把对应半幅拉满该面。
 */
const PAGE_FACE_ASPECT = 1.05 / 1.2;
/**
 * 照片相对纸面的内边距——按页面「高度」取比例后同时用于横竖两轴，
 * 这样四边留白物理宽度一致。只留窄边，贴近书缘但仍露出纸边保持立体感。
 */
const PHOTO_INSET = 0.055;
/** 相机贴近系数：越小书越大（等比放大宽高） */
const BOOK_FIT_TIGHTEN = 0.8;
const PHOTO_TEX_W = 1024;
const PHOTO_TEX_H = Math.round(PHOTO_TEX_W / PAGE_FACE_ASPECT);

/** 书皮网格是 1.05(x) × 1.2(z)，封面贴图必须按这个比例画，否则插画会横向变形 */
const COVER_ASPECT = 1.05 / 1.2;
const COVER_TEX_H = 1200;
const COVER_TEX_W = Math.round(COVER_TEX_H * COVER_ASPECT);

/** 相片塑封袋在单页画布内的矩形，遮罩与彩图必须用同一份计算 */
function sleeveRect(w: number, h: number) {
  const m = h * PHOTO_INSET;
  return { x: m, y: m, w: w - m * 2, h: h - m * 2, m };
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * clearcoat 遮罩：只有塑封袋区域出薄膜反光，四周纸边保持哑光。
 * 按「整幅对开」尺寸绘制、左右各一份，这样每个面用自身 UV(0~0.5 / 0.5~1)
 * 就能直接取到对应半幅，不必像 map 那样再套 repeat/offset。
 * 遮罩是数据贴图，绝不能标 sRGB。
 */
function makeSleeveMaskTexture(): Texture {
  const halfW = 512;
  const h = Math.round(halfW / PAGE_FACE_ASPECT);
  const canvas = document.createElement("canvas");
  canvas.width = halfW * 2;
  canvas.height = h;
  const tex = new Texture(canvas);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const r = sleeveRect(halfW, h);
    ctx.fillStyle = "#fff";
    for (const offsetX of [0, halfW]) {
      roundRectPath(ctx, offsetX + r.x, r.y, r.w, r.h, r.m * 0.6);
      ctx.fill();
    }
  }
  tex.flipY = false;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 塑封膜的皱褶法线：低频正弦叠成高度场再取中心差分。
 * 频率取整数才能无缝平铺；薄膜的辨识特征是「反光带会起伏扭动」，
 * 单靠 clearcoat 的镜面点在大平面上看不出来，必须靠这层法线扰动。
 * 数据贴图，不能标 sRGB。
 */
function makeFilmNormalTexture(): Texture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const tex = new Texture(canvas);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const waves = [
      { fx: 1, fy: 2, amp: 1, phase: 0.4 },
      { fx: 3, fy: 1, amp: 0.55, phase: 1.7 },
      { fx: 2, fy: 5, amp: 0.32, phase: 2.9 },
      { fx: 6, fy: 3, amp: 0.2, phase: 0.9 },
      // 高频项是「塑料」而非「缎面」的关键：细碎折痕，人眼靠它认出是一层膜
      { fx: 9, fy: 7, amp: 0.1, phase: 2.1 },
      { fx: 13, fy: 11, amp: 0.055, phase: 0.3 },
    ];
    const heightAt = (x: number, y: number) => {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      let h = 0;
      for (const w of waves) h += w.amp * Math.sin(u * w.fx + v * w.fy + w.phase);
      return h;
    };
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const hl = heightAt((x - 1 + size) % size, y);
        const hr = heightAt((x + 1) % size, y);
        const hd = heightAt(x, (y - 1 + size) % size);
        const hu = heightAt(x, (y + 1) % size);
        const nx = (hl - hr) * 0.5;
        const ny = (hd - hu) * 0.5;
        const len = Math.hypot(nx, ny, 1);
        const i = (y * size + x) * 4;
        img.data[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
        img.data[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
        img.data[i + 2] = Math.round((1 / len) * 0.5 * 255 + 127.5);
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  tex.flipY = false;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.repeat.set(2.2, 2.2);
  tex.needsUpdate = true;
  return tex;
}

/** 内页空槽 / 纸背：只有暖白纸面，不带任何占位装饰 */
function makeBlankPageTexture(): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_TEX_W;
  canvas.height = PHOTO_TEX_H;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const paper = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    paper.addColorStop(0, "#f9f3e8");
    paper.addColorStop(0.5, "#f2ebdd");
    paper.addColorStop(1, "#e9e0cf");
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const tex = new Texture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.flipY = false;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function getImageSize(img: HTMLImageElement | HTMLCanvasElement | ImageBitmap | CanvasImageSource) {
  if ("naturalWidth" in img) {
    return {
      w: img.naturalWidth || (img as HTMLImageElement).width || 1,
      h: img.naturalHeight || (img as HTMLImageElement).height || 1,
    };
  }
  if ("width" in img && "height" in img) {
    return {
      w: Number((img as HTMLCanvasElement).width) || 1,
      h: Number((img as HTMLCanvasElement).height) || 1,
    };
  }
  return { w: 1, h: 1 };
}

/**
 * 把照片装进单页纸面上的塑封袋：四周窄留白，照片按 contain 完整显示不拉伸。
 * 画布即一个可见页面（PAGE_FACE_ASPECT），由调用方用 repeat/offset 贴到对应半幅 UV。
 * hingeAtRight: 书脊在画布右侧（左页）还是左侧（右页），决定装订暗边和袋口画在哪边。
 */
function composePhotoOnPaper(
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  anisotropy: number,
  hingeAtRight: boolean,
): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_TEX_W;
  canvas.height = PHOTO_TEX_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const fallback = new Texture(source);
    return configurePhotoTexture(fallback, anisotropy);
  }

  // 纸基：暖白但不打满，避免整页发亮
  const paper = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  paper.addColorStop(0, "#f9f3e8");
  paper.addColorStop(0.5, "#f2ebdd");
  paper.addColorStop(1, "#e9e0cf");
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 装订侧稍暗一点，强化册感。照片贴近书缘后只在窄白边可见
  const gutterW = canvas.width * 0.06;
  const gx0 = hingeAtRight ? canvas.width : 0;
  const gx1 = hingeAtRight ? canvas.width - gutterW : gutterW;
  const gutter = ctx.createLinearGradient(gx0, 0, gx1, 0);
  gutter.addColorStop(0, "rgba(40, 28, 12, 0.1)");
  gutter.addColorStop(1, "rgba(40, 28, 12, 0)");
  ctx.fillStyle = gutter;
  ctx.fillRect(
    hingeAtRight ? canvas.width - gutterW : 0,
    0,
    gutterW,
    canvas.height,
  );

  const {
    x: marginX,
    y: marginY,
    w: frameW,
    h: frameH,
    m: margin,
  } = sleeveRect(canvas.width, canvas.height);
  const radius = margin * 0.6;

  // 塑封袋落在纸面上的投影。这层是烘进 albedo 的，不受灯光/tone mapping 调节，
  // 所以场景一压暗它就会相对变重、在页缘糊成一圈黑边——只留刚够托起袋子的量。
  ctx.save();
  ctx.shadowColor = "rgba(52, 36, 16, 0.13)";
  ctx.shadowBlur = margin * 0.26;
  ctx.shadowOffsetX = margin * 0.07;
  ctx.shadowOffsetY = margin * 0.11;
  ctx.fillStyle = "#f4eee1";
  roundRectPath(ctx, marginX, marginY, frameW, frameH, radius);
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, marginX, marginY, frameW, frameH, radius);
  ctx.clip();

  // 袋内衬纸：暖白，照片按 contain 不铺满时从四周露出
  const mount = ctx.createLinearGradient(
    marginX,
    marginY,
    marginX + frameW,
    marginY + frameH,
  );
  mount.addColorStop(0, "#f6f1e6");
  mount.addColorStop(0.55, "#efe8db");
  mount.addColorStop(1, "#e7dfd0");
  ctx.fillStyle = mount;
  ctx.fillRect(marginX, marginY, frameW, frameH);

  // 照片插在袋内，四周留一圈袋边 → 才读得出「插进去」而不是直接印上去
  const pad = margin * 0.34;
  const slotX = marginX + pad;
  const slotY = marginY + pad;
  const slotW = frameW - pad * 2;
  const slotH = frameH - pad * 2;
  const { w: iw, h: ih } = getImageSize(source);
  const imgAspect = iw / ih;
  const slotAspect = slotW / slotH;
  let dw = slotW;
  let dh = slotH;
  let dx = slotX;
  let dy = slotY;
  if (imgAspect > slotAspect) {
    dh = slotW / imgAspect;
    dy = slotY + (slotH - dh) / 2;
  } else {
    dw = slotH * imgAspect;
    dx = slotX + (slotW - dw) / 2;
  }

  ctx.save();
  ctx.shadowColor = "rgba(60, 44, 22, 0.3)";
  ctx.shadowBlur = pad * 0.7;
  ctx.shadowOffsetY = pad * 0.2;
  ctx.fillStyle = "#efe9de";
  ctx.fillRect(dx, dy, dw, dh);
  ctx.restore();

  ctx.save();
  ctx.filter = "contrast(1.04) saturate(1.06)";
  ctx.drawImage(source as CanvasImageSource, dx, dy, dw, dh);
  ctx.restore();

  // 隔着薄膜看照片会有一层极淡的雾：这是塑封最好认的特征，
  // 而且它压低而不是抬高曝光，正好抵掉「细节被反光糊掉」的问题
  ctx.fillStyle = "rgba(228, 226, 216, 0.07)";
  ctx.fillRect(dx, dy, dw, dh);

  // 薄膜反光：斜向两道很淡的窄带，配合 clearcoat 法线扰动读作塑料膜而不是整页发亮
  const film = ctx.createLinearGradient(
    marginX,
    marginY + frameH,
    marginX + frameW,
    marginY,
  );
  film.addColorStop(0, "rgba(255,255,255,0)");
  film.addColorStop(0.34, "rgba(255,255,255,0)");
  film.addColorStop(0.43, "rgba(255,255,255,0.03)");
  film.addColorStop(0.5, "rgba(255,255,255,0.01)");
  film.addColorStop(0.58, "rgba(255,255,255,0.025)");
  film.addColorStop(0.67, "rgba(255,255,255,0)");
  film.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = film;
  ctx.fillRect(marginX, marginY, frameW, frameH);

  // 袋口在书缘外侧（与书脊相对的那一边）：只留一道很窄的膜边高光。
  // 原来往内还带一段棕色暗影，它和袋缘描边、投影叠在同一条窄带上，
  // 结果外侧页缘变成一条黑杠——去掉，暗部交给真实光照去做。
  const lipW = margin * 0.42;
  const lipX = hingeAtRight ? marginX : marginX + frameW - lipW;
  const lip = ctx.createLinearGradient(
    hingeAtRight ? marginX : marginX + frameW,
    0,
    hingeAtRight ? marginX + lipW : marginX + frameW - lipW,
    0,
  );
  lip.addColorStop(0, "rgba(255,255,255,0.16)");
  lip.addColorStop(0.3, "rgba(255,255,255,0.04)");
  lip.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = lip;
  ctx.fillRect(lipX, marginY, lipW, frameH);
  ctx.restore();

  // 膜边轮廓：只留外圈一道很淡的高光勾出袋缘，不再往内叠第二条暗线
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = Math.max(1.5, canvas.width * 0.002);
  roundRectPath(ctx, marginX, marginY, frameW, frameH, radius);
  ctx.stroke();

  const tex = new Texture(canvas);
  return configurePhotoTexture(tex, anisotropy);
}

/** 封面留白：统一的浅暖灰，所有相册共用，读作印刷底色而不是某本书的取色 */
const COVER_MAT_COLOR = "#e8e4dd";

/**
 * 把任意比例的封面插画放进书皮比例（COVER_ASPECT）的贴图里：
 * 整幅按 contain 完整显示，短边方向用统一浅暖灰补齐，国名标题不会被裁掉。
 * 贴图只负责印刷内容，反光/金属感一律交给材质参数和环境光。
 */
function composeCoverArt(
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  anisotropy: number,
): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = COVER_TEX_W;
  canvas.height = COVER_TEX_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return configurePhotoTexture(new Texture(source), anisotropy);

  ctx.fillStyle = COVER_MAT_COLOR;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const { w: iw, h: ih } = getImageSize(source);
  const scale = Math.min(canvas.width / iw, canvas.height / ih);
  const dw = Math.round(iw * scale);
  const dh = Math.round(ih * scale);
  const dx = Math.round((canvas.width - dw) / 2);
  const dy = Math.round((canvas.height - dh) / 2);
  ctx.drawImage(source as CanvasImageSource, dx, dy, dw, dh);

  // 印刷品的图文边界会有一道极淡的暗边，留一线避免插画直接浮在底色上
  ctx.strokeStyle = "rgba(84, 74, 60, 0.14)";
  ctx.lineWidth = 2;
  ctx.strokeRect(dx + 1, dy + 1, dw - 2, dh - 2);

  return configurePhotoTexture(new Texture(canvas), anisotropy);
}

/** 书皮几何的材质槽：0=印刷面 1=书板侧面 2=书脊 */
const COVER_SLOT_FACE = 0;
const COVER_SLOT_EDGE = 1;
const COVER_SLOT_SPINE = 2;

/**
 * Procedural texture generators for enhanced book realism
 * All textures generated at runtime to avoid extra asset downloads
 */

/** Generate a fabric/linen normal map for cover material */
function makeFabricNormalTexture(): Texture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const tex = new Texture(canvas);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // Base linen weave pattern
    ctx.fillStyle = "#8080ff"; // Neutral normal
    ctx.fillRect(0, 0, size, size);

    // Warp threads (vertical)
    for (let x = 0; x < size; x += 3) {
      const alpha = 0.02 + Math.random() * 0.015;
      ctx.fillStyle = `rgba(128, 128, 255, ${alpha})`;
      ctx.fillRect(x, 0, 1 + Math.random(), size);
    }

    // Weft threads (horizontal) - slightly different spacing
    for (let y = 0; y < size; y += 4) {
      const alpha = 0.015 + Math.random() * 0.01;
      ctx.fillStyle = `rgba(128, 128, 255, ${alpha})`;
      ctx.fillRect(0, y, size, 1);
    }

    // Add subtle cross-hatch for fabric feel
    ctx.globalCompositeOperation = "overlay";
    for (let i = 0; i < 200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const w = 2 + Math.random() * 3;
      const h = 2 + Math.random() * 3;
      const alpha = 0.01 + Math.random() * 0.02;
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.fillRect(x, y, w, h);
    }
  }
  tex.flipY = false;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.repeat.set(4, 4);
  tex.needsUpdate = true;
  return tex;
}

/** Generate leather grain normal map for premium feel */
function makeLeatherNormalTexture(): Texture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const tex = new Texture(canvas);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#8080ff";
    ctx.fillRect(0, 0, size, size);

    // Leather grain - organic cellular pattern
    for (let i = 0; i < 800; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 2 + Math.random() * 6;
      const alpha = 0.02 + Math.random() * 0.03;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.fill();
    }

    // Subtle directional streaks
    ctx.globalCompositeOperation = "overlay";
    for (let i = 0; i < 100; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const w = 20 + Math.random() * 60;
      const h = 0.5 + Math.random() * 1.5;
      const angle = (Math.random() - 0.5) * 0.3;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.01 + Math.random() * 0.015})`;
      ctx.fillRect(-w/2, -h/2, w, h);
      ctx.restore();
    }
  }
  tex.flipY = false;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

/** Generate paper fiber normal map for interior pages */
function makePaperFiberNormalTexture(): Texture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const tex = new Texture(canvas);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#8080ff";
    ctx.fillRect(0, 0, size, size);

    // Paper fibers - fine random noise with directional bias
    const imgData = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Simplex-like noise approximation for paper fibers
        const n1 = Math.sin(x * 0.1 + y * 0.03) * 0.5;
        const n2 = Math.sin(x * 0.05 - y * 0.07) * 0.3;
        const n3 = Math.sin(x * 0.3) * Math.cos(y * 0.2) * 0.2;
        const n = n1 + n2 + n3;

        // Convert to normal map (perturb Z slightly)
        const nx = (Math.sin(x * 0.15) * 0.01);
        const ny = (Math.cos(y * 0.12) * 0.01);
        const nz = 1.0;
        const len = Math.hypot(nx, ny, nz);

        const i = (y * size + x) * 4;
        imgData.data[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
        imgData.data[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
        imgData.data[i + 2] = Math.round((1 / len) * 255);
        imgData.data[i + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }
  tex.flipY = false;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.repeat.set(6, 6);
  tex.needsUpdate = true;
  return tex;
}

/** Generate spine bands/hubs texture (raised bands on book spine) */
function makeSpineBandsTexture(): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 1024;
  const tex = new Texture(canvas);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // Base spine leather/cloth
    ctx.fillStyle = "#4a3d2e";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Raised bands (typically 5-6 bands on a book)
    const bandCount = 5;
    const bandHeight = 30;
    const gap = (canvas.height - bandCount * bandHeight) / (bandCount + 1);

    for (let i = 0; i < bandCount; i++) {
      const y = gap + i * (bandHeight + gap);
      // Band highlight
      const bandGrad = ctx.createLinearGradient(0, y, 0, y + bandHeight);
      bandGrad.addColorStop(0, "#5d4e3a");
      bandGrad.addColorStop(0.3, "#7a6a4e");
      bandGrad.addColorStop(0.7, "#7a6a4e");
      bandGrad.addColorStop(1, "#5d4e3a");
      ctx.fillStyle = bandGrad;
      ctx.fillRect(20, y, canvas.width - 40, bandHeight);

      // Band shadow
      ctx.fillStyle = "rgba(20, 15, 10, 0.3)";
      ctx.fillRect(20, y + bandHeight - 2, canvas.width - 40, 2);
    }

    // Gold tooling lines on bands
    ctx.strokeStyle = "#c9a84c";
    ctx.lineWidth = 1;
    for (let i = 0; i < bandCount; i++) {
      const y = gap + i * (bandHeight + gap) + bandHeight / 2;
      ctx.beginPath();
      ctx.moveTo(30, y);
      ctx.lineTo(canvas.width - 30, y);
      ctx.stroke();
    }
  }
  tex.colorSpace = SRGBColorSpace;
  tex.flipY = false;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * GLB 里书皮是单材质单 primitive，侧面 UV 会采到贴图内部，
 * 所以插画会被抹到书板厚度上。按法线/位置把索引重排成三段并加 group，
 * 之后就能给正面、侧面、书脊各挂一份材质。
 * cover_top 没有 morph target，重排索引是安全的。
 */
function groupCoverGeometry(geo: BufferGeometry) {
  if (geo.userData.coverGrouped) return;
  const index = geo.getIndex();
  const nor = geo.getAttribute("normal");
  const pos = geo.getAttribute("position");
  if (!index || !nor || !pos) return;

  const face: number[] = [];
  const edge: number[] = [];
  const spine: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t);
    const b = index.getX(t + 1);
    const c = index.getX(t + 2);
    const ny = (nor.getY(a) + nor.getY(b) + nor.getY(c)) / 3;
    const tri = [a, b, c];
    if (Math.abs(ny) > 0.7) {
      face.push(...tri);
      continue;
    }
    const nx = (nor.getX(a) + nor.getX(b) + nor.getX(c)) / 3;
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    // 书脊在 x≈0 那一侧：法线朝外指向 -x，或整片贴着 x 原点
    if (nx < -0.5 || cx < 0.03) spine.push(...tri);
    else edge.push(...tri);
  }

  geo.setIndex([...face, ...edge, ...spine]);
  geo.clearGroups();
  geo.addGroup(0, face.length, COVER_SLOT_FACE);
  geo.addGroup(face.length, edge.length, COVER_SLOT_EDGE);
  geo.addGroup(face.length + edge.length, spine.length, COVER_SLOT_SPINE);
  geo.userData.coverGrouped = true;
}

/**
 * 棚拍环境：中性亮底的摄影棚 + 顶部主柔光箱 + 侧补光 + 地面反弹 + 边缘勾光。
 * 比 RoomEnvironment 干净——房间环境的家具色块会被封面覆膜反射出来，
 * 在大面积印刷品上读作脏；但底子必须够亮，
 * 内页是漫反射为主的纸，环境一暗就整片压成灰。
 * 增加：边缘勾光、戏剧性背光、更精细的高光控制
 */
function makeStudioEnvironment(): Scene {
  const env = new Scene();
  env.background = new Color(0xd8dadd);

  const panelGeo = new PlaneGeometry(1, 1);
  const panel = (
    color: number,
    intensity: number,
    scale: [number, number],
    position: [number, number, number],
    lookAt: [number, number, number],
  ) => {
    const mesh = new Mesh(
      panelGeo,
      new MeshBasicMaterial({ color: new Color(color).multiplyScalar(intensity) }),
    );
    mesh.scale.set(scale[0], scale[1], 1);
    mesh.position.set(...position);
    mesh.lookAt(...lookAt);
    env.add(mesh);
  };

  // 主光：正上方偏前的大柔光箱，宽幅所以高光是一条带而不是一个点
  panel(0xffffff, 6.2, [7, 3.4], [0, 5.2, 2.2], [0, 0, 0]);
  // 侧补：左侧稍冷，压住主光背面的死黑
  panel(0xdfe8f5, 1.5, [4, 4], [-5, 1.4, 1.6], [0, 0, 0]);
  // 地面反弹：中性灰，给书板下缘一点回光
  panel(0xb8b2a8, 0.9, [9, 9], [0, -3.4, 0], [0, 1, 0]);
  // 边缘勾光（后上方）：勾勒书脊和封面边缘轮廓
  panel(0xfff8f0, 2.8, [3, 2], [0, 4.5, -3.5], [0, 0, 0]);
  // 戏剧性顶光（更窄更亮）：制造封面压纹的清晰高光带
  panel(0xffffff, 4.5, [2.5, 1.2], [0, 6, 1.5], [0, 0, 0]);
  // 书脊侧向补光：强化书脊凸起带的立体感
  panel(0xe8dcc8, 1.2, [2, 5], [-3.2, 0.5, 0], [0, 0, 0]);

  return env;
}

export function createPhotoAlbum(options: PhotoAlbumOptions): BookController {
  const {
    hostEl,
    dragEl,
    onReady,
    onPageChange,
    onError,
  } = options;

  const sheetCount = Math.max(1, options.sheetCount ?? 4);
  // progress steps: cover open + each sheet flip  (+ last already included)
  // flipTimeline progress range: 0 = closed cover, 1 = fully on back
  // page index 0..sheetCount+1  (0 closed, 1 first open, ..., sheetCount+1 back cover)
  const maxPageIndex = sheetCount + 1;

  const scene = new Scene();
  const cameraWrapper = new Object3D();
  cameraWrapper.name = "cameraWrapper";
  const camera = new PerspectiveCamera(36, 1, 0.01, 15);
  camera.position.z = 2.54;
  cameraWrapper.add(camera);
  scene.add(cameraWrapper);

  const cameraLookAt = new Object3D();
  cameraLookAt.name = "cameraLookAtPosition";
  scene.add(cameraLookAt);

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
      stencil: false,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    onError?.(`WebGLRenderer init failed: ${message}`);
    throw err;
  }

  renderer.setClearColor(new Color(0x000000), 0);
  // Neutral tone mapping：高光柔和滚落而不是硬裁到纯白，中间调仍保持明亮
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.setPixelRatio(MathUtils.clamp(window.devicePixelRatio || 1, 1, 2));
  hostEl.prepend(renderer.domElement);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.position = "absolute";
  renderer.domElement.style.inset = "0";
  renderer.domElement.style.touchAction = "none";

  // 棚拍环境贴图：只有柔光箱，不像 RoomEnvironment 会把家具色块映到封面上。
  // 封面的宽幅高光带主要来自这里。
  const pmrem = new PMREMGenerator(renderer);
  const studioEnv = makeStudioEnvironment();
  const envRT = pmrem.fromScene(studioEnv, 0.06);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.95;
  pmrem.dispose();
  studioEnv.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      disposeMaterial(o.material);
    }
  });

  // 棚拍环境只提供高光形状，绝对亮度和暖调仍旧靠这组直接光，
  // 否则内页的暖奶油纸会被中性环境洗成灰。
  const ambLight = new AmbientLight(0xfff6ea, 0.6);
  scene.add(ambLight);
  const dirLight = new DirectionalLight(0xfff3e0, 1.2);
  dirLight.position.set(0.55, 4.2, 1.4);
  scene.add(dirLight);
  const fillLight = new DirectionalLight(0xe8f0ff, 0.25);
  fillLight.position.set(-2.2, 1.5, 2.4);
  scene.add(fillLight);
  // Rim light for book edges - creates beautiful edge highlight on spine and cover edges
  const rimLight = new DirectionalLight(0xfff8e8, 0.8);
  rimLight.position.set(0, 2.5, -3);
  scene.add(rimLight);
  const spotLight = new SpotLight(0xffffff, 0.1);
  spotLight.position.set(0.4, 1.6, 5.2);
  spotLight.angle = Math.PI / 4.5;
  spotLight.penumbra = 0.62;
  scene.add(spotLight);

  const bookWrapper = new Object3D();
  bookWrapper.name = "bookWrapper";
  bookWrapper.position.y = -2.88;
  bookWrapper.rotation.z = 0.38;
  cameraLookAt.position.y = -2.88;
  scene.add(bookWrapper);

  const textureLoader = new TextureLoader();
  const gltfLoader = new GLTFLoader();

  const dim = new Vector2();
  let anisotropy = 1;

  let coverWrapper: Object3D | null = null;
  let coverTop: Object3D | null = null;
  let coverBottomBack: Object3D | null = null;
  let firstPageTop: Mesh | null = null;
  let coverBack: Object3D | null = null;
  let pagesWrapper: Object3D | null = null;
  let pageTemplate: Object3D | null = null;

  const sheets: PageSheet[] = [];
  const pageFaceMaterials: MeshStandardMaterial[] = [];
  let coverMaterial: MeshStandardMaterial | null = null;
  let backCoverMaterial: MeshStandardMaterial | null = null;
  let boardEdgeMaterial: MeshStandardMaterial | null = null;
  let spineMaterial: MeshStandardMaterial | null = null;
  let sharedRoughness: Texture | null = null;
  let sharedBump: Texture | null = null;
  let sharedNormal: Texture | null = null;
  /** 塑封袋 clearcoat 遮罩，所有内页共用（整幅对开布局，无需 uv 变换） */
  const sleeveMask = makeSleeveMaskTexture();
  /** 薄膜皱褶法线，所有内页共用 */
  const filmNormal = makeFilmNormalTexture();

  // Procedural textures for enhanced book realism (generated once at startup)
  let fabricNormal: Texture;
  let leatherNormal: Texture;
  let paperFiberNormal: Texture;
  let spineBandsTexture: Texture;

  let groundPlane: Mesh | null = null;

  const cornerMarker = new Mesh(new PlaneGeometry(2.2, 1.25));
  cornerMarker.visible = false;

  const flipTimeline = gsap.timeline({ paused: true, defaults: { ease: "none" } });
  let lastPageBookMoveTween: gsap.core.Tween | null = null;

  let currPageIndex = 0;
  let entered = false;
  let entering = false;
  let destroyed = false;
  let raf = 0;
  let modelsLoaded = 0;
  let paperReady = false;
  let bookPixelWidth = 300;
  let xMoveAmount = 0;
  let ambientMoveFactor = 8;
  const ambientMove = { x: 0, y: 0 };
  const mouseEased = { x: 0, y: 0 };
  const mouseRaw = { x: 0, y: 0 };

  // 封面可换、封底固定，两者都不进用户照片队列
  let coverTexture: Texture | null = null;
  let backCoverTexture: Texture | null = null;
  /** 切换相册时连点：只让最后一次请求落地，避免慢的那次盖掉快的那次 */
  let coverRequest = 0;
  let photoRequest = 0;

  /**
   * 对开内页照片：严格按阅读顺序的可见面队列 photoFaces。
   *  0: firstPageTop          第1开·左
   *  1: sheets[0].back        第1开·右（未翻时朝上的右页）
   *  2: sheets[0].top         第2开·左（翻过第1张纸后）
   *  3: sheets[1].back        第2开·右
   *  4: sheets[1].top         第3开·左
   *  …
   *
   * 实机：若按 top→back 绑定，选 2 张会落在「1开左 + 2开左」。
   * 本模型未翻页时右页实际是 back，翻页后左页才是 top。
   */
  const interiorSlots: Texture[] = [];
  const interiorOwned: boolean[] = [];

  /** 阅读顺序的可见面；setPhotos 只按这个数组下标写图 */
  const photoFaces: Mesh[] = [];
  const photoFaceMats: MeshStandardMaterial[] = [];
  /** 每个可见面取的是整幅对开的哪半幅：0 = u∈[0,0.5]（左页），1 = u∈[0.5,1]（右页） */
  const faceUHalf: number[] = [];
  let paperBackTexture: Texture | null = null;

  /** 仅封面/封底加载失败时兜底用 */
  const PLACEHOLDER_PALETTE: [string, string][] = [
    ["#1d4ed8", "#93c5fd"],
    ["#be123c", "#fda4af"],
  ];

  function enableMorph(mat: MeshStandardMaterial) {
    const m = mat as MeshStandardMaterial & {
      morphTargets?: boolean;
      morphNormals?: boolean;
    };
    m.morphTargets = true;
    m.morphNormals = true;
    return mat;
  }

  function makePaperMaterial(map: Texture): MeshStandardMaterial {
    return enableMorph(
      new MeshPhysicalMaterial({
        map,
        // 内页近乎水平朝上，主光几乎垂直照下 → N·L 接近满值。
        // 纸基保持哑光；塑封膜反光交给 clearcoat，用遮罩限制在袋子范围内。
        // 「塑料感」靠法线的折痕结构而不是亮度：normalScale 给足，
        // 绝对亮度则由压低的 environmentIntensity / spotLight 兜住。
        color: 0xded7cb,
        metalness: 0,
        roughness: 0.78,
        envMapIntensity: 0.5,
        clearcoat: 0.5,
        clearcoatRoughness: 0.32,
        clearcoatMap: sleeveMask,
        clearcoatNormalMap: filmNormal,
        clearcoatNormalScale: new Vector2(0.42, 0.42),
        roughnessMap: sharedRoughness ?? undefined,
        normalMap: sharedNormal ?? undefined,
        normalScale: new Vector2(0.28, 0.28),
        bumpMap: sharedBump ?? undefined,
        bumpScale: 0.008,
        // 添加纸张纤维法线增强真实感
        // normalMap second layer would need custom shader, use bump for subtle fiber texture
        // Simulate subtle subsurface scattering via transmission on thin geometry
        transmission: 0.02,
        thickness: 0.001,
        attenuationDistance: 0.1,
        attenuationColor: new Color(0xfff5e0),
        side: DoubleSide,
      }),
    );
  }

  function makeCoverMaterial(map: Texture): MeshStandardMaterial {
    return new MeshPhysicalMaterial({
      map,
      // 印刷品覆膜：几乎无金属性，roughness 落在半哑光覆膜区间。
      // 环境反射压到 0.42——封面面积最大，反射一强插画就被洗白。
      metalness: 0.02,
      roughness: 0.54,
      envMapIntensity: 0.42,
      // 覆膜只需要极轻的起伏勾出压光的不匀，normal 会过头，所以只留 bump
      bumpMap: sharedBump ?? undefined,
      bumpScale: 0.004,
      // 使用皮革纹理法线贴图模拟高级相册封面材质，normalScale 增大以增强立体感
      normalMap: leatherNormal,
      normalScale: new Vector2(0.35, 0.35),
      // 轻微清漆层模拟覆膜
      clearcoat: 0.3,
      clearcoatRoughness: 0.25,
    });
  }

  /** 书板切口：裱纸的米白，低彩度、无贴图，只靠 bump 给一点纸叠的糙感 */
  function makeBoardEdgeMaterial(): MeshStandardMaterial {
    return new MeshStandardMaterial({
      color: 0xdcd6cb,
      metalness: 0,
      roughness: 0.86,
      envMapIntensity: 0.3,
      bumpMap: sharedBump ?? undefined,
      bumpScale: 0.006,
      // 纸张切边法线
      normalMap: paperFiberNormal,
      normalScale: new Vector2(0.1, 0.1),
    });
  }

  /** 书脊：同一批裱纸但常年受力更暗，压一档亮度和反射区分出来 */
  function makeSpineMaterial(): MeshStandardMaterial {
    return new MeshStandardMaterial({
      color: 0xc8c1b5,
      metalness: 0.05,
      roughness: 0.9,
      envMapIntensity: 0.24,
      bumpMap: sharedBump ?? undefined,
      bumpScale: 0.01,
      // 书脊凸起带/压线法线
      normalMap: spineBandsTexture,
      normalScale: new Vector2(0.2, 0.2),
    });
  }

  /** 只用于调试日志：把槽位号读成「几开·左/右」 */
  function slotLabel(slot: number) {
    const spread = Math.floor(slot / 2) + 1;
    const side = slot % 2 === 0 ? "左" : "右";
    return `${spread}开·${side}`;
  }

  function ensureInteriorPlaceholders() {
    const cap = interiorCapacity();
    while (interiorSlots.length < cap) {
      interiorSlots.push(makeBlankPageTexture());
      interiorOwned.push(false);
    }
    if (!paperBackTexture) {
      paperBackTexture = makeBlankPageTexture();
    }
  }

  function setMaterialMap(mat: MeshStandardMaterial, map: Texture) {
    mat.map = map;
    mat.needsUpdate = true;
  }

  /**
   * 页面 UV 只覆盖整幅对开的一半，把单页贴图拉满该半幅。
   * repeat/offset 走 texture.matrix，不需要 needsUpdate 重传贴图。
   */
  function fitMapToFaceHalf(map: Texture, half: number) {
    map.repeat.set(2, 1);
    map.offset.set(-half, 0);
  }

  /** 读取该面 UV 的 u 最小值，判断它取的是左半幅还是右半幅 */
  function detectUHalf(mesh: Mesh): number {
    const uv = mesh.geometry?.getAttribute("uv");
    if (!uv) return 0;
    let minU = Infinity;
    for (let i = 0; i < uv.count; i++) minU = Math.min(minU, uv.getX(i));
    return minU >= 0.25 ? 1 : 0;
  }

  function buildCoverMaterials() {
    if (!coverTexture) {
      coverTexture = makePlaceholderTexture("封面", PLACEHOLDER_PALETTE[0]);
    }
    if (!backCoverTexture) {
      backCoverTexture = makePlaceholderTexture("封底", PLACEHOLDER_PALETTE[1]);
    }
    if (!coverMaterial) coverMaterial = makeCoverMaterial(coverTexture);
    else setMaterialMap(coverMaterial, coverTexture);
    if (!backCoverMaterial) {
      backCoverMaterial = makeCoverMaterial(backCoverTexture);
    } else setMaterialMap(backCoverMaterial, backCoverTexture);
    if (!boardEdgeMaterial) boardEdgeMaterial = makeBoardEdgeMaterial();
    if (!spineMaterial) spineMaterial = makeSpineMaterial();
  }

  /**
   * 原站 setupPages：children[0]=back，children[1]=top。
   * 只用「当前 wrapper 的直接子 mesh」，绝不 getObjectByName 全局搜。
   */
  function resolveSheetMeshes(root: Object3D): { back: Mesh; top: Mesh } | null {
    const direct = root.children.filter((c): c is Mesh => c instanceof Mesh);
    // 优先按名；否则按原站 children 顺序 [back, top]
    let back =
      direct.find((m) => m.name === "back") ??
      (direct[0] && direct[0].name !== "top" ? direct[0] : null);
    let top =
      direct.find((m) => m.name === "top") ??
      (direct.length >= 2 ? direct[1] : null);

    if ((!back || !top) && direct.length >= 2) {
      back = direct[0];
      top = direct[1];
    }
    if (!back || !top || back === top) return null;
    return { back, top };
  }

  function applyCoverMaterials() {
    const edge = boardEdgeMaterial;
    const spine = spineMaterial;
    if (!edge || !spine) return;
    // 侧面/书脊各自一份材质，才不会跟着封面 UV 把插画糊到书板厚度上
    const assign = (mesh: Mesh, faceMat: MeshStandardMaterial) => {
      groupCoverGeometry(mesh.geometry);
      mesh.material = [faceMat, edge, spine];
    };

    if (coverMaterial) {
      if (coverTop instanceof Mesh) assign(coverTop, coverMaterial);
      else {
        coverTop?.traverse((obj) => {
          if (obj instanceof Mesh && (obj.name === "cover_top" || obj === coverTop)) {
            assign(obj, coverMaterial!);
          }
        });
      }
    }
    if (backCoverMaterial && coverBack) {
      coverBack.traverse((obj) => {
        if (obj instanceof Mesh) assign(obj, backCoverMaterial!);
      });
    }
  }

  /**
   * 重建「阅读顺序」可见面队列，每面独立材质。
   * 必须在 sheets 就绪后调用。
   */
  function rebuildPhotoFaces() {
    ensureInteriorPlaceholders();
    buildCoverMaterials();

    photoFaces.length = 0;
    photoFaceMats.length = 0;
    faceUHalf.length = 0;
    pageFaceMaterials.length = 0;

    const attach = (mesh: Mesh | null | undefined) => {
      if (!mesh) return;
      const slot = photoFaces.length;
      const map = interiorSlots[slot] ?? paperBackTexture!;
      const half = detectUHalf(mesh);
      fitMapToFaceHalf(map, half);
      const mat = makePaperMaterial(map);
      mesh.material = mat;
      photoFaces.push(mesh);
      photoFaceMats.push(mat);
      faceUHalf.push(half);
      pageFaceMaterials.push(mat);
    };

    // 第1开左
    attach(firstPageTop);

    // 之后：本开右(back) → 下一开左(top) → 本开右(back) → …
    // 末张纸贴封底，top 会被卸掉，整张不进用户照片队列
    const last = sheets.length - 1;
    for (let i = 0; i < sheets.length; i++) {
      if (i === last) continue;
      const sheet = sheets[i];
      attach(sheet.back); // 本开·右
      attach(sheet.top); // 下一开·左
    }

    // 容量以实际可贴面为准
    while (interiorSlots.length < photoFaces.length) {
      interiorSlots.push(makeBlankPageTexture());
      interiorOwned.push(false);
    }

    applyCoverMaterials();
    paintInteriorSlots();
  }

  function bindInteriorFaces() {
    rebuildPhotoFaces();
  }

  /** 按阅读顺序把 interiorSlots[i] 刷到 photoFaces[i] */
  function paintInteriorSlots() {
    ensureInteriorPlaceholders();
    const n = Math.min(photoFaces.length, photoFaceMats.length);
    for (let i = 0; i < n; i++) {
      const map = interiorSlots[i] ?? paperBackTexture!;
      fitMapToFaceHalf(map, faceUHalf[i] ?? i % 2);
      setMaterialMap(photoFaceMats[i], map);
      photoFaces[i].material = photoFaceMats[i];
    }
  }

  function buildFaceMaterials() {
    buildCoverMaterials();
    if (photoFaces.length === 0) {
      ensureInteriorPlaceholders();
      return;
    }
    paintInteriorSlots();
  }

  function applyMaterialsToMeshes() {
    if (sheets.length === 0 && !firstPageTop) return;
    if (photoFaces.length === 0) rebuildPhotoFaces();
    else paintInteriorSlots();
    applyCoverMaterials();
  }

  function interiorCapacity() {
    // 优先用实际可贴面数；建页前用 sheet 估算
    if (photoFaces.length > 0) return photoFaces.length;
    // N 张纸 → 约 2*(N-1) 个内页位 + firstPageTop ≈ 2N-1；
    // 更直观：对开数 ≈ sheetCount，每开 2 张，但末开右被封底占掉
    return Math.max(2, sheetCount * 2 - 1);
  }

  let draggable: Draggable | null = null;

  function setPageKill() {
    gsap.killTweensOf(dragEl);
    gsap.killTweensOf(flipTimeline);
    const tw = (draggable as unknown as { tween?: gsap.core.Tween })?.tween;
    tw?.kill();
  }

  function checkNotify() {
    onPageChange?.(currPageIndex, maxPageIndex);
  }

  function dragUpdate() {
    if (!draggable) return;
    const e = (draggable.x / Math.max(1, dim.x)) * -1;
    const progress = e / maxPageIndex;
    currPageIndex = gsap.utils.clamp(0, maxPageIndex, Math.round(e));
    flipTimeline.progress(progress);
    checkNotify();
  }

  function setCurrentPage(page: number) {
    let e = page;
    if (e < 0) e = 0;
    if (e > maxPageIndex) {
      e = maxPageIndex;
      setPageKill();
      gsap.to(flipTimeline, { progress: 1, duration: 0.5 });
    }
    if (e !== currPageIndex) {
      currPageIndex = e;
      setPageKill();
      gsap.to(dragEl, {
        left: e * -dim.x,
        duration: 1,
      });
      gsap.to(flipTimeline, {
        progress: currPageIndex / maxPageIndex,
        duration: 1.5,
        ease: "power3.inOut",
      });
    }
    checkNotify();
  }

  function setupDraggable() {
    gsap.set(dragEl, {
      width: `${100 * (maxPageIndex + 1)}%`,
      left: 0,
      position: "absolute",
      top: 0,
      height: "100%",
      opacity: 0,
      pointerEvents: "auto",
    });

    draggable = Draggable.create(dragEl, {
      type: "left",
      bounds: hostEl,
      inertia: true,
      onDragStart: () => {
        gsap.killTweensOf(flipTimeline);
      },
      onDrag: dragUpdate,
      onThrowUpdate: dragUpdate,
      snap: (value: number) => {
        return (
          gsap.utils.clamp(-maxPageIndex, 0, Math.round(value / dim.x)) * dim.x
        );
      },
    })[0];
    draggable.disable();
  }

  function fitCameraToBook(fitOffset = 0.82) {
    scene.add(cornerMarker);
    const boxSize = { w: 2.2, h: 1.25 };
    const fov = MathUtils.degToRad(camera.fov);
    const maxSize = Math.max(boxSize.w, boxSize.h);
    const fitHeightDistance = maxSize / (2 * Math.tan(fov / 2));
    const fitWidthDistance = fitHeightDistance / camera.aspect;
    const distance = fitOffset * Math.max(fitHeightDistance, fitWidthDistance);
    camera.position.z = distance;
    camera.userData.positionZ = distance;
    scene.remove(cornerMarker);

    const h = 2 * Math.tan(fov / 2) * camera.position.z;
    const w = h * camera.aspect;
    bookPixelWidth = (2.22 / w) * dim.x;
  }

  function resize() {
    const rect = hostEl.getBoundingClientRect();
    dim.x = Math.max(1, rect.width);
    dim.y = Math.max(1, rect.height);
    renderer.setPixelRatio(MathUtils.clamp(window.devicePixelRatio || 1, 1, 2));
    renderer.setSize(dim.x, dim.y, false);
    camera.aspect = dim.x / dim.y;
    camera.updateProjectionMatrix();

    const landscape = dim.x > dim.y && dim.y <= 540 && dim.x <= 960;
    if (landscape) {
      cameraWrapper.position.y = 0;
      cameraWrapper.position.x = 0;
    }

    let fit = camera.aspect < 1.25 ? 1 : 0.82;
    if (landscape) fit = 0.6;
    fit *= BOOK_FIT_TIGHTEN;

    const prevZ = camera.position.z;
    camera.position.y = 0;
    fitCameraToBook(fit);

    if (lastPageBookMoveTween) {
      const n = lastPageBookMoveTween.progress();
      lastPageBookMoveTween = gsap.fromTo(
        bookWrapper.position,
        { immediateRender: false, x: 0 },
        {
          paused: true,
          immediateRender: false,
          duration: 1,
          x: () => (dim.x < 600 ? (300 / dim.x) * -1.15 : -0.18),
          ease: "none",
        },
      );
      if (n > 0) lastPageBookMoveTween.progress(n);
    }

    setPageKill();
    gsap.set(dragEl, { left: currPageIndex * -dim.x });
    gsap.set(flipTimeline, { progress: currPageIndex / maxPageIndex });
    draggable?.update(true);

    if (!entered) {
      camera.position.z = prevZ;
      camera.position.y = -6;
      // landing zoom compensation (from original)
      const fov = MathUtils.degToRad(camera.fov);
      const h = 2 * Math.tan(fov / 2) * camera.position.z;
      const w = h * camera.aspect;
      const i = (2.22 / w) * dim.x * 0.5;
      if (i / dim.x > 1.27) {
        const e = gsap.utils.clamp(0, 2.35, i / dim.x);
        camera.zoom = (1 / e) * 1.2;
        camera.updateProjectionMatrix();
      }
    }
  }

  function setupFlipTimeline() {
    flipTimeline.clear();
    if (!coverTop || !firstPageTop || !pagesWrapper) return;

    // Cover open + first page morph (mirrors original)
    flipTimeline.fromTo(
      firstPageTop.morphTargetInfluences as number[],
      { 0: 0, 1: 1 },
      { duration: COVER_MORPH_HALF, 0: 1, 1: 0, ease: "none" },
      COVER_MORPH_HALF,
    );
    flipTimeline.to(
      firstPageTop.morphTargetInfluences as number[],
      { duration: COVER_MORPH_HALF, 0: 0, 1: 1, ease: "none" },
      1,
    );
    flipTimeline.to(
      coverTop.rotation,
      { duration: PAGE_FLIP_DURATION, z: Math.PI },
      0,
    );
    flipTimeline.fromTo(
      bookWrapper.position,
      { x: -0.5 },
      { duration: PAGE_FLIP_DURATION, x: 0 },
      0,
    );

    sheets.forEach((sheet, i) => {
      if (i > 0) {
        const prevTop = sheets[i - 1].top;
        if (prevTop.morphTargetInfluences) {
          flipTimeline.fromTo(
            prevTop.morphTargetInfluences as number[],
            { 0: 0, 1: 1 },
            { duration: COVER_MORPH_HALF, 0: 1, 1: 0, ease: "none" },
            i + COVER_MORPH_HALF,
          );
          flipTimeline.to(
            prevTop.morphTargetInfluences as number[],
            { duration: COVER_MORPH_HALF, 0: 0, 1: 1, ease: "none" },
            i + 1,
          );
        }
      }

      if (i === sheets.length - 1) {
        // last page: attach back cover, remove top child content flip like original
        if (coverBack) {
          sheet.root.add(coverBack);
          // remove first_page-like child from coverBack if any
          while (coverBack.children.length) {
            coverBack.remove(coverBack.children[0]);
          }
          coverBack.position.y = 0.0035;
        }
        // remove top face on last sheet (original removes children[1])
        if (sheet.top.parent) sheet.top.parent.remove(sheet.top);

        flipTimeline.to(
          sheet.root.rotation,
          { duration: PAGE_FLIP_DURATION, z: Math.PI, ease: "none" },
          i + 1,
        );

        lastPageBookMoveTween = gsap.to(bookWrapper.position, {
          paused: true,
          duration: 1,
          x: () => (dim.x < 600 ? -1 : -0.18),
          ease: "none",
        });
        const s = { progress: 0 };
        flipTimeline.fromTo(
          s,
          { progress: 0 },
          {
            duration: 1,
            progress: 1,
            ease: "none",
            onUpdate: () => {
              lastPageBookMoveTween?.progress(s.progress);
            },
          },
          i + 1,
        );
        flipTimeline.to(
          bookWrapper.rotation,
          { duration: 1, y: 0.14, ease: "none" },
          i + 1,
        );
        flipTimeline.to(
          spotLight.position,
          { duration: 1, x: 3, ease: "none" },
          i + 1,
        );
      } else {
        flipTimeline.to(
          sheet.root.rotation,
          { duration: PAGE_FLIP_DURATION, z: Math.PI, ease: "none" },
          i + 1,
        );
      }

      for (let t = i; t < sheets.length; t++) {
        flipTimeline.to(
          sheets[t].root.position,
          { duration: 1, y: "+=0.01", ease: "none" },
          i,
        );
      }
      flipTimeline.to(
        pagesWrapper!.position,
        { duration: 1, z: -0.005 - 0.005 * i, ease: "none" },
        i,
      );
      if (coverWrapper) {
        flipTimeline.to(
          coverWrapper.position,
          { duration: 1, z: 0.02 - 0.005 * i, ease: "none" },
          i,
        );
      }
    });
  }

  function setupPages() {
    if (!pageTemplate || !pagesWrapper) return;
    sheets.length = 0;

    // 清空旧页 clone（保留 template 所在的第一个 wrapper）
    const keep = pageTemplate;
    for (const child of [...pagesWrapper.children]) {
      if (child !== keep && child !== pageTemplate) {
        pagesWrapper.remove(child);
      }
    }

    let current = pageTemplate;
    for (let i = 0; i < sheetCount; i++) {
      if (i > 0) {
        // recursive clone 会共享 material —— 稍后 bindInteriorFaces 强制拆开
        current = pageTemplate.clone(true);
        // 给 clone 唯一名字，避免 getObjectByName 命中模板
        current.name = `wrapper_${i}`;
        current.traverse((obj) => {
          if (obj !== current && obj.name) {
            // 保留 back/top 名，但挂在独立 wrapper 下即可
          }
        });
        pagesWrapper.add(current);
      } else {
        current.name = "wrapper_0";
      }

      current.position.y = 0.075 - 0.005 * i;
      current.rotation.z = 0;
      current.rotation.x = 0;

      const meshes = resolveSheetMeshes(current);
      if (!meshes) {
        onError?.(`内页 sheet ${i} 缺少 back/top mesh`);
        continue;
      }

      // 强制每张纸 mesh 不与其它 sheet 共享 material 引用
      meshes.back = meshes.back;
      meshes.top = meshes.top;
      sheets.push({ root: current, back: meshes.back, top: meshes.top });

      if (meshes.top.morphTargetInfluences) {
        meshes.top.morphTargetInfluences[0] = 0;
        meshes.top.morphTargetInfluences[1] = 1;
      }
    }

    // 先建翻页时间轴（末页会卸掉 top），再按可见阅读顺序绑照片面
    setupFlipTimeline();
    rebuildPhotoFaces();

    // Create page edge meshes for gilt/paper edge effect - DISABLED (causing strange line)
    // createPageEdgeMeshes();
  }

  function modelsLoadedCheck() {
    if (modelsLoaded < 2 || !paperReady) return;
    setupPages();
    applyMaterialsToMeshes();
    resize();
    // 直接停在入场动画原本的落地姿态：合拢、斜放的相册，不做翻书/推镜过渡
    dirLight.position.z = 2.68;

    onReady?.();
    checkNotify();
  }

  /** 加载封面图；比例已经是书皮比例就直接用原图，否则补边重绘 */
  function loadCoverTexture(url: string): Promise<Texture | null> {
    return new Promise((resolve) => {
      textureLoader.load(
        url,
        (raw) => {
          const img = raw.image as
            | HTMLImageElement
            | HTMLCanvasElement
            | ImageBitmap
            | undefined;
          if (!img) {
            resolve(configurePhotoTexture(raw, anisotropy));
            return;
          }
          const { w, h } = getImageSize(img);
          if (Math.abs(w / h - COVER_ASPECT) < 0.005) {
            resolve(configurePhotoTexture(raw, anisotropy));
            return;
          }
          const composed = composeCoverArt(img, anisotropy);
          raw.dispose();
          resolve(composed);
        },
        undefined,
        () => resolve(null),
      );
    });
  }

  async function setCover(url: string) {
    const token = ++coverRequest;
    const next = await loadCoverTexture(url);
    if (!next) {
      onError?.(`封面加载失败: ${url}`);
      return;
    }
    // 连点切换时只保留最后一次请求的结果
    if (destroyed || token !== coverRequest) {
      next.dispose();
      return;
    }
    const oldMap = coverTexture;
    coverTexture = next;
    if (coverMaterial) setMaterialMap(coverMaterial, next);
    else buildCoverMaterials();
    applyCoverMaterials();
    if (oldMap && oldMap !== next) oldMap.dispose();
  }

  function loadPaperMaps() {
    const maxTex = renderer.capabilities.maxTextures;
    const useNormal = maxTex > 8;
    anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    // Generate procedural textures for enhanced realism
    fabricNormal = makeFabricNormalTexture();
    fabricNormal.anisotropy = anisotropy;

    leatherNormal = makeLeatherNormalTexture();
    leatherNormal.anisotropy = anisotropy;

    paperFiberNormal = makePaperFiberNormalTexture();
    paperFiberNormal.anisotropy = anisotropy;

    spineBandsTexture = makeSpineBandsTexture();
    spineBandsTexture.anisotropy = anisotropy;

    const loads: Promise<void>[] = [];

    loads.push(
      new Promise<void>((resolve, reject) => {
        textureLoader.load(
          `${ASSET_BASE}/textures/roughness.jpg`,
          (t) => {
            t.colorSpace = SRGBColorSpace;
            t.anisotropy = anisotropy;
            sharedRoughness = t;
            resolve();
          },
          undefined,
          reject,
        );
      }),
    );
    loads.push(
      new Promise((resolve, reject) => {
        textureLoader.load(
          `${ASSET_BASE}/textures/bump.jpg`,
          (t) => {
            t.anisotropy = anisotropy;
            sharedBump = t;
            resolve();
          },
          undefined,
          reject,
        );
      }),
    );
    if (useNormal) {
      loads.push(
        new Promise((resolve, reject) => {
          textureLoader.load(
            `${ASSET_BASE}/textures/normal.jpg`,
            (t) => {
              t.anisotropy = anisotropy;
              sharedNormal = t;
              resolve();
            },
            undefined,
            reject,
          );
        }),
      );
    }
    loads.push(
      new Promise((resolve, reject) => {
        textureLoader.load(
          `${ASSET_BASE}/textures/bg.jpg`,
          (t) => {
            t.wrapS = RepeatWrapping;
            t.wrapT = RepeatWrapping;
            t.repeat.set(30, 30);
            t.colorSpace = SRGBColorSpace;
            groundPlane = new Mesh(
              new PlaneGeometry(60, 60),
              new MeshStandardMaterial({
                color: 0xffffff,
                map: t,
                roughness: 0.7,
                metalness: 1,
                // 背景板是块朝相机的金属镜面，会把棚拍主柔光箱整片映出来。
                // 压低它对环境的采样，舞台才留得住暗调，书本才是画面里唯一的亮部。
                envMapIntensity: 0.12,
              }),
            );
            groundPlane.position.y = 16;
            scene.add(groundPlane);
            resolve();
          },
          undefined,
          reject,
        );
      }),
    );

    // 封面可换（options.coverUrl / setCover），封底固定；两者都不进用户照片队列
    loads.push(
      loadCoverTexture(
        options.coverUrl ?? `${ASSET_BASE}/images/cover.png`,
      ).then((t) => {
        if (t) coverTexture = t;
      }),
    );
    loads.push(
      new Promise((resolve) => {
        textureLoader.load(
          `${ASSET_BASE}/images/back_cover.png`,
          (t) => {
            configurePhotoTexture(t, anisotropy);
            backCoverTexture = t;
            resolve();
          },
          undefined,
          () => resolve(),
        );
      }),
    );

    Promise.all(loads)
      .then(async () => {
        ensureInteriorPlaceholders();
        if (options.photos?.length) {
          await loadPhotoUrls(options.photos);
        }
        buildFaceMaterials();
        paperReady = true;
        modelsLoadedCheck();
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : String(err);
        onError?.(`纹理加载失败: ${message}`);
        ensureInteriorPlaceholders();
        buildFaceMaterials();
        paperReady = true;
        modelsLoadedCheck();
      });
  }

  function loadModels() {
    gltfLoader.load(
      `${ASSET_BASE}/models/cover.glb`,
      (gltf) => {
        gltf.scene.rotation.x = Math.PI / 2;
        gltf.scene.name = "bookCoverWrapper";
        gltf.scene.position.z = 0.02;
        coverWrapper = gltf.scene;
        coverTop = gltf.scene.getObjectByName("cover_top") ?? null;
        coverBottomBack =
          gltf.scene.getObjectByName("cover_bottom_back") ?? null;
        firstPageTop = gltf.scene.getObjectByName(
          "first_page_top",
        ) as Mesh | null;

        if (coverBottomBack) {
          coverBottomBack.position.y = 0.038;
          coverBottomBack.scale.y = 0.8;
        }
        if (coverTop) {
          coverBack = coverTop.clone(true);
          coverBack.name = "coverBack";
        }
        if (firstPageTop && coverTop) {
          firstPageTop.position.x = coverTop.position.x;
          if (firstPageTop.morphTargetInfluences) {
            firstPageTop.morphTargetInfluences[0] = 0;
            firstPageTop.morphTargetInfluences[1] = 1;
          }
        }

        bookWrapper.add(gltf.scene);
        modelsLoaded++;
        modelsLoadedCheck();
      },
      undefined,
      (err) => {
        onError?.(`封面模型加载失败: ${String(err)}`);
      },
    );

    gltfLoader.load(
      `${ASSET_BASE}/models/page.glb`,
      (gltf) => {
        pagesWrapper = gltf.scene;
        gltf.scene.rotation.x = Math.PI / 2;
        gltf.scene.name = "pagesWrapper";
        pageTemplate = gltf.scene.getObjectByName("wrapper") ?? null;
        if (pageTemplate) pageTemplate.rotation.z = 0;
        bookWrapper.add(gltf.scene);
        modelsLoaded++;
        modelsLoadedCheck();
      },
      undefined,
      (err) => {
        onError?.(`内页模型加载失败: ${String(err)}`);
      },
    );
  }

  function openBook() {
    if (entered || entering) return;
    entering = true;

    const a = gsap.timeline({
      onComplete: () => {
        currPageIndex = 1;
        gsap.set(dragEl, { left: currPageIndex * -dim.x });
        draggable?.enable();
        if (coverBottomBack) coverBottomBack.visible = false;
        camera.zoom = 1;
        camera.updateProjectionMatrix();
        entered = true;
        checkNotify();
      },
    });

    a.to(camera, {
      zoom: 1,
      duration: 1.5,
      onUpdate: () => camera.updateProjectionMatrix(),
    }, 1.5);
    a.to(ambientMove, {}, 0);
    a.to({ factor: ambientMoveFactor }, {
      factor: 2,
      duration: 1.5,
      onUpdate: function () {
        ambientMoveFactor = (this.targets()[0] as { factor: number }).factor;
      },
    }, 0);
    if (coverTop) {
      a.to(coverTop.rotation, { duration: 0.75, z: 0 }, 0);
    }
    a.to(dirLight, { intensity: 0.9, duration: 2, ease: "sine.out" }, 1.5);
    a.to(dirLight, { intensity: 2, duration: 2, ease: "sine.out" }, 2);
    a.to(dirLight.position, { z: 0, duration: 2, ease: "sine.out" }, 0);
    a.to(camera.position, { y: 0, duration: 3, ease: "power3.inOut" }, 0);
    a.to(cameraWrapper.position, { z: 0.5, duration: 1.5, ease: "sine.in" }, 0);
    a.to(cameraWrapper.position, { z: 0, duration: 1.5, ease: "back.out" }, 1.5);
    a.to(
      flipTimeline,
      {
        progress: 1 / maxPageIndex,
        duration: 4,
        ease: "sine.inOut",
      },
      3.15,
    );
    a.to(
      camera.position,
      {
        z:
          camera.position.z +
          0.33 *
            ((camera.userData.positionZ as number) - camera.position.z),
        duration: 2,
        ease: "sine.out",
      },
      0,
    );
    a.to(
      camera.position,
      {
        z: camera.userData.positionZ as number,
        duration: 3,
        ease: "power3.inOut",
      },
      3,
    );
    a.to(cameraLookAt.position, { y: 0, duration: 2.55, ease: "power3.inOut" }, 0);
    a.to(
      bookWrapper.position,
      { y: 0, duration: 3.1, ease: "back.out(1.4)" },
      0,
    );
    a.to(bookWrapper.rotation, { z: 0, duration: 3.1, ease: "back.out" }, 0);
    a.to(
      { v: 0 },
      {
        v: 0.2,
        duration: 3,
        onUpdate: function () {
          xMoveAmount = (this.targets()[0] as { v: number }).v;
        },
      },
      0,
    );
    if (groundPlane?.material instanceof MeshStandardMaterial) {
      a.to(
        groundPlane.material,
        { roughness: 0.34, metalness: 0.7, duration: 2, ease: "sine.out" },
        0,
      );
    }
  }

  /**
   * 用户照片只写入内页槽，绝不碰封面/封底。
   * - 多选：从 startSlot 起连续写入（默认接在已有照片后 / 或从 0 覆盖）
   * - 单张多次加载：每次占下一个空位（先左后右），不会反复盖第一开左侧
   */
  async function loadPhotoUrls(
    urls: string[],
    mode: "append" | "replace" = "append",
  ) {
    const token = ++photoRequest;
    ensureInteriorPlaceholders();
    const cap = interiorCapacity();

    let start = 0;
    if (mode === "append") {
      start = interiorOwned.findIndex((owned) => !owned);
      if (start < 0) start = cap; // 已满
    } else {
      // replace：清空全部用户图，恢复空白内页
      for (let i = 0; i < cap; i++) {
        if (interiorOwned[i]) {
          interiorSlots[i]?.dispose();
          interiorOwned[i] = false;
          interiorSlots[i] = makeBlankPageTexture();
        }
      }
      start = 0;
    }

    const room = Math.max(0, cap - start);
    const limited = urls.slice(0, room);

    // 按选择顺序串行写入槽位，避免并发完成顺序干扰排查，并保证左→右依次落图
    for (let offset = 0; offset < limited.length; offset++) {
      // 切相册时上一本的图可能还在排队，过期就停下，否则两本的照片会混在一起
      if (destroyed || token !== photoRequest) break;
      const index = start + offset;
      const url = limited[offset];
      await new Promise<void>((resolve) => {
        textureLoader.load(
          url,
          (raw) => {
            const img = raw.image as
              | HTMLImageElement
              | HTMLCanvasElement
              | ImageBitmap
              | undefined;
            // 左页(半幅0)书脊在画布右侧，右页(半幅1)在左侧
            const half = faceUHalf[index] ?? index % 2;
            const composed = img
              ? composePhotoOnPaper(img, anisotropy, half === 0)
              : configurePhotoTexture(raw, anisotropy);
            if (composed !== raw) raw.dispose();

            const old = interiorSlots[index];
            const owned = interiorOwned[index];
            interiorSlots[index] = composed;
            interiorOwned[index] = true;
            if (owned && old && old !== composed) old.dispose();
            resolve();
          },
          undefined,
          () => resolve(),
        );
      });
    }
    return { start, written: limited.length, capacity: cap };
  }

  async function setPhotos(
    urls: string[],
    mode: "append" | "replace" = "append",
  ) {
    const result = await loadPhotoUrls(urls, mode);
    if (photoFaces.length === 0) {
      if (sheets.length > 0 || firstPageTop) rebuildPhotoFaces();
      else ensureInteriorPlaceholders();
    } else {
      paintInteriorSlots();
    }

    if (photoFaces.length >= 2) {
      const a = photoFaces[0].material;
      const b = photoFaces[1].material;
      if (a && b && a === b) {
        console.error("[PhotoAlbum] BUG: face0/face1 共享 material，强制 rebind");
        rebuildPhotoFaces();
      }
    }

    if (typeof window !== "undefined") {
      const debug = {
        result,
        faces: photoFaces.map((mesh, slot) => ({
          slot,
          label: slotLabel(slot),
          mesh: mesh.name,
          parent: mesh.parent?.name,
          meshUuid: mesh.uuid.slice(0, 8),
          matUuid: (mesh.material as MeshStandardMaterial).uuid.slice(0, 8),
          owned: !!interiorOwned[slot],
        })),
      };
      console.info("[PhotoAlbum] setPhotos", debug);
      (window as unknown as { __photoAlbumDebug?: unknown }).__photoAlbumDebug = debug;
    }

    return result;
  }

  function clearPhotos() {
    const cap = Math.max(interiorCapacity(), interiorSlots.length);
    ensureInteriorPlaceholders();
    for (let i = 0; i < cap; i++) {
      if (interiorOwned[i]) {
        interiorSlots[i]?.dispose();
      }
      interiorOwned[i] = false;
      interiorSlots[i] = makeBlankPageTexture();
    }
    if (photoFaces.length > 0) paintInteriorSlots();
  }

  function onPointerMove(ev: PointerEvent) {
    const rect = hostEl.getBoundingClientRect();
    const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
    mouseRaw.x = nx;
    mouseRaw.y = ny;
  }

  function render() {
    if (destroyed) return;
    raf = requestAnimationFrame(render);

    mouseEased.x += (mouseRaw.x - mouseEased.x) * 0.08;
    mouseEased.y += (mouseRaw.y - mouseEased.y) * 0.08;

    if (!entered) {
      // subtle idle on landing
    } else {
      cameraWrapper.position.y =
        -0.2 * mouseEased.y + ambientMove.y * ambientMoveFactor;
      cameraWrapper.position.x =
        mouseEased.x * -xMoveAmount + ambientMove.x * ambientMoveFactor;
    }
    dirLight.position.x =
      -0.2 * mouseEased.x + ambientMove.x * ambientMoveFactor;

    camera.lookAt(cameraLookAt.position);
    renderer.render(scene, camera);
  }

  // ambient drift (original ~30-60s yoyo)
  gsap.fromTo(
    ambientMove,
    { y: -0.03 },
    { y: 0.03, ease: "sine.inOut", duration: 60, repeat: -1, yoyo: true },
  );
  gsap.fromTo(
    ambientMove,
    { x: 0.04 },
    { x: -0.04, ease: "sine.inOut", duration: 30, repeat: -1, yoyo: true },
  );

  setupDraggable();
  loadPaperMaps();
  loadModels();
  window.addEventListener("resize", resize);
  hostEl.addEventListener("pointermove", onPointerMove);
  render();

  // initial size
  resize();

  function destroy() {
    destroyed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", resize);
    hostEl.removeEventListener("pointermove", onPointerMove);
    setPageKill();
    flipTimeline.kill();
    draggable?.kill();
    gsap.killTweensOf(ambientMove);
    gsap.killTweensOf(bookWrapper.position);
    gsap.killTweensOf(bookWrapper.rotation);
    gsap.killTweensOf(camera.position);
    gsap.killTweensOf(cameraWrapper.position);

    for (const m of pageFaceMaterials) disposeMaterial(m);
    disposeMaterial(coverMaterial ?? undefined);
    disposeMaterial(backCoverMaterial ?? undefined);
    disposeMaterial(boardEdgeMaterial ?? undefined);
    disposeMaterial(spineMaterial ?? undefined);
    sharedRoughness?.dispose();
    sharedBump?.dispose();
    sharedNormal?.dispose();
    sleeveMask.dispose();
    filmNormal.dispose();
    coverTexture?.dispose();
    backCoverTexture?.dispose();
    paperBackTexture?.dispose();
    for (let i = 0; i < interiorSlots.length; i++) {
      interiorSlots[i]?.dispose();
    }
    scene.environment = null;
    envRT.dispose();

    renderer.dispose();
    if (renderer.domElement.parentElement === hostEl) {
      hostEl.removeChild(renderer.domElement);
    }
  }

  return {
    destroy,
    next: () => setCurrentPage(currPageIndex + 1),
    prev: () => setCurrentPage(currPageIndex - 1),
    goTo: setCurrentPage,
    getPageIndex: () => currPageIndex,
    getPageCount: () => maxPageIndex,
    setPhotos,
    clearPhotos,
    setCover,
    openBook,
  };
}
