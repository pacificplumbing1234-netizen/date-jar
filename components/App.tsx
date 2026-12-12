"use client";

import { SlidersHorizontal, Sparkles } from "lucide-react";
import { useSyncExternalStore } from "react";
import type { Catalog } from "@/lib/schema";
import { APP_NAME } from "@/lib/site";
import { JarMark } from "./JarMark";
import { Picker } from "./Picker";
import { TabBar } from "./TabBar";

const subscribe = () => () => {};

/**
 * The picker reads this phone's saved settings and history, which the server
 * cannot know, so the server sends a plain first frame with the same layout and
 * the real thing takes over once the page is live.
 */
export function App({ catalog, linking }: { catalog: Catalog; linking: boolean }) {
  const live = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (live) return <Picker catalog={catalog} linking={linking} />;
  return (
    <main className="shell" data-tabs="true">
      <header className="topbar">
        <span className="wordmark">
          <JarMark />
          {APP_NAME}
        </span>
      </header>
      <div className="weather" aria-hidden="true">
        <span>&nbsp;</span>
      </div>
      <div className="view">
        <section className="hero" data-static>
          <h1>
            What are we doing <em>tonight</em>?
          </h1>
          <p>One real, local idea that fits the weather, the drive and the budget.</p>
        </section>
        <div className="actions">
          <button type="button" className="btn btn-primary" disabled>
            <Sparkles aria-hidden="true" />
            Surprise us
          </button>
          <button type="button" className="btn btn-quiet" disabled>
            <SlidersHorizontal aria-hidden="true" />
            Plan a date
          </button>
          <div className="quiet-line" aria-hidden="true" />
        </div>
      </div>
      <TabBar tab="jar" inert />
    </main>
  );
}
