// The picture a link to Date Jar shows when it is sent (Messages, social apps): the jar, the
// name in the app's serif, the slogan and the city. Blake, 2026-12-13: a sent link was a small
// grey line next to Good News Daily's full card. Made at build time, one per area page.
import { ImageResponse } from "next/og";
import { APP_NAME, APP_TAGLINE } from "./site";

export const OG_SIZE = { width: 1200, height: 630 };

// The app's own colors (the top of app/globals.css): midnight ink, paper, rose.
const INK = "#121226";
const PAPER = "#f6eef3";
const PAPER_DIM = "#cfc9da";
const ROSE = "#ff7aa0";

/**
 * A Google font cut down to the letters the picture uses: Instrument Serif (the app's title face)
 * for the name, Inter (near the phone's own sans) for the rest. Fetched while the site is built,
 * never by a phone; if that fails the picture falls back to the built-in sans rather than failing
 * the build. Each line names its family, so a cut-down font never lends its few letters to another.
 */
async function googleFont(family: string, text: string): Promise<ArrayBuffer | null> {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}&text=${encodeURIComponent(text)}`)).text();
    const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
    if (!url) return null;
    const res = await fetch(url);
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

/** The jar with a heart, drawn as in scripts/make-icons.mjs. */
function Jar({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="88 80 336 360">
      <rect x="176" y="92" width="160" height="40" rx="20" fill={PAPER} />
      <path
        d="M168 150h176c36 26 56 62 56 104v102a72 72 0 0 1-72 72H184a72 72 0 0 1-72-72V254c0-42 20-78 56-104z"
        fill="none"
        stroke={PAPER}
        strokeWidth="26"
        strokeLinejoin="round"
      />
      <path d="M256 366s-66-40-66-88a36 36 0 0 1 66-20 36 36 0 0 1 66 20c0 48-66 88-66 88z" fill={ROSE} />
    </svg>
  );
}

function Pin({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={ROSE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

/** The share picture for one area ("the East Bay", "Chico"), as its sentence says it. */
export async function shareImage(place: string): Promise<ImageResponse> {
  const lines = `${APP_TAGLINE}Around ${place}`;
  const [font, sans] = await Promise.all([googleFont("Instrument+Serif", APP_NAME), googleFont("Inter:wght@400", lines)]);
  // Both or neither: a lone cut-down serif would lend its few letters to the other lines.
  const both = Boolean(font && sans);
  const fonts = both
    ? [
        { name: "Instrument Serif", data: font!, style: "normal" as const, weight: 400 as const },
        { name: "Inter", data: sans!, style: "normal" as const, weight: 400 as const },
      ]
    : [];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "76px 84px",
          backgroundColor: INK,
          // The home screen's dusk: blue from one side, rose from the other.
          backgroundImage: `radial-gradient(1000px 620px at 0% -10%, rgba(86, 112, 255, 0.5), rgba(18, 18, 38, 0) 70%), radial-gradient(1000px 620px at 100% -12%, rgba(255, 104, 150, 0.38), rgba(18, 18, 38, 0) 68%)`,
          color: PAPER,
          fontFamily: both ? "Inter" : undefined,
        }}
      >
        <Jar size={112} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontFamily: both ? "Instrument Serif" : undefined, fontSize: 168, lineHeight: 1, letterSpacing: "-0.01em" }}>{APP_NAME}</div>
          <div style={{ display: "flex", marginTop: 26, fontSize: 46, color: PAPER_DIM }}>{APP_TAGLINE}</div>
          <div style={{ display: "flex", alignItems: "center", marginTop: 44, fontSize: 38, color: ROSE }}>
            <Pin size={40} />
            <div style={{ display: "flex", marginLeft: 14 }}>Around {place}</div>
          </div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      ...(fonts.length ? { fonts } : {}),
    },
  );
}
