// Vercel's Ignored Build Step (vercel.json "ignoreCommand"). Exit 0 skips the
// build, exit 1 builds. The collector commits raw feed items to data/inbox/
// every two hours; those never change the site, so they should not redeploy it.
import { execSync } from "node:child_process";

let build = true;
try {
  const prev = process.env.VERCEL_GIT_PREVIOUS_SHA;
  const range = prev ? `${prev} HEAD` : "HEAD^ HEAD";
  const changed = execSync(`git diff --name-only ${range}`, { encoding: "utf8" })
    .split("\n")
    .map((f) => f.trim())
    .filter(Boolean);
  if (changed.length > 0 && changed.every((f) => f.startsWith("data/inbox/"))) build = false;
  console.log(`${changed.length} changed file(s); ${build ? "building" : "inbox only, skipping the build"}`);
} catch (err) {
  console.log(`could not compare commits (${err.message.split("\n")[0]}); building`);
}
process.exit(build ? 1 : 0);
