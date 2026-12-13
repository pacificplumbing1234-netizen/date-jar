import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AboutPage } from "@/components/AboutPage";
import { listAreas, readSources } from "@/lib/areas";
import { loadCatalog } from "@/lib/catalog";

export const dynamicParams = false;

export function generateStaticParams() {
  return listAreas().map((a) => ({ area: a.id }));
}

type Props = { params: Promise<{ area: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { area } = await params;
  return { title: "About", manifest: `/${area}/app.webmanifest` };
}

export default async function About({ params }: Props) {
  const { area } = await params;
  if (!listAreas().some((a) => a.id === area)) notFound();
  return <AboutPage catalog={loadCatalog(area)} sources={readSources(area)} />;
}
