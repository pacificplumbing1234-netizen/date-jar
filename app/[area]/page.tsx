import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { App } from "@/components/App";
import { listAreas } from "@/lib/areas";
import { loadCatalog } from "@/lib/catalog";
import { linkingOn } from "@/lib/jar/store";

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
  return { manifest: `/${area}/app.webmanifest` };
}

export default async function AreaHome({ params }: Props) {
  const { area } = await params;
  if (!listAreas().some((a) => a.id === area)) notFound();
  return <App catalog={loadCatalog(area)} linking={linkingOn()} />;
}
