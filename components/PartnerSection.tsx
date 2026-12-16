"use client";

import { CalendarPlus, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { DecideMode } from "@/lib/jar/doc";
import type { Jar } from "@/lib/jar/useJar";
import { APP_NAME } from "@/lib/site";
import { ChipGroup } from "./ChipGroup";
import { Working } from "./Working";

const CODE_LENGTH = 6;
/** While a code is on screen, look for the other phone this often. */
const WAIT_MS = 4000;

const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;
const typed = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);

const TROUBLE = {
  "slow-down": "Too many tries. Give it an hour.",
  offline: "No connection. Try again in a moment.",
  "bad-code": "That code did not work. A code lasts a day and works once.",
} as const;

/**
 * Settings, "Your partner": link two phones into one jar, choose how the two of
 * you decide, and put your dates in both calendars.
 *
 * There is no account and no password. One phone shows a short code, the other
 * types it. The code is typed inside the app on purpose: on an iPhone a link
 * from Messages opens Safari, which shares nothing with the app on the home
 * screen, so a tapped link would link the wrong place.
 */
export function PartnerSection({ jar }: { jar: Jar }) {
  const [mode, setMode] = useState<"idle" | "invite" | "enter">("idle");
  const [code, setCode] = useState<{ code: string; hours: number } | null>(null);
  const [entry, setEntry] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [unlinking, setUnlinking] = useState(false);

  const partner = jar.partner;
  const showingCode = mode === "invite" && code !== null;
  const { refresh } = jar;

  // A code is showing: notice the moment the other phone uses it.
  useEffect(() => {
    if (!showingCode) return;
    const id = setInterval(refresh, WAIT_MS);
    return () => clearInterval(id);
  }, [refresh, showingCode]);

  // The other phone joined (or a new one took its place) while the code was up.
  const [codeFor, setCodeFor] = useState<string | null>(null);
  if (showingCode && partner && partner.id !== codeFor) {
    setMode("idle");
    setCode(null);
    setCodeFor(null);
  }

  async function makeCode() {
    if (busy) return;
    setBusy(true);
    setTrouble(null);
    const res = await jar.invite();
    setBusy(false);
    if (typeof res === "string") return setTrouble(TROUBLE[res]);
    setCodeFor(partner?.id ?? null);
    setCode(res);
    setMode("invite");
  }

  async function submitCode() {
    if (busy || entry.length !== CODE_LENGTH) return;
    setBusy(true);
    setTrouble(null);
    const res = await jar.join(entry);
    setBusy(false);
    if (res !== "ok") return setTrouble(TROUBLE[res]);
    setEntry("");
    setMode("idle");
    toast("Linked", { description: "Your dates and the never list are now shared." });
  }

  async function send() {
    if (!code) return;
    const text = `Join my ${APP_NAME}. Open the app, go to Settings, tap “I have a code” and type ${spaced(code.code)}. It works for ${code.hours} hours. ${window.location.origin}${window.location.pathname === "/" ? "" : window.location.pathname}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast("Copied. Paste it in a message.");
      }
    } catch {
      // the share sheet was closed: nothing to do
    }
  }

  async function unlink() {
    setUnlinking(false);
    setMode("idle");
    setCode(null);
    await jar.leave();
    toast("Unlinked", { description: "Your dates are still on this phone." });
  }

  const status = partner ? `linked with ${partner.name}` : jar.link ? "waiting for them to join" : "not linked";

  return (
    <div className="field">
      <div className="field-label">
        Your partner <em>{status}</em>
      </div>

      {!partner && mode === "idle" && (
        <>
          <p className="field-help partner-lead">
            Share one jar across both phones.
          </p>
          <div className="chips mt-2.5">
            <button type="button" className="chip" onClick={() => void makeCode()} aria-busy={busy}>
              <Working on={busy}>{jar.link ? "Show a code" : "Invite my partner"}</Working>
            </button>
            <button
              type="button"
              className="chip"
              disabled={busy}
              onClick={() => {
                setTrouble(null);
                setMode("enter");
              }}
            >
              I have a code
            </button>
          </div>
        </>
      )}

      {showingCode && code && (
        <div className="code-card">
          <p className="code-value" aria-label={`Code ${code.code.split("").join(" ")}`}>
            {spaced(code.code)}
          </p>
          <p className="code-help">
            On {partner ? "the new" : "their"} phone: open {APP_NAME}, Settings, “I have a code”. Good for {code.hours} hours, one use.
            {partner && ` It takes the place of ${partner.name}’s phone.`}
          </p>
          <div className="chips">
            <button type="button" className="chip" onClick={() => void send()}>
              <Send aria-hidden="true" />
              Send it
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => {
                setCode(null);
                setMode("idle");
              }}
            >
              Done
            </button>
          </div>
        </div>
      )}

      {!partner && mode === "enter" && (
        <form
          className="input-row"
          onSubmit={(e) => {
            e.preventDefault();
            void submitCode();
          }}
        >
          <input
            className="input code-input"
            type="text"
            inputMode="text"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            placeholder="ABC 234"
            aria-label="Your partner’s code"
            value={entry.length > 3 ? spaced(entry) : entry}
            onChange={(e) => setEntry(typed(e.target.value))}
          />
          <button type="submit" className="btn btn-primary btn-small" aria-busy={busy} disabled={!busy && entry.length !== CODE_LENGTH}>
            <Working on={busy}>Link</Working>
          </button>
        </form>
      )}

      {trouble && (
        <p className="field-help" role="alert">
          {trouble}
        </p>
      )}

      {partner && !showingCode && (
        <>
          <div className="partner-block">
            <p className="partner-q">How do you two decide?</p>
            <ChipGroup<DecideMode>
              label="How do you two decide?"
              value={jar.decide}
              onChange={(v) => v && v !== jar.decide && jar.mutate({ t: "decide", mode: v })}
              options={[
                { value: "either", label: "Either of us" },
                { value: "both", label: "We both say yes" },
              ]}
            />
            <p className="field-help">
              {jar.decide === "either"
                ? "One tap on either phone locks a date in for both of you."
                : `Whoever finds something sends it over. It becomes a date when the other one says yes.`}
            </p>
          </div>

          <div className="partner-block">
            <p className="partner-q">One calendar for both of you</p>
            <div className="chips">
              <a className="chip" href={`webcal://${window.location.host}/api/cal/${jar.link?.feed}.ics`}>
                <CalendarPlus aria-hidden="true" />
                Add to my calendar
              </a>
            </div>
            <p className="field-help">
              Do this once on each phone. After that, every date you lock in shows up in both calendars by itself, and a cancelled one goes away. Your calendar
              checks for changes on its own schedule, so allow a few hours.
            </p>
          </div>

          {unlinking ? (
            <div className="chips mt-2.5">
              <button type="button" className="chip" onClick={() => void unlink()}>
                Unlink this phone
              </button>
              <button type="button" className="chip" onClick={() => setUnlinking(false)}>
                Stay linked
              </button>
            </div>
          ) : (
            <div className="partner-foot">
              <button type="button" className="text-btn" onClick={() => void makeCode()} aria-busy={busy}>
                <Working on={busy}>Link a new phone</Working>
              </button>
              <button type="button" className="text-btn" onClick={() => setUnlinking(true)}>
                Unlink
              </button>
            </div>
          )}
        </>
      )}

      {!partner && jar.link && mode === "idle" && (
        <div className="partner-foot">
          <button type="button" className="text-btn" onClick={() => void unlink()}>
            Stop waiting
          </button>
        </div>
      )}
    </div>
  );
}
