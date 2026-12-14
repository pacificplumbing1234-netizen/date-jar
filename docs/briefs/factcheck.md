# Fact check: {{COUNT}} entries from {{AREA}}

You are the second, independent pass over a small date-night app's catalog for {{AREA}}. Someone else wrote these entries from each place's official page. Your job is to check every fact below against the official page, as if you had never seen the entry. Today is {{TODAY}}.

You change no file in the repository. You write one file: the answers, at `{{RESULT}}`.

## Rules

1. Open the **official page** given for each entry (and the hours page when one is given). You may follow links within the same site (a "Visit", "Hours", "Menu" or "Contact" page). Facts come from those pages only.
2. Never open Google Maps, Google Search result pages, Yelp, Tripadvisor, OpenTable, Facebook or Instagram to check a fact.
3. Read robots.txt rules as the site states them and never work around a refusal (403, 429, a bot wall). A group for `Claude-User` (Anthropic's agent for pages a person asks Claude to read) applies to you, even when a script you run sends another User-Agent. A refused page is `"page": "refused"` with every claim `not-stated`. A page that no longer exists, or now belongs to someone else, is `"page": "gone"`.
4. A few requests per site, spaced out. No personal details in any request.
5. Be exact and literal. A claim is **confirmed** only when the page states it (small rounding of prices or an equivalent wording is fine; a different day, time, price, address or distance is not). It is **wrong** when the page states something different: give the page's own value in `correct` and a short quote (under 25 words) in `quote`. It is **not-stated** when the page says nothing either way.
6. For hours, check every day. One day different is `wrong`, with the page's full week in `correct`.
7. For `tip` (our own words), confirm it when the page supports it, `wrong` when the page contradicts it, `not-stated` otherwise.
8. `open`: `"yes"` when the page shows the place trading now, `"closed"` when it says closed for good or for the season with no return date, `"unclear"` otherwise.

## Answer format

A JSON array, one object per entry, in any order:

```json
[
  {
    "id": "the-entry-id",
    "open": "yes",
    "page": "read",
    "claims": {
      "address": { "verdict": "confirmed" },
      "hours": { "verdict": "wrong", "correct": "Tue to Sun 11:00 to 21:00, Mon closed", "quote": "Open Tuesday to Sunday 11am to 9pm" },
      "price": { "verdict": "not-stated" }
    }
  }
]
```

Use exactly the claim names listed under each entry. Then run, from the repository root:

```
npm run area:factcheck -- <area id> score
```

and report the counts it prints, plus anything that surprised you (a place that moved, a site taken over by someone else).

## The entries

{{ENTRIES}}
