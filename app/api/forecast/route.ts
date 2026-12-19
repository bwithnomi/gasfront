import { ForecastError, getForecast } from "@/lib/forecast";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  try {
    const data = await getForecast(q);
    return Response.json(data, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" },
    });
  } catch (e) {
    if (e instanceof ForecastError) return Response.json({ error: e.message }, { status: 400 });
    console.error(e);
    return Response.json({ error: "Couldn't reach the chain. Try again." }, { status: 503 });
  }
}
