import { appManifest, MANIFEST_HEADERS } from "@/lib/manifest";

// The front door's home-screen app. Each area has its own beside its page (app/[area]/app.webmanifest).
export const dynamic = "force-static";

export function GET() {
  return Response.json(appManifest("/"), { headers: MANIFEST_HEADERS });
}
