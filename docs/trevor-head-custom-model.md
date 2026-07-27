# TrevorHead 二开指南：替换为自己的人像模型

> Blender 小白友好教程

## 一、你需要准备什么

| 项目 | 说明 |
|------|------|
| Blender 4.x | 推荐 4.2+（原站用的就是这个版本） |
| 你自己的头部模型 | 可以是照片扫描、MetaHuman、手搓、AI 生成 |
| KTX2 转码工具 | 用 `toktx`（Khronos 官方）或 glTF-Transform |
| 本项目的 `engine.ts` | 了解它期望什么结构 |

---

## 二、模型结构要求

原站把头拆成 **3 块**，你的模型也要这样拆：

```
┌─────────────────────────────────────────┐
│  TOP（头顶/颅顶）    ← 撕起来的部分      │
│  ┌─────────────────────────────────┐    │
│  │                                 │    │
│  │      额头 + 头顶 + 侧面          │    │
│  │                                 │    │
│  └─────────────────────────────────┘    │
├─────────────────────────────────────────┤  ← 分割线（眼睛上方）
│  BOTTOM（脸颊/下巴）  ← 固定的部分       │
│  ┌─────────────────────────────────┐    │
│  │                                 │    │
│  │      眼睛 + 鼻子 + 嘴 + 下巴     │    │
│  │                                 │    │
│  └─────────────────────────────────┘    │
├─────────────────────────────────────────┤
│  BACK（后脑勺）      ← 固定的部分        │
│      后脑 + 脖子                         │
└─────────────────────────────────────────┘
```

### 分割位置

- **TOP/BOTTOM 分界线**：大约在眼睛上方 1-2cm（眉骨位置）
- **BACK 是独立的 mesh**：后脑勺单独一个物体

---

## 三、Blender 操作步骤

### 3.1 导入/创建你的头部模型

**选项 A：用现成模型**
- File → Import → glTF 2.0 (.glb/.gltf) / OBJ / FBX
- 如果是 MetaHuman，先用 UE 导出为 FBX

**选项 B：照片扫描**
- 用 Polycam / RealityCapture / Meshroom 生成
- 导出 OBJ/FBX 后导入 Blender

**选项 C：AI 生成**
- 用 Meshy / Tripo3D / Rodin 生成头部
- 下载 GLB 导入 Blender

### 2.2 拆分头部为 3 个 mesh

1. **选中头部物体** → Tab 进入编辑模式
2. **选择 TOP 的面**（眉骨以上的所有面）：
   - 用框选（B）或刷选（C）选中额头、头顶、侧面
   - 按 `P` → `Selection` 分离为独立物体
   - 重命名为 `TREVOR_head_top`

3. **选择 BACK 的面**（后脑勺）：
   - 选中后脑勺所有面
   - `P` → `Selection`
   - 重命名为 `TREVOR_head_back`

4. **剩下的就是 BOTTOM**：
   - 选中剩余部分
   - 重命名为 `TREVOR_head_bottom`

> ⚠️ **关键**：拆分后的 3 个 mesh 必须**拓扑连续、无破洞**，否则撕裂时会穿帮

### 2.3 命名规范（必须遵守）

engine.ts 靠命名找 mesh：

| mesh 名称 | 作用 |
|-----------|------|
| `TREVOR_head_top` | 可撕的头顶 |
| `TREVOR_head_bottom` | 固定的下巴 |
| `TREVOR_head_back` | 固定的后脑 |

如果你的命名不同，可以在 `engine.ts` 的 `setHead()` 里修改匹配逻辑。

---

## 四、贴图制作

### 4.1 需要的贴图

| 贴图 | 用途 | 是否必须 |
|------|------|---------|
| 脸部颜色贴图 | 皮肤颜色、五官 | ✅ |
| 眼睛贴图 | 瞳孔、眼白 | ✅ |
| 惊讶表情贴图 | 撕开时混入的表情 | ✅ |
| 法线贴图 | 皮肤细节（皱纹、毛孔） | 可选 |
| 高光贴图 | 皮肤油光 | 可选 |

