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

/** A phone's storage, with what is already on it. */
function phone(has: Record<string, string> = {}) {
  const kept = new Map(Object.entries(has));
  return {
    get length() {
      return kept.size;
    },
    key: (i: number) => [...kept.keys()][i] ?? null,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  };
}

/** What the head script does to a page, given what is on the phone and how the phone is set. */
function firstPaint(storage: unknown, phoneIsLight: boolean): string {
  let look = "dark"; // as the server sends it
  const run = new Function("localStorage", "matchMedia", "document", LOOK_SCRIPT);
  run(storage, () => ({ matches: phoneIsLight }), {
    documentElement: { setAttribute: (_: string, v: string) => (look = v) },
  });
  return look;
}

test("a new phone starts on Match phone, and stays there once the app has written to it", () => {
  for (const phoneIsLight of [true, false]) {
    const it = phone({ "another-app": "1" });
    assert.equal(firstPaint(it, phoneIsLight), phoneIsLight ? "light" : "dark");
    assert.equal(it.getItem(LOOK_KEY), '"auto"');
    it.setItem("datejar:area", "eastbay");
    assert.equal(firstPaint(it, phoneIsLight), phoneIsLight ? "light" : "dark");
  }
});

test("a phone that knew the app before there were two looks stays dark", () => {
  for (const key of ["datejar:area", "datejar:settings", "datejar:dates", "datejar:link"]) {
    const it = phone({ [key]: "1" });
    assert.equal(firstPaint(it, true), "dark", key);
    assert.equal(it.getItem(LOOK_KEY), '"dark"', key);
  }
});

test("blocked storage, or something unreadable in it, matches the phone", () => {
  for (const saved of [null, undefined, "", "blue", 3, {}]) assert.equal(chosenLook(saved), "auto");
  const blocked = { getItem: () => { throw new Error("blocked"); } };
  for (const storage of [blocked, phone({ [LOOK_KEY]: "not json" }), phone({ [LOOK_KEY]: '"blue"' })]) {
    assert.equal(firstPaint(storage, true), "light");
    assert.equal(firstPaint(storage, false), "dark");
  }
});

test("the head script paints what the app will show, so nothing flashes", () => {
  for (const look of ["dark", "light", "auto"] as const)
    for (const phoneIsLight of [true, false])
      assert.equal(firstPaint(phone({ [LOOK_KEY]: JSON.stringify(look) }), phoneIsLight), shownLook(look, phoneIsLight), `${look}, phone ${phoneIsLight ? "light" : "dark"}`);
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
