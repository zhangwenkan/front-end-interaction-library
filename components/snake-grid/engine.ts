/** WXIAPI snake-bg: grid snakes + chompers + burst fragments. */

export type SnakeGridController = {
  setDensity: (density: number) => void;
  replay: () => void;
  destroy: () => void;
};

export type SnakeGridOptions = {
  hostEl: HTMLElement;
  canvasEl: HTMLCanvasElement;
  /** density >= 2 → 2 chompers + 4 snakes; else 1 chomper + 3 snakes */
  density?: number;
};

type RGB = readonly [number, number, number];
type Dir = readonly [number, number];

const SNAKE_COLORS: RGB[] = [
  [36, 87, 214],
  [107, 77, 255],
  [255, 124, 58],
  [22, 169, 133],
];
const CHOMPER_COLOR: RGB = [255, 189, 68];
const CELL = 40;
const DEFAULT_SNAKE_COUNT = 3;
const DIRS: Dir[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

function rgba(color: RGB, alpha: number) {
  return `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`;
}

function dist2(ax: number, ay: number, bx: number, by: number) {
  return (ax - bx) ** 2 + (ay - by) ** 2;
}

class Snake {
  w: number;
  h: number;
  cell = CELL;
  maxLen: number;
  x: number;
  y: number;
  dir: Dir;
  tickInterval: number;
  tickCount = 0;
  points: Array<[number, number]>;
  colorBase: RGB;
  alive = true;

  constructor(
    w: number,
    h: number,
    colorBase: RGB,
    x: number | null = null,
    y: number | null = null,
  ) {
    this.w = w;
    this.h = h;
    this.maxLen = 12 + Math.floor(Math.random() * 10);
    this.x =
      x ?? Math.floor(Math.random() * Math.max(1, w / this.cell)) * this.cell;
    this.y =
      y ?? Math.floor(Math.random() * Math.max(1, h / this.cell)) * this.cell;
    this.dir = DIRS[Math.floor(Math.random() * 4)]!;
    this.tickInterval = 5 + Math.floor(Math.random() * 4);
    this.points = [[this.x, this.y]];
    this.colorBase = colorBase;
  }

  get headX() {
    return this.x;
  }

  get headY() {
    return this.y;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  step() {
    if (!this.alive) return;
    this.tickCount += 1;
    if (this.tickCount < this.tickInterval) return;
    this.tickCount = 0;

    if (Math.random() < 0.18) {
      const left: Dir = [-this.dir[1], this.dir[0]];
      const right: Dir = [this.dir[1], -this.dir[0]];
      this.dir = Math.random() < 0.5 ? left : right;
    }

    this.x += this.dir[0] * this.cell;
    this.y += this.dir[1] * this.cell;
    if (this.x < -this.cell) this.x = this.w;
    if (this.x > this.w) this.x = -this.cell;
    if (this.y < -this.cell) this.y = this.h;
    if (this.y > this.h) this.y = -this.cell;

    this.points.push([this.x, this.y]);
    if (this.points.length > this.maxLen) this.points.shift();
  }

  chompFromHead() {
    if (this.points.length > 0) {
      this.points.pop();
      if (this.points.length > 0) {
        const last = this.points[this.points.length - 1]!;
        this.x = last[0];
        this.y = last[1];
      }
    }
    if (this.points.length === 0) {
      this.alive = false;
      return true;
    }
    return false;
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (!this.alive || this.points.length < 1) return;
    const half = this.cell / 2;

    if (this.points.length >= 2) {
      ctx.setLineDash([3, 4]);
      ctx.lineCap = "round";
      ctx.lineWidth = 1.2;
      for (let i = 1; i < this.points.length; i += 1) {
        const alpha = (i / this.points.length) * 0.5;
        const [x0, y0] = this.points[i - 1]!;
        const [x1, y1] = this.points[i]!;
        ctx.strokeStyle = rgba(this.colorBase, alpha);
        ctx.beginPath();
        ctx.moveTo(x0 + half, y0 + half);
        ctx.lineTo(x1 + half, y1 + half);
        ctx.stroke();
      }
    }

    const [hx, hy] = this.points[this.points.length - 1]!;
    ctx.setLineDash([]);
    ctx.fillStyle = rgba(this.colorBase, 0.45);
    ctx.fillRect(
      hx + this.cell / 4,
      hy + this.cell / 4,
      this.cell / 2,
      this.cell / 2,
    );
    ctx.strokeStyle = rgba(this.colorBase, 0.7);
    ctx.lineWidth = 1;
    ctx.strokeRect(
      hx + this.cell / 4,
      hy + this.cell / 4,
      this.cell / 2,
      this.cell / 2,
    );
  }
}

class Chomper {
  w: number;
  h: number;
  cell = CELL;
  x: number;
  y: number;
  dir: Dir = [1, 0];
  chompPhase = 0;
  state: "resting" | "seeking" | "eating" = "resting";
  stateTimer = 30 + Math.floor(Math.random() * 30);
  target: Snake | null = null;
  moveInterval = 8;
  moveTick = 0;
  flash = 0;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.x = Math.floor(Math.random() * Math.max(1, w / this.cell)) * this.cell;
    this.y = Math.floor(Math.random() * Math.max(1, h / this.cell)) * this.cell;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  findTarget(snakes: Snake[]) {
    let best: Snake | null = null;
    let bestD = Infinity;
    for (const snake of snakes) {
      if (!snake.alive) continue;
      const d = dist2(this.x, this.y, snake.headX, snake.headY);
      if (d < bestD) {
        bestD = d;
        best = snake;
      }
    }
    return best;
  }

  step(snakes: Snake[]) {
    this.chompPhase = (this.chompPhase + 0.08) % (Math.PI * 2);
    if (this.flash > 0) this.flash -= 1;

    if (this.state === "resting") {
      this.stateTimer -= 1;
      if (this.stateTimer <= 0) {
        const target = this.findTarget(snakes);
        if (target) {
          this.target = target;
          this.state = "seeking";
        } else {
          this.stateTimer = 30;
        }
      }
      return;
    }

    if (this.state === "eating") {
      this.stateTimer -= 1;
      if (this.target && this.target.alive && this.stateTimer % 3 === 0) {
        this.target.chompFromHead();
      }
      if (this.stateTimer <= 0 || !this.target || !this.target.alive) {
        this.target = null;
        this.state = "resting";
        this.stateTimer = 45 + Math.floor(Math.random() * 60);
      }
      return;
    }

    if (!this.target || !this.target.alive) {
      this.state = "resting";
      this.stateTimer = 30;
      return;
    }

    this.moveTick += 1;
    if (this.moveTick < this.moveInterval) return;
    this.moveTick = 0;

    const tx = this.target.headX;
    const ty = this.target.headY;
    const dx = tx - this.x;
    const dy = ty - this.y;

    if (Math.abs(dx) <= this.cell && Math.abs(dy) <= this.cell) {
      this.state = "eating";
      this.stateTimer = 28;
      this.flash = 28;
      return;
    }

    let moved = false;
    if (Math.abs(dx) > Math.abs(dy)) {
      const sx = Math.sign(dx);
      if (sx !== 0) {
        this.dir = [sx, 0];
        this.x += sx * this.cell;
        moved = true;
      }
    }
    if (!moved) {
      const sy = Math.sign(dy);
      if (sy !== 0) {
        this.dir = [0, sy];
        this.y += sy * this.cell;
        moved = true;
      } else if (dx !== 0) {
        const sx = Math.sign(dx);
        this.dir = [sx, 0];
        this.x += sx * this.cell;
      }
    }

    if (this.x < -this.cell) this.x = this.w;
    if (this.x > this.w) this.x = -this.cell;
    if (this.y < -this.cell) this.y = this.h;
    if (this.y > this.h) this.y = -this.cell;
  }

  draw(ctx: CanvasRenderingContext2D) {
    const cx = this.x + this.cell / 2;
    const cy = this.y + this.cell / 2;
    const radius = this.cell * 0.42;
    const mouth = Math.abs(Math.sin(this.chompPhase)) * 0.55 + 0.06;

    let rot = 0;
    if (this.dir[0] === 1) rot = 0;
    else if (this.dir[0] === -1) rot = Math.PI;
    else if (this.dir[1] === 1) rot = Math.PI / 2;
    else if (this.dir[1] === -1) rot = -Math.PI / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    const alpha =
      this.flash > 0 && Math.floor(this.flash / 4) % 2 === 0 ? 0.95 : 0.72;
    ctx.fillStyle = rgba(CHOMPER_COLOR, alpha);
    ctx.strokeStyle = rgba(CHOMPER_COLOR, alpha + 0.1);
    ctx.lineWidth = 1;

    const size = radius * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo((size / 2) * Math.cos(mouth), (-size / 2) * Math.sin(mouth));
    ctx.lineTo(size / 2, -size / 2);
    ctx.lineTo(-size / 2, -size / 2);
    ctx.lineTo(-size / 2, size / 2);
    ctx.lineTo(size / 2, size / 2);
    ctx.lineTo((size / 2) * Math.cos(mouth), (size / 2) * Math.sin(mouth));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (this.state === "eating") {
      ctx.fillStyle = rgba(CHOMPER_COLOR, 0.6);
      ctx.beginPath();
      ctx.arc(size / 2 + 4, 0, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

type Fragment = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  life: number;
  decay: number;
  colorBase: RGB;
};

class Burst {
  fragments: Fragment[] = [];

  constructor(x: number, y: number) {
    const count = 6 + Math.floor(Math.random() * 5);
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.8 + Math.random() * 2.2;
      this.fragments.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.2,
        size: 3 + Math.random() * 4,
        life: 1,
        decay: 0.012 + Math.random() * 0.012,
        colorBase: SNAKE_COLORS[Math.floor(Math.random() * SNAKE_COLORS.length)]!,
      });
    }
  }

  isDone() {
    return this.fragments.length === 0;
  }

  step() {
    for (const f of this.fragments) {
      f.x += f.vx;
      f.y += f.vy;
      f.vx *= 0.97;
      f.vy *= 0.97;
      f.rot += f.vrot;
      f.life -= f.decay;
    }
    this.fragments = this.fragments.filter((f) => f.life > 0);
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.setLineDash([]);
    for (const f of this.fragments) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      const alpha = Math.max(0, f.life) * 0.75;
      ctx.fillStyle = rgba(f.colorBase, alpha);
      ctx.strokeStyle = rgba(f.colorBase, alpha * 1.2);
      ctx.lineWidth = 1;
      const s = f.size;
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.strokeRect(-s / 2, -s / 2, s, s);
      ctx.restore();
    }
  }
}

export function createSnakeGrid(
  options: SnakeGridOptions,
): SnakeGridController {
  const { hostEl, canvasEl } = options;
  let density = options.density ?? 1;

  const ctx = canvasEl.getContext("2d");
  if (!ctx) {
    return {
      setDensity() {},
      replay() {},
      destroy() {},
    };
  }

  let snakes: Snake[] = [];
  let chompers: Chomper[] = [];
  let bursts: Burst[] = [];
  let colorCursor = 0;
  let raf = 0;
  let lastBurstAt = performance.now();
  let nextBurstIn = 3500 + Math.random() * 5000;
  let destroyed = false;
  let reduceMotion = false;

  const size = () => {
    const rect = hostEl.getBoundingClientRect();
    return {
      w: Math.max(1, Math.floor(rect.width)),
      h: Math.max(1, Math.floor(rect.height)),
    };
  };

  const chomperCount = () => (density >= 2 ? 2 : 1);
  const snakeCount = () => (density >= 2 ? 4 : DEFAULT_SNAKE_COUNT);

  const resizeCanvas = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { w, h } = size();
    if (w <= 0 || h <= 0) return;
    canvasEl.width = w * dpr;
    canvasEl.height = h * dpr;
    canvasEl.style.width = `${w}px`;
    canvasEl.style.height = `${h}px`;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    for (const s of snakes) s.resize(w, h);
    for (const c of chompers) c.resize(w, h);
  };

  const spawnSnake = () => {
    const { w, h } = size();
    let bestX = 0;
    let bestY = 0;
    let bestMin = -1;
    for (let i = 0; i < 5; i += 1) {
      const x = Math.floor(Math.random() * Math.max(1, w / CELL)) * CELL;
      const y = Math.floor(Math.random() * Math.max(1, h / CELL)) * CELL;
      let minD = Infinity;
      for (const c of chompers) {
        const d = dist2(x, y, c.x, c.y);
        if (d < minD) minD = d;
      }
      if (minD > bestMin) {
        bestMin = minD;
        bestX = x;
        bestY = y;
      }
    }
    const color = SNAKE_COLORS[colorCursor % SNAKE_COLORS.length]!;
    colorCursor += 1;
    snakes.push(new Snake(w, h, color, bestX, bestY));
  };

  const resetWorld = () => {
    const { w, h } = size();
    snakes = [];
    chompers = Array.from({ length: chomperCount() }, () => new Chomper(w, h));
    const n = snakeCount();
    for (let i = 0; i < n; i += 1) {
      snakes.push(new Snake(w, h, SNAKE_COLORS[i % SNAKE_COLORS.length]!));
    }
    colorCursor = n;
    bursts = [];
    lastBurstAt = performance.now();
    nextBurstIn = 3500 + Math.random() * 5000;
  };

  const frame = () => {
    if (destroyed) return;
    const { w, h } = size();
    ctx.clearRect(0, 0, w, h);

    snakes = snakes.filter((s) => s.alive);
    while (snakes.length < snakeCount()) spawnSnake();

    for (const s of snakes) {
      s.step();
      s.draw(ctx);
    }
    for (const c of chompers) {
      c.step(snakes);
      c.draw(ctx);
    }

    const now = performance.now();
    if (now - lastBurstAt > nextBurstIn) {
      bursts.push(new Burst(Math.random() * w, Math.random() * h));
      lastBurstAt = now;
      nextBurstIn = 3500 + Math.random() * 5500;
    }
    for (const b of bursts) {
      b.step();
      b.draw(ctx);
    }
    bursts = bursts.filter((b) => !b.isDone());

    raf = requestAnimationFrame(frame);
  };

  const onResize = () => {
    resizeCanvas();
    resetWorld();
  };

  const media =
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  reduceMotion = !!media?.matches;

  const onMotionChange = () => {
    reduceMotion = !!media?.matches;
    if (reduceMotion) {
      cancelAnimationFrame(raf);
      raf = 0;
      const { w, h } = size();
      ctx.clearRect(0, 0, w, h);
    } else if (!raf && !destroyed) {
      resizeCanvas();
      resetWorld();
      raf = requestAnimationFrame(frame);
    }
  };

  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(() => onResize());
    ro.observe(hostEl);
  }
  window.addEventListener("resize", onResize);
  media?.addEventListener?.("change", onMotionChange);

  resizeCanvas();
  if (!reduceMotion) {
    resetWorld();
    raf = requestAnimationFrame(frame);
  }

  return {
    setDensity(next) {
      density = next;
      onResize();
    },
    replay() {
      onResize();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      raf = 0;
      window.removeEventListener("resize", onResize);
      media?.removeEventListener?.("change", onMotionChange);
      ro?.disconnect();
      ro = null;
      snakes = [];
      chompers = [];
      bursts = [];
    },
  };
}
