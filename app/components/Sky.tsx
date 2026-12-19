"use client";

import { useEffect, useRef } from "react";

export type SkyBlock = { n: number; tx: number };

export type SkyInput = {
  tempF: number;
  fullness: number; // clouds
  rain: number; // 0..1
  storm: number; // whale count in block
  blocks: SkyBlock[]; // recent blocks, oldest → newest, for the skyline
};

export type SkyHandle = {
  strike: (label: string) => void;
  gust: () => void;
};

type Cloud = { x: number; y: number; s: number; speed: number; puffs: [number, number, number][] };
type Drop = { x: number; y: number; v: number; len: number; dollar: boolean };
type Bolt = { pts: [number, number][]; life: number; label: string; x: number; y: number };
type Streak = { x: number; y: number; len: number; life: number };

const AMBER = [255, 181, 71];
const BUILDING = [27, 32, 41];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (c1: number[], c2: number[], t: number) => c1.map((v, i) => Math.round(lerp(v, c2[i], t)));
const rgb = (c: number[], a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// Sky palettes keyed by temperature, cold → hot
const PALETTE: { t: number; top: number[]; bottom: number[] }[] = [
  { t: 35, top: [16, 34, 72], bottom: [92, 140, 186] },
  { t: 60, top: [34, 92, 168], bottom: [150, 198, 232] },
  { t: 80, top: [44, 118, 196], bottom: [252, 212, 160] },
  { t: 100, top: [150, 66, 58], bottom: [255, 170, 84] },
  { t: 130, top: [88, 12, 22], bottom: [255, 96, 44] },
];

function skyColors(tempF: number, gloom: number) {
  let i = 0;
  while (i < PALETTE.length - 2 && tempF > PALETTE[i + 1].t) i++;
  const a = PALETTE[i], b = PALETTE[i + 1];
  const t = Math.min(1, Math.max(0, (tempF - a.t) / (b.t - a.t)));
  const grey = [70, 76, 92];
  return {
    top: mix(mix(a.top, b.top, t), grey, gloom * 0.7),
    bottom: mix(mix(a.bottom, b.bottom, t), grey, gloom * 0.6),
  };
}

function makeCloud(w: number, h: number, x?: number): Cloud {
  // Smaller clouds on narrow screens so they don't bury the reading.
  const s = (0.6 + Math.random() * 0.9) * Math.min(1, Math.max(0.45, w / 1000));
  const puffs: [number, number, number][] = [];
  const n = 5 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    puffs.push([(i - n / 2) * 28 * s + Math.random() * 10, -Math.random() * 22 * s, (22 + Math.random() * 22) * s]);
  }
  return { x: x ?? -200, y: 50 + Math.random() * h * 0.38, s, speed: 6 + Math.random() * 10, puffs };
}

function makeBolt(x: number, top: number, bottom: number): [number, number][] {
  const pts: [number, number][] = [[x, top]];
  let cx = x, cy = top;
  while (cy < bottom) {
    cy += 18 + Math.random() * 30;
    cx += (Math.random() - 0.5) * 60;
    pts.push([cx, Math.min(cy, bottom)]);
  }
  return pts;
}

// Stable pseudo-random per block so a building keeps its windows as it moves.
const hash = (n: number) => {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
};

