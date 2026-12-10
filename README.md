# Date Jar

A date night picker for two people in the East Bay. Tap **Surprise us** and get one real, local idea that fits the weather, the drive and the budget.

Live at https://date-jar-chi.vercel.app

- The catalog (places, recurring and seasonal events, this week's listings) lives in `data/` and is public.
- The picker runs on the phone with plain code. Weather comes live from Open-Meteo.
- Anything personal (home point, plans, ratings) stays on the phone, never in this repo.

See [PLAN.md](PLAN.md) for the full plan and [CLAUDE.md](CLAUDE.md) for how the code fits together.

```
npm install
npm run dev
```

Credits: Funcheap (event listings), Berkeleyside Nosh and The Oaklandside (restaurant openings), Open-Meteo (weather, CC BY 4.0), OpenStreetMap contributors (place coordinates).
