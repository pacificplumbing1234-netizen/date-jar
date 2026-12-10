import { USER_AGENT } from "./sources";

export interface FetchResult {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
  finalUrl?: string;
}

/**
 * Polite GET: identifies the bot, times out, and can stop reading after
 * `maxBytes` (used for the single og:image lookup, which only needs <head>).
 */
export async function fetchText(
  url: string,
  opts: { timeoutMs?: number; maxBytes?: number; accept?: string } = {},
): Promise<FetchResult> {
  const { timeoutMs = 10_000, maxBytes, accept } = opts;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          accept ??
          "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, status: res.status, text: "", error: `HTTP ${res.status}` };
    }
    if (!maxBytes || !res.body) {
      return { ok: true, status: res.status, text: await res.text(), finalUrl: res.url };
    }
    // Read only the first maxBytes, then hang up.
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
    await reader.cancel().catch(() => {});
    const buf = Buffer.concat(chunks).subarray(0, maxBytes);
    return { ok: true, status: res.status, text: buf.toString("utf8"), finalUrl: res.url };
  } catch (err) {
    const e = err as Error;
    const msg = e.name === "AbortError" ? `timeout after ${timeoutMs}ms` : e.message;
    return { ok: false, status: 0, text: "", error: msg };
  } finally {
    clearTimeout(timer);
  }
}
