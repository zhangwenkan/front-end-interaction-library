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
  {
    slug: "trevor-head",
    title: "TrevorHead",
    subtitle: "撕开脑袋 · 眼睛跟随 · 脑中物件 · 滚动掀脸",
    source: "Three.js · GSAP · KTX2",
    tags: ["three", "shader", "scroll", "gsap"],
    status: "ready",
    href: "/demos/trevor-head",
  },
  {
    slug: "menu-burst",
    title: "MenuBurst",
    subtitle: "右上圆形展开 · 交错菜单入场 · 页面滚动锁定",
    source: "CSS · State",
    tags: ["menu", "burst", "overlay"],
    status: "ready",
    href: "/demos/menu-burst",
  },
  {
    slug: "cloud-intro",
    title: "CloudIntro",
    subtitle: "点击先合拢遮住 · 再径向飞散 · 入场覆盖散开",
    source: "CSS · SVG",
    tags: ["cloud", "cover", "scatter"],
    status: "ready",
    href: "/demos/cloud-intro",
  },
  {
    slug: "moon-morph",
    title: "MoonMorph",
    subtitle: "粒子聚拢 · 日月/爱心/海星 · 文字变形 · 波浪切开",
    source: "Canvas 2D",
    tags: ["particles", "moon", "heart", "starfish", "morph"],
    status: "ready",
    href: "/demos/moon-morph",
  },
  {
    slug: "snake-grid",
    title: "SnakeGrid",
    subtitle: "彩色格子蛇迹 · 转弯折行 · 黄口吞食 · 碎块爆发",
    source: "Canvas 2D",
    tags: ["canvas", "snake", "grid", "background"],
    status: "ready",
    href: "/demos/snake-grid",
  },
  {
    slug: "model-cards",
    title: "ModelCards",
    subtitle: "单卡右上粉蓝流动彩线 · hover 提亮 · 点击波纹",
    source: "CSS · SVG",
    tags: ["card", "wave", "css"],
    status: "ready",
    href: "/demos/model-cards",
  },
  {
    slug: "liquid-glass",
    title: "LiquidGlass",
    subtitle: "固定头部液体玻璃 · 粘液选框 · SVG 折射",
    source: "SVG · CSS",
    tags: ["glass", "tabs", "header", "svg-filter"],
    status: "ready",
    href: "/demos/liquid-glass",
  },
  {
    slug: "photo-album",
    title: "PhotoAlbum",
    subtitle: "立体书本翻页 · 对开相册 · 照片加载 · morph 弯折",
    source: "Three.js · GSAP · GLB",
    tags: ["three", "book", "album", "gsap", "morph"],
    status: "ready",
    href: "/demos/photo-album",
  },
  {
    slug: "fieldbook",
    title: "Fieldbook",
    subtitle: "3D 立体翻页 · 参数化书页几何 · 封面贴纸 · 沟槽/书脊铰链",
    source: "Three.js · R3F",
    tags: ["book", "3d", "page-turn", "sticker", "editor"],
    status: "ready",
    href: "/demos/fieldbook",
  },
];

export function getDemo(slug: string) {
  return demos.find((demo) => demo.slug === slug) ?? null;
}
