"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Weather, Whale } from "@/lib/weather";
import type { WalletForecast } from "@/lib/forecast";
import { Sky, type SkyHandle } from "./Sky";

const POLL_MS = 6_000;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const fmtEth = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 });
const compact = (n: number) =>
  Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const clamp = (n: number) => Math.min(1, Math.max(0, n));

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(mq.matches);
    const on = () => setReduce(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduce;
}

function useTypewriter(lines: string[], instant: boolean, holdMs = 7000) {
  const [idx, setIdx] = useState(0);
  const [text, setText] = useState("");
  const key = lines.join("|");
  useEffect(() => setIdx(0), [key]);
  useEffect(() => {
    const line = lines[idx % Math.max(lines.length, 1)] ?? "";
    let i = 0;
    setText(instant ? line : "");
    const type = instant
      ? undefined
      : setInterval(() => {
          i++;
          setText(line.slice(0, i));
          if (i >= line.length) clearInterval(type);
        }, 24);
    const next = setTimeout(() => setIdx((n) => n + 1), holdMs + (instant ? 0 : line.length * 24));
    return () => {
      clearInterval(type);
      clearTimeout(next);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, key, instant]);
  return text;
}

export default function ChainWeather() {
  const [weather, setWeather] = useState<Weather | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [celsius, setCelsius] = useState(false);
  const [whaleLog, setWhaleLog] = useState<(Whale & { block: number })[]>([]);
  const [pulse, setPulse] = useState(0);
  const lastBlock = useRef(0);
  const sky = useRef<SkyHandle | null>(null);
  const reduceMotion = useReducedMotion();

  const poll = useCallback(async () => {
    try {
      const res = await fetch("/api/weather", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Can't reach Ethereum right now.");
      setError(null);
      if (data.blockNumber !== lastBlock.current) {
        const first = lastBlock.current === 0;
        lastBlock.current = data.blockNumber;
        setWeather(data);
        if (!first) {
          sky.current?.gust();
          setPulse((p) => p + 1);
        }
        // Spread this block's whale strikes across the ~12s block time.
        (data.whales as Whale[]).slice(0, 5).forEach((wh, i) => {
          setTimeout(() => sky.current?.strike(`${fmtEth(wh.eth)} ETH`), 600 + i * 2200);
        });
        if (data.whales.length) {
          setWhaleLog((log) =>
            [...data.whales.map((w: Whale) => ({ ...w, block: data.blockNumber })), ...log].slice(0, 25),
          );
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Can't reach Ethereum right now.");
    }
  }, []);

  useEffect(() => {
    poll();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") poll();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [poll]);

  // ?storm forces a demo thunderstorm, handy for screenshots.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("storm")) return;
    const ids = [800, 2400, 4200].map((t, i) =>
      setTimeout(() => sky.current?.strike(`${[420, 1337, 69][i]} ETH (demo)`), t),
    );
    return () => ids.forEach(clearTimeout);
  }, []);

  const line = useTypewriter(weather?.forecast ?? ["Reading the latest block…"], reduceMotion);

  // The temperature's letterforms carry the heat: cold is thin and squeezed, hot is wide and heavy.
  const heat = clamp(((weather?.tempF ?? 60) - 35) / 85);
  const tempStyle = {
    fontVariationSettings: `"wdth" ${Math.round(50 + heat * 100)}, "wght" ${Math.round(250 + heat * 650)}`,
  };
  const temp = weather ? (celsius ? weather.tempC : weather.tempF) : null;

  const blocks = weather
    ? weather.recent.map((tx, i) => ({ n: weather.blockNumber - (weather.recent.length - 1 - i), tx }))
    : [];

  const shareText = weather
    ? `It's ${weather.tempF}°F on Ethereum right now. ${weather.condition}.`
    : "";
  const shareUrl = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <main className="page">
      <section className="sky">
        <Sky
          handleRef={sky}
          input={{
            tempF: weather?.tempF ?? 60,
            fullness: weather?.fullness ?? 0.3,
            rain: weather?.rain ?? 0,
            storm: weather?.whales.length ?? 0,
            blocks,
          }}
        />

        <header className="masthead">
          <span className="wordmark">Chain Weather</span>
          <span className="station">
            <span key={pulse} className={`dot${pulse ? " beat" : ""}`} aria-hidden />
            {weather ? (
              <>
                Ethereum, block{" "}
                <a href={`https://etherscan.io/block/${weather.blockNumber}`} target="_blank" rel="noreferrer">
                  {weather.blockNumber.toLocaleString()}
                </a>
              </>
            ) : (
              "Tuning in to Ethereum"
            )}
          </span>
        </header>

        <div className="now" aria-live="polite">
          <h1 className="reading">
            <span className="temp" style={tempStyle}>
              {temp ?? "--"}°
            </span>
            <span className="condition">{weather?.condition ?? "Reading the latest block"}</span>
          </h1>
          <div className="now-actions">
            <div className="units" role="group" aria-label="Temperature unit">
              <button aria-pressed={!celsius} onClick={() => setCelsius(false)}>
                °F
              </button>
              <button aria-pressed={celsius} onClick={() => setCelsius(true)}>
                °C
              </button>
            </div>
            {weather && (
              <a
                className="text-link"
                href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`}
                target="_blank"
                rel="noreferrer"
              >
                Post this forecast
              </a>
            )}
          </div>
          {error && <p className="err">{error} Retrying every 6 seconds.</p>}
        </div>
      </section>

      <section className="street">
        <div className="broadcast">
          <p className="forecaster">
            {line}
            {!reduceMotion && <span className="caret" aria-hidden />}
          </p>

          <dl className="legend">
            <div>
              <dt>{temp ?? "--"}° temperature</dt>
              <dd>
                is the gas price,{" "}
                {weather
                  ? `${weather.baseFeeGwei < 1 ? weather.baseFeeGwei.toFixed(3) : weather.baseFeeGwei.toFixed(2)} gwei`
                  : "…"}
              </dd>
            </div>
            <div>
              <dt>{weather ? Math.round(weather.fullness * 100) : "--"}% cloud cover</dt>
              <dd>is how full the latest block is</dd>
            </div>
            <div>
              <dt>${weather ? compact(weather.stableVolumeUsd) : "--"} of rain</dt>
              <dd>is USDC and USDT moved in this block</dd>
            </div>
            <div>
              <dt>
                {weather?.whales.length ?? 0} lightning strike{weather?.whales.length === 1 ? "" : "s"}
              </dt>
              <dd>are transfers of 25 ETH or more</dd>
            </div>
            <div>
              <dt>Each building</dt>
              <dd>is a recent block, as tall as its transaction count</dd>
            </div>
            <div>
              <dt>A gust of wind</dt>
              <dd>blows through when a new block lands, about every 12 seconds</dd>
            </div>
          </dl>
        </div>

        <WalletPanel />

        <div className="whales" aria-label="Recent whale transfers">
          <span className="whales-label">Whale transfers</span>
          <div className="whales-track">
            {whaleLog.length ? (
              <div className={`whales-move${reduceMotion ? " still" : ""}`}>
                {(reduceMotion ? whaleLog : [...whaleLog, ...whaleLog]).map((w, i) => (
                  <a key={`${w.hash}-${i}`} href={`https://etherscan.io/tx/${w.hash}`} target="_blank" rel="noreferrer">
                    <strong>{fmtEth(w.eth)} ETH</strong> from {short(w.from)} to {w.to ? short(w.to) : "a new contract"}
                  </a>
                ))}
              </div>
            ) : (
              <span className="quiet">None since you opened the page. Every new block is checked.</span>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

function WalletPanel() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WalletForecast | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const run = useCallback(async (query: string) => {
    if (!query.trim()) {
      setErr("Enter a 0x address or an ENS name like vitalik.eth.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/forecast?q=${encodeURIComponent(query.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setResult(data);
      const url = new URL(window.location.href);
      url.searchParams.set("w", data.ens ?? data.address);
      window.history.replaceState(null, "", url);
    } catch (e) {
      setResult(null);
      setErr(e instanceof Error ? e.message : "Couldn't check that wallet. Try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const w = new URLSearchParams(window.location.search).get("w");
    if (w) {
      setQ(w);
      run(w);
    }
  }, [run]);

  return (
    <div className="wallet">
      <h2>Check a wallet&rsquo;s weather</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(q);
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="vitalik.eth or 0x…"
          spellCheck={false}
          autoComplete="off"
          aria-label="Wallet address or ENS name"
        />
        <button disabled={busy}>{busy ? "Checking…" : "Check"}</button>
      </form>
      {!result && !err && <p className="hint">Read-only. Nothing to connect or sign.</p>}
      {err && <p className="err">{err}</p>}
      {result && (
        <div className="wf">
          <p className="wf-headline">{result.headline}</p>
          <p className="wf-who">{result.ens ?? short(result.address)}</p>
          {result.details.map((d) => (
            <p key={d} className="wf-meta">
              {d}
            </p>
          ))}
          <button
            className="text-link"
            onClick={() => {
              navigator.clipboard.writeText(window.location.href);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Link copied" : "Copy link to this forecast"}
          </button>
        </div>
      )}
    </div>
  );
}