### 4.2 UV 展开

1. **选中头部物体** → Tab 编辑模式
2. **全选**（A）→ `U` → `Smart UV Project`（小白推荐）
3. 或在脸上标记缝合线：`Ctrl+E` → `Mark Seam`，然后 `U` → `Unwrap`

### 4.3 绘制贴图

**选项 A：直接在 Blender 里画**
- 新建 Image Texture（如 `face_color.png`）
- 进入 Texture Paint 模式
- 用画笔绘制皮肤颜色、添加五官细节

**选项 B：用 Substance Painter / Mari**
- 导出 UV → 在这些软件里画 → 导回 Blender

**选项 C：AI 生成**
- 用 Stable Diffusion + ControlNet 生成脸部贴图
- 注意：正面、无变形、高分辨率（2048×2048+）

### 4.4 贴图格式

**Blender 内部用 PNG/JPG，部署时转 KTX2**。

---

## 五、生成 KTX2 贴图

KTX2 是 Khronos 的 GPU 压缩纹理格式，WebGL 加载快、内存小。

### 方法 1：用 toktx（Khronos 官方，推荐）

```bash
# 安装（需要先装 cmake 和 build tools）
git clone https://github.com/KhronosGroup/KTX-Software.git
cd KTX-Software
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release

# 转换 PNG → KTX2（带 Basis Universal 压缩）
./build/tools/toktx/Release/tex \
  --uastc --uastc_rdo_l .5 \
  --target_type RGBA \
  face_color.ktx2 \
  face_color.png
```

参数说明：
- `--uastc`：UASTC 压缩（高质量，GPU 解压快）
- `--uastc_rdo_l .5`：率失真优化，0.5 是质量/大小平衡
- `--target_type RGBA`：带透明通道（如果有）

### 方法 2：用 gltf-transform CLI（Node.js）

```bash
# 先安装
npm install -g @gltf-transform/cli

# 转换（需要先把贴图放进 glTF，再导出）
# 或者直接用 Node.js 脚本：
```

```javascript
// convert-ktx2.mjs
import { NodeIO } from '@gltf-transform/core';
import { KHRTextureBasisu } from '@gltf-transform/extensions';
import fs from 'fs';

const io = new NodeIO().registerExtensions([KHRTextureBasisu]);

// 读取带 PNG 贴图的 GLB
const doc = await io.read('my_model_with_png.glb');

// 导出时自动转 KTX2（如果扩展支持）
await io.write('my_model_with_ktx2.glb', doc);
```

### 方法 3：Blender 插件

目前 Blender 原生不支持 KTX2 导出，需要：
1. 从 Blender 导出 PNG 贴图
2. 用上述工具转 KTX2
3. 在 Three.js 里重新指定贴图路径

---

## 六、导出 GLB 模型

### Blender 导出设置

1. File → Export → glTF 2.0 (.glb/.gltf)
2. 设置：
   - **Format**: glTF Binary (.glb)
   - **Include**: ☑ Selected Objects（只选头部）
   - **Transform**: +Y Up
   - **Geometry**: 
     - ☑ Apply Modifiers
     - ☑ UVs
     - ☑ Normals
     - ☐ Vertex Colors（如果有贴图就不需要）
   - **Materials**: 
     - ☑ Export Materials
     - ☑ Images（如果贴图是 PNG，可以嵌入）

3. 文件名：`TREVOR_head_custom.glb`

### 导出后处理（加 meshopt 压缩）

```bash
# 安装 gltf-transform CLI
npm install -g @gltf-transform/cli

# 压缩（可选，减少 50-80% 体积）
gltf-transform meshopt TREVOR_head_custom.glb TREVOR_head_custom-opt.glb
```

---

## 七、集成到项目

### 7.1 文件放置