export function Sky({ input, handleRef }: { input: SkyInput; handleRef: React.MutableRefObject<SkyHandle | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef(input);
  inputRef.current = input;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const parent = canvas.parentElement!;
    const ctx = canvas.getContext("2d")!;
    const font = getComputedStyle(document.body).fontFamily;
    let w = 0, h = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = parent.clientWidth;
      h = parent.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(parent);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clouds: Cloud[] = Array.from({ length: 5 }, () => makeCloud(w, h, Math.random() * w));
    const drops: Drop[] = [];
    const bolts: Bolt[] = [];
    const streaks: Streak[] = [];
    const heights = new Map<number, number>(); // eased building heights by block number
    let flash = 0;
    let wind = 0;
    let shown = { tempF: input.tempF, fullness: input.fullness, rain: input.rain, storm: input.storm };

    handleRef.current = {
      strike(label) {
        const x = w * (0.4 + Math.random() * 0.45);
        const top = Math.max(110, h * 0.2);
        bolts.push({ pts: makeBolt(x, top, h), life: 1, label, x, y: top });
        flash = reduceMotion ? 0.12 : 0.5;
      },
      gust() {
        wind = 1;
        if (reduceMotion) return;
        for (let i = 0; i < 16; i++) {
          streaks.push({ x: -Math.random() * w * 0.5, y: Math.random() * h * 0.7, len: 40 + Math.random() * 120, life: 1 });
        }
      },
    };

    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target = inputRef.current;
      // Ease toward new readings so changes feel like weather, not a slideshow.
      const k = 1 - Math.pow(0.02, dt);
      shown = {
        tempF: lerp(shown.tempF, target.tempF, k),
        fullness: lerp(shown.fullness, target.fullness, k),
        rain: lerp(shown.rain, target.rain, k),
        storm: lerp(shown.storm, target.storm, k),
      };
      wind = Math.max(0, wind - dt * 0.35);
      flash = Math.max(0, flash - dt * 1.8);

      const gloom = Math.min(1, shown.fullness * 0.4 + shown.rain * 0.4 + Math.min(shown.storm, 4) * 0.12);
      const { top, bottom } = skyColors(shown.tempF, gloom);

      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, rgb(top));
      g.addColorStop(1, rgb(bottom));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Sun: bigger, redder and shimmering when gas is hot
      const heat = Math.min(1, Math.max(0, (shown.tempF - 60) / 60));
      const sunX = w * 0.8, sunY = h * 0.24;
      const sunR = 44 + heat * 40 + (reduceMotion ? 0 : Math.sin(now / 400) * heat * 4);
      const sunAlpha = 1 - gloom * 0.75;
      const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 3.2);
      halo.addColorStop(0, rgb(mix([255, 240, 170], [255, 120, 60], heat), 0.5 * sunAlpha));
      halo.addColorStop(1, rgb([255, 200, 120], 0));
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.fillStyle = rgb(mix([255, 244, 190], [255, 110, 50], heat), sunAlpha);
      ctx.fill();

      // Clouds: count tracks block fullness
      const want = Math.round(2 + shown.fullness * 12);
      if (clouds.length < want && Math.random() < dt * 2) clouds.push(makeCloud(w, h));
      const cloudShade = mix([255, 255, 255], [96, 102, 118], Math.min(1, gloom * 1.1));
      for (let i = clouds.length - 1; i >= 0; i--) {
        const c = clouds[i];
        c.x += (c.speed + wind * 220) * dt * (reduceMotion ? 0.3 : 1);
        if (c.x > w + 250) {
          if (clouds.length > want) clouds.splice(i, 1);
          else Object.assign(c, makeCloud(w, h));
          continue;
        }
        ctx.fillStyle = rgb(cloudShade, 0.9);
        for (const [px, py, r] of c.puffs) {
          ctx.beginPath();
          ctx.arc(c.x + px, c.y + py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Rain: stablecoin volume, with the occasional $ drop
      const wantDrops = Math.round(shown.rain * (reduceMotion ? 100 : 480));
      while (drops.length < wantDrops) {
        drops.push({ x: Math.random() * w * 1.2, y: Math.random() * -h, v: 500 + Math.random() * 300, len: 10 + Math.random() * 10, dollar: Math.random() < 0.06 });
      }
      if (drops.length > wantDrops) drops.length = wantDrops;
      const slant = 0.15 + wind * 0.8;
      ctx.strokeStyle = "rgba(200,225,255,0.55)";
      ctx.lineWidth = 1.2;
      ctx.font = `700 14px ${font}`;
      for (const d of drops) {
        d.y += d.v * dt;
        d.x += d.v * slant * dt;
        if (d.y > h) {
          d.y = -20;
          d.x = Math.random() * w * 1.2 - w * 0.2;
        }
        if (d.dollar) {
          ctx.fillStyle = "rgba(170,255,190,0.85)";
          ctx.fillText("$", d.x, d.y);
        } else {
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x - d.len * slant, d.y - d.len);
          ctx.stroke();
        }
      }

      // Wind streaks on each new block
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 2;
      for (let i = streaks.length - 1; i >= 0; i--) {
        const s = streaks[i];
        s.x += 900 * dt;
        s.life -= dt * 0.6;
        if (s.life <= 0 || s.x > w + s.len) {
          streaks.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = s.life;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + s.len, s.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Skyline: one building per recent block, height = tx count.
      // A block seen for the first time rises out of the street.
      const blocks = target.blocks;
      const count = Math.max(blocks.length, 24);
      const maxTx = Math.max(200, ...blocks.map((b) => b.tx));
      const bw = w / count;
      const first = heights.size === 0;
      const kh = 1 - Math.pow(0.05, dt);
      blocks.forEach((b, i) => {
        const goal = 20 + (b.tx / maxTx) * h * 0.2;
        const cur = heights.get(b.n) ?? (first || reduceMotion ? goal : 0);
        const bh = lerp(cur, goal, kh);
        heights.set(b.n, bh);
        const x = w - (blocks.length - i) * bw;
        const newest = i === blocks.length - 1;
        ctx.fillStyle = rgb(mix(BUILDING, top, 0.08));
        ctx.fillRect(x + 1, h - bh, bw - 2, bh);
        // Lit windows: sodium amber, fixed per block
        const r = hash(b.n);
        const cols = Math.max(1, Math.floor((bw - 8) / 9));
        for (let row = 0, wy = h - bh + 8; wy < h - 10; row++, wy += 12) {
          for (let c = 0; c < cols; c++) {
            if (hash(b.n * 131 + row * 17 + c) < 0.28 + r * 0.25) {
              ctx.fillStyle = rgb(AMBER, newest ? 0.95 : 0.6);
              ctx.fillRect(x + 5 + c * 9, wy, 4, 6);
            }
          }
        }
      });
      for (const n of heights.keys()) if (!blocks.some((b) => b.n === n)) heights.delete(n);

      // Lightning
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life -= dt * 0.7;
        if (b.life <= 0) {
          bolts.splice(i, 1);
          continue;
        }
        const a = b.life > 0.75 ? 1 : b.life / 0.75;
        ctx.strokeStyle = `rgba(255,255,230,${a})`;
        ctx.shadowColor = "rgba(190,210,255,0.9)";
        ctx.shadowBlur = 24;
        ctx.lineWidth = 3;
        ctx.beginPath();
        b.pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.font = `700 16px ${font}`;
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.shadowColor = "rgba(10,16,30,0.85)";
        ctx.shadowBlur = 8;
        ctx.textAlign = "center";
        ctx.fillText(b.label, b.x, b.y - 10);
        ctx.shadowBlur = 0;
        ctx.textAlign = "start";
      }
      if (flash > 0) {
        ctx.fillStyle = `rgba(235,240,255,${flash})`;
        ctx.fillRect(0, 0, w, h);
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      handleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <canvas ref={canvasRef} className="sky-canvas" aria-hidden="true" />;
}
