"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import styles from "./channel-tv.module.css";

const CHANNELS = [
  { id: "ch1", name: "盲盒", hint: "充值后点开,必有惊喜" },
  { id: "ch2", name: "签到", hint: "每天一签,白拿余额" },
  { id: "ch3", name: "Agent Team", hint: "邀请好友,佣金提现" },
  { id: "ch4", name: "Token 农场", hint: "消费冲榜,定时开奖" },
] as const;

const STICK_TILT = (13.75 * Math.PI) / 180;
const STICK_RADIUS = 6;
const NOISE_MS = 200;

type StickSide = "L" | "R";
type PressKey =
  | "pad"
  | "du"
  | "dd"
  | "dl"
  | "dr"
  | "tri"
  | "cir"
  | "cro"
  | "squ"
  | "ps"
  | "mic";

const ch1Svg = `
<path class="draw d1" pathLength="1" d="M130 112 h100 v60 h-100 z"></path>
<path class="draw d2" pathLength="1" d="M180 112 V172"></path>
<g class="bb-lid">
  <path class="draw d1" pathLength="1" d="M122 96 h116 v16 h-116 z"></path>
  <path class="draw d2" pathLength="1" d="M180 96 V112"></path>
</g>
<g class="bb-star">
  <path d="M180 60 l4.7 9.6 10.6 1.5 -7.7 7.5 1.8 10.5 -9.4 -5 -9.4 5 1.8 -10.5 -7.7 -7.5 10.6 -1.5 z"></path>
</g>
<g class="bb-spark" stroke-width="1.3">
  <path d="M148 52 v10 M143 57 h10"></path>
  <path d="M222 74 v8 M218 78 h8"></path>
</g>
<g class="bb-cursor" fill="#fff" stroke="none">
  <path d="M205 152 l8.5 20 2.3-8.3 8.4 2 z"></path>
</g>
`;

const ch2Svg = `
<path class="draw e1" pathLength="1" d="M96 64 h168 v106 h-168 z"></path>
<path class="draw e1" pathLength="1" d="M96 88 h168"></path>
<path class="draw e1" pathLength="1" d="M124 64 v-12 M236 64 v-12"></path>
<path class="draw e2" pathLength="1" d="M129.6 88 V170 M163.2 88 V170 M196.8 88 V170 M230.4 88 V170"></path>
<path class="draw k1" pathLength="1" d="M106 128 l5 6 11-13" stroke-width="2"></path>
<path class="draw k2" pathLength="1" d="M140 128 l5 6 11-13" stroke-width="2"></path>
<path class="draw k3" pathLength="1" d="M173 128 l5 6 11-13" stroke-width="2"></path>
<path class="draw k4" pathLength="1" d="M207 128 l5 6 11-13" stroke-width="2"></path>
<circle class="draw r1" pathLength="1" cx="247.2" cy="128" r="13"></circle>
<g class="ci-star">
  <path d="M247.2 120.5 l2.3 4.7 5.2 0.8 -3.8 3.7 0.9 5.2 -4.6 -2.5 -4.6 2.5 0.9 -5.2 -3.8 -3.7 5.2 -0.8 z" stroke-width="1.2"></path>
</g>
<circle class="ci-pulse" cx="247.2" cy="128" r="13" stroke-width="1"></circle>
`;

