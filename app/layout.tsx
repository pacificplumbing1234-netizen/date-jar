import type { Metadata, Viewport } from "next";
import { Newsreader } from "next/font/google";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { APP_NAME, APP_TAGLINE, siteUrl } from "@/lib/site";
import "./globals.css";

// Editorial serif for headlines. UI text uses the system font. One file only.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal"],
  axes: ["opsz"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: APP_TAGLINE,
  applicationName: APP_NAME,
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  // A private tool for two: keep it out of search results.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // paint under the notch; content pads itself with env(safe-area-inset-*)
  themeColor: "#150e1a",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={newsreader.variable}>
      <body>
        {children}
        <Toaster
          theme="dark"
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
