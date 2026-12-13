import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { JarMark } from "@/components/JarMark";
import type { Catalog } from "@/lib/schema";
import { APP_NAME, REPO_URL } from "@/lib/site";

type Credit = { name: string; homepage: string; use: "events" | "openings"; enabled: boolean };

/** How it works, what is in the jar and who to thank, for one area. */
export function AboutPage({ catalog: c, sources }: { catalog: Catalog; sources: Credit[] }) {
  const home = c.area.default ? "/" : `/${c.area.id}`;
  // One line per organizer, however many of its calendars are read.
  const credits = (use: Credit["use"]) => [...new Map(sources.filter((s) => s.use === use && s.enabled).map((s) => [s.homepage, s])).values()];
  const events = credits("events");
  const openings = credits("openings");
  const linked = (list: Credit[]) =>
    list.map((s, i) => (
      <span key={s.homepage}>
        {i > 0 && (i === list.length - 1 ? " and " : ", ")}
        <a href={s.homepage}>{s.name}</a>
      </span>
    ));
  return (
    <main className="shell">
      <header className="topbar">
        <Link className="back-btn" href={home}>
          <ChevronLeft aria-hidden="true" />
          Back
        </Link>
        <span className="wordmark">
          <JarMark />
          {APP_NAME}
        </span>
      </header>

      <div className="prose" style={{ paddingTop: "1rem" }}>
        <h2>How it works</h2>
        <p>
          {APP_NAME} ends the &quot;I don&apos;t know, what do you want to do?&quot; loop. Set as much or as little as you
          like, then tap Surprise us for one idea or Show me 3 for a short list.
        </p>
        <ul>
          <li>Every place and event is real and links to its own listing so you can double-check.</li>
          <li>Live weather decides whether outdoor ideas make sense, and sunset spots tell you when to arrive.</li>
          <li>
            Drive times and costs are estimates.{c.area.rules === "bay" && " Costs include the bridge toll and parking when a trip crosses the bay."}
          </li>
          <li>It leans toward things you have not tried. New and exciting does more for a couple than familiar and pleasant.</li>
          <li>The picking happens on your phone with plain code. No AI at tap time.</li>
        </ul>

        <h2>What is in the jar</h2>
        <p>
          {c.spots.length} places, {c.recurring.length} repeating events, {c.annual.length} seasonal events with confirmed
          dates, {c.events.length} dated events from this week&apos;s listings, and {c.kinds.length} kinds of date. Last
          rebuilt {c.builtOn}.
        </p>

        <h2>Privacy</h2>
        <p>
          Your home point, names, plans and ratings stay on this phone. The public site and its code hold only the
          catalog. A home address is looked up once with OpenStreetMap and only the map point is kept. The weather service gets a point rounded to about 1 km. There are no analytics and no cookies.
        </p>

        <h2>Sources and credits</h2>
        <ul>
          {events.length > 0 && <li>Events: the calendars of {linked(events)}. Every event card links to its own listing.</li>}
          {openings.length > 0 && <li>Restaurant openings: {linked(openings)}.</li>}
          <li>
            Weather and sunset: <a href="https://open-meteo.com/">Open-Meteo</a>, licensed CC BY 4.0.
          </li>
          <li>
            Place coordinates: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.
          </li>
          <li>Directions, hours and reviews open in Google Maps.</li>
          <li>Each place links to the official page it was checked against.</li>
        </ul>
        <p>
          Something wrong or out of date? It can be fixed or hidden in the <a href={REPO_URL}>code repository</a>.
        </p>
      </div>
    </main>
  );
}
