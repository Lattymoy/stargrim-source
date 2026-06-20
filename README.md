# Project Pace

Mobile-first space RPG: scour solar systems, keep your crew alive, fight 2D slight-iso ground combat.

> Codename. Final name TBD.

## Status

Bootstrap. First deploy verifying pipeline before any gameplay code.

## Where things live

- **Source of truth:** `docs/bible/00-Index/Dashboard.md`
- **Vision + pillars:** `docs/bible/00-Index/Game Vision.md`
- **Critical rules:** `docs/bible/04-Tech/Critical Rules.md`
- **Project instructions:** `NEW-PROJECT-INSTRUCTIONS.md` (repo root — Claude reads this every session)

## Dev

```bash
npm install
npm run dev      # http://localhost:5173, also bound to LAN for mobile testing
npm run build
npm run check    # lint + format:check + typecheck (CI runs all three + build)
```

## Deploy

Push to `main`. GitHub Actions builds + deploys to https://lattymoy.github.io/stargrim-source/.