const ch3Svg = `
<circle pathLength="1" class="draw rb-you" cx="84" cy="110" r="15"></circle>
<circle pathLength="1" class="draw rb-you" cx="84" cy="105" r="4.5" stroke-width="1.3"></circle>
<path pathLength="1" class="draw rb-you" d="M76 117 a8 7 0 0 1 16 0" stroke-width="1.3"></path>
<path class="draw rb-l1" pathLength="1" d="M101 102 L254 56"></path>
<path class="draw rb-l2" pathLength="1" d="M101 110 L254 110"></path>
<path class="draw rb-l3" pathLength="1" d="M101 118 L254 164"></path>
<g class="rb-sub s1">
  <circle cx="266" cy="52" r="10"></circle>
  <circle cx="266" cy="48.8" r="3" stroke-width="1.3"></circle>
  <path d="M260.5 57 a5.5 4.6 0 0 1 11 0" stroke-width="1.3"></path>
</g>
<g class="rb-sub s2">
  <circle cx="266" cy="110" r="10"></circle>
  <circle cx="266" cy="106.8" r="3" stroke-width="1.3"></circle>
  <path d="M260.5 115 a5.5 4.6 0 0 1 11 0" stroke-width="1.3"></path>
</g>
<g class="rb-sub s3">
  <circle cx="266" cy="168" r="10"></circle>
  <circle cx="266" cy="164.8" r="3" stroke-width="1.3"></circle>
  <path d="M260.5 173 a5.5 4.6 0 0 1 11 0" stroke-width="1.3"></path>
</g>
<g class="rb-pay p1">
  <circle cx="290" cy="34" r="5.5"></circle>
  <path d="M287.5 34 h5" stroke-width="1.2"></path>
</g>
<g class="rb-pay p2">
  <circle cx="290" cy="92" r="5.5"></circle>
  <path d="M287.5 92 h5" stroke-width="1.2"></path>
</g>
<g class="rb-pay p3">
  <circle cx="290" cy="150" r="5.5"></circle>
  <path d="M287.5 150 h5" stroke-width="1.2"></path>
</g>
<circle class="rb-flow w1" r="2.6" fill="#fff" stroke="none">
  <animateMotion dur="5.6s" repeatCount="indefinite" calcMode="linear" keyPoints="0;0;1;1" keyTimes="0;0.52;0.66;1" path="M254 56 L101 102"></animateMotion>
</circle>
<circle class="rb-flow w2" r="2.6" fill="#fff" stroke="none">
  <animateMotion dur="5.6s" repeatCount="indefinite" calcMode="linear" keyPoints="0;0;1;1" keyTimes="0;0.58;0.72;1" path="M254 110 L101 110"></animateMotion>
</circle>
<circle class="rb-flow w3" r="2.6" fill="#fff" stroke="none">
  <animateMotion dur="5.6s" repeatCount="indefinite" calcMode="linear" keyPoints="0;0;1;1" keyTimes="0;0.64;0.78;1" path="M254 164 L101 118"></animateMotion>
</circle>
<g class="rb-stack">
  <ellipse cx="84" cy="152" rx="13" ry="4.5"></ellipse>
  <ellipse cx="84" cy="146" rx="13" ry="4.5"></ellipse>
  <ellipse cx="84" cy="140" rx="13" ry="4.5"></ellipse>
</g>
<circle class="rb-gain" cx="84" cy="110" r="15" stroke-width="1"></circle>
`;

const ch4Svg = `
<path class="draw f1" pathLength="1" d="M70 168 H290"></path>
<path class="draw f1" pathLength="1" d="M86 175 h12 M120 175 h10 M254 175 h12 M222 175 h8" stroke-width="1" opacity="0.5"></path>
<path class="draw tfs1" pathLength="1" d="M120 168 C118 152 122 144 120 136"></path>
<path class="draw tfs1" pathLength="1" d="M120 152 C112 148 108 143 106 137 M120 146 C128 142 131 138 133 132"></path>
<path class="draw tfs2" pathLength="1" d="M180 168 C178 142 183 128 180 112"></path>
<path class="draw tfs2" pathLength="1" d="M180 146 C171 142 167 136 165 129 M180 138 C189 134 193 129 195 122"></path>
<path class="draw tfs3" pathLength="1" d="M240 168 C242 150 238 140 240 126"></path>
<path class="draw tfs3" pathLength="1" d="M240 150 C232 146 229 141 227 135 M240 144 C248 140 251 136 253 130"></path>
<g class="tf-coin c1">
  <circle cx="120" cy="124" r="10"></circle>
  <path d="M116 121 h8 M120 121 v8" stroke-width="1.3"></path>
</g>
<g class="tf-coin c2">
  <circle cx="180" cy="98" r="12"></circle>
  <path d="M175 94.5 h10 M180 94.5 v10" stroke-width="1.3"></path>
</g>
<g class="tf-coin c3">
  <circle cx="240" cy="113" r="10"></circle>
  <path d="M236 110 h8 M240 110 v8" stroke-width="1.3"></path>
</g>
<g class="tf-crown">
  <path d="M170 76 l3 -9 7 6 7 -6 3 9 z"></path>
</g>
<circle class="tf-pulse" cx="180" cy="98" r="12" stroke-width="1"></circle>
`;

const CHANNEL_SHOWS = [ch1Svg, ch2Svg, ch3Svg, ch4Svg];

