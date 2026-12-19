import { formatEther, formatGwei, parseAbiItem } from "viem";
import { client } from "./chain";

export type Whale = { hash: string; from: string; to: string | null; eth: number };

export type Weather = {
  blockNumber: number;
  blockTime: number; // unix seconds
  baseFeeGwei: number;
  tempF: number;
  tempC: number;
  fullness: number; // 0..1, block gas used / limit
  txCount: number;
  recent: number[]; // tx counts of recent blocks, oldest → newest
  whales: Whale[];
  stableTransfers: number;
  stableVolumeUsd: number;
  rain: number; // 0..1
  condition: string;
  emoji: string;
  forecast: string[];
  updatedAt: number;
};

const WHALE_ETH = 25;
const STABLES = [
  "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", // USDC
  "0xdAC17F958D2ee523a2206206994597C13D831ec7", // USDT
] as const;
const transferEvent = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 value)",
);

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

/** Gas → temperature. ~0.1 gwei ≈ 42°F, 5 gwei ≈ 85°F, 30 gwei ≈ 126°F. */
export function gweiToF(gwei: number) {
  return Math.round(40 + 25 * Math.log(1 + gwei));
}

function describe(w: Omit<Weather, "condition" | "emoji" | "forecast" | "updatedAt">) {
  const storms = w.whales.length;
  let condition: string;
  let emoji: string;
  if (storms >= 3) [condition, emoji] = ["Severe whale thunderstorms", "⛈️"];
  else if (w.tempF >= 100) [condition, emoji] = ["Gas heatwave", "🔥"];
  else if (storms > 0) [condition, emoji] = ["Isolated whale lightning", "🌩️"];
  else if (w.rain > 0.6) [condition, emoji] = ["Heavy stablecoin showers", "🌧️"];
  else if (w.fullness > 0.8) [condition, emoji] = ["Overcast, congested skies", "☁️"];
  else if (w.rain > 0.3) [condition, emoji] = ["Light USDC drizzle", "🌦️"];
  else if (w.fullness > 0.45) [condition, emoji] = ["Partly cloudy", "⛅"];
  else if (w.tempF < 50) [condition, emoji] = ["Cold and quiet. Gas is nearly free", "🥶"];
  else [condition, emoji] = ["Clear skies", "☀️"];

  // Deterministic per block so every viewer sees the same "broadcast".
  const pick = <T,>(arr: T[], salt: number) => arr[(w.blockNumber + salt) % arr.length];
  const lines: string[] = [];

  lines.push(
    w.tempF >= 100
      ? pick([
          `It's a scorching ${w.tempF}°F out there. Stay hydrated and maybe don't approve that swap right now.`,
          `Heat advisory in effect: base fee is ${w.baseFeeGwei.toFixed(2)} gwei. Mint responsibly.`,
        ], 0)
      : w.tempF < 50
        ? pick([
            `A crisp ${w.tempF}°F this block. Gas is so cheap you could deploy a meme coin out of boredom. Please don't.`,
            `Bundle up, it's ${w.tempF}°F. Perfect weather for that transaction you've been putting off.`,
          ], 0)
        : pick([
            `A comfortable ${w.tempF}°F on mainnet with a base fee of ${w.baseFeeGwei.toFixed(2)} gwei.`,
            `Temperatures holding at ${w.tempF}°F. Pleasant conditions for moderate degeneracy.`,
          ], 0),
  );

  if (storms > 0) {
    const big = w.whales[0];
    lines.push(
      `Lightning detected: ${storms} whale strike${storms > 1 ? "s" : ""}, the largest moving ${big.eth.toLocaleString(undefined, { maximumFractionDigits: 0 })} ETH. Keep your bags indoors.`,
    );
  } else {
    lines.push(pick([
      "No whale activity on radar. The big fish are napping.",
      "Seas are calm. Not a single whale breaching this block.",
    ], 1));
  }

  lines.push(
    w.rain > 0.6
      ? `Heavy stablecoin showers: $${compact(w.stableVolumeUsd)} in USDC/USDT moved in one block. Someone's rotating.`
      : w.rain > 0.2
        ? `Scattered stablecoin rain, about $${compact(w.stableVolumeUsd)} across ${w.stableTransfers} transfers.`
        : `Stablecoin drought: barely $${compact(w.stableVolumeUsd)} trickling through.`,
  );

  lines.push(pick([
    `Outlook: ${Math.round(30 + w.fullness * 60)}% chance of scattered liquidations this afternoon.`,
    `Outlook: ${Math.round(10 + storms * 20 + w.rain * 30) % 100}% chance of rug. As always.`,
    `Outlook: blocks ${Math.round(w.fullness * 100)}% full. Expect ${w.fullness > 0.6 ? "traffic on the mempool expressway" : "smooth sailing"}.`,
    "Outlook: high pressure system of hopium moving in from Crypto Twitter.",
  ], 2));

  return { condition, emoji, forecast: lines };
}

