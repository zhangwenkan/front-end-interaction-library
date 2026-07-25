export type DemoEntry = {
  slug: string;
  title: string;
  subtitle: string;
  source: string;
  tags: string[];
  status: "ready" | "soon";
  href: string;
};

export const demos: DemoEntry[] = [
  {
    slug: "hero-sphere",
    title: "HeroSphere",
    subtitle: "地球自转 · 模型浮标 · 碎裂粉末 · 粒子球",
    source: "Canvas 2D",
    tags: ["d3-geo", "intro", "particles"],
    status: "ready",
    href: "/demos/hero-sphere",
  },
  {
    slug: "scroll-cue",
    title: "ScrollCue",
    subtitle: "底部滚动指示 · 落点循环 · 点击平滑下滚",
    source: "CSS · Scroll",
    tags: ["scroll", "cue", "smooth"],
    status: "ready",
    href: "/demos/scroll-cue",
  },
  {
    slug: "channel-tv",
    title: "ChannelTV",
    subtitle: "复古电视机 · DualSense 手柄 · 换台噪点",
    source: "SVG · CSS",
    tags: ["tv", "gamepad", "channel"],
    status: "ready",
    href: "/demos/channel-tv",
  },
  {
    slug: "terminal-demo",
    title: "TerminalDemo",
    subtitle: "一键接入 · 终端打字 · 配置自检循环",
    source: "CSS · Timer",
    tags: ["terminal", "typewriter", "onboard"],
    status: "ready",
    href: "/demos/terminal-demo",
  },
  {
    slug: "geo-globe",
    title: "GeoGlobe",
    subtitle: "3D 地球 · 拖拽旋转 · 故事图标 · HDR 环境光",
    source: "Three.js · GLB",
    tags: ["three", "globe", "gltf"],
    status: "ready",
    href: "/demos/geo-globe",
  },
];

export function getDemo(slug: string) {
  return demos.find((demo) => demo.slug === slug) ?? null;
}
