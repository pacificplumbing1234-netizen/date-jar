import { said } from "@/lib/area";
import { listAreas } from "@/lib/areas";
import { OG_SIZE, shareImage } from "@/lib/og";

// The picture a link to one area shows when it is sent: "Around Chico" (lib/og.tsx).
export const alt = "Date Jar: your next date, already picked";
export const size = OG_SIZE;
export const contentType = "image/png";

export function generateStaticParams() {
  return listAreas().map((a) => ({ area: a.id }));
}

export default async function Image({ params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const found = listAreas().find((a) => a.id === area) ?? listAreas().find((a) => a.default)!;
  return shareImage(said(found).name);
}
