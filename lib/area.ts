// What the phone needs to know about areas. Pure and safe to run anywhere: the
// reading of data/areas/ lives in lib/areas.ts, which only the server can use.
import type { Area } from "./schema";

/** An area as the chooser offers it, with the address of its own page. */
export interface AreaChoice {
  id: string;
  name: string;
  covers: string;
  /** "/" for the area at the front door, "/<id>" for every other */
  href: string;
}

/** Whether a point lies inside an area's box. */
export function inBox(area: Pick<Area, "box">, p: { lat: number; lng: number }): boolean {
  return p.lat >= area.box.south && p.lat <= area.box.north && p.lng >= area.box.west && p.lng <= area.box.east;
}

/** An area's two names as a sentence says them: "in the East Bay", "outside the Bay Area", "in Chico". */
export function said(area: Pick<Area, "name" | "wideName" | "nameSaid" | "wideSaid">): { name: string; wide: string } {
  return { name: area.nameSaid ?? area.name, wide: area.wideSaid ?? area.wideName };
}

export function areaHref(area: Pick<Area, "id" | "default">): string {
  return area.default ? "/" : `/${area.id}`;
}

/**
 * The area this phone chose in Settings, when it is not the one the page is for. An app on
 * the home screen always opens at the address it was added from, so a later change of area
 * is remembered here and the app goes there when it opens.
 */
const KEY = "datejar:area";

export function chosenArea(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function chooseArea(id: string): void {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    // storage blocked: the choice lasts for this visit only
  }
}

/** The mark an app on the home screen opens with, so a plain link to another area is never sent elsewhere. */
export const APP_MARK = "app";
