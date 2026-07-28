export type MoonMorphShape = "moon-sun" | "heart-pulse" | "starfish-bounce";

export type MoonMorphController = {
  replay: () => void;
  setShape: (shape: MoonMorphShape) => void;
  getShape: () => MoonMorphShape;
  destroy: () => void;
};

type ParticleKind = "moon" | "sun" | "star" | "heart" | "starfish";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  mx: number;
  my: number;
  tx: number;
  ty: number;
  kind: ParticleKind;
  sx: number;
  sy: number;
  size: number;
  baseSize: number;
  delay: number;
  alpha: number;
  phase: number;
};

type Point = {
  x: number;
  y: number;
  kind?: ParticleKind;
  sx?: number;
  sy?: number;
};

type Tier = {
  name: string;
  particleScale: number;
  visualScale: number;
  connectionDistance: number;
  formationRatio: number;
};

function pickTier(width: number): Tier {
  if (width >= 1280) {
    return {
      name: "desktop",
      particleScale: 1.0,
      visualScale: 1.0,
      connectionDistance: 22,
      formationRatio: 0.34,
    };
  }
  if (width >= 768) {
    return {
      name: "tablet",
      particleScale: 1.0,
      visualScale: 0.72,
      connectionDistance: 16,
      formationRatio: 0.4,
    };
  }
  return {
    name: "mobile",
    particleScale: 1.0,
    visualScale: 0.48,
    connectionDistance: 11,
    formationRatio: 0.46,
  };
}

