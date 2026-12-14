import { said } from "@/lib/area";
import { defaultArea } from "@/lib/areas";
import { OG_SIZE, shareImage } from "@/lib/og";

// The picture a link to the front door shows when it is sent (lib/og.tsx).
export const alt = "Date Jar: your next date, already picked";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return shareImage(said(defaultArea()).name);
}
