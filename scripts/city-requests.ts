// The cities people asked for on the home screen's city sheet, passed on.
//
//   npm run city:requests            lists those not passed on yet
//   npm run city:requests -- --post  adds them to the repository's open "City requests" issue
//                                    (opening it the first time), then marks them sent
//
// The daily run posts them, so GitHub emails the owner of the repository: no mail service and
// no address written anywhere. It needs DATABASE_URL (the same database as linked jars) and, to
// post, GITHUB_TOKEN with GITHUB_REPOSITORY, which GitHub Actions provides. Only city names are
// kept or posted (lib/requests.ts).
import { getRequestStore, type CityRequest } from "../lib/requests";

const TITLE = "City requests";
const post = process.argv.includes("--post");

const line = (r: CityRequest) => `- ${r.city}${r.n > 1 ? ` (asked ${r.n} times)` : ""}`;

async function github(path: string, init?: { method: string; body: unknown }): Promise<unknown> {
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init ? { "Content-Type": "application/json" } : {}),
    },
    ...(init ? { body: JSON.stringify(init.body) } : {}),
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${path}`);
  return res.json();
}

async function main() {
  const store = getRequestStore();
  if (!store) {
    console.log("[city] no DATABASE_URL here, so there is nothing to read (requests wait safely in the database)");
    return;
  }
  const fresh = await store.unsent();
  if (fresh.length === 0) {
    console.log("[city] no new city requests");
    return;
  }
  console.log(`[city] ${fresh.length} new: ${fresh.map((r) => r.city).join(", ")}`);
  if (!post) return;
  if (!process.env.GITHUB_TOKEN || !process.env.GITHUB_REPOSITORY) {
    console.log("[city] GITHUB_TOKEN and GITHUB_REPOSITORY are needed to post; nothing marked sent");
    return;
  }

  const body = `People asked Date Jar for ${fresh.length === 1 ? "this city" : "these cities"}:\n\n${fresh.map(line).join("\n")}`;
  const open = (await github("/issues?state=open&per_page=100")) as { number: number; title: string; pull_request?: unknown }[];
  const issue = open.find((i) => i.title === TITLE && !i.pull_request);
  if (issue) {
    await github(`/issues/${issue.number}/comments`, { method: "POST", body: { body } });
    console.log(`[city] added to issue #${issue.number}`);
  } else {
    const made = (await github("/issues", {
      method: "POST",
      body: { title: TITLE, body: `${body}\n\nNew requests are added below as people send them. Close this when you have seen them; a new one opens with the next request.` },
    })) as { number: number };
    console.log(`[city] opened issue #${made.number}`);
  }
  await store.markSent(fresh.map((r) => r.key));
}

main().catch((err) => {
  console.error("[city]", err instanceof Error ? err.message : err);
  process.exit(1);
});
