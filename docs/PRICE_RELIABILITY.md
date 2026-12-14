# Fresh prices and store comparison

## Independent releases and price updates

`Publish meal planner` (`pages.yml`) tests and publishes application changes from
`main`. It keeps the latest verified live catalog; releasing code does not need
to download store price lists.

`Refresh store prices` (`catalog.yml`) runs at 06:37 and 12:37 UTC and can be run
manually. It finds the last **successful application release** on `main`, checks
out that exact commit, runs its catalog safety tests, collects prices and builds
that already released application with the new catalog. New, failing interface
code in `main` is not used. Both publishing workflows share a concurrency group,
so a price update cannot overwrite an app release that is publishing concurrently.

The existing catalog validation, store identity checks and checks for implausible
price changes remain in force. A failed store retains its original dates. Total
collection failure stops publication. Partial success publishes the healthy
stores, then the freshness check fails visibly if any feed is unhealthy.

Both workflows read the deployed catalog back from Pages and compare it byte for
byte with the verified artifact. CDN convergence is retried for up to roughly
three minutes. An HTTP 200 alone is not proof of a successful publication.

## Monitoring and owner notifications

`Catalog health` runs after both publishing workflows and independently at 10:17
and 18:17 UTC. It checks the actual published JSON, not the repository fixture:

- catalog structure and known source identities;
- every configured store has usable prices no older than two days;
- no source reports a failed/rejected refresh;
- collection timestamp is no more than 36 hours old;
- the latest completed price-refresh workflow did not fail.

The existing `SERBIA_DEALS_CLOUD_TOKEN` in `meal-planner-production` sends an
owner-only job through `serverless/bridge.mjs` (`catalog-alert`). The Telegram
recipient is fixed to the bot's owner ID. No user broadcasts are involved and no
bot deployment is needed. `mp_catalog_watch` stores one operational status row.
The owner gets initial setup confirmation, changed failures, at most one daily
repeat of the same failure, and recovery. Failed sends are retryable. Healthy
repeated checks send nothing. No tokens are included in artifacts or reports.

Run `Catalog health` manually to verify the monitor; run `Refresh store prices`
to retry collection. A monitor failure remains visible in GitHub Actions even if
Telegram notification fails. The environment must allow unattended runs from
`main` for scheduled monitoring, as for weekly reminders.

## Checks before release

`Validate changes / Tests and build` runs for every pull request and each push to
`main`: Mini App tests, bot tests, publication-check tests and the static build.
It uses no production secrets and performs no deployment. An administrator can
make `Tests and build` required in the `main` branch rules. The current integration
cannot manage branch protection (GitHub returns 403), so enforcement must be
configured separately; the workflow itself runs automatically.

Saved price fixtures use their own date, never the machine's current day.
Regression coverage checks ten years ahead while ensuring that expired real
prices are still rejected.

## User-facing information

Shopping and About show per-store price-list dates, freshness and last refresh
failure. A failed update can coexist with a still-current retained price list;
both states are shown. Price lists older than two days are excluded.

Shopping → Compare baskets compares the same menu and pantry in one chain or at
most two selected chains. It uses the cheapest whole packs or loose weights,
without fallback prices from outside the chosen chain(s). It picks one trade
format per chain; it never mixes IDEA/Roda/Mercator formats into one fictional
single-store basket. Missing ingredients and known subtotals are explicit.
Savings are shown only when both compared baskets are complete. The two-chain
result includes a product list for each store. Travel costs and shelf stock are
not available in the open price lists and are not included. This comparison uses
the cheapest shelf, independently of the menu's quality preference.

## Local validation

```sh
npm ci --ignore-scripts --prefix miniapp
npm ci --ignore-scripts --prefix serverless
npm test --prefix miniapp
npm test --prefix serverless
node --test scripts/tests/*.test.mjs
npm run build --prefix miniapp
```

## Open-data directory outage (December 13)

The directory began returning HTTP 403 even for dataset metadata. The collector
tries reviewed official publisher feeds when directory metadata or resources
are unavailable. The fallback is independent of the directory's availability:

| Source | Direct publisher feed |
| --- | --- |
| Lidl | Stable CSV on `www.lidl.rs` (already deployed) |
| METRO | Daily CSV link discovered on `www.metro.rs`, restricted to `cdn.metro-online.com` |
| Gomex | `https://aswcene.gomex.rs/upload/cene_proizvoda_gomex.csv` |
| IDEA / Roda / Mercator | `https://ideacenovnici.blob.core.windows.net/cenovnici/drzavni/cene_proizvoda_ideamarketi.csv` |
| Delhaize / Maxi | `https://tsmdelhaizeserbia.delhaize.rs/PublicDoc/cene_proizvoda_Delhaize.csv` |
| Matijević | Dated store-table CSV links on `https://matijevic.rs/cenovnici/` |
| Aman | No verified independent official feed yet; directory still required |

The Gomex, IDEA and Maxi URLs use hosts already reviewed for the directory's
resources. Their standard CSVs retain the original format names and dates.
The IDEA publisher's public integration documentation explicitly specifies its
stable filename: https://github.com/INTERPROACTIVE/idea-dokumentacija/blob/f5d32d24ec3f8925ea035ed0d4e0cf6f14a04c0b/azure-drzavni-upute/index.html.
Gomex and Maxi addresses were cross-checked against public importer references
and downloaded from the actual publishers, not from third-party price copies.

Matijević's public CSV omits the list date. Its adapter requires the official
page to explicitly confirm identical prices in all stores, an unambiguous list
date, and matching dates beside each store's download. The HTTP download filename
must contain that same date, preventing a stale cached file from inheriting a
new page date. Only then is that date attached to the CSV. Monthly snapshots are
excluded and the publisher's promotion columns are mapped explicitly. A changed
schema, inconsistent dates or removed chain-wide statement fails closed.

All feeds still pass the same freshness, product coverage and price-change
checks. Known legacy encoding, Lidl's apostrophe-prefixed barcodes and METRO's
technical name suffix are normalized explicitly. Rows with invalid encoding
are excluded. No date is synthesized from a download time. A configured fallback
is not proof of recovery: verify the real GitHub collector and the published
catalog's dates and counts. In particular, METRO can still return HTTP 403 even
though its discovery page is accessible from a different network.
