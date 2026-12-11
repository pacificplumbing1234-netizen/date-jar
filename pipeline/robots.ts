// robots.txt, read before every feed is fetched (CLAUDE.md: respect robots.txt,
// never work around a block). One fetch per host per run. A site with no
// robots.txt allows everything; a site whose robots.txt cannot be read is
// treated the same way a missing one is, which is what the standard says.
import { fetchText } from "./fetch";
import { ROBOTS_TOKEN } from "./sources";

interface Rule {
  allow: boolean;
  path: string;
}

interface Group {
  agents: string[];
  rules: Rule[];
}

export function parseRobots(text: string): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") {
      // Consecutive User-agent lines share one group.
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if ((key === "allow" || key === "disallow") && current && value !== "") {
        current.rules.push({ allow: key === "allow", path: value });
      }
    }
  }
  return groups;
}

function pathPattern(path: string): RegExp {
  const end = path.endsWith("$");
  const body = (end ? path.slice(0, -1) : path).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${body}${end ? "$" : ""}`);
}

/**
 * May our bot fetch this URL? The group that names us wins over the `*` group.
 * Within a group the longest matching rule wins, and Allow wins a tie.
 */
export function robotsAllow(groups: Group[], url: string, token: string = ROBOTS_TOKEN): boolean {
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && token.toLowerCase().includes(a)));
  const applicable = mine.length > 0 ? mine : groups.filter((g) => g.agents.includes("*"));
  const u = new URL(url);
  const target = u.pathname + u.search;
  let best: { allow: boolean; length: number } | null = null;
  for (const g of applicable) {
    for (const r of g.rules) {
      if (!pathPattern(r.path).test(target)) continue;
      if (!best || r.path.length > best.length || (r.path.length === best.length && r.allow)) {
        best = { allow: r.allow, length: r.path.length };
      }
    }
  }
  return best ? best.allow : true;
}

const cache = new Map<string, Promise<Group[]>>();

/** True when the site's robots.txt lets us fetch this URL. */
export async function allowedByRobots(url: string): Promise<boolean> {
  const origin = new URL(url).origin;
  let groups = cache.get(origin);
  if (!groups) {
    groups = fetchText(`${origin}/robots.txt`, { timeoutMs: 8000, accept: "text/plain, */*;q=0.5" }).then((res) =>
      res.ok ? parseRobots(res.text) : [],
    );
    cache.set(origin, groups);
  }
  return robotsAllow(await groups, url);
}
