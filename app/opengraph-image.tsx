import { ImageResponse } from "next/og";
import { getWeather } from "@/lib/weather";

export const alt = "Current weather on Ethereum";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 60;

export default async function Image() {
  const w = await getWeather().catch(() => null);
  const hot = (w?.tempF ?? 60) >= 90;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 64,
          color: "white",
          background: hot
            ? "linear-gradient(180deg, #96423a 0%, #ffaa54 78%, #262b33 78%)"
            : "linear-gradient(180deg, #225ca8 0%, #96c6e8 78%, #262b33 78%)",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 36, fontWeight: 700, color: "#ffb547" }}>
          Chain Weather
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 200, fontWeight: 800, lineHeight: 1 }}>{w ? `${w.tempF}°F` : "--°"}</div>
            <div style={{ fontSize: 48 }}>{w?.condition ?? "Live onchain forecast"}</div>
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 30, color: "#a9b1bf" }}>
          {w
            ? `Gas is ${w.baseFeeGwei.toFixed(2)} gwei and the latest block is ${Math.round(w.fullness * 100)}% full`
            : "Gas is the temperature. Whales are lightning."}
        </div>
      </div>
    ),
    size,
  );
}
