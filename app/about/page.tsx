import type { Metadata } from "next";
import { AboutPage } from "@/components/AboutPage";
import { defaultArea, readSources } from "@/lib/areas";
import { loadCatalog } from "@/lib/catalog";

export const metadata: Metadata = { title: "About" };

export default function About() {
  return <AboutPage catalog={loadCatalog()} sources={readSources(defaultArea().id)} />;
}
