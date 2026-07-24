import type {
  Feature,
  FeatureCollection,
  GeoJsonProperties,
  Geometry,
} from "geojson";
import type {
  GeoContext,
  GeoPath,
  GeoPermissibleObjects,
  GeoSphere,
} from "d3-geo";
import type { ModelLogo } from "./models";
import {
  geoArea,
  geoCentroid,
  geoDistance,
  geoGraticule,
  geoInterpolate,
  geoOrthographic,
  geoPath,
} from "d3-geo";
import { MODELS } from "./models";

type EarthFeature = Feature<Geometry, GeoJsonProperties>;
type EarthCollection = FeatureCollection<Geometry, GeoJsonProperties>;
type CanvasState = {
  ctx: CanvasRenderingContext2D;
  pf: GeoPath<void, GeoPermissibleObjects>;
  pb: GeoPath<void, GeoPermissibleObjects>;
  w: number;
  h: number;
};
type LandMeta = { c: [number, number]; a: number };
type ShardDust = {
  x: number;
  y: number;
  driftX: number;
  driftY: number;
  size: number;
  delay: number;
  alpha: number;
};
type Shard = {
  p: Path2D;
  cx: number;
  cy: number;
  dirx: number;
  diry: number;
  rot: number;
  delay: number;
  dust: ShardDust[];
};
type LogoFly = {
  x: number;
  y: number;
  dx: number;
  dy: number;
  d01: number;
};
type Particle = {
  x: number;
  y: number;
  z: number;
  delay: number;
  scatter: number;
};

export type HeroSphereHost = {
  hostEl: HTMLElement;
  canvasIntroEl: HTMLCanvasElement;
  canvasMainEl: HTMLCanvasElement;
  backdropEl: HTMLDivElement;
  logoStageEl: HTMLDivElement;
  pageEl: HTMLElement;
};

export type HeroSphereController = {
  start: (forceIntro: boolean) => void;
  destroy: () => void;
  replay: () => void;
  skip: () => void;
};