function ease(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOut(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

function rotated(p: { x: number; y: number }, angle: number) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

function heartParam(t: number) {
  const x = 16 * Math.pow(Math.sin(t), 3);
  const y = -(
    13 * Math.cos(t) -
    5 * Math.cos(2 * t) -
    2 * Math.cos(3 * t) -
    Math.cos(4 * t)
  );
  return { x, y };
}

export function createMoonMorph(options: {
  hostEl: HTMLElement;
  canvasEl: HTMLCanvasElement;
  text?: string;
  dark?: boolean;
  shape?: MoonMorphShape;
}): MoonMorphController {
  const { hostEl, canvasEl } = options;
  const text = options.text ?? "WXIAPI";
  let shape: MoonMorphShape = options.shape ?? "moon-sun";
  const ctx = canvasEl.getContext("2d");
  if (!ctx) {
    return {
      replay: () => {},
      setShape: () => {},
      getShape: () => shape,
      destroy: () => {},
    };
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let W = 0;
  let H = 0;
  let cx = 0;
  let cy = 0;
  let scale = 0;
  let tier = pickTier(hostEl.getBoundingClientRect().width || window.innerWidth);
  let connectionDistance = tier.connectionDistance;
  let particleScale = tier.particleScale;
  let visualScale = tier.visualScale;

  const themeMq = window.matchMedia?.("(prefers-color-scheme: dark)");
  let darkNow =
    options.dark !== undefined
      ? Boolean(options.dark)
      : Boolean(themeMq?.matches);
  let dotRGB = darkNow ? "232, 232, 235" : "20, 20, 24";
  let lineRGB = darkNow ? "200, 200, 205" : "30, 30, 36";

  let particles: Particle[] = [];
  let N = 0;
  let textMinX = -100;
  let textMaxX = 100;
  let sunCenterMx = 0;
  let sunCenterMy = 0;

  const T_CONVERGE = 1400;
  const T_HOLD_BEFORE_ROTATE = 80;
  const T_ROTATE = 1000;
  const T_MORPH = 600;
  const T_HOLD_AFTER_MORPH = 220;
  const T_WAVE_CUT = 950;
  const T_FINAL_ROT = (-Math.PI * 2) / 3;
  const T_SUN_SPIN = (Math.PI * 4) / 3;

  const HEART_PULSE_AMP = 0.12;
  const HEART_SHAKE_AMP = 0.018;
  const HEART_BEATS = 2.2;

  const STAR_HOPS = 3;
  const STAR_HOP_HEIGHT = 0.2;
  const STAR_SQUASH = 0.14;
  const STAR_TILT = 0.1;

  let WAVE_BAND_X = 1;
  let WAVE_AMPLITUDE = 1;
  let WAVE_LINE_BAND = 6;

  let heartHit: CanvasRenderingContext2D | null = null;
  let heartK = 1;

  const prefersReducedMotion =
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

  let T0 = performance.now();
  let rafId: number | null = null;
  let stopped = false;
  let currentWaveX = -Infinity;
  let destroyed = false;

  function resize() {
    const rect = hostEl.getBoundingClientRect();
    W = Math.max(1, Math.floor(rect.width));
    H = Math.max(1, Math.floor(rect.height));
    canvasEl.width = Math.floor(W * dpr);
    canvasEl.height = Math.floor(H * dpr);
    canvasEl.style.width = `${W}px`;
    canvasEl.style.height = `${H}px`;
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx = W / 2;
    cy = H / 2;
    scale = Math.min(W, H) * tier.formationRatio;
  }

  function ensureHeartHitPath() {
    if (!heartHit) {
      const c = document.createElement("canvas");
      c.width = 1;
      c.height = 1;
      heartHit = c.getContext("2d");
    }
    if (!heartHit) return;
    heartHit.beginPath();
    for (let i = 0; i <= 360; i++) {
      const t = (i / 360) * Math.PI * 2;
      const p = heartParam(t);
      if (i === 0) heartHit.moveTo(p.x, p.y);
      else heartHit.lineTo(p.x, p.y);
    }
    heartHit.closePath();
  }

  function generateMoonTargets(): Point[] {
    const out: Point[] = [];

    const moonOuterR = scale * 0.92;
    const moonCutR = scale * 0.78;
    const moonCutOX = scale * 0.32;
    const moonCutOY = 0;

    const moonTarget = Math.round(750 * particleScale);
    let moonAdded = 0;
    let moonAttempts = 0;
    while (moonAdded < moonTarget && moonAttempts < moonTarget * 10) {
      moonAttempts++;
      const ma = Math.random() * Math.PI * 2;
      const mr = Math.sqrt(Math.random()) * moonOuterR;
      const mxr = Math.cos(ma) * mr;
      const myr = Math.sin(ma) * mr;
      const dxc = mxr - moonCutOX;
      const dyc = myr - moonCutOY;
      if (dxc * dxc + dyc * dyc < moonCutR * moonCutR) continue;
      out.push({ x: mxr, y: myr, kind: "moon" });
      moonAdded++;
    }

    const sunCx = scale * 0.32;
    const sunCy = 0;
    const sunR = scale * 0.17;

    const sunDiskN = Math.round(150 * particleScale);
    for (let s = 0; s < sunDiskN; s++) {
      const sa = Math.random() * Math.PI * 2;
      const sr = Math.sqrt(Math.random()) * sunR;
      const sox = Math.cos(sa) * sr;
      const soy = Math.sin(sa) * sr;
      out.push({
        x: sunCx + sox,
        y: sunCy + soy,
        kind: "sun",
        sx: sox,
        sy: soy,
      });
    }

    const rayCount = 8;
    const rayInner = scale * 0.185;
    const rayOuter = scale * 0.235;
    const dotsPerRay = Math.max(2, Math.round(4 * particleScale));
    for (let ri = 0; ri < rayCount; ri++) {
      const rayAng = (ri / rayCount) * Math.PI * 2 + Math.PI / 16;
      for (let rd = 0; rd < dotsPerRay; rd++) {
        const rt = rd / Math.max(1, dotsPerRay - 1);
        const rr = rayInner + rt * (rayOuter - rayInner);
        const ox = Math.cos(rayAng) * rr;
        const oy = Math.sin(rayAng) * rr;
        out.push({
          x: sunCx + ox,
          y: sunCy + oy,
          kind: "sun",
          sx: ox,
          sy: oy,
        });
      }
    }

    const starsConfig = [
      { cx: scale * 0.95, cy: scale * 0.22, r: scale * 0.022, baseN: 12 },
      { cx: -scale * 0.4, cy: scale * 0.92, r: scale * 0.02, baseN: 10 },
      { cx: scale * 0.35, cy: -scale * 0.95, r: scale * 0.018, baseN: 8 },
    ];
    for (let si = 0; si < starsConfig.length; si++) {
      const st = starsConfig[si];
      const stN = Math.max(3, Math.round(st.baseN * particleScale));
      for (let sk = 0; sk < stN; sk++) {
        const ka = Math.random() * Math.PI * 2;
        const kr = Math.sqrt(Math.random()) * st.r;
        out.push({
          x: st.cx + Math.cos(ka) * kr,
          y: st.cy + Math.sin(ka) * kr,
          kind: "star",
        });
      }
    }

    return out;
  }

  function generateHeartTargets(): Point[] {
    const out: Point[] = [];
    ensureHeartHitPath();
    const rawHalfW = 16;
    const rawHalfH = 17;
    heartK = (scale * 0.88) / Math.max(rawHalfW, rawHalfH);

    const target = Math.round(920 * particleScale);
    let added = 0;
    let attempts = 0;
    const maxAttempts = target * 24;

    while (added < target && attempts < maxAttempts) {
      attempts++;
      const nx = (Math.random() * 2 - 1) * rawHalfW;
      const ny = (Math.random() * 2 - 1) * rawHalfH;
      if (!heartHit?.isPointInPath(nx, ny)) continue;

      const edgeBias = Math.random();
      if (edgeBias < 0.18) {
        const d =
          (nx * nx) / (rawHalfW * rawHalfW) + (ny * ny) / (rawHalfH * rawHalfH);
        if (d < 0.12) continue;
      }

      out.push({
        x: nx * heartK,
        y: ny * heartK,
        kind: "heart",
        sx: nx * heartK,
        sy: ny * heartK,
      });
      added++;
    }

    const outlineN = Math.round(180 * particleScale);
    for (let i = 0; i < outlineN; i++) {
      const t = (i / outlineN) * Math.PI * 2;
      const p = heartParam(t);
      const jitter = 0.92 + Math.random() * 0.08;
      out.push({
        x: p.x * heartK * jitter,
        y: p.y * heartK * jitter,
        kind: "heart",
        sx: p.x * heartK,
        sy: p.y * heartK,
      });
    }

    return out;
  }

  function starfishRadius(theta: number, arms = 5) {
    const lobe = 0.5 + 0.5 * Math.cos(arms * theta);
    return 0.42 + 0.58 * Math.pow(lobe, 1.65);
  }

  function generateStarfishTargets(): Point[] {
    const out: Point[] = [];
    const R = scale * 0.9;
    const arms = 5;
    const orient = -Math.PI / 2;

    const target = Math.round(900 * particleScale);
    let added = 0;
    let attempts = 0;
    const maxAttempts = target * 18;

    while (added < target && attempts < maxAttempts) {
      attempts++;
      const ang = Math.random() * Math.PI * 2;
      const rim = starfishRadius(ang, arms);
      const rr = Math.sqrt(Math.random()) * rim;
      if (rr < 0.22 && Math.random() < 0.35) continue;
      const x = Math.cos(ang + orient) * rr * R;
      const y = Math.sin(ang + orient) * rr * R;
      out.push({ x, y, kind: "starfish", sx: x, sy: y });
      added++;
    }

    const outlineN = Math.round(220 * particleScale);
    for (let i = 0; i < outlineN; i++) {
      const ang = (i / outlineN) * Math.PI * 2;
      const rim = starfishRadius(ang, arms);
      const jitter = 0.94 + Math.random() * 0.08;
      const x = Math.cos(ang + orient) * rim * R * jitter;
      const y = Math.sin(ang + orient) * rim * R * jitter;
      out.push({ x, y, kind: "starfish", sx: x, sy: y });
    }

    const coreN = Math.round(90 * particleScale);
    for (let i = 0; i < coreN; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * 0.28;
      out.push({
        x: Math.cos(ang + orient) * rr * R,
        y: Math.sin(ang + orient) * rr * R,
        kind: "starfish",
      });
    }

    return out;
  }

  function generateShapeTargets(): Point[] {
    if (shape === "heart-pulse") return generateHeartTargets();
    if (shape === "starfish-bounce") return generateStarfishTargets();
    return generateMoonTargets();
  }

  function generateTextTargets(label: string, count: number) {
    const oc = document.createElement("canvas");
    const ow = 1000;
    const oh = 240;
    oc.width = ow;
    oc.height = oh;
    const octx = oc.getContext("2d");
    if (!octx) {
      const fallbackOut: { x: number; y: number }[] = [];
      for (let ii = 0; ii < count; ii++) {
        fallbackOut.push({
          x: (Math.random() - 0.5) * scale * 1.6,
          y: (Math.random() - 0.5) * scale * 0.3,
        });
      }
      return fallbackOut;
    }

    octx.fillStyle = "#fff";
    octx.fillRect(0, 0, ow, oh);
    octx.fillStyle = "#000";
    octx.font =
      '900 170px "Arial Black", "Helvetica Neue", "PingFang SC", system-ui, sans-serif';
    octx.textBaseline = "middle";
    octx.textAlign = "center";
    octx.fillText(label, ow / 2, oh / 2);

    let data: ImageData["data"];
    try {
      data = octx.getImageData(0, 0, ow, oh).data;
    } catch {
      const fallbackOut: { x: number; y: number }[] = [];
      for (let ii = 0; ii < count; ii++) {
        fallbackOut.push({
          x: (Math.random() - 0.5) * scale * 1.6,
          y: (Math.random() - 0.5) * scale * 0.3,
        });
      }
      return fallbackOut;
    }

    const step = 4;
    const candidates: { x: number; y: number }[] = [];
    for (let y = 0; y < oh; y += step) {
      for (let x = 0; x < ow; x += step) {
        const idx = (y * ow + x) * 4;
        const rr = data[idx];
        const gg = data[idx + 1];
        const bb = data[idx + 2];
        if (rr + gg + bb < 200) {
          candidates.push({ x: x - ow / 2, y: y - oh / 2 });
        }
      }
    }

    let targetW: number;
    if (W >= 1280) targetW = Math.min(W * 0.58, 1240);
    else if (W >= 768) targetW = W * 0.68;
    else targetW = W * 1.4;
    const k2 = targetW / ow;
    for (let ci = 0; ci < candidates.length; ci++) {
      candidates[ci].x *= k2;
      candidates[ci].y *= k2;
    }

    for (let s = candidates.length - 1; s > 0; s--) {
      const ri = Math.floor(Math.random() * (s + 1));
      const tmp = candidates[s];
      candidates[s] = candidates[ri];
      candidates[ri] = tmp;
    }

    const out: { x: number; y: number }[] = [];
    if (candidates.length === 0) {
      for (let ee = 0; ee < count; ee++) out.push({ x: 0, y: 0 });
      return out;
    }
    for (let ti = 0; ti < count; ti++) {
      out.push(candidates[ti % candidates.length]);
    }
    return out;
  }

  function rebuildParticles() {
    tier = pickTier(W);
    connectionDistance = tier.connectionDistance;
    particleScale = tier.particleScale;
    visualScale = tier.visualScale;
    scale = Math.min(W, H) * tier.formationRatio;
    WAVE_BAND_X = scale * 0.07;
    WAVE_AMPLITUDE = scale * 0.07;
    WAVE_LINE_BAND = Math.max(3, 6 * visualScale);

    const shapeTargets = generateShapeTargets();
    if (shape === "moon-sun") {
      const seedAngle = Math.random() * Math.PI * 2;
      for (let ri2 = 0; ri2 < shapeTargets.length; ri2++) {
        const rotXY = rotated(shapeTargets[ri2], seedAngle);
        shapeTargets[ri2].x = rotXY.x;
        shapeTargets[ri2].y = rotXY.y;
      }
    }

    N = shapeTargets.length;
    const textTargets = generateTextTargets(text, N);

    textMinX = Infinity;
    textMaxX = -Infinity;
    for (let bi = 0; bi < textTargets.length; bi++) {
      const tt = textTargets[bi];
      if (tt.x < textMinX) textMinX = tt.x;
      if (tt.x > textMaxX) textMaxX = tt.x;
    }
    if (!isFinite(textMinX)) {
      textMinX = -100;
      textMaxX = 100;
    }

    particles = new Array(N);
    for (let pi = 0; pi < N; pi++) {
      const ang = Math.random() * Math.PI * 2;
      const startR = Math.max(W, H) * (0.55 + Math.random() * 0.35);
      const srcKind = (shapeTargets[pi].kind as ParticleKind) || "moon";
      const srcSx = shapeTargets[pi].sx;
      const srcSy = shapeTargets[pi].sy;
      const baseSize = Math.max(
        0.4,
        (0.7 + Math.random() * 1.1) * visualScale,
      );
      particles[pi] = {
        x: cx + Math.cos(ang) * startR,
        y: cy + Math.sin(ang) * startR,
        vx: 0,
        vy: 0,
        mx: shapeTargets[pi].x,
        my: shapeTargets[pi].y,
        tx: textTargets[pi].x,
        ty: textTargets[pi].y,
        kind: srcKind,
        sx: typeof srcSx === "number" ? srcSx : 0,
        sy: typeof srcSy === "number" ? srcSy : 0,
        size: baseSize,
        baseSize,
        delay: Math.random() * 220,
        alpha: 0,
        phase: Math.random() * Math.PI * 2,
      };
    }

    sunCenterMx = 0;
    sunCenterMy = 0;
    let sunCount = 0;
    for (let sci = 0; sci < N; sci++) {
      if (particles[sci].kind === "sun") {
        sunCenterMx += particles[sci].mx - particles[sci].sx;
        sunCenterMy += particles[sci].my - particles[sci].sy;
        sunCount++;
      }
    }
    if (sunCount > 0) {
      sunCenterMx /= sunCount;
      sunCenterMy /= sunCount;
    }
  }

  function drawConnections() {
    const D = connectionDistance;
    const D2 = D * D;
    const grid: Record<string, Particle[]> = {};
    const cellSize = D;
    for (let i = 0; i < N; i++) {
      const p = particles[i];
      if (p.alpha < 0.25) continue;
      const gx = Math.floor(p.x / cellSize);
      const gy = Math.floor(p.y / cellSize);
      const key = `${gx},${gy}`;
      (grid[key] = grid[key] || []).push(p);
    }

    ctx!.lineWidth = Math.max(0.3, 0.6 * visualScale);

    const waveCutting = currentWaveX !== -Infinity;
    const waveLeftEdge = waveCutting ? currentWaveX - WAVE_LINE_BAND : 0;
    const waveRightEdge = waveCutting ? currentWaveX + WAVE_LINE_BAND : 0;

    for (let j = 0; j < N; j++) {
      const pa = particles[j];
      if (pa.alpha < 0.25) continue;
      const gx2 = Math.floor(pa.x / cellSize);
      const gy2 = Math.floor(pa.y / cellSize);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cell = grid[`${gx2 + dx},${gy2 + dy}`];
          if (!cell) continue;
          for (let ci = 0; ci < cell.length; ci++) {
            const pb = cell[ci];
            if (pb === pa) continue;
            if (pb.x < pa.x || (pb.x === pa.x && pb.y < pa.y)) continue;
            const ddx = pa.x - pb.x;
            const ddy = pa.y - pb.y;
            const d2 = ddx * ddx + ddy * ddy;
            if (d2 < D2) {
              if (waveCutting) {
                const lineMinX = pa.x < pb.x ? pa.x : pb.x;
                const lineMaxX = pa.x > pb.x ? pa.x : pb.x;
                if (lineMinX < waveRightEdge && lineMaxX > waveLeftEdge) {
                  continue;
                }
              }
              const lineAlpha =
                (1 - Math.sqrt(d2) / D) * 0.45 * Math.min(pa.alpha, pb.alpha);
              if (lineAlpha < 0.02) continue;
              ctx!.strokeStyle = `rgba(${lineRGB},${lineAlpha.toFixed(3)})`;
              ctx!.beginPath();
              ctx!.moveTo(pa.x, pa.y);
              ctx!.lineTo(pb.x, pb.y);
              ctx!.stroke();
            }
          }
        }
      }
    }
  }

  function heartMotion(sLocal: number, stage: string, tAbs: number) {
    let pulse = 1;
    let shakeX = 0;
    let shakeY = 0;

    if (stage === "converge" || stage === "pause") {
      pulse = 1;
    } else if (stage === "rotate") {
      const beat = sLocal * HEART_BEATS * Math.PI * 2;
      const thump = Math.pow(Math.max(0, Math.sin(beat)), 3);
      const thump2 =
        Math.pow(Math.max(0, Math.sin(beat * 2.05 + 0.35)), 4) * 0.55;
      pulse = 1 + HEART_PULSE_AMP * (thump + thump2);
      const vib = (thump + thump2) * scale * HEART_SHAKE_AMP;
      shakeX = Math.sin(tAbs * 0.062) * vib;
      shakeY = Math.cos(tAbs * 0.079) * vib * 0.85;
    } else {
      const residual = stage === "hold" ? 0.035 : 0.05;
      const ht = tAbs / 1000;
      pulse = 1 + Math.sin(ht * Math.PI * 2 * 1.35) * residual;
      shakeX = Math.sin(ht * 18) * scale * 0.004;
      shakeY = Math.cos(ht * 21) * scale * 0.0035;
    }

    return { pulse, shakeX, shakeY };
  }

  function starfishMotion(sLocal: number, stage: string, tAbs: number) {
    let hopY = 0;
    let scaleX = 1;
    let scaleY = 1;
    let rot = 0;

    if (stage === "converge" || stage === "pause") {
      return { hopY, scaleX, scaleY, rot };
    }

    if (stage === "rotate") {
      const u = sLocal * STAR_HOPS;
      const local = u - Math.floor(u);
      const lift = 4 * local * (1 - local);
      hopY = -scale * STAR_HOP_HEIGHT * lift;
      const land = Math.min(local, 1 - local);
      const squash = land < 0.14 ? 1 - land / 0.14 : 0;
      scaleX = 1 + STAR_SQUASH * squash;
      scaleY = 1 - STAR_SQUASH * 1.15 * squash + lift * 0.06;
      const hopIndex = Math.floor(u);
      const side = hopIndex % 2 === 0 ? 1 : -1;
      rot = side * STAR_TILT * Math.sin(local * Math.PI);
      return { hopY, scaleX, scaleY, rot };
    }

    const ht = tAbs / 1000;
    const residual = stage === "hold" ? 0.025 : 0.04;
    hopY = -scale * residual * Math.abs(Math.sin(ht * Math.PI * 2 * 1.5));
    scaleX = 1 + Math.sin(ht * 10) * 0.015;
    scaleY = 1 - Math.sin(ht * 10) * 0.012;
    rot = Math.sin(ht * 3.2) * 0.03;
    return { hopY, scaleX, scaleY, rot };
  }

  function step() {
    if (stopped || destroyed) return;
    const now = performance.now();
    const t = now - T0;
    let stage: string;
    let sLocal: number;

    const T1 = T_CONVERGE;
    const T2 = T1 + T_HOLD_BEFORE_ROTATE;
    const T3 = T2 + T_ROTATE;
    const T4 = T3 + T_MORPH;
    const T5 = T4 + T_HOLD_AFTER_MORPH;
    const T6 = T5 + T_WAVE_CUT;

    if (prefersReducedMotion) {
      stage = "hold";
      sLocal = 1;
    } else if (t < T1) {
      stage = "converge";
      sLocal = t / T_CONVERGE;
    } else if (t < T2) {
      stage = "pause";
      sLocal = 1;
    } else if (t < T3) {
      stage = "rotate";
      sLocal = (t - T2) / T_ROTATE;
    } else if (t < T4) {
      stage = "morph";
      sLocal = (t - T3) / T_MORPH;
    } else if (t < T5) {
      stage = "morphHold";
      sLocal = 1;
    } else if (t < T6) {
      stage = "waveCut";
      sLocal = (t - T5) / T_WAVE_CUT;
    } else {
      stage = "hold";
      sLocal = 1;
    }

    let moonAngle = 0;
    if (shape === "moon-sun") {
      if (stage === "converge" || stage === "pause") moonAngle = 0;
      else if (stage === "rotate") moonAngle = T_FINAL_ROT * ease(sLocal);
      else moonAngle = T_FINAL_ROT;
    }

    let sunSpin = 0;
    if (shape === "moon-sun") {
      if (stage === "rotate") sunSpin = T_SUN_SPIN * ease(sLocal);
      else if (
        stage === "morph" ||
        stage === "morphHold" ||
        stage === "waveCut" ||
        stage === "hold"
      ) {
        sunSpin = T_SUN_SPIN;
      }
    }

    let morphBlend = 0;
    if (stage === "morph") morphBlend = ease(sLocal);
    else if (
      stage === "morphHold" ||
      stage === "waveCut" ||
      stage === "hold"
    ) {
      morphBlend = 1;
    }

    let holdPulse = 1;
    if (stage === "hold" && !prefersReducedMotion && shape === "moon-sun") {
      const ht = (t - T6) / 1000;
      holdPulse = 1 + Math.sin((ht * Math.PI * 2) / 3.2) * 0.012;
    }

    const heart =
      shape === "heart-pulse"
        ? heartMotion(sLocal, stage, t)
        : { pulse: 1, shakeX: 0, shakeY: 0 };

    const star =
      shape === "starfish-bounce"
        ? starfishMotion(sLocal, stage, t)
        : { hopY: 0, scaleX: 1, scaleY: 1, rot: 0 };
    const starCos = Math.cos(star.rot);
    const starSin = Math.sin(star.rot);

    if (stage === "waveCut") {
      const waveStartAbs = cx + textMinX - scale * 0.1;
      const waveEndAbs = cx + textMaxX + scale * 0.1;
      currentWaveX =
        waveStartAbs + (waveEndAbs - waveStartAbs) * ease(sLocal);
    } else {
      currentWaveX = -Infinity;
    }

    let spring: number;
    let damp: number;
    if (stage === "converge") {
      spring = 0.05;
      damp = 0.78;
    } else if (stage === "morph") {
      spring = 0.18;
      damp = 0.72;
    } else if (stage === "waveCut") {
      spring = 0.3;
      damp = 0.62;
    } else if (
      (shape === "heart-pulse" || shape === "starfish-bounce") &&
      stage === "rotate"
    ) {
      spring = 0.28;
      damp = 0.64;
    } else {
      spring = 0.22;
      damp = 0.7;
    }

    ctx!.clearRect(0, 0, W, H);

    const fcosA = Math.cos(moonAngle);
    const fsinA = Math.sin(moonAngle);
    const scosA = Math.cos(sunSpin);
    const ssinA = Math.sin(sunSpin);

    for (let i = 0; i < N; i++) {
      const p = particles[i];
      let tx: number;
      let ty: number;

      if (stage === "converge") {
        const localElapsed = t - p.delay;
        if (localElapsed < 0) {
          tx = p.x + (cx - p.x) * 0.002;
          ty = p.y + (cy - p.y) * 0.002;
        } else if (shape === "heart-pulse") {
          tx = cx + p.mx * heart.pulse + heart.shakeX;
          ty = cy + p.my * heart.pulse + heart.shakeY;
        } else if (shape === "starfish-bounce") {
          const sx = p.mx * star.scaleX;
          const sy = p.my * star.scaleY;
          tx = cx + (sx * starCos - sy * starSin);
          ty = cy + (sx * starSin + sy * starCos) + star.hopY;
        } else {
          tx = cx + p.mx;
          ty = cy + p.my;
        }
      } else {
        let rmx: number;
        let rmy: number;

        if (shape === "heart-pulse") {
          const jx =
            Math.sin(t * 0.05 + p.phase) *
            scale *
            0.006 *
            (stage === "rotate" ? 1 : 0.35);
          const jy =
            Math.cos(t * 0.057 + p.phase * 1.3) *
            scale *
            0.006 *
            (stage === "rotate" ? 1 : 0.35);
          rmx = p.mx * heart.pulse + heart.shakeX + jx;
          rmy = p.my * heart.pulse + heart.shakeY + jy;
        } else if (shape === "starfish-bounce") {
          const sx = p.mx * star.scaleX;
          const sy = p.my * star.scaleY;
          rmx = sx * starCos - sy * starSin;
          rmy = sx * starSin + sy * starCos + star.hopY;
        } else if (p.kind === "sun") {
          const scXrel = sunCenterMx;
          const scYrel = sunCenterMy;
          const rotScX = scXrel * fcosA - scYrel * fsinA;
          const rotScY = scXrel * fsinA + scYrel * fcosA;
          const spinSx = p.sx * scosA - p.sy * ssinA;
          const spinSy = p.sx * ssinA + p.sy * scosA;
          rmx = rotScX + spinSx;
          rmy = rotScY + spinSy;
        } else {
          rmx = p.mx * fcosA - p.my * fsinA;
          rmy = p.mx * fsinA + p.my * fcosA;
        }

        if (stage === "pause" || stage === "rotate") {
          tx = cx + rmx;
          ty = cy + rmy;
        } else {
          const textPulse = shape === "moon-sun" ? holdPulse : 1;
          tx = cx + (rmx * (1 - morphBlend) + p.tx * textPulse * morphBlend);
          ty = cy + (rmy * (1 - morphBlend) + p.ty * textPulse * morphBlend);
        }
      }

      if (stage === "waveCut" && currentWaveX !== -Infinity) {
        const distFromWave = tx - currentWaveX;
        if (Math.abs(distFromWave) < WAVE_BAND_X) {
          let pushF = 1 - Math.abs(distFromWave) / WAVE_BAND_X;
          pushF = pushF * pushF;
          const yRel = ty - cy;
          const dirSign =
            yRel === 0 ? (p.x > tx ? 1 : -1) : yRel > 0 ? 1 : -1;
          ty += dirSign * pushF * WAVE_AMPLITUDE;
        }
      }

      const dx = tx - p.x;
      const dy = ty - p.y;
      p.vx = (p.vx + dx * spring) * damp;
      p.vy = (p.vy + dy * spring) * damp;
      p.x += p.vx;
      p.y += p.vy;

      let alpha: number;
      if (stage === "converge") {
        alpha = Math.max(0, Math.min(1, easeOut(sLocal) * 1.1));
      } else {
        alpha = 1;
      }
      p.alpha = alpha;
      p.size = p.baseSize;
    }

    drawConnections();

    for (let di = 0; di < N; di++) {
      const pp = particles[di];
      if (pp.alpha < 0.02) continue;
      ctx!.fillStyle = `rgba(${dotRGB},${pp.alpha.toFixed(3)})`;
      ctx!.beginPath();
      ctx!.arc(pp.x, pp.y, pp.size, 0, Math.PI * 2);
      ctx!.fill();
    }

    rafId = requestAnimationFrame(step);
  }

  function start() {
    stopped = false;
    T0 = performance.now();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(step);
  }

  function stop() {
    stopped = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function play() {
    resize();
    rebuildParticles();
    start();
  }

  const onResize = () => {
    const prevW = W;
    const prevH = H;
    resize();
    if (prevW !== W || prevH !== H) {
      cx = W / 2;
      cy = H / 2;
    }
  };

  const onTheme = () => {
    if (options.dark !== undefined) return;
    darkNow = themeMq?.matches ?? false;
    dotRGB = darkNow ? "232, 232, 235" : "20, 20, 24";
    lineRGB = darkNow ? "200, 200, 205" : "30, 30, 36";
  };
  themeMq?.addEventListener?.("change", onTheme);

  window.addEventListener("resize", onResize);
  const ro = new ResizeObserver(onResize);
  ro.observe(hostEl);

  play();

  return {
    replay() {
      if (destroyed) return;
      play();
    },
    setShape(next) {
      if (destroyed) return;
      shape = next;
      play();
    },
    getShape() {
      return shape;
    },
    destroy() {
      destroyed = true;
      stop();
      window.removeEventListener("resize", onResize);
      themeMq?.removeEventListener?.("change", onTheme);
      ro.disconnect();
    },
  };
}
