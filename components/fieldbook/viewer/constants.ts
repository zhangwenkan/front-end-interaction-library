/** 书页几何参数 */
export const PAGE = {
  width: 2.36,
  height: 3.18,
  segmentsX: 64,
  segmentsY: 48,
  cornerRadius: 0.075,
  restingLift: 0.012,
  gutterDepth: 0.021,
  gutterWidth: 0.09,
  gutterShoulderLift: 0.005,
  gutterShoulderCenter: 0.14,
  gutterShoulderWidth: 0.085,
  gutterVariation: 0.001,
  gutterShadeWidth: 0.34,
  pageCrown: 0.0035,
};

/** 封面/铰链动画 */
export const COVER = {
  thickness: 0.045,
  overhang: 0.09,
  cornerRadius: 0.115,
  edgeBevel: 0.009,
  closedProgress: 0.0015,
  openProgress: 1,
  closedHingeY: 0.194,
  openHingeY: -0.045,
  openBackCoverY: -0.045,
  hingeSettleStart: 0.7,
  settledProgress: 0.997,
  damping: 4.8,
};

/** 书芯 */
export const BOOK_CORE = {
  blockThickness: 0.135,
  blockCenterY: 0.103,
  blockInsetX: 0.055,
  blockInsetZ: 0.055,
  edgeLayers: [-0.052, -0.035, -0.019, -0.002, 0.017, 0.037, 0.055],
};

/** 书脊铰链 */
export const HINGE = {
  length: PAGE.height + 0.04,
  closedY: COVER.closedHingeY / 2,
  openY: -0.012,
  openScaleX: 0.28,
  openScaleY: 0.08,
  outerHalfHeight: 0.128,
  innerHalfHeight: 0.066,
  outerBulgeX: -0.105,
  innerBulgeX: -0.078,
  outerLipX: 0.012,
  pageLipX: 0.062,
  boardJoinX: 0.19,
  damping: 5.4,
};

/** 书脊装饰条 */
export const SPINE_STRIP = {
  x: PAGE.width * 0.82,
  width: 0.052,
  thickness: 0.012,
  length: PAGE.height + COVER.overhang * 1.35 + 0.058,
  frontSurfaceY: 0.034,
  backSurfaceY: -0.03,
  edgeZ: (PAGE.height + COVER.overhang * 1.35) / 2,
  edgeCenterY: (COVER.closedHingeY + 0.034 - 0.03) / 2,
  edgeSpanY: COVER.closedHingeY + 0.034 + 0.03,
  edgeDepth: 0.018,
};

/** 书签带 */
export const BOOKMARK = {
  width: 0.064,
  thickness: 0.003,
  anchorInset: 0.08,
  exposedLength: 0.34,
  x: 0.08,
  closedY: 0.0335,
  openY: -0.012,
  rotationY: -0.035,
};

/** 翻页动画 */
export const PAGE_TURN = {
  completionThreshold: 0.22,
  dragDistance: 0.3,
  dragFollowDamping: 8,
  baseAngularVelocity: Math.PI * 0.9,
  verticalAngle: Math.PI / 2,
  verticalWindowSigma: Math.PI * 0.135,
  verticalSpeedFactor: 0.3,
  departureEaseEnd: 0.12,
  departureSpeedFactor: 0.32,
  landingEaseStart: 0.86,
  landingSpeedFactor: 0.3,
  maxCompletionDelta: 1 / 30,
  returnDamping: 9,
  curlStrength: 0.22,
  spineTension: 0.028,
  turnLiftScale: 0.82,
  turningClearance: 0.003,
  settledClearance: 4e-4,
  clearanceSettleStart: 0.78,
  crossPageBow: 0.012,
  handoffDamping: 19,
};

/** 纸边 */
export const PAPER_EDGE = {
  baseThickness: 0.035,
  addedThickness: 0.045,
  settleDamping: 7,
  edgeColor: "#ded3bf",
  layerColors: ["#c8bda8", "#f0e8d6", "#c8bda8"],
};

/** 相机预设 */
export const CAMERA = {
  closed: { position: [4.35, 4.65, 5.15] as [number, number, number], target: [1.12, 0.1, 0] as [number, number, number] },
  closedFlat: { position: [1.12, 5.9, 0.18] as [number, number, number], target: [1.12, 0.08, 0] as [number, number, number] },
  object: { position: [3.65, 4.45, 4.65] as [number, number, number], target: [0, 0.08, 0] as [number, number, number] },
  reading: { position: [0, 5.9, 0.18] as [number, number, number], target: [0, 0.08, 0] as [number, number, number] },
  smoothTime: 0.48,
};

/** 光照 */
export const LIGHTING = {
  background: "#85847c",
  floor: "#9d9a91",
  ambient: 0.18,
  sky: 0.52,
  key: 165,
  fill: 0.26,
  rim: 0.14,
};

/** 纸材质 */
export const PAPER_MATERIAL = {
  color: "#f7f2e8",
  roughness: 0.97,
  bumpScale: 0.013,
};

/** 封面材质 */
export const COVER_MATERIAL = {
  color: "#383a34",
  roughness: 0.76,
  metalness: 0,
  clearcoat: 0.028,
  clearcoatRoughness: 0.88,
  sheen: 0.24,
  sheenColor: "#85877d",
  sheenRoughness: 0.9,
  bumpScale: 0.025,
};

/** 书脊材质 */
export const SPINE_MATERIAL = {
  color: "#151613",
  roughness: 0.55,
  clearcoat: 0.06,
  clearcoatRoughness: 0.72,
  sheen: 0.45,
  sheenColor: "#77786f",
  sheenRoughness: 0.72,
  bumpScale: 0.012,
};

/** 贴纸材质 */
export const STICKER_MATERIAL = {
  roughness: 0.62,
  metalness: 0,
  clearcoat: 0.055,
  clearcoatRoughness: 0.78,
  sheen: 0.08,
  sheenColor: "#fff5e3",
  sheenRoughness: 0.9,
};

/** 贴纸阴影 */
export const STICKER_SHADOW = {
  color: "#b9ae9d",
};

/** 画布纹理尺寸 */
export const TEXTURE_SIZE = { width: 1200, height: 1600 };
export const SPREAD_WIDTH = TEXTURE_SIZE.width * 2;

/** 状态机 */
export const VIEWER_STATE = {
  closed: 0,
  flattening: 1,
  opening: 2,
  introTurn: 3,
  reading: 4,
} as const;

export const OPEN_DELAYS = {
  coverRelease: 1250,
  firstPageTurnDelay: 260,
};

export const IDLE_TIMING = {
  idleDelay: 3400,
  fadeOut: 480,
  fadeIn: 160,
};