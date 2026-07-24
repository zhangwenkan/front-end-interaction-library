# 网页动效库

基于 Next.js 的前端交互动画合集。

## 本地启动

```bash
pnpm install
pnpm dev
```

## 目录结构

- `lib/demos.ts`：左侧目录与作品清单
- `components/shell/`：全局左侧导航壳
- `components/hero-sphere/`：HeroSphere 地球开场
- `components/terminal-demo/`：一键接入终端演示
- `app/demos/*`：作品路由页
- `public/earth/`：地图数据

## 新增作品

1. 在 `components/` 下新建作品组件
2. 在 `app/demos/<slug>/page.tsx` 挂路由
3. 在 `lib/demos.ts` 注册目录项

当前收录：

- `/demos/hero-sphere`：地球自转、模型浮标、碎裂粉末、粒子球
- `/demos/scroll-cue`：底部滚动指示、落点循环、点击平滑下滚
- `/demos/channel-tv`：复古电视机、背后 DualSense 手柄、四频道切换与噪点
- `/demos/terminal-demo`：一键接入终端演示、打字机输出、配置与对话循环
