import { areaHref } from "@/lib/area";
import { listAreas } from "@/lib/areas";
import { appManifest, MANIFEST_HEADERS } from "@/lib/manifest";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return listAreas().map((a) => ({ area: a.id }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const found = listAreas().find((a) => a.id === area);
  if (!found) return new Response("Not found", { status: 404 });
  return Response.json(appManifest(areaHref(found)), { headers: MANIFEST_HEADERS });
}
