import { appManifest, MANIFEST_HEADERS } from "@/lib/manifest";

// The address the home-screen app's manifest had before areas (2026-12-13). A phone that added
// the app back then may still ask for it, so it keeps answering, the same as /app.webmanifest.
export const dynamic = "force-static";

export function GET() {
  return Response.json(appManifest("/"), { headers: MANIFEST_HEADERS });
}
