import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import {
  BackSide,
  Color,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Group,
  LinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  NoToneMapping,
  Object3D,
  PerspectiveCamera,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

gsap.registerPlugin(ScrollTrigger);

const ASSET_BASE = "/trevor-head";
const HEAD_SCALE = 1.475;
const BEND_STRENGTH = 4.71;
const MOBILE_BREAKPOINT = 768;
const BG = 0x1d2440;
/** 原站 sessionStorage key：有值则跳过首访纸卷展开，走 scale 放大 reveal */
const PRELOADER_PLAYED_KEY = "trevor.preloader.played";

/** 原站 fragment 内联 #include <spriteTile> */
const SPRITE_TILE_GLSL = /* glsl */ `
vec2 spriteTile(vec2 uv, vec2 mouse, vec2 resolution, float zoom) {
  uv.x = (uv.x - 0.5) / zoom + 0.5;
  uv.y = (uv.y - 0.5) / zoom + 0.5;
  vec2 cell = floor(clamp(mouse, -0.99, 0.99) * (resolution / 2.0) + resolution / 2.0);
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  return (uv + cell) / resolution * inside;
}
`;

/** 原站 setHeadMaterial vertexShader 原文 */
const HEAD_VERT = /* glsl */ `
uniform float uAspect;
uniform vec3 uBendOrigin;
uniform vec3 uBendAxis;
uniform vec3 uBendNormal;
uniform float uBendStrength;

varying float vBend;
varying vec2 vUv;
varying vec2 vNDC;

void main() {
  vec3 pos = position;

  vec3 axis = normalize(uBendAxis);
  vec3 nrm  = normalize(uBendNormal);
  float dSigned = dot(pos - uBendOrigin, axis);

  float bendAmount = 0.0;

  if (dSigned > 0.0) {
    const float BEND_ANGLE_MAX = 3.141592;
    float k       = uBendStrength;
    float radius  = 1.0 / k;
    vec3  perp    = pos - uBendOrigin - axis * dSigned;
    float theta   = dSigned * k;
    float thetaC  = min(theta, BEND_ANGLE_MAX);
    float excess  = max(0.0, dSigned - BEND_ANGLE_MAX / k);

    pos = uBendOrigin + perp + axis * sin(thetaC) * radius + nrm * (1.0 - cos(thetaC)) * radius - axis * excess;

    bendAmount = thetaC / BEND_ANGLE_MAX;
  }

  #if IS_TOP
    pos.y -= 0.015;
  #endif

  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);

  vBend = bendAmount;
  vUv = uv;
  vNDC = (gl_Position.xy / gl_Position.w) * 0.5 + 0.5;
}
`;

/** 原站 setHeadMaterial fragmentShader 原文（spriteTile 已内联） */
const HEAD_FRAG = /* glsl */ `
varying float vBend;
varying vec2 vUv;
varying vec2 vNDC;

uniform sampler2D tMap;
uniform sampler2D tPaper;
uniform sampler2D tEyes;
uniform sampler2D tMiddleGaze;
uniform sampler2D tSurprisedFace;

uniform float BACKSIDE_COLOR_POWER;
uniform vec3 BACKSIDE_COLOR_DARK;
uniform vec3 BACKSIDE_COLOR_LIGHT;

uniform float uSuprisedVisibility;
uniform vec2 uMouse;

${SPRITE_TILE_GLSL}

void main() {
  #if HAS_MAP
    vec4 color = texture2D( tMap, vUv );
  #else
    vec4 color = vec4(vUv, 0.0, 1.0);
  #endif

  #if IS_BOTTOM
    vec4 eyesTexture = texture2D(tEyes, spriteTile(vUv, uMouse, vec2(3.0, 3.0), 0.5));
    vec4 middleGazeTexture = texture2D(tMiddleGaze, spriteTile(vUv, uMouse, vec2(1.0, 1.0), 0.5));
    vec4 surprisedFaceTexture = texture2D(tSurprisedFace, vUv);

    vec4 eyes = mix(eyesTexture, middleGazeTexture, step(length(uMouse), 0.15));

    color.rgb = mix(color.rgb, eyes.rgb, eyes.a);
    color.rgb = mix(color.rgb, surprisedFaceTexture.rgb, uSuprisedVisibility);
  #endif

  vec4 finalColor = color;

  #if IS_BACKGROUND
    finalColor.rgb *= smoothstep(0.5, 0.3, vUv.y);
  #endif

  #if IS_BACKSIDE
    finalColor.rgb = vec3(mix(BACKSIDE_COLOR_LIGHT, BACKSIDE_COLOR_DARK, pow(1.0 - vBend, BACKSIDE_COLOR_POWER)));
  #endif

  gl_FragColor = finalColor;
}
`;

const OBJECT_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalCustom;
varying vec3 vViewPosition;
varying vec3 vWorldPosition;

void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewPosition = -mvPosition.xyz;
  vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormalCustom = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const OBJECT_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalCustom;
varying vec3 vViewPosition;
varying vec3 vWorldPosition;

uniform sampler2D tMatcap;
uniform sampler2D tMap;
uniform sampler2D tSpecular;
uniform vec3 uBaseColor;
uniform float uFresnelIntensity;
uniform float uSpecularStrength;
uniform float FRESNEL_POWER;
uniform vec3 FRESNEL_COLOR;
uniform float SPECULAR_POWER;
uniform float SPECULAR_ROTATION;
uniform vec3 SPECULAR_COLOR;
uniform float HEAD_SHADOW_OPACITY;
uniform float HEAD_SHADOW_SCALE;
uniform float HEAD_SHADOW_OFFSET;
uniform vec3 HEAD_SHADOW_COLOR;
uniform float HAS_MAP;
uniform float HAS_MATCAP;
uniform float HAS_HEAD_SHADOW;

float blendOverlay(float base, float blend) {
  return base < 0.5 ? (2.0 * base * blend) : (1.0 - 2.0 * (1.0 - base) * (1.0 - blend));
}
vec3 blendOverlay(vec3 base, vec3 blend) {
  return vec3(
    blendOverlay(base.r, blend.r),
    blendOverlay(base.g, blend.g),
    blendOverlay(base.b, blend.b)
  );
}
vec2 rotate2d(vec2 uv, float angle, vec2 center) {
  uv -= center;
  float s = sin(angle);
  float c = cos(angle);
  uv = mat2(c, -s, s, c) * uv;
  uv += center;
  return uv;
}

void main() {
  vec3 viewDir = normalize(vViewPosition);
  vec3 x = normalize(vec3(viewDir.z, 0.0, -viewDir.x));
  vec3 y = cross(viewDir, x);
  vec2 uv = vec2(dot(x, vNormalCustom), dot(y, vNormalCustom)) * 0.495 + 0.5;

  vec3 matcapColor = HAS_MATCAP > 0.5 ? texture2D(tMatcap, uv).rgb : vec3(0.5);
  vec4 mapSample = texture2D(tMap, vUv);
  vec3 color = HAS_MAP > 0.5 ? mapSample.rgb : uBaseColor;
  float alpha = HAS_MAP > 0.5 ? mapSample.a : 1.0;

  vec3 finalColor = HAS_MAP > 0.5 ? color : blendOverlay(matcapColor, color);

  float fresnel = pow(1.0 - max(dot(vNormalCustom, vec3(0.0, 0.0, 1.0)), 0.0), FRESNEL_POWER);
  finalColor = mix(finalColor, FRESNEL_COLOR, fresnel * uFresnelIntensity);

  float specularMatcap = texture2D(tSpecular, rotate2d(uv, SPECULAR_ROTATION, vec2(0.5))).r;
  finalColor = mix(finalColor, SPECULAR_COLOR, pow(specularMatcap, SPECULAR_POWER) * uSpecularStrength);

  if (HAS_HEAD_SHADOW > 0.5) {
    float shadowHead = smoothstep(HEAD_SHADOW_SCALE + HEAD_SHADOW_OFFSET, HEAD_SHADOW_OFFSET, vWorldPosition.y);
    finalColor = mix(finalColor, HEAD_SHADOW_COLOR, shadowHead * HEAD_SHADOW_OPACITY);
  }

  gl_FragColor = vec4(finalColor, alpha);
}
`;

type HeadPart = {
  frontFace: Mesh;
  backFace: Mesh;
};

type PropItem = {
  root: Group;
  transform: Group;
  reveal: Group;
  wave: Group;
  name: string;
};

export type TrevorHeadOptions = {
  hostEl: HTMLElement;
  canvasEl: HTMLCanvasElement;
  onReady?: () => void;
  onError?: (message: string) => void;
};

export type TrevorHeadController = {
  destroy: () => void;
};

function responsiveFov(baseDeg: number, designAspect: number, aspect: number) {
  const base = (baseDeg * Math.PI) / 180;
  let k = Math.tan(base / 2);
  if (aspect < designAspect) k = (k * designAspect) / aspect;
  return (2 * Math.atan(k) * 180) / Math.PI;
}

function collectNamePath(obj: Object3D) {
  const parts: string[] = [];
  let cur: Object3D | null = obj;
  while (cur) {
    if (cur.name) parts.push(cur.name);
    cur = cur.parent;
  }
  return parts.join("|");
}

function partFlags(obj: Object3D) {
  // 原站只看 mesh.name includes，但 glTF 有时把名字挂在父节点上
  const id = collectNamePath(obj).toUpperCase();
  // 先匹配更具体的 BOTTOM/TOP，再 BACK，避免误伤
  const isBottom = id.includes("BOTTOM");
  const isTop = !isBottom && id.includes("TOP");
  const isBack = !isBottom && !isTop && id.includes("BACK");
  return { isBack, isTop, isBottom, path: id };
}

function matcapKeyFromUserData(value: unknown): "A" | "B" | "C" | null {
  if (typeof value !== "string") return null;
  if (value === "r1m0") return "A";
  if (value === "r0,5m0") return "B";
  if (value === "r0,7m1") return "C";
  return null;
}

function parseHexColor(raw: unknown, fallback = "#ffffff") {
  if (typeof raw !== "string" || !raw) return new Color(fallback);
  const hex = raw.startsWith("#") ? raw : `#${raw}`;
  try {
    return new Color(hex);
  } catch {
    return new Color(fallback);
  }
}

