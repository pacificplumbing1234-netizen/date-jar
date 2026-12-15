import type { Metadata, Viewport } from "next";
import { Caveat, Instrument_Serif } from "next/font/google";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { LookKeeper } from "@/components/LookKeeper";
import { LOOK_SCRIPT, PAGE_COLOR } from "@/lib/look";
import { APP_NAME, APP_TAGLINE, siteUrl } from "@/lib/site";
import "./globals.css";

// Three voices (app/globals.css): a serif for titles (upright, with its slanted
// cut for one word in the home question), handwriting for the line kept about a
// date, and the phone's own font for everything else.
const instrument = Instrument_Serif({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
});

const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
  weight: "500",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: APP_TAGLINE,
  applicationName: APP_NAME,
  // The front door's home-screen app. An area's own page names its own (app/[area]/page.tsx).
  manifest: "/app.webmanifest",
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  // What a sent link shows: the name, the slogan and a picture (app/opengraph-image.tsx, lib/og.tsx).
  openGraph: { type: "website", siteName: APP_NAME, title: APP_NAME, description: APP_TAGLINE },
  twitter: { card: "summary_large_image", title: APP_NAME, description: APP_TAGLINE },
  // A private tool for two: keep it out of search results.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // paint under the notch; content pads itself with env(safe-area-inset-*)
  themeColor: PAGE_COLOR.dark, // components/LookKeeper.tsx changes it in the light look
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The head script may have changed data-look before React arrives, hence suppressHydrationWarning.
    <html lang="en" className={`${instrument.variable} ${caveat.variable}`} data-look="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} />
      </head>
      <body>
        {children}
        <LookKeeper />
        <Toaster
          theme="dark" // only a name here: its colors are ours, from app/globals.css, and follow the look
          position="top-center"
          offset={{ top: "calc(env(safe-area-inset-top, 0px) + 0.75rem)" }}
          mobileOffset={{ top: "calc(env(safe-area-inset-top, 0px) + 0.75rem)" }}
          toastOptions={{
            duration: 2600,
            // the same surface, edge and corner as everything else that floats (app/globals.css)
            style: {
              background: "var(--color-ink-3)",
              color: "var(--color-paper)",
              border: "1px solid var(--color-line-2)",
              borderRadius: "var(--radius-box)",
              fontFamily: "var(--font-sans)",
            },
          }}
        />
      </body>
    </html>
  );
}
