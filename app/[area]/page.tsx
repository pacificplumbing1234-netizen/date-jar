import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { App } from "@/components/App";
import { said } from "@/lib/area";
import { listAreas } from "@/lib/areas";
import { loadCatalog } from "@/lib/catalog";
import { linkingOn } from "@/lib/jar/store";
import { APP_NAME, APP_TAGLINE } from "@/lib/site";

// One page per area, built from that area's folder in data/areas/ (docs/new-area.md). The link
// is how a town is handed to someone: they open it and add it to their home screen. An area
// still marked "draft" has its page too, so it can be looked at before it is offered.
export const dynamicParams = false;

export function generateStaticParams() {
  return listAreas().map((a) => ({ area: a.id }));
}

type Props = { params: Promise<{ area: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { area } = await params;
  const found = listAreas().find((a) => a.id === area);
  // A link sent for a city says the city, in its picture (opengraph-image.tsx) and its line.
  const description = found ? `${APP_TAGLINE} Around ${said(found).name}.` : APP_TAGLINE;
  return {
    manifest: `/${area}/app.webmanifest`,
    openGraph: { type: "website", siteName: APP_NAME, title: APP_NAME, description },
    twitter: { card: "summary_large_image", title: APP_NAME, description },
  };
}

export default async function AreaHome({ params }: Props) {
  const { area } = await params;
  if (!listAreas().some((a) => a.id === area)) notFound();
  return <App catalog={loadCatalog(area)} linking={linkingOn()} />;
}
