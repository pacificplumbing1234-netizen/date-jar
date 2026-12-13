// "Not here yet": a city someone would like Date Jar to cover. The body is { city },
// nothing else is read or kept (lib/requests.ts), and the caller's address is used only
// as a short hash to slow down anyone sending the same thing over and over.
import { hashKey } from "@/lib/jar/server";
import { getStore } from "@/lib/jar/store";
import { cleanCity, getRequestStore } from "@/lib/requests";

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const requests = getRequestStore();
  const limits = getStore();
  if (!requests || !limits) return json(503, { error: "off" });

  let city: string | null = null;
  try {
    const text = await request.text();
    if (text.length > 2000) return json(413, { error: "too-big" });
    city = cleanCity((JSON.parse(text) as { city?: unknown })?.city);
  } catch {
    return json(400, { error: "bad-request" });
  }
  if (!city) return json(400, { error: "no-city" });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  try {
    if (!(await limits.allow(`city:${hashKey(ip).slice(0, 16)}`, 6, 3600))) return json(429, { error: "slow-down" });
    await requests.add(city);
    return json(200, { ok: true, city });
  } catch (err) {
    console.error("[city]", err instanceof Error ? err.message : err);
    return json(500, { error: "try-again" });
  }
}
