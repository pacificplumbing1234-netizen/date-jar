// Photos between two linked phones. Like /api/jar, every request is a POST and
// the jar's id and the phone's key travel in the body, never in the address:
//   { action: "put", jarId, key, id, data }  the picture, base64
//   { action: "get", jarId, key, id }        answers with the picture itself
// The rules are in lib/jar/server.ts (handlePhoto).
import { getPhotoStore } from "@/lib/jar/photos";
import { handlePhoto } from "@/lib/jar/server";
import { getStore } from "@/lib/jar/store";

/** A picture of 700 KB is about 940,000 characters of base64. */
const MAX_BODY = 1_100_000;

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const store = getStore();
  const photos = getPhotoStore();
  if (!store || !photos) return json(503, { error: "off" });

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json(413, { error: "too-big" });
    body = JSON.parse(text);
  } catch {
    return json(400, { error: "bad-request" });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json(400, { error: "bad-request" });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  try {
    const out = await handlePhoto(store, photos, body as Record<string, unknown>, ip);
    if ("bytes" in out) {
      // Private to the two phones: never cached anywhere in between.
      return new Response(out.bytes as BodyInit, { status: 200, headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
    }
    return json(out.status, out.body);
  } catch (err) {
    console.error("[jar photo]", err instanceof Error ? err.message : err);
    return json(500, { error: "try-again" });
  }
}
