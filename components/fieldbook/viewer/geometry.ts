import {
  BufferGeometry,
  Float32BufferAttribute,
  Shape,
  ExtrudeGeometry,
  PlaneGeometry,
} from "three";
import { PAGE, COVER, HINGE, BOOK_CORE } from "./constants";

// ─── 辅助 ───────────────────────────────────────────

/** 半页内垂直位置映射 [0,1] → [0,1] */
export function pageLift(t: number): number {
  const u = t / PAGE.segmentsY;
  return 0.5 - Math.cos(u * Math.PI) * 0.5;
}

/** 圆角 XY 偏移，输入归一化宽度坐标 [0,1] */
export function cornerOffset(t: number): number {
  const rx = PAGE.cornerRadius / PAGE.width;
  const ry = PAGE.cornerRadius / PAGE.height;
  const n = Math.min(t, 1 - t);
  if (n >= ry) return 0;
  const i = (n - ry) / ry;
  return rx * (1 - Math.sqrt(Math.max(0, 1 - i * i)));
}

/** 书页 Z 变形（gutter + shoulder + variation + crown + resting lift） */
export function pageDepth(
  xNormalized: number,
  yNormalized: number,
  tNormalized: number,
): number {
  const n = 1 - xNormalized;
  const i = 0.86 + Math.sin(tNormalized * Math.PI) * 0.14;
  const gutter =
    PAGE.gutterDepth * i * Math.exp(-Math.pow(n / PAGE.gutterWidth, 2));
  const shoulder =
    PAGE.gutterShoulderLift *
    Math.exp(
      -Math.pow(
        (n - PAGE.gutterShoulderCenter) / PAGE.gutterShoulderWidth,
        2,
      ),
    );
  const variation =
    PAGE.gutterVariation *
    Math.sin(tNormalized * Math.PI * 3) *
    Math.sin(tNormalized * Math.PI) *
    Math.exp(-Math.pow(n / (PAGE.gutterWidth * 1.35), 2));
  const crown = Math.sin(yNormalized * Math.PI) * PAGE.pageCrown;
  return PAGE.restingLift - gutter + shoulder + variation + crown;
}

// ─── 单页（左/右）几何 ──────────────────────────────

export function buildPageGeometry(side: "left" | "right"): BufferGeometry {
  const geo = new PlaneGeometry(
    PAGE.width,
    PAGE.height,
    PAGE.segmentsX,
    PAGE.segmentsY,
  );
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const row = Math.floor(i / (PAGE.segmentsX + 1));
    const rawX = pos.getX(i) / PAGE.width + 0.5;
    const lift = pageLift(row);
    const co = cornerOffset(lift);
    const d = side === "left" ? co + rawX * (1 - co) : rawX * (1 - co);
    const dn = side === "left" ? d : 1 - d;

    pos.setXYZ(
      i,
      (d - 0.5) * PAGE.width,
      (0.5 - lift) * PAGE.height,
      pageDepth(dn, d, lift),
    );
    uv.setXY(i, d, 1 - lift);
  }

  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

// ─── 沟槽阴影几何 ──────────────────────────────────

export function buildGutterShadeGeometry(): BufferGeometry {
  const height = PAGE.height - 0.08;
  const geo = new PlaneGeometry(PAGE.gutterShadeWidth, height, 24, 32);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const xNorm = x <= 0 ? 1 + x / PAGE.width : x / PAGE.width;
    const dn = x <= 0 ? xNorm : 1 - xNorm;
    const lift = 0.5 - y / PAGE.height;
    pos.setZ(i, pageDepth(dn, xNorm, lift) + 6e-4);
  }

  geo.computeVertexNormals();
  return geo;
}

// ─── 翻页几何（双面平铺）────────────────────────────

