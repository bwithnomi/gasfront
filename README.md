# Gasfront ⛈️

A live weather report for Ethereum mainnet: **https://gasfront.vercel.app**

[![Gasfront at 41°F: thin, squeezed digits for cheap gas, a real 50 ETH whale transfer striking as lightning over a skyline of recent blocks](docs/screenshot.jpg)](https://gasfront.vercel.app)

| Onchain | Weather |
|---|---|
| Base fee (gwei) | Temperature. The digits get wider and heavier as gas rises |
| Block fullness | Cloud cover |
| ETH transfers ≥ 25 ETH | Lightning strikes, plus the whale transfers ticker |
| USDC + USDT volume in the block | Rain (some drops are `$`) |
| Each new block | A gust of wind, and a new building in the skyline (height = tx count) |

Plus a **personal forecast** for any address or ENS name (`?w=vitalik.eth` share links), and a live Open Graph image so shared links preview the current weather.

Everything is read-only: no wallet connection, no contracts, no gas, no database, no API keys.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Add `?storm` to the URL to force a demo thunderstorm.

## Deploy to Vercel for free

1. Push this folder to a GitHub repo.
2. On vercel.com, choose **Add New → Project**, import the repo, and click **Deploy**. No settings needed.

Or from a terminal: `npx vercel` and follow the prompts.

### Staying free
- `/api/weather` sends `s-maxage=6`, so Vercel's CDN serves everyone from one cached response; the function runs roughly once per 6 seconds no matter how many viewers.
- The browser only polls while the tab is visible.
- Data comes from free public RPCs with automatic fallback. If they get flaky, create a free key at any RPC provider and set `RPC_URL` in Vercel's environment variables; it gets tried first.

## Where things live
- `lib/weather.ts`: turns the latest block into weather and the forecaster's script
- `lib/forecast.ts`: personal wallet forecasts
- `app/components/Sky.tsx`: the canvas sky (sun, clouds, rain, lightning, skyline)
- `app/components/ChainWeather.tsx`: the broadcast UI, polling, ticker
- `app/opengraph-image.tsx`: share preview image
