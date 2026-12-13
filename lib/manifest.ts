import type { MetadataRoute } from "next";
import { APP_MARK } from "./area";
import { APP_NAME, APP_TAGLINE } from "./site";

/**
 * The home-screen app as one area sees it. `home` is that area's own page ("/" or "/<id>"),
 * so an app added from a town's link opens in that town. The mark on the address tells the
 * page it was opened as the app (components/Picker.tsx), not followed as a link.
 */
export function appManifest(home: string): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: APP_TAGLINE,
    id: home,
    start_url: home === "/" ? "/" : `${home}?${APP_MARK}=1`,
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#121226",
    theme_color: "#121226",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

export const MANIFEST_HEADERS = { "Content-Type": "application/manifest+json; charset=utf-8" };