export function createHeroSphere(host: HeroSphereHost): HeroSphereController {
  const {
    hostEl,
    canvasIntroEl,
    canvasMainEl,
    backdropEl,
    logoStageEl,
    pageEl,
  } = host;

  let ALL_MODELS: ModelLogo[] = MODELS.slice();

  /* MODELS injected below by merge, or loaded from models.json */

  const SEEN_KEY = "sx-home-intro-seen-demo";

  // timing constants (original names)
  const jt = 300; // logo start
  const vs = 1900; // spin end / shatter start
  const Mt = 1150; // shatter duration
  const Yt = 2150; // reveal page
  const As = 2150; // particle sphere start
  const rt = 600; // particle delay window
  const dt = 1100; // particle gather
  const at = 0.85; // land alpha
  const Ut = 9; // spin deg/s (start)
  const Xt = 2.9; // spin deg/s (after)
  const ht = -18; // tilt deg
  const nt = 4.6; // perspective
  const Kt = 8; // river sr filter
  const ut = 0.9; // coast line width
  const pt = 72; // wire segments
  const Ks = 32; // particle alpha buckets
  const Lt = 0.64; // particle alpha scale
  const $ = vs + Mt; // shatter end = spinEnd + shatterDur

  const COLORS = {
    graticule: "rgba(10,10,10,0.09)",
    landFill: "rgba(10,10,10,0.045)",
    coast: "rgba(10,10,10,0.66)",
    river: "rgba(10,10,10,0.34)",
    lakeFill: "#ffffff",
    lakeStroke: "rgba(10,10,10,0.42)",
    rim: "rgba(10,10,10,0.38)",
    backLand: "rgba(10,10,10,0.05)",
    backCoast: "rgba(10,10,10,0.10)",
    particle: "#0a0a0a",
    shade: 0.35,
    shadeTint: "20,24,28",
  };

  const LOGO_ANCHORS = [
    { lat: 27, lon: 0 },
    { lat: -16, lon: 45 },
    { lat: 7, lon: 90 },
    { lat: -27, lon: 135 },
    { lat: 19, lon: 180 },
    { lat: -5, lon: 225 },
    { lat: 30, lon: 270 },
    { lat: -22, lon: 315 },
  ];

  const clamp01 = (l: number) => Math.min(1, Math.max(0, l));
  const lerp = (l: number, h: number, r: number) => l + (h - l) * r;
  const easeOutCubic = (l: number) => 1 - Math.pow(1 - l, 3);
  const easeInCubic = (l: number) => l * l * l;
  const easeInOutCubic = (l: number) =>
    l < 0.5 ? 4 * l * l * l : 1 - Math.pow(-2 * l + 2, 3) / 2;
  const easeOutBackish = (l: number) =>
    1 + 2.25 * Math.pow(l - 1, 3) + 1.25 * Math.pow(l - 1, 2);
  const smoothstep = (l: number, h: number, r: number) => {
    const p = clamp01((l - h) / (r - h));
    return p * p * (3 - 2 * p);
  };
  function getHostSize() {
    const rect = hostEl.getBoundingClientRect();
    return {
      w: Math.max(1, rect.width || hostEl.clientWidth || window.innerWidth),
      h: Math.max(1, rect.height || hostEl.clientHeight || window.innerHeight),
    };
  }
  const isMobile = () => getHostSize().w < 768;
  const particleAlphaTarget = () => (isMobile() ? 0.24 : 0.3);
  const seeded = (seed: number) => {
    const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return value - Math.floor(value);
  };

  function hasSeenIntro() {
    try {
      return sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {
      return false;
    }
  }
  function markIntroSeen() {
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {}
  }
  function clearIntroSeen() {
    try {
      sessionStorage.removeItem(SEEN_KEY);
    } catch {}
  }


  // earth layers
  let land: EarthCollection | null = null; // j
  let coast: EarthCollection | null = null; // us
  let rivers: EarthCollection | null = null; // N
  let lakes: EarthCollection | null = null; // a
  let landMeta: LandMeta[] | null = null; // ds [{c,a}]
  let earthLoading = false; // K

  const idle: (fn: () => void) => number =
    typeof window.requestIdleCallback === "function"
      ? (fn) => window.requestIdleCallback(fn, { timeout: 250 })
      : (fn) => window.setTimeout(fn, 32);

  function precomputeLandMeta() {
    if (!land || landMeta) return;
    const features = land.features;
    const out = new Array(features.length);
    let i = 0;
    const step = () => {
      const end = Math.min(i + 250, features.length);
      for (; i < end; i++) {
        out[i] = { c: geoCentroid(features[i]), a: geoArea(features[i]) };
      }
      if (i < features.length) idle(step);
      else landMeta = out;
    };
    idle(step);
  }

  async function loadEarth() {
    if (earthLoading || land) return;
    earthLoading = true;
    const url = (name: string) => "/earth/" + name + ".lod.json";
    const waitFrame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    try {
      const reqs = ["land50", "coast50", "rivers50", "lakes50"].map((n) =>
        fetch(url(n)).catch(() => null)
      );
      const results: Array<EarthCollection | null> = [];
      for (const req of reqs) {
        const res = await req;
        results.push(res && res.ok ? await res.json() : null);
        await waitFrame();
      }
      const [m, i, M, z, H] = results;
      // original: N=rivers filtered, us=coast, a=lakes, b=H unused, j=land
      rivers = M
        ? {
            ...M,
            features: M.features.filter(
              (feature) =>
                (Number(feature.properties?.sr) || 0) <= Kt
            ),
          }
        : null;
      coast = i;
      lakes = z;
      land = m;
      precomputeLandMeta();
    } catch (e) {
      console.warn(e);
    } finally {
      if (!land) earthLoading = false;
    }
  }

  // projections
  const projFront = geoOrthographic().clipAngle(90).precision(1);
  const projBack = geoOrthographic().clipAngle(90).reflectX(true).precision(1);
  const graticule = geoGraticule()();
  const sphereGeom: GeoSphere = { type: "Sphere" };

  function makeCanvasState(canvas: HTMLCanvasElement): CanvasState | null {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    return {
      ctx,
      pf: geoPath<void, GeoPermissibleObjects>(projFront, ctx),
      pb: geoPath<void, GeoPermissibleObjects>(projBack, ctx),
      w: 0,
      h: 0,
    };
  }

  let intro: CanvasState | null = null; // F
  let main: CanvasState | null = null; // ts
  let showIntro = true; // ps
  let rafId = 0; // is
  let startTs = -1; // Bs
  let timeOffset = 0; // Ws
  let lastTs = 0; // Fs
  let yawDeg = 0; // Ms
  let revealed = false; // Ls
  let introTornDown = false; // Os
  let logosForceHidden = false; // Vs
  let landReveal = 0; // Ps

  // shatter state
  let shards: Shard[] | null = null; // Ss
  let restLand: Path2D | null = null; // Cs
  let logoFly: LogoFly[] | null = null; // ws

  // logos
  let activeModels: ModelLogo[] = []; // D
  let logoEls: HTMLDivElement[] = []; // G

  // particles
  let particles: Particle[] = []; // qs
  const latBands = [0, 0.55, -0.55, 0.82, -0.82]; // tt
  const lonBands = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]; // et
  const alphaBuckets: number[][] = Array.from({ length: Ks }, () => []);
  const dustBuckets: number[][] = Array.from({ length: 16 }, () => []);

  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = getHostSize();
    if (intro && canvasIntroEl && showIntro) {
      intro.w = size.w;
      intro.h = size.h;
      canvasIntroEl.width = Math.round(intro.w * dpr);
      canvasIntroEl.height = Math.round(intro.h * dpr);
      intro.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (main && canvasMainEl) {
      main.w = size.w;
      main.h = size.h;
      canvasMainEl.width = Math.round(main.w * dpr);
      canvasMainEl.height = Math.round(main.h * dpr);
      main.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function mainRadius() {
    // u()
    const l = getHostSize().w;
    return (
      ((isMobile()
        ? Math.min(Math.max(l * 0.62, 200), 300)
        : Math.min(Math.max(l * 0.38, 280), 470)) /
        3) *
      1.32
    );
  }

  function introRadius() {
    // x()
    const size = getHostSize();
    return Math.min(size.w, size.h) * 0.46;
  }

  // Es — project lon/lat with depth
  function projectLonLat(lon: number, lat: number) {
    const r = projFront.rotate();
    const dist = geoDistance([lon, lat], [-r[0], -r[1]]);
    const v = projFront([lon, lat]);
    return {
      x: v ? v[0] : 0,
      y: v ? v[1] : 0,
      depth: Math.cos(dist),
    };
  }

  // Ds — draw globe
  function drawGlobe(
    state: CanvasState,
    cx: number,
    cy: number,
    r: number,
    alpha: number,
    skipFrontLand = false,
    showSphereShell = true
  ) {
    if (alpha < 0.004) return;
    const { ctx, pf, pb } = state;
    projFront.translate([cx, cy]).scale(r);
    projBack.translate([cx, cy]).scale(r);

    const landA = alpha * easeOutCubic(landReveal);
    const showLand = landA >= 0.004;

    ctx.globalAlpha = landA;
    if (showLand && land) {
      ctx.beginPath();
      pb(land);
      ctx.fillStyle = COLORS.backLand;
      ctx.fill();
    }
    if (showLand && coast) {
      ctx.beginPath();
      pb(coast);
      ctx.strokeStyle = COLORS.backCoast;
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    if (showSphereShell) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      pf(graticule);
      ctx.strokeStyle = COLORS.graticule;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    ctx.globalAlpha = landA;
    if (showLand && !skipFrontLand && land) {
      ctx.beginPath();
      pf(land);
      ctx.fillStyle = COLORS.landFill;
      ctx.fill();
    }
    if (showLand && lakes) {
      ctx.beginPath();
      pf(lakes);
      ctx.fillStyle = COLORS.lakeFill;
      ctx.fill();
      ctx.strokeStyle = COLORS.lakeStroke;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
    if (showLand && rivers) {
      ctx.beginPath();
      pf(rivers);
      ctx.strokeStyle = COLORS.river;
      ctx.lineWidth = 0.55;
      ctx.stroke();
    }
    if (showLand && !skipFrontLand && coast) {
      ctx.beginPath();
      pf(coast);
      ctx.strokeStyle = COLORS.coast;
      ctx.lineWidth = ut;
      ctx.stroke();
    }

    if (showSphereShell) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      pf(sphereGeom);
      ctx.strokeStyle = COLORS.rim;
      ctx.lineWidth = 1;
      ctx.stroke();

      let g = ctx.createRadialGradient(
        cx - r * 0.42,
        cy - r * 0.46,
        r * 0.06,
        cx - r * 0.2,
        cy - r * 0.2,
        r * 1.15
      );
      g.addColorStop(0, "rgba(255,255,255," + 0.5 * COLORS.shade + ")");
      g.addColorStop(0.5, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      g = ctx.createRadialGradient(cx, cy, r * 0.68, cx, cy, r);
      g.addColorStop(0, "rgba(" + COLORS.shadeTint + ",0)");
      g.addColorStop(
        1,
        "rgba(" + COLORS.shadeTint + "," + 0.26 * COLORS.shade + ")"
      );
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
  }

  // $s — build shatter shards + freeze logo fly vectors
  function buildShatter() {
    const list: Shard[] = [];
    restLand = null;

    const hostSize = getHostSize();
    const cx = ((intro && intro.w) || hostSize.w) / 2;
    const cy = ((intro && intro.h) || hostSize.h) / 2;

    // ensure projection is centered for path capture
    const R = introRadius();
    projFront.translate([cx, cy]).scale(R);
    projBack.translate([cx, cy]).scale(R);

    if (land) {
      const features = land.features;
      const meta =
        landMeta ||
        features.map((y) => ({ c: geoCentroid(y), a: geoArea(y) }));
      const minArea = 2.5 / (R * R);
      const rot = projFront.rotate();
      const center: [number, number] = [-rot[0], -rot[1]];
      const candidates: Array<{ i: number; x: number; y: number; a: number }> = [];

      for (let y = 0; y < features.length; y++) {
        const k = meta[y].a;
        if (k < minArea || k > Math.PI * 2) continue;
        const E = geoDistance(meta[y].c, center);
        if (E >= (k < 0.05 ? Math.PI / 2 : 1.92)) continue;
        let L = projFront(meta[y].c);
        // original fallback for clipped points:
        // L || (L = Z(Nt(z, v[y].c)(1.53/E)))
        // geoInterpolate toward center if null
        if (!L && typeof geoInterpolate === "function") {
          const edge = geoInterpolate(center, meta[y].c)(1.53 / E);
          L = projFront(edge);
        }
        if (L) candidates.push({ i: y, x: L[0], y: L[1], a: k });
      }
      candidates.sort((y, k) => k.a - y.a);
      const take = isMobile() ? 72 : 128;
      let dustBudget = isMobile() ? 2800 : 7200;
      const maxDustPerShard = isMobile() ? 70 : 150;
      const pathTo = (target: Path2D) =>
        geoPath<void, GeoPermissibleObjects>(
          projFront,
          target as unknown as GeoContext
        );

      // Hit-test on a throwaway context so DPR / drawing transforms never
      // invalidate Path2D interior sampling coordinates.
      const hitCanvas = document.createElement("canvas");
      hitCanvas.width = 1;
      hitCanvas.height = 1;
      const hitTestContext = hitCanvas.getContext("2d");

      for (let y = 0; y < candidates.length; y++) {
        const k = candidates[y];
        if (y < take) {
          const E = new Path2D();
          pathTo(E)(features[k.i]);
          const L = k.x - cx;
          const Is = k.y - cy;
          const Rs = Math.hypot(L, Is) || 1;
          const zs = (k.i * 0.61803) % 1;
          const Ns = (k.i * 0.3819) % 1;
          const bounds = geoPath(projFront).bounds(features[k.i]);
          const minX = Math.max(cx - R, bounds[0][0]);
          const minY = Math.max(cy - R, bounds[0][1]);
          const maxX = Math.min(cx + R, bounds[1][0]);
          const maxY = Math.min(cy + R, bounds[1][1]);
          const width = Math.max(1, maxX - minX);
          const height = Math.max(1, maxY - minY);
          const projectedArea = width * height;
          const remainingShards = Math.max(0, take - y - 1);
          const availableDust = Math.max(0, dustBudget - remainingShards * 12);
          const targetDust = Math.min(
            maxDustPerShard,
            availableDust,
            Math.max(18, Math.round(Math.sqrt(projectedArea) * 1.55))
          );
          const dust: ShardDust[] = [];
          const attempts = targetDust * 42;
          for (
            let attempt = 0;
            attempt < attempts && dust.length < targetDust;
            attempt++
          ) {
            const seed = k.i * 4099 + attempt * 17;
            const x = minX + seeded(seed) * width;
            const y = minY + seeded(seed + 1) * height;
            if (hitTestContext && !hitTestContext.isPointInPath(E, x, y)) {
              continue;
            }
            const tangentX = -Is / Rs;
            const tangentY = L / Rs;
            const spread = (seeded(seed + 2) - 0.5) * 1.85;
            const speed = 0.95 + seeded(seed + 3) * 1.45;
            dust.push({
              x: x - k.x,
              y: y - k.y,
              driftX: (L / Rs) * speed + tangentX * spread,
              driftY: (Is / Rs) * speed + tangentY * spread,
              size: 1.6 + seeded(seed + 4) * 2.8,
              delay: seeded(seed + 5) * 0.1,
              alpha: 0.86 + seeded(seed + 6) * 0.14,
            });
          }

          // Fallback keeps powder visible even if Path2D hit-testing rejects
          // every candidate (degenerate / ultra-thin projected fragments).
          if (!dust.length) {
            const fallbackCount = Math.min(28, targetDust);
            for (let attempt = 0; attempt < fallbackCount; attempt++) {
              const seed = k.i * 7331 + attempt * 29;
              const angle = seeded(seed) * Math.PI * 2;
              const radius = 0.18 + seeded(seed + 1) * 0.7;
              const localX = Math.cos(angle) * (width * 0.5) * radius;
              const localY = Math.sin(angle) * (height * 0.5) * radius;
              const tangentX = -Is / Rs;
              const tangentY = L / Rs;
              const spread = (seeded(seed + 2) - 0.5) * 1.6;
              const speed = 1 + seeded(seed + 3) * 1.2;
              dust.push({
                x: localX,
                y: localY,
                driftX: (L / Rs) * speed + tangentX * spread,
                driftY: (Is / Rs) * speed + tangentY * spread,
                size: 1.8 + seeded(seed + 4) * 2.4,
                delay: seeded(seed + 5) * 0.09,
                alpha: 0.9 + seeded(seed + 6) * 0.1,
              });
            }
          }

          dustBudget -= dust.length;
          list.push({
            p: E,
            cx: k.x,
            cy: k.y,
            dirx: L / Rs + (zs - 0.5) * 0.4,
            diry: Is / Rs + (Ns - 0.5) * 0.4,
            rot: (zs - 0.5) * 1.6,
            delay: Ns * 0.22,
            dust,
          });
        } else {
          if (!restLand) restLand = new Path2D();
          pathTo(restLand)(features[k.i]);
        }
      }
    }

    shards = list;

    // freeze logo fly vectors (ALWAYS, even if no land)
    logoFly = activeModels.map((_, v) => {
      const m = LOGO_ANCHORS[v];
      const i = projectLonLat(m.lon, m.lat);
      const M = i.x - cx;
      const z = i.y - cy;
      const H = Math.hypot(M, z) || 1;
      return {
        x: i.x,
        y: i.y,
        dx: M / H,
        dy: z / H,
        d01: (i.depth + 1) / 2,
      };
    });
  }

  // Js — draw shards
  function drawShards(state: CanvasState, h: number) {
    if (!shards) return;
    const { ctx } = state;
    if (restLand) {
      const v = at * (1 - smoothstep(h, 0, 0.3));
      if (v >= 0.005) {
        ctx.globalAlpha = v;
        ctx.fillStyle = COLORS.landFill;
        ctx.fill(restLand);
        ctx.strokeStyle = COLORS.coast;
        ctx.lineWidth = ut;
        ctx.stroke(restLand);
      }
    }
    const p = Math.hypot(state.w, state.h);
    for (const bucket of dustBuckets) bucket.length = 0;
    for (const v of shards) {
      const m = clamp01((h - v.delay) / (1 - v.delay));
      const i = easeInCubic(m);
      const shardX = v.cx + v.dirx * p * 0.8 * i;
      const shardY = v.cy + v.diry * p * 0.8 * i;
      const rotation = v.rot * i;
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      const scale = 1 + 0.35 * i;
      // Solids dissolve while powder takes over — deliberately overlap so
      // the eye never reads a hard cut from solid -> empty.
      const solidAlpha = at * (1 - smoothstep(m, 0.34, 0.62));

      if (solidAlpha >= 0.005) {
        ctx.save();
        ctx.translate(shardX, shardY);
        ctx.rotate(rotation);
        ctx.scale(scale, scale);
        ctx.translate(-v.cx, -v.cy);
        ctx.globalAlpha = solidAlpha;
        ctx.fillStyle = COLORS.landFill;
        ctx.fill(v.p);
        ctx.strokeStyle = COLORS.coast;
        ctx.lineWidth = ut;
        ctx.stroke(v.p);
        ctx.restore();
      }

      for (const dust of v.dust) {
        const dustStart = 0.22 + dust.delay;
        const dustT = clamp01((m - dustStart) / Math.max(0.001, 1 - dustStart));
        if (dustT <= 0) continue;
        // Stay dense longer, only thin out near the very end of shatter.
        const dustAlpha =
          dust.alpha *
          smoothstep(m, dustStart, Math.min(0.48, dustStart + 0.14)) *
          (1 - smoothstep(m, 0.88 + dust.delay * 0.08, 1));
        if (dustAlpha < 0.008) continue;
        const localX = dust.x * scale;
        const localY = dust.y * scale;
        const drift = p * 0.22 * easeInCubic(dustT);
        const x =
          shardX + localX * cos - localY * sin + dust.driftX * drift;
        const y =
          shardY + localX * sin + localY * cos + dust.driftY * drift;
        // Keep grain larger mid-flight so powder reads as mass, not sparse dots.
        const size = Math.max(
          1.05,
          dust.size * lerp(1.15, 0.55, dustT) * scale
        );
        const bucket = Math.min(
          dustBuckets.length - 1,
          Math.floor(dustAlpha * dustBuckets.length)
        );
        dustBuckets[bucket].push(x, y, size);
      }
    }

    ctx.fillStyle = COLORS.particle;
    for (let bucket = 0; bucket < dustBuckets.length; bucket++) {
      const points = dustBuckets[bucket];
      if (!points.length) continue;
      // Bias toward higher opacity so powder reads darker than the particle sphere.
      ctx.globalAlpha = Math.min(1, (bucket + 2.4) / dustBuckets.length);
      ctx.beginPath();
      for (let point = 0; point < points.length; point += 3) {
        ctx.moveTo(points[point] + points[point + 2], points[point + 1]);
        ctx.arc(
          points[point],
          points[point + 1],
          points[point + 2],
          0,
          Math.PI * 2
        );
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // st — fibonacci sphere
  function fibonacciSphere(n: number): Particle[] {
    const h = Math.PI * (3 - Math.sqrt(5));
    const r = [];
    for (let p = 0; p < n; p++) {
      const v = 1 - (p / (n - 1)) * 2;
      const m = Math.sqrt(Math.max(0, 1 - v * v));
      const i = p * h;
      r.push({
        x: Math.cos(i) * m,
        y: v,
        z: Math.sin(i) * m,
        delay: (p * 0.61803) % 1,
        scatter: 2.2 + ((p * 0.3819) % 1) * 2.6,
      });
    }
    return r;
  }

  function rotMats() {
    const l = (yawDeg * Math.PI) / 180;
    const h = (ht * Math.PI) / 180;
    return {
      cosY: Math.cos(l),
      sinY: Math.sin(l),
      cosX: Math.cos(h),
      sinX: Math.sin(h),
    };
  }

  // it — wire sphere
  function drawWireSphere(state: CanvasState, h: number, r: number) {
    if (r < 0.004) return;
    const { ctx } = state;
    const v = state.w / 2;
    const m = state.h / 2;
    const { cosY: i, sinY: M, cosX: z, sinX: H } = rotMats();
    ctx.strokeStyle = COLORS.particle;
    ctx.lineWidth = 0.7;
    ctx.globalAlpha = r;
    const T = (w: (index: number) => [number, number, number]) => {
      ctx.beginPath();
      for (let y = 0; y <= pt; y++) {
        const [k, E, L] = w(y);
        const Is = k * i + L * M;
        const Rs = -k * M + L * i;
        const zs = E * z - Rs * H;
        const Ns = E * H + Rs * z;
        const Ys = nt / (nt + Ns);
        const Us = v + Is * h * Ys;
        const Xs = m - zs * h * Ys;
        if (y === 0) ctx.moveTo(Us, Xs);
        else ctx.lineTo(Us, Xs);
      }
      ctx.stroke();
    };
    for (const w of latBands) {
      const y = Math.sqrt(1 - w * w);
      T((k: number) => {
        const E = (k / pt) * Math.PI * 2;
        return [Math.cos(E) * y, w, Math.sin(E) * y];
      });
    }
    for (const w of lonBands) {
      const y = Math.cos(w);
      const k = Math.sin(w);
      T((E: number) => {
        const L = (E / pt) * Math.PI * 2;
        return [Math.sin(L) * y, Math.cos(L), Math.sin(L) * k];
      });
    }
    ctx.globalAlpha = 1;
  }

  // At — particles
  function drawParticles(state: CanvasState, h: number) {
    const { ctx } = state;
    const p = mainRadius();
    const v = state.w / 2;
    const m = state.h / 2;
    const { cosY: i, sinY: M, cosX: z, sinX: H } = rotMats();
    const T = easeOutCubic(clamp01((h - As) / 450));
    const w = easeInOutCubic(clamp01((h - As) / (rt + dt)));
    const y = T * lerp(0.55, particleAlphaTarget(), w);
    if (y < 0.01) return;

    for (const k of alphaBuckets) k.length = 0;
    for (const k of particles) {
      const E = clamp01((h - As - k.delay * rt) / dt);
      const L = easeOutCubic(E);
      const Is =
        E >= 1
          ? 1 + 0.006 * Math.sin(h * 0.0011 + k.delay * 12.56)
          : lerp(k.scatter, 1, L);
      const Rs = k.x * i + k.z * M;
      const zs = -k.x * M + k.z * i;
      const Ns = k.y * z - zs * H;
      const Ys = k.y * H + zs * z;
      const Us = (Ys + 1) / 2;
      const Xs = nt / (nt + Ys);
      const ft = (0.12 + Us * 0.78) * lerp(0.55, 1, L) * y;
      if (ft < 0.008) continue;
      const Pt = Math.min(Ks - 1, Math.floor((ft / Lt) * Ks));
      alphaBuckets[Pt].push(
        v + Rs * p * Is * Xs,
        m - Ns * p * Is * Xs,
        (0.55 + Us * 0.95) * lerp(0.5, 1, L)
      );
    }
    ctx.fillStyle = COLORS.particle;
    for (let k = 0; k < Ks; k++) {
      const E = alphaBuckets[k];
      if (!E.length) continue;
      ctx.globalAlpha = ((k + 0.5) / Ks) * Lt;
      ctx.beginPath();
      for (let L = 0; L < E.length; L += 3) {
        ctx.moveTo(E[L] + E[L + 2], E[L + 1]);
        ctx.arc(E[L], E[L + 1], E[L + 2], 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // mount logos into stage
  function mountLogos() {
    activeModels = ALL_MODELS.slice(0, isMobile() ? 6 : 8);
    logoStageEl.innerHTML = "";
    logoEls = activeModels.map((r) => {
      const el = document.createElement("div");
      el.className = "hs-logo";
      el.innerHTML =
        '<span class="hs-logo-badge"><svg viewBox="0 0 24 24"><path d="' +
        r.path +
        '"></path></svg></span><span class="hs-logo-name">' +
        r.name +
        "</span>";
      logoStageEl.appendChild(el);
      return el;
    });
  }

  // Tt — update logo DOM positions (spin stick + radial fly-out)
  function updateLogos(l: number) {
    const hostSize = getHostSize();
    const r = Math.hypot(hostSize.w, hostSize.h);
    for (let p = 0; p < activeModels.length; p++) {
      const v = logoEls[p];
      if (!v) continue;
      const m = LOGO_ANCHORS[p];
      let i;
      let M;
      let z;
      let H;
      if (l < vs) {
        // stick to globe — match drawGlobe projection frame
        const cx = hostSize.w / 2;
        const cy = hostSize.h / 2;
        const R = introRadius();
        projFront.translate([cx, cy]).scale(R);
        const T = clamp01((l - jt - p * 45) / 320);
        if (T <= 0) {
          v.style.opacity = "0";
          continue;
        }
        const w = projectLonLat(m.lon, m.lat);
        const y = (w.depth + 1) / 2;
        i = w.x;
        M = w.y;
        z = (0.72 + 0.42 * y) * lerp(0.3, 1, easeOutBackish(T));
        H = T * (0.3 + 0.7 * y);
      } else if (l < As + 400) {
        // radial fly-out — original: if (!ws) hide
        if (!logoFly) {
          v.style.opacity = "0";
          continue;
        }
        const T = clamp01((l - vs) / 560);
        const w = logoFly[p];
        if (!w) {
          v.style.opacity = "0";
          continue;
        }
        const y = easeInCubic(T);
        i = w.x + w.dx * r * 0.5 * y;
        M = w.y + w.dy * r * 0.5 * y;
        z = (0.72 + 0.42 * w.d01) * (1 + 0.3 * y);
        H = (0.3 + 0.7 * w.d01) * (1 - T);
      } else {
        v.style.opacity = "0";
        continue;
      }
      v.style.transform =
        "translate3d(" +
        i +
        "px, " +
        M +
        "px, 0) translate(-50%, -50%) scale(" +
        z +
        ")";
      v.style.opacity = String(H);
    }
  }

  function revealPage() {
    if (revealed) return;
    revealed = true;
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
    document.body.classList.remove("is-intro-lock");
    // pointer-events off on backdrop only; keep logos fixed until intro teardown
    if (backdropEl) backdropEl.style.pointerEvents = "none";
    pageEl.classList.add("is-revealed");
    // NOTE: do NOT remove hs-stage.is-fixed here.
    // Original keeps is-fixed while ps=true until h >= vs+Mt.
  }

  function tearDownIntro() {
    // original: Os=!0, ps.value=!1 — remove intro canvas & backdrop
    if (introTornDown) return;
    introTornDown = true;
    showIntro = false;
    markIntroSeen();
    if (backdropEl) backdropEl.style.display = "none";
    if (canvasIntroEl) canvasIntroEl.style.display = "none";
    intro = null;
    // ps=false => stage loses is-fixed
    logoStageEl.classList.remove("is-fixed");
    for (const el of logoEls) if (el) el.style.opacity = "0";
    resizeCanvases();
  }

  // vt — main loop (strictly mirrors original control flow)
  function frame(l: number) {
    rafId = requestAnimationFrame(frame);
    if (startTs < 0) {
      startTs = l;
      lastTs = l;
    }
    const h = l - startTs + timeOffset;
    const r = Math.min(50, l - lastTs || 16);
    lastTs = l;

    // freeze rotate during shatter: original p = h>=vs && h<$
    const p = h >= vs && h < $;

    // land fade-in
    if (land && landReveal < 1) landReveal = Math.min(1, landReveal + r / 450);

    // spin speed
    const v = h < vs ? Ut * (1 - smoothstep(h, vs - 420, vs - 120)) : Xt;
    yawDeg += (v * r) / 1000;
    if (!p) {
      projFront.rotate([-yawDeg, ht]);
      projBack.rotate([-yawDeg + 180, -ht]);
    }

    // reveal page
    if (!revealed && h >= Yt) revealPage();

    // tear down intro DOM after shatter fully done
    if (!introTornDown && h >= $) tearDownIntro();

    // intro canvas draw
    if (showIntro && intro) {
      const m = intro;
      m.ctx.clearRect(0, 0, m.w, m.h);
      if (h < vs) {
        drawGlobe(m, m.w / 2, m.h / 2, introRadius(), at);
        // prepare shatter just before end of spin
        if (shards == null && h >= vs - 100) buildShatter();
      } else {
        if (shards == null) buildShatter();
        const i = clamp01((h - vs) / Mt);
        drawGlobe(
          m,
          m.w / 2,
          m.h / 2,
          introRadius(),
          at * (1 - smoothstep(i, 0, 0.3)),
          true,
          false
        );
        drawShards(m, i);
        // only backdrop fades (original); canvas stays opaque while drawing shatter
        if (backdropEl) {
          backdropEl.style.opacity = String(1 - smoothstep(i, 0.1, 0.75));
        }
      }
    }

    // main particle canvas
    if (main) {
      const m = main;
      m.ctx.clearRect(0, 0, m.w, m.h);
      if (h >= As) {
        const i = easeInOutCubic(clamp01((h - As) / (rt + dt)));
        drawWireSphere(m, mainRadius(), 0.13 * particleAlphaTarget() * i);
        drawParticles(m, h);
      }
    }

    // logos: update until As+450, then force hide once
    if (h >= As + 450) {
      if (!logosForceHidden) {
        logosForceHidden = true;
        for (const m of logoEls) if (m) m.style.opacity = "0";
      }
    } else {
      // during spin, ensure projection is current for logo stick
      // (during shatter rotate is frozen, logoFly is used)
      if (h < vs) {
        projFront.rotate([-yawDeg, ht]);
      }
      updateLogos(h);
    }
  }

  function setIntroChrome(on: boolean) {
    showIntro = on;
    if (backdropEl) {
      backdropEl.style.display = on ? "block" : "none";
      backdropEl.style.opacity = "1";
      backdropEl.style.pointerEvents = on ? "auto" : "none";
    }
    if (canvasIntroEl) {
      canvasIntroEl.style.display = on ? "block" : "none";
      canvasIntroEl.style.opacity = "1";
    }
    logoStageEl.classList.toggle("is-fixed", on);
    if (on) {
      document.body.classList.add("is-intro-lock");
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
    } else {
      document.body.classList.remove("is-intro-lock");
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
    }
  }

  function start(forceIntro: boolean) {
    cancelAnimationFrame(rafId);
    startTs = -1;
    lastTs = 0;
    yawDeg = 0;
    landReveal = land ? 1 : 0;
    shards = null;
    restLand = null;
    logoFly = null;
    logosForceHidden = false;
    revealed = false;
    introTornDown = false;

    pageEl.classList.remove("is-revealed");
    setIntroChrome(forceIntro);

    if (forceIntro) {
      timeOffset = 0;
      loadEarth();
    } else {
      timeOffset = As;
      revealPage();
      tearDownIntro();
    }

    mountLogos();
    intro = forceIntro ? makeCanvasState(canvasIntroEl) : null;
    main = makeCanvasState(canvasMainEl);
    particles = fibonacciSphere(isMobile() ? 950 : 1700);
    resizeCanvases();
    rafId = requestAnimationFrame(frame);
  }

  function destroy() {
    cancelAnimationFrame(rafId);
    resizeObserver?.disconnect();
    window.removeEventListener("resize", resizeCanvases);
    document.body.classList.remove("is-intro-lock");
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
  }

  function replay() {
    clearIntroSeen();
    start(true);
  }

  function skip() {
    markIntroSeen();
    start(false);
  }

  const resizeObserver =
    typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => resizeCanvases())
      : null;
  resizeObserver?.observe(hostEl);
  window.addEventListener("resize", resizeCanvases);

  return { start, destroy, replay, skip };
}
