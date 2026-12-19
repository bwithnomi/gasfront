import { getWeather } from "@/lib/weather";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getWeather();
    // Let Vercel's CDN absorb traffic: one origin hit per ~6s no matter how many viewers.
    return Response.json(data, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=6, stale-while-revalidate=30" },
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Can't reach Ethereum right now." }, { status: 503 });
  }
}