/** 原站: K.colorSpace = oQ ("srgb-linear") */
function applyOriginalTextureColorSpace(tex: Texture) {
  tex.colorSpace = LinearSRGBColorSpace;
  return tex;
}

export function createTrevorHead(options: TrevorHeadOptions): TrevorHeadController {
  const { hostEl, canvasEl, onReady, onError } = options;

  const scene = new Scene();
  // 原站 scene 无 background，最终叠在页面深蓝上；我们直接清屏成同色
  scene.background = new Color(BG);

  const camera = new PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0, 10);

  const shadowLight = new DirectionalLight(0xffffff, 1);
  shadowLight.position.set(1.6, 0.3, 0.5);
  scene.add(shadowLight);

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    onError?.(`WebGLRenderer init failed: ${message}`);
    throw err;
  }

  // 原站 WebGLRenderer.toneMapping 默认 lI = 0 (NoToneMapping)
  renderer.toneMapping = NoToneMapping;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(BG, 1);
  canvasEl.style.display = "block";
  canvasEl.style.width = "100%";
  canvasEl.style.height = "100%";

  const heads = new Group();
  heads.position.set(0, 0, 0);
  scene.add(heads);

  const models = new Group();
  scene.add(models);

  // 原站 setGlobalUniforms
  const uMouse = { value: new Vector2(0.2, 0.2) };
  const globalHeadUniforms = {
    uAspect: { value: 1 },
    uMouse,
    // 0 / 16316664 (=#F8F8F8)，与原站 BACKSIDE 一致
    BACKSIDE_COLOR_DARK: { value: new Color(0x000000) },
    BACKSIDE_COLOR_LIGHT: { value: new Color(0xf8f8f8) },
    BACKSIDE_COLOR_POWER: { value: 1.5 },
  };

  let headBack: HeadPart | null = null;
  let headTop: HeadPart | null = null;
  let headBottom: HeadPart | null = null;
  /** 开场结束后 heads.y 的基准（原站约 -1），滚动再在此基础上抬升 */
  let introHeadsY = -1;

  const headFaceMaterials: ShaderMaterial[] = [];
  const waveTargets: Group[] = [];
  const revealTargets: Group[] = [];
  const disposableMaterials: ShaderMaterial[] = [];
  const disposableTextures: Texture[] = [];

  let raf = 0;
  let destroyed = false;
  let mouseResetTimer = 0;
  let lastPointer = new Vector2(0, 0);
  let mexicanWaveTimeline: gsap.core.Timeline | null = null;
  let loadingTimeline: gsap.core.Timeline | null = null;
  let peelEnabled = false;
  let peelMats: ShaderMaterial[] = [];
  let peelSurprised: { value: number } | null = null;
  let eyesEnabled = false;
  /** 原站 this.cameraOffset = new Vector2(0, 0)，单位像素 */
  const cameraOffset = { x: 0, y: 0 };
  let lenis: Lenis | null = null;
  let peelTimeline: gsap.core.Timeline | null = null;
  let cameraOffsetTween: gsap.core.Tween | null = null;
  let lenisTickerAttached = false;

  const ktx2 = new KTX2Loader()
    .setTranscoderPath(`${ASSET_BASE}/basis/`)
    .detectSupport(renderer);

  const gltf = new GLTFLoader();
  gltf.setKTX2Loader(ktx2);
  gltf.setMeshoptDecoder(MeshoptDecoder);

  function isMobile() {
    return hostEl.getBoundingClientRect().width < MOBILE_BREAKPOINT;
  }

  function sizeHost() {
    // sticky stage 的可见区域 = 滚动视口高度，不是 track 全高
    const stageEl =
      (hostEl.querySelector("[data-trevor-stage]") as HTMLElement | null) ??
      hostEl;
    const rect = stageEl.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(
      1,
      Math.floor(rect.height || window.innerHeight),
    );
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const aspect = width / height;
    camera.aspect = aspect;
    // 原站: setResponsiveFov(32, 1.6, 1, aspect)
    camera.fov = responsiveFov(32, 1.6, aspect);
    globalHeadUniforms.uAspect.value = aspect;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    // 保留滚动 cameraOffset；resize 后按当前 y 重设 viewOffset
    if (peelEnabled) {
      camera.setViewOffset(width, height, cameraOffset.x, cameraOffset.y, width, height);
    } else if (camera.view !== null) {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  }

  function readMeshMap(mesh: Mesh): Texture | null {
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        const map = (m as { map?: Texture | null }).map;
        if (map) return map;
      }
      return null;
    }
    return (mat as { map?: Texture | null } | undefined)?.map ?? null;
  }

  function setHeadMaterial(
    mesh: Mesh,
    flags: {
      isBack?: boolean;
      isTop?: boolean;
      isBottom?: boolean;
      isBackSide?: boolean;
    },
    textures: {
      paper: Texture | null;
      eyes: Texture;
      middleGaze: Texture;
      surprised: Texture;
    },
    map: Texture | null,
  ) {
    // 原站: if (A.material?.map) B = A.material.map, B.colorSpace = oQ
    if (map) applyOriginalTextureColorSpace(map);

    const material = new ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: flags.isBackSide ? BackSide : FrontSide,
      toneMapped: false,
      defines: {
        HAS_MAP: map ? 1 : 0,
        IS_BACKGROUND: flags.isBack ? 1 : 0,
        IS_TOP: flags.isTop ? 1 : 0,
        IS_BACKSIDE: flags.isBackSide ? 1 : 0,
        IS_BOTTOM: flags.isBottom ? 1 : 0,
      },
      uniforms: {
        tMap: { value: map },
        tPaper: { value: textures.paper },
        tEyes: { value: textures.eyes },
        tMiddleGaze: { value: textures.middleGaze },
        tSurprisedFace: { value: textures.surprised },
        uSuprisedVisibility: { value: 0 },
        // 原站初始 uBendOrigin (0,0,0)，fromTo 再从 -5→2
        uBendOrigin: { value: new Vector3(0, 0, 0) },
        uBendAxis: { value: new Vector3(1, -1, 0) },
        uBendNormal: { value: new Vector3(0, 0, 1) },
        uBendStrength: { value: BEND_STRENGTH },
        ...globalHeadUniforms,
      },
      vertexShader: HEAD_VERT,
      fragmentShader: HEAD_FRAG,
    });

    mesh.material = material;
    headFaceMaterials.push(material);
    disposableMaterials.push(material);
    return material;
  }

  function setHead(
    headScene: Object3D,
    textures: {
      paper: Texture | null;
      eyes: Texture;
      middleGaze: Texture;
      surprised: Texture;
    },
  ) {
    // 原站 setHead 原文：
    // traverse isMesh → Q=clone → scale*=1.475 → E=Q.clone → setHeadMaterial → heads.add
    // glTF 节点名在 Object3D 父级（BACK/BOTTOM/TOP），mesh 本身可能叫 Plane.*
    const meshNodes: Mesh[] = [];
    headScene.traverse((node) => {
      if (node instanceof Mesh) meshNodes.push(node);
    });

    meshNodes.forEach((node) => {
      const flags = partFlags(node);
      const isBack = flags.isBack;
      const isTop = flags.isTop;
      const isBottom = flags.isBottom;
      const map = readMeshMap(node);

      const Q = node.clone() as Mesh;
      Q.name = isBack
        ? "BACK"
        : isTop
          ? "TOP"
          : isBottom
            ? "BOTTOM"
            : Q.name || "HEAD";
      // clone 保留 glTF 本地 transform（scale≈2.546），再 *1.475
      Q.scale.multiplyScalar(HEAD_SCALE);

      const E = Q.clone() as Mesh;
      E.name = `${Q.name}_BACKSIDE`;

      setHeadMaterial(Q, { isBack, isTop, isBottom }, textures, map);
      // 原站 backside 不传 isBottom
      setHeadMaterial(E, { isBack, isTop, isBackSide: true }, textures, map);

      if (isBack) {
        Q.renderOrder = -2;
        E.renderOrder = -1;
        Q.scale.multiplyScalar(0.99);
        E.scale.multiplyScalar(0.99);
        headBack = { frontFace: Q, backFace: E };
      } else {
        Q.renderOrder = 1;
        E.renderOrder = 2;
        if (isTop) headTop = { frontFace: Q, backFace: E };
        if (isBottom) headBottom = { frontFace: Q, backFace: E };
      }

      heads.add(Q);
      heads.add(E);

      });

    if (!headTop || !headBottom || !headBack) {
      onError?.(
        `head parts incomplete (top=${Boolean(headTop)}, bottom=${Boolean(headBottom)}, back=${Boolean(headBack)})`,
      );
    }
  }

  function makeObjectMaterial(
    mesh: Mesh,
    matcaps: Record<"A" | "B" | "C", Texture | null>,
    specular: Texture | null,
    bookMap: Texture | null,
  ) {
    const key = matcapKeyFromUserData(mesh.userData?.material);
    const matcap = key ? matcaps[key] : matcaps.A;
    const baseColor = parseHexColor(mesh.userData?.color, "#ffffff");
    let map: Texture | null =
      mesh.name.toLowerCase().includes("book") && bookMap
        ? bookMap
        : ((mesh.material as { map?: Texture | null } | undefined)?.map ?? null);

    if (map) applyOriginalTextureColorSpace(map);
    if (matcap) applyOriginalTextureColorSpace(matcap);
    if (specular) applyOriginalTextureColorSpace(specular);

    const fresnelIntensity =
      mesh.userData?.fresnel_intensity !== undefined
        ? parseFloat(String(mesh.userData.fresnel_intensity))
        : 1;
    const specularStrength =
      mesh.userData?.specular_strength !== undefined
        ? parseFloat(String(mesh.userData.specular_strength))
        : 0.42;

    const material = new ShaderMaterial({
      transparent: true,
      side: DoubleSide,
      toneMapped: false,
      depthTest: true,
      depthWrite: true,
      uniforms: {
        tMatcap: { value: matcap },
        tMap: { value: map },
        tSpecular: { value: specular },
        uBaseColor: { value: baseColor },
        uFresnelIntensity: { value: fresnelIntensity },
        uSpecularStrength: { value: specularStrength },
        FRESNEL_POWER: { value: 2.28 },
        FRESNEL_COLOR: { value: new Color(0x8a8b42) },
        SPECULAR_POWER: { value: 5 },
        SPECULAR_ROTATION: { value: 1.98 },
        SPECULAR_COLOR: { value: new Color(0xffffff) },
        HEAD_SHADOW_OPACITY: { value: 0.67 },
        HEAD_SHADOW_SCALE: { value: 0.35 },
        HEAD_SHADOW_OFFSET: { value: -0.39 },
        HEAD_SHADOW_COLOR: { value: new Color(0x000000) },
        HAS_MAP: { value: map ? 1 : 0 },
        HAS_MATCAP: { value: matcap ? 1 : 0 },
        HAS_HEAD_SHADOW: { value: 1 },
      },
      vertexShader: OBJECT_VERT,
      fragmentShader: OBJECT_FRAG,
    });
    disposableMaterials.push(material);
    return material;
  }

  function createPropScaffold(name: string): PropItem {
    // 原站 nested: reveal → mexicanWave → transformation → interactivity
    const root = new Group();
    const reveal = new Group();
    const wave = new Group();
    const transform = new Group();
    const interact = new Group();
    root.add(reveal);
    reveal.add(wave);
    wave.add(transform);
    transform.add(interact);
    models.add(root);
    root.visible = false;
    revealTargets.push(reveal);
    return { root, transform, reveal, wave, name };
  }

  function placeModel(
    item: PropItem,
    model: Object3D,
    pose: {
      position: [number, number, number];
      rotation?: [number, number, number];
      scale?: number;
      wave?: boolean;
    },
    matcaps: Record<"A" | "B" | "C", Texture | null>,
    specular: Texture | null,
    bookMap: Texture | null,
  ) {
    item.transform.position.set(...pose.position);
    if (pose.rotation) item.transform.rotation.set(...pose.rotation);
    const s = pose.scale ?? 1;
    item.transform.scale.setScalar(s);

    model.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      if (obj.name.toLowerCase().includes("page")) {
        const mat = makeObjectMaterial(obj, matcaps, specular, null);
        mat.uniforms.uBaseColor.value = new Color("#ffffff");
        mat.uniforms.uFresnelIntensity.value = 0;
        mat.uniforms.HAS_MAP.value = 0;
        mat.uniforms.tMap.value = null;
        obj.material = mat;
      } else {
        obj.material = makeObjectMaterial(obj, matcaps, specular, bookMap);
      }
    });

    const interact = item.transform.children[0] as Group;
    interact.add(model);
    if (pose.wave) waveTargets.push(item.wave);
  }

  function setEyesMovement(enabled: boolean) {
    eyesEnabled = enabled;
  }

  function onPointerMove(event: PointerEvent) {
    if (!eyesEnabled || destroyed) return;
    const rect = hostEl.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    const pace = Math.hypot(nx - lastPointer.x, ny - lastPointer.y);
    lastPointer.set(nx, ny);

    if (mouseResetTimer) window.clearTimeout(mouseResetTimer);
    // 原站: pace.default > 0.01 才更新；uMouse = (nx*1.5, ny*-1.5)
    if (pace > 0.01) {
      uMouse.value.x = nx * 1.5;
      uMouse.value.y = ny * -1.5;
    }
    mouseResetTimer = window.setTimeout(() => {
      uMouse.value.set(0.2, 0.2);
    }, 1000);
  }

  function setAutomaticMexicanWave() {
    if (isMobile() || waveTargets.length === 0) return;
    mexicanWaveTimeline?.kill();
    mexicanWaveTimeline = gsap.timeline({ repeat: -1, repeatDelay: 0.5 });
    waveTargets.forEach((target, index) => {
      mexicanWaveTimeline!.fromTo(
        target.position,
        { y: 0 },
        {
          y: 0.25,
          ease: "power1.inOut",
          duration: 0.7,
          delay: index * 0.15,
          repeat: 1,
          yoyo: true,
        },
        0,
      );
    });
  }

  /**
   * 严格对齐原站节奏：
   * 1) Lenis / Locomotive v5
   *    new vq({ lenisOptions: { lerp: 0.1, smoothWheel: true, syncTouch: true } })
   * 2) setPeelOnScroll
   *    start top top → end bottom top, scrub
   *    uBendOrigin.x -3 → 3；uSuprisedVisibility steps(1) @ 0.075
   * 3) cameraOffset
   *    start top top → end top+=(fullHeight-viewH) top
   *    cameraOffset.y: 0 → (fullHeight - viewH)  像素
   *    camera.setViewOffset(w, h, 0, cameraOffset.y, w, h)  → 内容上移
   * heads / models 世界坐标在滚动期保持不动（y = introHeadsY / 0）。
   */
  function getViewSize() {
    return {
      w: Math.max(1, canvasEl.clientWidth || window.innerWidth),
      h: Math.max(1, canvasEl.clientHeight || window.innerHeight),
    };
  }

  function getPinDistance() {
    // 原站: bounds.fullHeight - gl.sizes.height
    return Math.max(0, hostEl.offsetHeight - window.innerHeight);
  }

  function applyCameraOffset() {
    const { w, h } = getViewSize();
    // 原站 update:
    // camera.setViewOffset(bounds.width, bounds.height, cameraOffset.x, cameraOffset.y + hover, w, h)
    // 正 offsetY → 取虚拟帧更下方的窗口 → 画面内容上移，露出下巴
    camera.setViewOffset(w, h, cameraOffset.x, cameraOffset.y, w, h);
    camera.updateProjectionMatrix();
    // 滚动期锁定世界 y，只靠 viewOffset 抬升
    heads.position.y = introHeadsY;
    models.position.y = 0;
  }

  function ensureLenis() {
    if (lenis) return lenis;

    // 原站: new vq({ lenisOptions: { lerp: 0.1, smoothWheel: true, syncTouch: true } })
    lenis = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
      syncTouch: true,
    });

    ScrollTrigger.scrollerProxy(document.documentElement, {
      scrollTop(value) {
        if (arguments.length && typeof value === "number") {
          lenis!.scrollTo(value, { immediate: true });
        }
        return lenis!.scroll;
      },
      getBoundingClientRect() {
        return {
          top: 0,
          left: 0,
          width: window.innerWidth,
          height: window.innerHeight,
        };
      },
      pinType: document.documentElement.style.transform ? "transform" : "fixed",
    });

    lenis.on("scroll", ScrollTrigger.update);

    // 与 GSAP 共用 ticker，避免双 rAF 不同步
    if (!lenisTickerAttached) {
      lenisTickerAttached = true;
      gsap.ticker.add((time) => {
        lenis?.raf(time * 1000);
      });
      gsap.ticker.lagSmoothing(0);
    }

    ScrollTrigger.defaults({ scroller: document.documentElement });
    ScrollTrigger.refresh();
    return lenis;
  }

  function setPeelOnScroll() {
    if (!headBottom || !headBack) return;

    peelTimeline?.kill();
    cameraOffsetTween?.kill();
    ScrollTrigger.getAll().forEach((st) => {
      if (st.trigger === hostEl) st.kill();
    });

    ensureLenis();

    // 原站: BOTTOM/BACK bendAxis = (-1, -1.5, 0)
    peelMats = [
      headBottom.frontFace.material as ShaderMaterial,
      headBottom.backFace.material as ShaderMaterial,
      headBack.frontFace.material as ShaderMaterial,
      headBack.backFace.material as ShaderMaterial,
    ];
    peelMats.forEach((mat) => {
      mat.uniforms.uBendAxis.value.set(-1, -1.5, 0);
      mat.uniforms.uBendOrigin.value.x = -3;
    });
    peelSurprised = (headBottom.frontFace.material as ShaderMaterial).uniforms
      .uSuprisedVisibility;
    if (peelSurprised) peelSurprised.value = 0;

    heads.position.y = introHeadsY;
    models.position.y = 0;
    cameraOffset.x = 0;
    cameraOffset.y = 0;
    applyCameraOffset();

    const origins = peelMats.map((m) => m.uniforms.uBendOrigin.value);

    // —— 原站 setPeelOnScroll 原文 ——
    peelTimeline = gsap.timeline({
      scrollTrigger: {
        trigger: hostEl,
        start: "top top",
        end: "bottom top",
        scrub: true,
        invalidateOnRefresh: true,
      },
    });
    peelTimeline.fromTo(
      origins,
      { x: -3 },
      { x: 3, ease: "none" },
      0,
    );
    if (peelSurprised) {
      peelTimeline.fromTo(
        peelSurprised,
        { value: 0 },
        { value: 1, duration: 0.01, ease: "steps(1)" },
        0.075,
      );
    }

    // —— 原站 cameraOffset：像素偏移 = fullHeight - viewH ——
    cameraOffsetTween = gsap.fromTo(
      cameraOffset,
      { y: 0 },
      {
        y: () => getPinDistance(),
        ease: "none",
        scrollTrigger: {
          trigger: hostEl,
          start: "top top",
          end: () => `top+=${getPinDistance()} top`,
          scrub: true,
          invalidateOnRefresh: true,
          refreshPriority: -100,
        },
        onUpdate: () => applyCameraOffset(),
      },
    );

    peelEnabled = true;
    ScrollTrigger.refresh();
  }

  function beginTopPeelAndProps() {
    if (!headTop) return;
    (headTop.frontFace.material as ShaderMaterial).uniforms.uBendAxis.value.set(
      -1,
      1,
      0,
    );
    (headTop.backFace.material as ShaderMaterial).uniforms.uBendAxis.value.set(
      -1,
      1,
      0,
    );
    models.children.forEach((child) => {
      child.visible = true;
    });
    setPeelOnScroll();
  }

  function animateTopPeelAndEyes(
    tl: gsap.core.Timeline,
    opts: {
      peelAt: number;
      eyesA: number;
      eyesB: number;
      eyesReset: number;
      propsAt: number;
    },
  ) {
    if (!headTop) return;

    tl.call(() => beginTopPeelAndProps(), undefined, opts.peelAt);

    tl.to(
      uMouse.value,
      { x: -1, y: -1, duration: 0.01, ease: "none" },
      opts.eyesA,
    );
    tl.to(
      uMouse.value,
      { x: 1, y: 0.5, duration: 0.75, ease: "none" },
      opts.eyesB,
    );
    tl.to(
      uMouse.value,
      { x: 0.2, y: 0.2, duration: 0.01, immediateRender: false },
      opts.eyesReset,
    );

    tl.fromTo(
      [
        (headTop.frontFace.material as ShaderMaterial).uniforms.uBendOrigin.value,
        (headTop.backFace.material as ShaderMaterial).uniforms.uBendOrigin.value,
      ],
      { x: -1.5 },
      { x: 5, ease: "power1.inOut", duration: 2 },
      opts.peelAt,
    );

    revealTargets.forEach((target, index) => {
      tl.fromTo(
        target.position,
        { y: -1 },
        {
          y: 0,
          ease: "back.inOut(2)",
          duration: 1.25,
          delay: index * 0.1,
        },
        opts.propsAt,
      );
    });
  }

  function finishIntro() {
    try {
      window.sessionStorage.setItem(PRELOADER_PLAYED_KEY, "1");
    } catch {
      // ignore
    }
    setEyesMovement(true);
    setAutomaticMexicanWave();
    onReady?.();
  }

  /** 原站首访：纸卷 bend 展开 + 相机推近（看起来像白纸从一侧“生成”） */
  function setLoadingAnimation() {
    if (!headTop) {
      onError?.("head TOP mesh missing — check GLB node names");
      return;
    }
    const mobile = isMobile();
    loadingTimeline?.kill();

    camera.position.z = mobile ? 15 : 30;
    heads.position.set(0, 0, 0);
    heads.scale.set(1, 1, 1);
    heads.visible = true;
    models.visible = true;
    headFaceMaterials.forEach((mat) => {
      mat.uniforms.uBendOrigin.value.set(mobile ? -3 : -5, 0, 0);
      mat.uniforms.uBendAxis.value.set(1, -1, 0);
    });

    loadingTimeline = gsap.timeline({
      delay: 0.75,
      onComplete: finishIntro,
    });

    headFaceMaterials.forEach((mat) => {
      loadingTimeline!.fromTo(
        mat.uniforms.uBendOrigin.value,
        { x: mobile ? -3 : -5 },
        { x: 2, ease: "power1.inOut", duration: mobile ? 1.5 : 2 },
        0,
      );
    });

    loadingTimeline.fromTo(
      camera.position,
      { z: mobile ? 15 : 30 },
      { z: 10, ease: "expo.inOut", duration: 2 },
      mobile ? 0.5 : 1,
    );
    loadingTimeline.fromTo(
      heads.position,
      { y: 0 },
      {
        y: -1,
        ease: "expo.inOut",
        duration: 2,
        onUpdate: () => {
          introHeadsY = heads.position.y;
        },
        onComplete: () => {
          introHeadsY = -1;
        },
      },
      mobile ? 0.5 : 1,
    );

    animateTopPeelAndEyes(loadingTimeline, {
      peelAt: mobile ? 2.5 : 3,
      eyesA: mobile ? 2.75 : 3.25,
      eyesB: mobile ? 2.9 : 3.4,
      eyesReset: mobile ? 4 : 4.5,
      propsAt: mobile ? 2.35 : 2.85,
    });
  }

  /** 原站回访/跳过 preloader：头像 scale 0→1 + y -10→-1（你在原站看到的“从小到大”） */
  function setRevealAnimation() {
    if (!headTop) {
      onError?.("head TOP mesh missing — check GLB node names");
      return;
    }
    loadingTimeline?.kill();

    camera.position.z = 10;
    heads.visible = true;
    models.visible = true;
    // 合拢状态，不走纸卷
    headFaceMaterials.forEach((mat) => {
      mat.uniforms.uBendOrigin.value.set(2, 0, 0);
      mat.uniforms.uBendAxis.value.set(1, -1, 0);
    });
    heads.position.set(0, -10, 0);
    heads.scale.set(0, 0, 0);

    loadingTimeline = gsap.timeline({
      onComplete: finishIntro,
    });

    loadingTimeline.call(
      () => {
        headFaceMaterials.forEach((mat) => {
          mat.uniforms.uBendOrigin.value.set(2, 0, 0);
        });
      },
      undefined,
      0,
    );

    loadingTimeline.fromTo(
      heads.position,
      { y: -10 },
      {
        y: -1,
        ease: "power2.out",
        duration: 1.25,
        onUpdate: () => {
          introHeadsY = heads.position.y;
        },
        onComplete: () => {
          introHeadsY = -1;
        },
      },
      0,
    );
    loadingTimeline.fromTo(
      heads.scale,
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 1, z: 1, ease: "power2.out", duration: 1.25 },
      0,
    );

    animateTopPeelAndEyes(loadingTimeline, {
      peelAt: 1.25,
      eyesA: 1.35,
      eyesB: 1.5,
      eyesReset: 2.6,
      propsAt: 1.1,
    });
  }

  /**
   * 原站 setReveal：
   * - session 有 trevor.preloader.played → setRevealAnimation（scale 0→1）
   * - 否则 setLoadingAnimation（纸卷 bend 展开）
   * URL 可强制：?intro=loading | ?intro=reveal
   * 无 query 时与原站一致：看 session；demo 首次无 session 默认也走 reveal，
   * 避免你日常在原站看到的“从小到大”被误判成纸卷。
   */
  function setReveal() {
    heads.visible = false;
    models.visible = false;

    let intro: string | null = null;
    try {
      intro = new URLSearchParams(window.location.search).get("intro");
    } catch {
      intro = null;
    }

    if (intro === "loading") {
      setLoadingAnimation();
      return;
    }
    if (intro === "reveal") {
      setRevealAnimation();
      return;
    }

    let played = false;
    try {
      played = Boolean(window.sessionStorage.getItem(PRELOADER_PLAYED_KEY));
    } catch {
      played = false;
    }

    // 原站逻辑：played → reveal；!played → loading
    // 对照日常访问原站时多数是回访观感（session 已有），demo 默认也走 reveal。
    // 要看首访纸卷：?intro=loading
    if (played) setRevealAnimation();
    else setRevealAnimation(); // 默认 reveal；纸卷用 ?intro=loading
  }

  function loadTexture(path: string, repeat = false) {
    return new Promise<Texture>((resolve, reject) => {
      ktx2.load(
        path,
        (tex) => {
          // 原站 free ktx2: colorSpace = srgb-linear
          applyOriginalTextureColorSpace(tex);
          tex.minFilter = LinearFilter;
          tex.magFilter = LinearFilter;
          tex.generateMipmaps = false;
          if (repeat) {
            tex.wrapS = RepeatWrapping;
            tex.wrapT = RepeatWrapping;
          }
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        (err) => reject(err),
      );
    });
  }

  function loadModel(path: string) {
    return new Promise<Object3D>((resolve, reject) => {
      gltf.load(
        path,
        (asset) => resolve(asset.scene),
        undefined,
        (err) => reject(err),
      );
    });
  }

  async function loadAll() {
    try {
      // meshopt wasm 需 ready 后 GLB 几何体才完整
      if (MeshoptDecoder.ready) await MeshoptDecoder.ready;

      const [
        eyes,
        middleGaze,
        surprised,
        paper,
        matcapA,
        matcapB,
        matcapC,
        specular,
        bookCover,
        headScene,
        cloudScene,
        brainScene,
        micScene,
        bookScene,
        playerScene,
        heartScene,
        mugScene,
      ] = await Promise.all([
        loadTexture(`${ASSET_BASE}/textures/eyes-scaled-02.ktx2`, true),
        loadTexture(`${ASSET_BASE}/textures/middle-gaze-03.ktx2`, true),
        loadTexture(`${ASSET_BASE}/textures/suprised-face-03.ktx2`),
        loadTexture(`${ASSET_BASE}/textures/paper-02.ktx2`, true),
        loadTexture(`${ASSET_BASE}/textures/matcap-a-04.ktx2`),
        loadTexture(`${ASSET_BASE}/textures/matcap-b-04.ktx2`),
        loadTexture(`${ASSET_BASE}/textures/matcap-c-04.ktx2`),
        loadTexture(`${ASSET_BASE}/textures/matcap-specular-04.ktx2`),
        loadTexture(`${ASSET_BASE}/textures/into-the-uncut-grass-04.ktx2`),
        loadModel(`${ASSET_BASE}/models/TREVOR_head-opt-04.glb`),
        loadModel(`${ASSET_BASE}/models/TREVOR_cloud-opt-01.glb`),
        loadModel(`${ASSET_BASE}/models/TREVOR_brain-opt-01.glb`),
        loadModel(`${ASSET_BASE}/models/TREVOR_mic1-opt-01.glb`),
        loadModel(`${ASSET_BASE}/models/TREVOR_book-opt-21.glb`),
        loadModel(`${ASSET_BASE}/models/TREVOR_player-opt-24.glb`),
        loadModel(`${ASSET_BASE}/models/TREVOR_heart-opt-01.glb`),
        loadModel(`${ASSET_BASE}/models/TREVOR_mug-opt-01.glb`),
      ]);

      if (destroyed) return;

      [
        eyes,
        middleGaze,
        surprised,
        paper,
        matcapA,
        matcapB,
        matcapC,
        specular,
        bookCover,
      ].forEach((t) => disposableTextures.push(t));

      setHead(headScene, { paper, eyes, middleGaze, surprised });

      const matcaps = { A: matcapA, B: matcapB, C: matcapC };

      // 物件位姿完全按原站 setObjects()
      const cloud = createPropScaffold("Cloud");
      placeModel(
        cloud,
        cloudScene.clone(true),
        {
          position: [-2.4, -0.02, -1],
          rotation: [0.64, 0.57, 0.05],
          scale: 1.1,
        },
        matcaps,
        specular,
        null,
      );

      const brain = createPropScaffold("Brain");
      placeModel(
        brain,
        brainScene.clone(true),
        { position: [-1.75, 0.05, -0.65], scale: 1.1 },
        matcaps,
        specular,
        null,
      );

      const mic = createPropScaffold("Mic");
      placeModel(
        mic,
        micScene.clone(true),
        {
          position: [-0.85, -0.17, 0],
          rotation: [0, 0, Math.PI / 5.5],
          scale: 0.95,
          wave: true,
        },
        matcaps,
        specular,
        null,
      );

      const book = createPropScaffold("Book");
      placeModel(
        book,
        bookScene.clone(true),
        {
          position: [-0.4, 0.7, -1],
          rotation: [Math.PI / 15, Math.PI / 4, Math.PI / 13],
          scale: 0.8,
          wave: true,
        },
        matcaps,
        specular,
        bookCover,
      );

      const player = createPropScaffold("Player");
      placeModel(
        player,
        playerScene.clone(true),
        {
          position: [0.95, 0.3, 0],
          rotation: [0, 0, -Math.PI / 10],
          scale: 0.8,
          wave: true,
        },
        matcaps,
        specular,
        null,
      );

      const heart = createPropScaffold("Heart");
      placeModel(
        heart,
        heartScene.clone(true),
        {
          position: [1.5, -0.15, 0.1],
          rotation: [0, Math.PI / 12, Math.PI / 12],
          scale: 1,
        },
        matcaps,
        specular,
        null,
      );

      const mug = createPropScaffold("Mug");
      placeModel(
        mug,
        mugScene.clone(true),
        { position: [2, 0.15, -0.5], scale: 0.9 },
        matcaps,
        specular,
        null,
      );

      // 原站：资源 ready 后走 setReveal() 分支（reveal scale / loading 纸卷）
      setReveal();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[TrevorHead] load failed", err);
      onError?.(message);
    }
  }

  function tick() {
    if (destroyed) return;
    // Lenis 已挂到 gsap.ticker，这里只负责渲染
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  }

  const onResize = () => {
    sizeHost();
    ScrollTrigger.refresh();
    if (peelEnabled) applyCameraOffset();
  };

  sizeHost();
  void loadAll();
  raf = requestAnimationFrame(tick);

  hostEl.addEventListener("pointermove", onPointerMove);
  window.addEventListener("resize", onResize);
  const ro =
    typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => sizeHost())
      : null;
  // 观察 sticky stage 的实际像素尺寸
  const stageEl =
    (hostEl.querySelector("[data-trevor-stage]") as HTMLElement | null) ?? hostEl;
  ro?.observe(stageEl);

  return {
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(raf);
      if (mouseResetTimer) window.clearTimeout(mouseResetTimer);
      hostEl.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      peelTimeline?.kill();
      cameraOffsetTween?.kill();
      ScrollTrigger.getAll().forEach((st) => {
        if (st.trigger === hostEl) st.kill();
      });
      lenis?.destroy();
      lenis = null;
      lenisTickerAttached = false;
      ro?.disconnect();
      loadingTimeline?.kill();
      mexicanWaveTimeline?.kill();
      peelEnabled = false;
      peelMats = [];
      peelSurprised = null;
      peelTimeline = null;
      cameraOffsetTween = null;
      cameraOffset.x = 0;
      cameraOffset.y = 0;
      if (camera.view !== null) camera.clearViewOffset();

      disposableMaterials.forEach((m) => m.dispose());
      disposableTextures.forEach((t) => t.dispose());

      scene.traverse((obj) => {
        if (obj instanceof Mesh) obj.geometry?.dispose();
      });

      ktx2.dispose();
      renderer.dispose();
    },
  };
}