export function compact(n: number) {
  return Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

// Tx counts for recent blocks, kept across requests on a warm instance.
const txCounts = new Map<number, number>();
const HISTORY = 24;

async function recentTxCounts(latest: number, latestCount: number) {
  txCounts.set(latest, latestCount);
  const missing: number[] = [];
  for (let n = latest - HISTORY + 1; n < latest; n++) if (!txCounts.has(n)) missing.push(n);
  // One batched JSON-RPC request thanks to the transport's batch option.
  const got = await Promise.all(
    missing.map((n) =>
      client
        .getBlock({ blockNumber: BigInt(n) })
        .then((b) => [n, b.transactions.length] as const)
        .catch(() => null),
    ),
  );
  for (const g of got) if (g) txCounts.set(g[0], g[1]);
  for (const k of txCounts.keys()) if (k <= latest - HISTORY * 2) txCounts.delete(k);
  const out: number[] = [];
  for (let n = latest - HISTORY + 1; n <= latest; n++) {
    const c = txCounts.get(n);
    if (c !== undefined) out.push(c);
  }
  return out;
}

let cache: { at: number; data: Weather } | null = null;
let inflight: Promise<Weather> | null = null;

/** Latest-block weather, cached for a few seconds per server instance. */
export async function getWeather(): Promise<Weather> {
  if (cache && Date.now() - cache.at < 6_000) return cache.data;
  if (inflight) return inflight;
  inflight = fetchWeather()
    .then((data) => {
      cache = { at: Date.now(), data };
      return data;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

async function fetchWeather(): Promise<Weather> {
  const block = await client.getBlock({ blockTag: "latest", includeTransactions: true });

  const baseFeeGwei = Number(formatGwei(block.baseFeePerGas ?? 0n));
  const tempF = gweiToF(baseFeeGwei);

  const whales: Whale[] = block.transactions
    .map((tx) => ({ hash: tx.hash, from: tx.from, to: tx.to, eth: Number(formatEther(tx.value)) }))
    .filter((t) => t.eth >= WHALE_ETH)
    .sort((a, b) => b.eth - a.eth)
    .slice(0, 8);

  // Stablecoin flows in this block. Some public RPCs refuse getLogs; treat that as "no data".
  let stableTransfers = 0;
  let stableVolumeUsd = 0;
  try {
    const logs = await client.getLogs({
      address: [...STABLES],
      event: transferEvent,
      blockHash: block.hash!,
    });
    stableTransfers = logs.length;
    stableVolumeUsd = logs.reduce((s, l) => s + Number(l.args.value ?? 0n) / 1e6, 0);
  } catch {
    /* ignore */
  }

  const base = {
    blockNumber: Number(block.number),
    blockTime: Number(block.timestamp),
    baseFeeGwei,
    tempF,
    tempC: Math.round(((tempF - 32) * 5) / 9),
    fullness: clamp(Number(block.gasUsed) / Number(block.gasLimit)),
    txCount: block.transactions.length,
    recent: await recentTxCounts(Number(block.number), block.transactions.length),
    whales,
    stableTransfers,
    stableVolumeUsd,
    // $100k → 0, $1B → 1 on a log scale
    rain: clamp((Math.log10(stableVolumeUsd + 1) - 5) / 4),
  };
  return { ...base, ...describe(base), updatedAt: Date.now() };
}
