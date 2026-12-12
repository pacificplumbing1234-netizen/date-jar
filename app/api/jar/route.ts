// The one address two linked phones talk to. Every request is a POST with an
// `action` (create, invite, join, sync, ops, leave): the jar's id and the
// phone's key travel in the body, never in the address. The rules are in
// lib/jar/server.ts.
import { getPhotoStore } from "@/lib/jar/photos";
import { handle } from "@/lib/jar/server";
import { getStore } from "@/lib/jar/store";

const MAX_BODY = 300_000;

const json = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const store = getStore();
  if (!store) return json(503, { error: "off" });

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json(413, { error: "too-big" });
    body = JSON.parse(text);
  } catch {
    return json(400, { error: "bad-request" });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json(400, { error: "bad-request" });

  // Only used to slow down guessing at codes, and only as a short hash (lib/jar/server.ts).
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  try {
    const out = await handle(store, body as Record<string, unknown>, ip, getPhotoStore() ?? undefined);
    return json(out.status, out.body);
  } catch (err) {
    console.error("[jar]", err instanceof Error ? err.message : err);
    return json(500, { error: "try-again" });
  }
}
