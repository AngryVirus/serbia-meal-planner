# Serbia meal planner

Telegram mini app: a weekly meal plan for Serbia, built from recipes and
prices from open price lists of Serbian stores.

- `miniapp/` — the mini app (static site). Build with `npm ci --prefix miniapp && npm run build --prefix miniapp`; tests with `npm test --prefix miniapp`.
- `collector/` — downloads the official store price lists (data.gov.rs) twice a day, with targeted retries every two hours from 06:37 through 20:37 UTC; `miniapp/catalog.mjs` and `miniapp/lib/domain.js` sort them into recipe products.
- `docs/MEAL_PLANNER.md` — how the app works and how it is published.
- `.github/workflows/pages.yml` — publishes `miniapp/` to GitHub Pages on changes to `main`.
- `serverless/` — the Telegram bot that opens the planner. `.github/workflows/bot.yml` uploads its code (run it by hand: Actions → Meal planner bot → deploy); `.github/workflows/reminders.yml` sends the weekly reminder.

- `.github/workflows/catalog.yml` — updates prices using the last successful app release.
- `.github/workflows/catalog-health.yml` — checks the published prices and notifies the owner.
- `.github/workflows/validate.yml` — tests every PR before release.
- `docs/PRICE_RELIABILITY.md` — price freshness, alerts, publication checks and store comparison.
