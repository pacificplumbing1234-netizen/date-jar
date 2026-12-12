// The shared calendar a phone subscribes to: webcal://<site>/api/cal/<token>.ics
// The token is long and random, and it only ever reads: it cannot change a jar.
import { buildFeed } from "@/lib/jar/feed";
import { getStore } from "@/lib/jar/store";

export async function GET(_request: Request, { params }: { params: Promise<{ feed: string }> }) {
  const { feed } = await params;
  const token = feed.replace(/\.ics$/i, "");
  const store = getStore();
  const jar = store && /^[A-Za-z0-9_-]{16,64}$/.test(token) ? await store.byFeed(token) : null;
  if (!jar) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(buildFeed(jar.doc.dates, new Date(), jar.doc.ritual ?? null), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="date-jar.ics"',
      "Cache-Control": "no-store",
    },
  });
}