export function buildTurningPageGeometry(): BufferGeometry {
  const sx = PAGE.segmentsX;
  const sy = PAGE.segmentsY;
  const cols = sx + 1;
  const rows = sy + 1;
  const vertCount = cols * rows;
  const pos = new Float32Array(vertCount * 2 * 3);
  const uv = new Float32Array(vertCount * 2 * 2);
  const idx: number[] = [];

  for (let side = 0; side < 2; side++) {
    const offset = side * vertCount;
    for (let row = 0; row < rows; row++) {
      const lift = pageLift(row);
      const co = 1 - cornerOffset(lift);
      for (let col = 0; col < cols; col++) {
        const i = offset + row * cols + col;
        const xNorm = (col / sx) * co;
        pos[i * 3] = xNorm * PAGE.width;
        pos[i * 3 + 2] = (lift - 0.5) * PAGE.height;
        uv[i * 2] = side === 0 ? 1 - xNorm : xNorm;
        uv[i * 2 + 1] = 1 - lift;
      }
    }
    for (let row = 0; row < sy; row++) {
      for (let col = 0; col < sx; col++) {
        const a = offset + row * cols + col;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (side === 0) {
          idx.push(a, b, c, b, d, c);
        } else {
          idx.push(a, c, b, c, d, b);
        }
      }
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const half = idx.length / 2;
  geo.addGroup(0, half, 0);
  geo.addGroup(half, half, 1);
  geo.computeVertexNormals();
  return geo;
}

// ─── 封面几何（圆角矩形 + 倒角挤出）────────────────

export function buildCoverGeometry(
  w: number,
  h: number,
  radius = COVER.cornerRadius,
  bevel = COVER.edgeBevel,
  depth = COVER.thickness,
): ExtrudeGeometry {
  const r = Math.min(radius, w / 2, h / 2);
  const shape = new Shape();
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);

  const geo = new ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    curveSegments: 32,
    bevelEnabled: true,
    bevelSegments: 5,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// ─── 封面镂空几何（背板封面，中间挖空）────────────

export function buildCoverHollowGeometry(
  w: number,
  h: number,
): ExtrudeGeometry {
  const r = Math.min(COVER.cornerRadius, w / 2, h / 2);
  const inset = 0.065;
  const iw = w - inset * 2;
  const ih = h - inset * 2;
  const ir = Math.max(r - inset, 0.025);

  const outer = new Shape();
  outer.moveTo(-w / 2 + r, -h / 2);
  outer.lineTo(w / 2 - r, -h / 2);
  outer.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  outer.lineTo(w / 2, h / 2 - r);
  outer.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  outer.lineTo(-w / 2 + r, h / 2);
  outer.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  outer.lineTo(-w / 2, -h / 2 + r);
  outer.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);

  const innerShape = new Shape();
  innerShape.moveTo(-iw / 2 + ir, -ih / 2);
  innerShape.quadraticCurveTo(-iw / 2, -ih / 2, -iw / 2, -ih / 2 + ir);
  innerShape.lineTo(-iw / 2, ih / 2 - ir);
  innerShape.quadraticCurveTo(-iw / 2, ih / 2, -iw / 2 + ir, ih / 2);
  innerShape.lineTo(iw / 2 - ir, ih / 2);
  innerShape.quadraticCurveTo(iw / 2, ih / 2, iw / 2, ih / 2 - ir);
  innerShape.lineTo(iw / 2, -ih / 2 + ir);
  innerShape.quadraticCurveTo(iw / 2, -ih / 2, iw / 2 - ir, -ih / 2);
  innerShape.closePath();

  outer.holes.push(innerShape);

  const geo = new ExtrudeGeometry(outer, {
    depth: COVER.thickness,
    steps: 1,
    curveSegments: 32,
    bevelEnabled: true,
    bevelSegments: 5,
    bevelSize: COVER.edgeBevel * 0.7,
    bevelThickness: COVER.edgeBevel * 0.7,
  });
  geo.translate(0, 0, -COVER.thickness / 2);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// ─── 书脊铰链几何 ──────────────────────────────────

export function buildHingeGeometry(): ExtrudeGeometry {
  const shape = new Shape();
  shape.moveTo(HINGE.boardJoinX, HINGE.outerHalfHeight);
  shape.lineTo(HINGE.outerLipX, HINGE.outerHalfHeight);
  shape.bezierCurveTo(
    -0.07,
    HINGE.outerHalfHeight + 0.012,
    HINGE.outerBulgeX,
    0.074,
    HINGE.outerBulgeX,
    0,
  );
  shape.bezierCurveTo(
    HINGE.outerBulgeX,
    -0.074,
    -0.07,
    -HINGE.outerHalfHeight - 0.012,
    HINGE.outerLipX,
    -HINGE.outerHalfHeight,
  );
  shape.lineTo(HINGE.boardJoinX, -HINGE.outerHalfHeight);
  shape.lineTo(HINGE.boardJoinX, -HINGE.innerHalfHeight);
  shape.lineTo(HINGE.pageLipX, -HINGE.innerHalfHeight);
  shape.bezierCurveTo(
    -0.025,
    -HINGE.innerHalfHeight - 0.006,
    HINGE.innerBulgeX,
    -0.052,
    HINGE.innerBulgeX,
    0,
  );
  shape.bezierCurveTo(
    HINGE.innerBulgeX,
    0.052,
    -0.025,
    HINGE.innerHalfHeight + 0.006,
    HINGE.pageLipX,
    HINGE.innerHalfHeight,
  );
  shape.lineTo(HINGE.boardJoinX, HINGE.innerHalfHeight);
  shape.closePath();

  const geo = new ExtrudeGeometry(shape, {
    depth: HINGE.length,
    steps: 1,
    curveSegments: 24,
    bevelEnabled: true,
    bevelSegments: 5,
    bevelSize: 0.006,
    bevelThickness: 0.012,
  });
  geo.translate(0, 0, -HINGE.length / 2);
  geo.computeVertexNormals();
  return geo;
}

// ─── 书芯块（圆角长方体）────────────────────────────

export function buildBookCoreGeometry(): ExtrudeGeometry {
  const w = PAGE.width - BOOK_CORE.blockInsetX;
  const h = PAGE.height - BOOK_CORE.blockInsetZ;
  const r = 0.035;
  const shape = new Shape();
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);

  const geo = new ExtrudeGeometry(shape, {
    depth: BOOK_CORE.blockThickness,
    steps: 1,
    curveSegments: 32,
    bevelEnabled: true,
    bevelSegments: 6,
    bevelSize: r,
    bevelThickness: r,
  });
  geo.translate(0, 0, -BOOK_CORE.blockThickness / 2);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// ─── 圆角平面（用于 RoundedBoxGeometry 的路径）─────

export function buildRoundedRectPath(
  w: number,
  h: number,
  radius: number,
): Shape {
  const r = Math.min(radius, w / 2, h / 2);
  const shape = new Shape();
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return shape;
}