export function ChannelTV() {
  const [channel, setChannel] = useState(0);
  const [noise, setNoise] = useState(false);
  const [knobDeg, setKnobDeg] = useState(0);
  const [pressed, setPressed] = useState<PressKey | null>(null);
  const [stickL, setStickL] = useState({ x: 0, y: 0 });
  const [stickR, setStickR] = useState({ x: 0, y: 0 });
  const [dragStick, setDragStick] = useState<StickSide | null>(null);

  const ps5Ref = useRef<SVGSVGElement>(null);
  const noiseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragRef = useRef<StickSide | null>(null);

  const active = useMemo(() => CHANNELS[channel], [channel]);

  const changeChannel = useCallback(
    (next: number) => {
      if (next === channel || noise) return;
      setNoise(true);
      setKnobDeg((d) => d + 90);
      if (noiseTimer.current) clearTimeout(noiseTimer.current);
      noiseTimer.current = setTimeout(() => {
        setChannel(next);
        setNoise(false);
      }, NOISE_MS);
    },
    [channel, noise],
  );

  const nextChannel = useCallback(() => {
    changeChannel((channel + 1) % CHANNELS.length);
  }, [changeChannel, channel]);

  const pulseKey = useCallback((key: PressKey) => {
    setPressed(key);
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => setPressed(null), 200);
  }, []);

  const moveStick = useCallback((event: PointerEvent | ReactPointerEvent) => {
    const side = dragRef.current;
    const svg = ps5Ref.current;
    if (!side || !svg) return;

    const rect = svg.getBoundingClientRect();
    const scale = 420 / rect.width;
    const originX = side === "L" ? 163 : 257;
    const originY = 158;
    const rawX = (event.clientX - rect.left) * scale - originX;
    const rawY = (event.clientY - rect.top) * scale - originY;

    let x = rawX * Math.cos(-STICK_TILT) - rawY * Math.sin(-STICK_TILT);
    let y = rawX * Math.sin(-STICK_TILT) + rawY * Math.cos(-STICK_TILT);
    const len = Math.hypot(x, y);
    if (len > STICK_RADIUS) {
      x = (x / len) * STICK_RADIUS;
      y = (y / len) * STICK_RADIUS;
    }

    if (side === "L") setStickL({ x, y });
    else setStickR({ x, y });
  }, []);

  const startStick = useCallback(
    (side: StickSide, event: ReactPointerEvent) => {
      event.preventDefault();
      dragRef.current = side;
      setDragStick(side);
      moveStick(event.nativeEvent);
    },
    [moveStick],
  );

  const endStick = useCallback(() => {
    const side = dragRef.current;
    if (!side) return;
    if (side === "L") setStickL({ x: 0, y: 0 });
    else setStickR({ x: 0, y: 0 });
    dragRef.current = null;
    setDragStick(null);
  }, []);

  useEffect(() => {
    const onMove = (event: PointerEvent) => moveStick(event);
    const onUp = () => endStick();
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (noiseTimer.current) clearTimeout(noiseTimer.current);
      if (pressTimer.current) clearTimeout(pressTimer.current);
    };
  }, [endStick, moveStick]);

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.sectionHead}>
          <p className={styles.sectionTag}>PLAYBOOK · 玩法频道</p>
          <h2 className={styles.sectionTitle}>不止 API,还有得玩。</h2>
        </header>

        <div className={styles.layout}>
          <div className={styles.copy}>
            <div className={styles.rule} aria-hidden="true" />
            <p className={styles.copyTitle}>Token 不该只是消耗品。</p>
            <p className={styles.copyBody}>
              随想更想把它做成一种趣味——让每一次消耗都多出一点意义:开出的盲盒、签下的日子、流回的佣金、长出的收成。
            </p>
          </div>

          <div className={styles.tvWrap}>
            <div className={styles.ctv}>
              <div className={styles.body}>
                <svg
                  ref={ps5Ref}
                  className={styles.ps5}
                  viewBox="0 0 420 270"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="psBody" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#ffffff" />
                      <stop offset="1" stopColor="#efefec" />
                    </linearGradient>
                  </defs>
                  <g
                    stroke="#0a0a0a"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path
                      fill="url(#psBody)"
                      d="M101 70 C140 52 280 52 319 70 C345 80 365 120 372 170 C376 205 368 235 345 242 C322 248 305 230 295 210 C285 192 270 185 250 185 L170 185 C150 185 135 192 125 210 C115 230 98 248 75 242 C52 235 44 205 48 170 C55 120 75 80 101 70 Z"
                    />
                    <path
                      d="M112 78 C148 62 272 62 308 78"
                      stroke="rgba(10,10,10,0.16)"
                      strokeWidth="0.9"
                      fill="none"
                    />
                    <path
                      d="M97 72 C105 62 118 56 132 54"
                      strokeWidth="1.1"
                      fill="none"
                    />
                    <path
                      d="M323 72 C315 62 302 56 288 54"
                      strokeWidth="1.1"
                      fill="none"
                    />

                    <rect
                      className={`psk psk-pad${pressed === "pad" ? " on" : ""}`}
                      x="165"
                      y="74"
                      width="90"
                      height="48"
                      rx="13"
                      fill="#fafaf7"
                      onPointerDown={() => pulseKey("pad")}
                    />
                    <path
                      d="M174 81 v34 M246 81 v34"
                      stroke="rgba(10,10,10,0.13)"
                      strokeWidth="0.9"
                    />

                    <rect
                      className={`psk${pressed === "du" ? " on" : ""}`}
                      x="106"
                      y="96"
                      width="14"
                      height="15"
                      rx="3.5"
                      fill="#fff"
                      onPointerDown={() => pulseKey("du")}
                    />
                    <rect
                      className={`psk${pressed === "dd" ? " on" : ""}`}
                      x="106"
                      y="128"
                      width="14"
                      height="15"
                      rx="3.5"
                      fill="#fff"
                      onPointerDown={() => pulseKey("dd")}
                    />
                    <rect
                      className={`psk${pressed === "dl" ? " on" : ""}`}
                      x="89"
                      y="112"
                      width="15"
                      height="14"
                      rx="3.5"
                      fill="#fff"
                      onPointerDown={() => pulseKey("dl")}
                    />
                    <rect
                      className={`psk${pressed === "dr" ? " on" : ""}`}
                      x="122"
                      y="112"
                      width="15"
                      height="14"
                      rx="3.5"
                      fill="#fff"
                      onPointerDown={() => pulseKey("dr")}
                    />

                    <g
                      className={`psk${pressed === "tri" ? " on" : ""}`}
                      onPointerDown={() => pulseKey("tri")}
                    >
                      <circle className="psk-base" cx="307" cy="96" r="9.5" fill="#fff" />
                      <path
                        className="psk-sym"
                        d="M307 91.8 l4.4 7.6 h-8.8 z"
                        stroke="#525252"
                        strokeWidth="1.1"
                        fill="none"
                      />
                    </g>
                    <g
                      className={`psk${pressed === "cir" ? " on" : ""}`}
                      onPointerDown={() => pulseKey("cir")}
                    >
                      <circle className="psk-base" cx="325" cy="114" r="9.5" fill="#fff" />
                      <circle
                        className="psk-sym"
                        cx="325"
                        cy="114"
                        r="3.8"
                        stroke="#525252"
                        strokeWidth="1.1"
                        fill="none"
                      />
                    </g>
                    <g
                      className={`psk${pressed === "cro" ? " on" : ""}`}
                      onPointerDown={() => pulseKey("cro")}
                    >
                      <circle className="psk-base" cx="307" cy="132" r="9.5" fill="#fff" />
                      <path
                        className="psk-sym"
                        d="M303.6 128.6 l6.8 6.8 M310.4 128.6 l-6.8 6.8"
                        stroke="#525252"
                        strokeWidth="1.1"
                      />
                    </g>
                    <g
                      className={`psk${pressed === "squ" ? " on" : ""}`}
                      onPointerDown={() => pulseKey("squ")}
                    >
                      <circle className="psk-base" cx="289" cy="114" r="9.5" fill="#fff" />
                      <rect
                        className="psk-sym"
                        x="285.2"
                        y="110.2"
                        width="7.6"
                        height="7.6"
                        stroke="#525252"
                        strokeWidth="1.1"
                        fill="none"
                      />
                    </g>

                    <g>
                      <circle cx="163" cy="158" r="15" fill="#f4f4f1" />
                      <g
                        className={`stick-cap${dragStick === "L" ? " drag" : ""}`}
                        style={{
                          transform: `translate(${stickL.x}px, ${stickL.y}px)`,
                        }}
                      >
                        <circle cx="163" cy="158" r="9" fill="#fff" />
                        <path
                          d="M157 152.5 a8.5 8.5 0 0 1 9 -2.8"
                          stroke="rgba(10,10,10,0.25)"
                          strokeWidth="0.9"
                          fill="none"
                        />
                      </g>
                      <circle
                        className="stick-hit"
                        cx="163"
                        cy="158"
                        r="17"
                        fill="transparent"
                        stroke="none"
                        onPointerDown={(e) => startStick("L", e)}
                      />
                    </g>

                    <g>
                      <circle cx="257" cy="158" r="15" fill="#f4f4f1" />
                      <g
                        className={`stick-cap${dragStick === "R" ? " drag" : ""}`}
                        style={{
                          transform: `translate(${stickR.x}px, ${stickR.y}px)`,
                        }}
                      >
                        <circle cx="257" cy="158" r="9" fill="#fff" />
                        <path
                          d="M251 152.5 a8.5 8.5 0 0 1 9 -2.8"
                          stroke="rgba(10,10,10,0.25)"
                          strokeWidth="0.9"
                          fill="none"
                        />
                      </g>
                      <circle
                        className="stick-hit"
                        cx="257"
                        cy="158"
                        r="17"
                        fill="transparent"
                        stroke="none"
                        onPointerDown={(e) => startStick("R", e)}
                      />
                    </g>

                    <circle
                      className={`psk psk-solo${pressed === "ps" ? " on" : ""}`}
                      cx="210"
                      cy="150"
                      r="5.5"
                      fill="#fff"
                      onPointerDown={() => pulseKey("ps")}
                    />
                    <rect
                      className={`psk psk-solo${pressed === "mic" ? " on" : ""}`}
                      x="196"
                      y="168"
                      width="28"
                      height="4.5"
                      rx="2.25"
                      strokeWidth="1"
                      fill="#fafaf7"
                      onPointerDown={() => pulseKey("mic")}
                    />

                    <path d="M153 84 l-6 8 M267 84 l6 8" strokeWidth="1.1" />
                    <path
                      d="M120 180 C108 200 97 220 90 233"
                      stroke="rgba(10,10,10,0.18)"
                      strokeWidth="0.9"
                      fill="none"
                    />
                    <path
                      d="M300 180 C312 200 323 220 330 233"
                      stroke="rgba(10,10,10,0.18)"
                      strokeWidth="0.9"
                      fill="none"
                    />
                  </g>
                </svg>

                <svg
                  className={styles.antenna}
                  viewBox="0 0 140 46"
                  aria-hidden="true"
                >
                  <path d="M70 44 L32 6" />
                  <path d="M70 44 L108 10" />
                  <circle className="ant-cap" cx="32" cy="6" r="3" />
                  <circle className="ant-cap" cx="108" cy="10" r="3" />
                </svg>

                <div className={styles.inner}>
                  <div className={styles.screen}>
                    {!noise && (
                      <svg
                        key={channel}
                        className={styles.show}
                        viewBox="0 0 360 220"
                        fill="none"
                        stroke="#fff"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        dangerouslySetInnerHTML={{
                          __html: CHANNEL_SHOWS[channel],
                        }}
                      />
                    )}
                    <div className={styles.scanlines} aria-hidden="true" />
                    <div className={styles.beam} aria-hidden="true" />
                    <div className={styles.vignette} aria-hidden="true" />
                    {noise && <div className={styles.noise} aria-hidden="true" />}
                    <span className={styles.channelLabel}>
                      CH·0{channel + 1} — {active.name}
                    </span>
                    <span className={styles.hint}>{active.hint}</span>
                  </div>

                  <div className={styles.panel}>
                    <span className={styles.panelTag}>CHANNELS</span>
                    <ul className={styles.list}>
                      {CHANNELS.map((item, index) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            className={`${styles.pick} ${
                              index === channel ? styles.pickActive : ""
                            }`}
                            onClick={() => changeChannel(index)}
                          >
                            <span className={styles.pickNo}>0{index + 1}</span>
                            <span className={styles.pickName}>{item.name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className={styles.knob}
                      aria-label="换台"
                      onClick={nextChannel}
                    >
                      <span
                        className={styles.knobDisc}
                        style={{ transform: `rotate(${knobDeg}deg)` }}
                      >
                        <span className={styles.knobPointer} />
                      </span>
                    </button>
                    <span className={styles.next}>换台</span>
                    <div className={styles.grill} aria-hidden="true">
                      <i />
                      <i />
                      <i />
                      <i />
                    </div>
                  </div>
                </div>

                <div className={styles.legs} aria-hidden="true">
                  <i />
                  <i />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
