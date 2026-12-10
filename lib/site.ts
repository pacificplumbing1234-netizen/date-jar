/** Public code repository (also where a venue or publisher can reach us). */
export const REPO_URL = "https://github.com/pacificplumbing1234-netizen/date-jar";

export const APP_NAME = "Date Jar";
export const APP_TAGLINE = "One good idea for tonight, picked for the two of you.";

/**
 * The one User-Agent every automated request carries (feeds, robots.txt, the
 * one-time coordinate lookups), so a site owner can see who is asking and why.
 */
export const USER_AGENT = `DateJar/0.1 (+${REPO_URL})`;

/** Short product token used when matching robots.txt groups. */
export const ROBOTS_TOKEN = "datejar";

/** Shown on the About page when set. Left empty until Blake picks one. */
export const CONTACT_EMAIL = "";

/**
 * Public address of the site. NEXT_PUBLIC_SITE_URL wins (set it when a custom
 * domain is added); on Vercel the production URL is provided automatically.
 */
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}
