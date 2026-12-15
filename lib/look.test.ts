import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { chosenLook, LOOK_SCRIPT, PAGE_COLOR, shownLook } from "./look";
import { LOOK_KEY } from "./storage";

const css = fs.readFileSync("app/globals.css", "utf8");

/** The tokens one look sets, from the two lists at the top of the stylesheet. */
function palette(selector: string): Map<string, string> {
  const at = css.indexOf(`${selector} {`);
  assert.ok(at > 0, `no ${selector} in globals.css`);
  const body = css.slice(at, css.indexOf("\n}", at)).replace(/\/\*[\s\S]*?\*\//g, "");
  return new Map([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const dark = palette('[data-look="dark"]');
const light = palette('[data-look="light"]');

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** What the head script does to a page, given what is saved and how the phone is set. */
function firstPaint(saved: string | null, phoneIsLight: boolean): string {
  let look = "dark"; // as the server sends it
  const run = new Function("localStorage", "matchMedia", "document", LOOK_SCRIPT);
  run({ getItem: (k: string) => (k === LOOK_KEY ? saved : null) }, () => ({ matches: phoneIsLight }), {
    documentElement: { setAttribute: (_: string, v: string) => (look = v) },
  });
  return look;
}

test("nothing chosen, or something unreadable, is dark", () => {
  for (const saved of [null, undefined, "", "blue", 3, {}]) assert.equal(chosenLook(saved), "dark");
  assert.equal(firstPaint(null, true), "dark");
  assert.equal(firstPaint("not json", true), "dark");
});

test("the head script paints what the app will show, so nothing flashes", () => {
  for (const look of ["dark", "light", "auto"] as const)
    for (const phoneIsLight of [true, false])
      assert.equal(firstPaint(JSON.stringify(look), phoneIsLight), shownLook(look, phoneIsLight), `${look}, phone ${phoneIsLight ? "light" : "dark"}`);
});

test("both looks set the same colors, so neither borrows one from the other", () => {
  assert.deepEqual([...light.keys()].sort(), [...dark.keys()].sort());
  assert.equal(dark.get("--color-ink"), PAGE_COLOR.dark);
  assert.equal(light.get("--color-ink"), PAGE_COLOR.light);
});

test("everything written is easy to read in both looks (4.5:1 or better)", () => {
  const words = ["paper", "paper-dim", "paper-faint", "rose", "outdoors", "food", "culture", "active", "events", "home", "micro"];
  for (const [name, p] of [["dark", dark], ["light", light]] as const) {
    const get = (c: string) => p.get(`--color-${c}`)!;
    for (const w of words) for (const under of ["ink", "ink-2", "ink-3"]) {
      const c = contrast(get(w), get(under));
      assert.ok(c >= 4.5, `${name}: ${w} on ${under} is ${c.toFixed(2)}:1`);
    }
    for (const b of ["blush-top", "blush-hi", "blush-lo"]) assert.ok(contrast(get("on-blush"), get(b)) >= 7, `${name}: the main button`);
  }
});