```
public/trevor-head/
├── models/
│   ├── TREVOR_head-opt-04.glb      ← 原站模型（保留）
│   └── TREVOR_head_custom-opt.glb  ← 你的新模型
├── textures/
│   ├── suprised-face-03.ktx2       ← 原站贴图
│   ├── your_face_color.ktx2        ← 你的新贴图
│   ├── your_eyes.ktx2
│   └── your_surprised.ktx2
```

### 7.2 修改 engine.ts

在 `engine.ts` 的 `setHead()` 或 `loadAll()` 里：

```typescript
// 原站模型路径
const headModelPath = `${ASSET_BASE}/models/TREVOR_head-opt-04.glb`;

// 改成你的
const headModelPath = `${ASSET_BASE}/models/TREVOR_head_custom-opt.glb`;
```

贴图同理：

```typescript
// 原站
loadTexture(`${ASSET_BASE}/textures/suprised-face-03.ktx2`)

// 你的
loadTexture(`${ASSET_BASE}/textures/your_face_color.ktx2')
```

### 7.3 如果命名不同

如果你的 mesh 名字不是 `TREVOR_head_top/bottom/back`，在 `setHead()` 里改：

```typescript
// 原来
const headTop = headScene.getObjectByName('TREVOR_head_top');

// 改成你的
const headTop = headScene.getObjectByName('MyHead_Top');
```

---

## 八、调试技巧

### 模型导入失败？

1. 先用 [glTF Viewer](https://gltf-viewer.donmccurdy.com/) 验证 GLB 是否有效
2. 检查命名：`getObjectByName` 必须精确匹配
3. 检查 scale：原站 HEAD_SCALE = 1.475，你的模型可能需要调整

### 贴图显示错误？

1. UV 是否正确展开
2. 贴图分辨率是否是 2 的幂（1024、2048、4096）
3. KTX2 是否正确生成（用 KTX-Software 的 `toktx info` 查看）

### 撕裂效果不对？

1. TOP/BOTTOM 分界线是否平整
2. Bend Origin（uBendOrigin）位置是否合适
3. 调整 `BEND_STRENGTH`（当前 4.71）

---

## 九、完整工作流总结

```
1. 准备头部模型（照片扫描/AI生成/手搓）
        ↓
2. Blender 拆分为 TOP/BOTTOM/BACK
        ↓
3. UV 展开 + 绘制贴图
        ↓
4. 导出 PNG 贴图
        ↓
5. toktx 转 KTX2
        ↓
6. Blender 导出 GLB
        ↓
7. gltf-transform 压缩 GLB
        ↓
8. 放到 public/trevor-head/
        ↓
9. 修改 engine.ts 路径
        ↓
10. pnpm dev 测试
```

---

## 十、推荐工具链

| 工具 | 用途 | 链接 |
|------|------|------|
| Blender 4.2+ | 建模/UV/导出 | blender.org |
| KTX-Software | PNG→KTX2 | github.com/KhronosGroup/KTX-Software |
| gltf-transform | GLB 压缩/处理 | github.com/donmccurdy/glTF-Transform |
| glTF Viewer | 预览 GLB | gltf-viewer.donmccurdy.com |
| Substance Painter | 贴图绘制 | adobe.com |
| Polycam | 照片扫描 | poly.cam |

---

## 十一、FAQ

**Q: 我只有正面照片，能建模吗？**
A: 可以用 AI（如 Tripo3D）从单张照片生成 3D 模型，但精度有限。建议多角度拍摄或用 MetaHuman。

**Q: 一定要拆成 3 块吗？**
A: 是的，这是撕裂效果的物理基础。不拆的话无法实现"撕开"动画。

**Q: 贴图分辨率多少合适？**
A: 2048×2048 是平衡点，4096 更清晰但加载慢。眼睛贴图可以 1024。

**Q: KTX2 和 PNG 能混用吗？**
A: 可以，Three.js 的 KTX2Loader 会自动处理。但统一用 KTX2 性能最好。

**Q: 不会画画怎么办？**
A: 用 AI 生成贴图（Stable Diffusion + UV Map ControlNet），或在 Substance Source 买现成皮肤材质。
