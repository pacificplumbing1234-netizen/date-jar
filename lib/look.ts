// The two looks (Blake, 2026-12-15): dark is the blue hour the app was designed in, light is the
// same sky in the early morning. The colors of both live at the top of app/globals.css, and the one
// showing is `data-look` on <html>. The choice is kept on this phone and never shared: the two of
// you can each have your own.
import { loadLook, LOOK_KEY, saveLook } from "./storage";

export const LOOKS = ["dark", "light", "auto"] as const;
/** "auto" follows the phone's own light or dark setting, as it changes. */
export type Look = (typeof LOOKS)[number];
/** What is on screen: one or the other, never "auto". */
export type Shown = Exclude<Look, "auto">;

/** The page's own color in each look, for the browser's bars (the `--color-ink` of app/globals.css). */
export const PAGE_COLOR: Record<Shown, string> = { dark: "#121226", light: "#f5f2fb" };

export const PHONE_IS_LIGHT = "(prefers-color-scheme: light)";

/**
 * Nothing saved means "Match phone" (Blake, 2026-12-15: "new people to start on Match phone"). The
 * script below writes the starting look down on a phone's first visit, so this is only reached when
 * storage is blocked or what is in it makes no sense.
 */
export function chosenLook(saved: unknown): Look {
  return (LOOKS as readonly unknown[]).includes(saved) ? (saved as Look) : "auto";
}

export function shownLook(look: Look, phoneIsLight: boolean): Shown {
  return look === "auto" ? (phoneIsLight ? "light" : "dark") : look;
}

/**
 * Runs in the page's head, before anything is drawn, so a light phone never sees a dark flash.
 * The same rule as `shownLook`, written small because it travels with every page.
 *
 * It also settles the starting look, once. A new phone has nothing of ours on it and starts on
 * "Match phone". One that used the app before there were two looks has only ever seen it dark, so
 * it stays dark: an app someone knows should not turn white by itself. It has to happen here,
 * before the app writes anything (lib/area.ts does on the first visit), or a new phone would look
 * like one in use.
 */
export const LOOK_SCRIPT = `(function(){var l="auto";try{var s=localStorage,k=${JSON.stringify(LOOK_KEY)},v=s.getItem(k);if(v===null){for(var i=0;i<s.length;i++)if(s.key(i).indexOf("datejar:")===0)l="dark";s.setItem(k,JSON.stringify(l))}else l=JSON.parse(v)}catch(e){}if(l!=="dark"&&(l==="light"||matchMedia(${JSON.stringify(PHONE_IS_LIGHT)}).matches))document.documentElement.setAttribute("data-look","light")})()`;

function paint(shown: Shown): void {
  document.documentElement.dataset.look = shown;
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute("content", PAGE_COLOR[shown]);
}

/** Put the saved look on the page, with no ceremony. */
export function applyLook(): void {
  paint(shownLook(chosenLook(loadLook()), window.matchMedia(PHONE_IS_LIGHT).matches));
}

/**
 * Change the look in front of someone: the whole screen cross-fades at once, like the light in a
 * room. Every control has its own color transition, each with its own timing, so those are held
 * still for the swap or the page would change in patches. A phone without view transitions
 * simply switches. `render` is for whatever else has to change in the same frame.
 */
export function changeLook(look: Look, render?: () => void): void {
  saveLook(look);
  const root = document.documentElement;
  const shown = shownLook(look, window.matchMedia(PHONE_IS_LIGHT).matches);
  const swap = () => {
    root.dataset.switching = "true";
    paint(shown);
    render?.();
    void getComputedStyle(root).color; // settle the new colors while the transitions are held
    delete root.dataset.switching;
  };
  if (root.dataset.look === shown || !document.startViewTransition) swap();
  else document.startViewTransition(swap);
}
