import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  Spherical,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Mesh,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { GEO_PINS, type GeoPin } from "./pins";

const ASSET_BASE = "/geo-globe";
const PIN_RADIUS = 7.3;
const PIN_SCALE_X = 10 / 7;
const AUTO_ROTATE_SPEED = 0.001;
const READY_MS = 1500;
const FOG_COLOR = 0xf5ffe0;
const AMBIENT_COLOR = 0xffffe0;

export type GeoGlobeOptions = {
  hostEl: HTMLElement;
  canvasEl: HTMLCanvasElement;
  onReady?: () => void;
  onPinHover?: (id: string | null) => void;
  onPinClick?: (pin: GeoPin) => void;
  onError?: (message: string) => void;
};

export type GeoGlobeController = {
  destroy: () => void;
  setActivePin: (id: string | null) => void;
  getActivePin: () => string | null;
};

function isDesktop(width: number) {
  return width >= 768;
}

function lonLatToVector3(lon: number, lat: number, radius: number) {
  const spherical = new Spherical();
  spherical.radius = radius;
  spherical.phi = (90 - lat) * (Math.PI / 180);
  spherical.theta = (lon + 90) * (Math.PI / 180);
  return new Vector3().setFromSpherical(spherical);
}

export function createGeoGlobe(options: GeoGlobeOptions): GeoGlobeController {
  const { hostEl, canvasEl, onReady, onPinHover, onPinClick, onError } = options;

  const scene = new Scene();
  scene.fog = new Fog(FOG_COLOR, 15, 35);
  scene.rotation.y = Math.PI + 0.5;
  scene.rotation.x = 0.3;

  const camera = new PerspectiveCamera(45, 1, 0.1, 1000);
  camera.position.set(0, 6, 24);

  const ambient = new AmbientLight(AMBIENT_COLOR, 2);
  scene.add(ambient);

  const hemi = new HemisphereLight(0xffffff, 0xffffff, 1);
  hemi.color.setHSL(0.6, 1, 0.9);
  hemi.groundColor.setHSL(0.095, 1, 0.75);
  hemi.position.set(0, -50, 0);
  scene.add(hemi);

  const dir = new DirectionalLight(0xffffff, 1);
  dir.position.set(0, 50, -50);
  dir.castShadow = true;
  dir.color.setHSL(0.1, 1, 0.95);
  dir.shadow.mapSize.set(2048, 2048);
  dir.shadow.camera.near = 0.5;
  dir.shadow.camera.far = 500;
  const shadowSpan = 50;
  dir.shadow.camera.left = -shadowSpan;
  dir.shadow.camera.right = shadowSpan;
  dir.shadow.camera.top = shadowSpan;
  dir.shadow.camera.bottom = -shadowSpan;
  dir.shadow.radius = 10;
  dir.shadow.bias = -1e-4;
  scene.add(dir);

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

  renderer.setClearColor(new Color(0x000000), 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  canvasEl.style.display = "block";
  canvasEl.style.width = "100%";
  canvasEl.style.height = "100%";

  const controls = new OrbitControls(camera, canvasEl);
  controls.enableDamping = true;
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.target.set(0, 0, 0);

  const pointer = new Vector2();
  const raycaster = new Raycaster();

  let earthRoot: Object3D | null = null;
  let pinSprites: Sprite[] = [];
  let activePinId: string | null = null;
  let hoverPinId: string | null = null;
  let hoverNormal: Sprite | null = null;
  let hoverActive: Sprite | null = null;
  let raf = 0;
  let destroyed = false;
  let readyFired = false;
  let startedAt = performance.now();
  let offsetX = 0;
  let offsetY = 0;

  const pinByName = new Map<string, Sprite>();
  const textureLoader = new TextureLoader();

  function sizeHost() {
    const rect = hostEl.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);

    // 对齐原站：桌面画布右偏 150px，移动端下偏 200px
    if (isDesktop(width)) {
      offsetX = -150;
      offsetY = 0;
    } else {
      offsetX = 0;
      offsetY = 200;
    }
    canvasEl.style.transform = `translate(${-offsetX}px, ${offsetY}px)`;
  }

  function createPinSprite(
    position: Vector3,
    mapUrl: string,
    name: string,
    visible: boolean,
  ) {
    const map = textureLoader.load(mapUrl);
    map.colorSpace = SRGBColorSpace;
    const material = new SpriteMaterial({
      map,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new Sprite(material);
    sprite.scale.set(PIN_SCALE_X, 1, 1);
    sprite.position.copy(position);
    sprite.lookAt(0, 0, 0);
    sprite.name = name;
    sprite.visible = visible;
    sprite.userData.pinId = name.replace(/_active$/, "");
    scene.add(sprite);
    pinByName.set(name, sprite);
    return sprite;
  }

  function buildPins() {
    const sprites: Sprite[] = [];
    for (const [id, pin] of Object.entries(GEO_PINS)) {
      const pos = lonLatToVector3(pin.position[0], pin.position[1], PIN_RADIUS);
      const normal = createPinSprite(pos, pin.flag, id, true);
      const active = createPinSprite(pos, pin.flagActive, `${id}_active`, false);
      sprites.push(normal, active);
    }
    pinSprites = sprites;
  }

  function setActivePin(id: string | null) {
    activePinId = id;
  }

  function pointerFromEvent(event: PointerEvent | MouseEvent) {
    const rect = hostEl.getBoundingClientRect();
    const x = event.clientX - rect.left + offsetX;
    const y = event.clientY - rect.top - offsetY;
    pointer.x = (x / rect.width) * 2 - 1;
    pointer.y = -((y / rect.height) * 2 - 1);
  }

  function hitPin(): Sprite | null {
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pinSprites, false);
    if (!hits.length) return null;
    const obj = hits[0].object;
    if (!(obj instanceof Sprite)) return null;
    return obj;
  }

  function clearHover() {
    if (hoverNormal) hoverNormal.visible = true;
    if (hoverActive) hoverActive.visible = false;
    hoverNormal = null;
    hoverActive = null;
    if (hoverPinId !== null) {
      hoverPinId = null;
      onPinHover?.(null);
    }
  }

  function applyHover(sprite: Sprite) {
    const baseId = String(sprite.userData.pinId || sprite.name.replace(/_active$/, ""));
    if (hoverPinId === baseId) return;

    clearHover();
    const normal = pinByName.get(baseId) ?? null;
    const active = pinByName.get(`${baseId}_active`) ?? null;
    if (!normal || !active) return;

    normal.visible = false;
    active.visible = true;
    hoverNormal = normal;
    hoverActive = active;
    hoverPinId = baseId;
    onPinHover?.(baseId);
  }

  function onPointerMove(event: PointerEvent) {
    pointerFromEvent(event);
    const hit = hitPin();
    if (!hit) {
      clearHover();
      return;
    }
    applyHover(hit);
  }

  function onClick(event: MouseEvent) {
    pointerFromEvent(event);
    const hit = hitPin();
    if (!hit) return;
    const baseId = String(hit.userData.pinId || hit.name.replace(/_active$/, ""));
    if (!baseId || baseId === activePinId) return;
    const pin = GEO_PINS[baseId];
    if (!pin) return;
    activePinId = baseId;
    onPinClick?.(pin);
  }

  function tick() {
    if (destroyed) return;
    if (earthRoot) {
      scene.rotation.y += AUTO_ROTATE_SPEED;
    }
    controls.update();
    renderer.render(scene, camera);

    if (!readyFired && performance.now() - startedAt >= READY_MS) {
      readyFired = true;
      onReady?.();
    }

    raf = requestAnimationFrame(tick);
  }

  function loadAssets() {
    const rgbe = new RGBELoader();
    rgbe.load(
      `${ASSET_BASE}/mud_road_puresky_2k.hdr`,
      (texture) => {
        if (destroyed) {
          texture.dispose();
          return;
        }
        const pmrem = new PMREMGenerator(renderer);
        const env = pmrem.fromEquirectangular(texture).texture;
        scene.environment = env;
        texture.dispose();
        pmrem.dispose();
      },
      undefined,
      (err) => {
        console.warn("[GeoGlobe] HDR load failed", err);
      },
    );

    const draco = new DRACOLoader();
    draco.setDecoderPath(`${ASSET_BASE}/draco/`);
    // prefer wasm when available; fallback handled by DRACOLoader
    draco.preload();

    const gltf = new GLTFLoader();
    gltf.setDRACOLoader(draco);
    gltf.load(
      `${ASSET_BASE}/e3.glb`,
      (asset) => {
        if (destroyed) {
          asset.scene.traverse((obj) => {
            if ((obj as Mesh).isMesh) {
              const mesh = obj as Mesh;
              mesh.geometry?.dispose();
              const mat = mesh.material;
              if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
              else mat?.dispose();
            }
          });
          return;
        }
        earthRoot = asset.scene;
        earthRoot.traverse((obj) => {
          obj.castShadow = true;
          obj.receiveShadow = true;
        });
        scene.add(earthRoot);
        buildPins();
      },
      undefined,
      (err) => {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[GeoGlobe] failed to load e3.glb", err);
        onError?.(`GLB load failed: ${message}`);
      },
    );
  }

  const onResize = () => sizeHost();

  sizeHost();
  loadAssets();
  startedAt = performance.now();
  raf = requestAnimationFrame(tick);

  // 与原站 setTimeout(1500) 对齐；避免 headless/后台 tab rAF 节流时 ready 不触发
  const readyTimer = window.setTimeout(() => {
    if (!readyFired) {
      readyFired = true;
      onReady?.();
    }
  }, READY_MS);

  hostEl.addEventListener("pointermove", onPointerMove);
  hostEl.addEventListener("click", onClick);
  window.addEventListener("resize", onResize);

  const ro =
    typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => sizeHost())
      : null;
  ro?.observe(hostEl);

  return {
    setActivePin,
    getActivePin: () => activePinId,
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(readyTimer);
      hostEl.removeEventListener("pointermove", onPointerMove);
      hostEl.removeEventListener("click", onClick);
      window.removeEventListener("resize", onResize);
      ro?.disconnect();
      controls.dispose();

      pinSprites.forEach((sprite) => {
        const mat = sprite.material as SpriteMaterial;
        mat.map?.dispose();
        mat.dispose();
        scene.remove(sprite);
      });
      pinSprites = [];

      if (earthRoot) {
        earthRoot.traverse((obj) => {
          if ((obj as Mesh).isMesh) {
            const mesh = obj as Mesh;
            mesh.geometry?.dispose();
            const mat = mesh.material;
            if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
            else mat?.dispose();
          }
        });
        scene.remove(earthRoot);
        earthRoot = null;
      }

      scene.environment = null;
      renderer.dispose();
    },
  };
}
