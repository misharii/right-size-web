# Right-Size

How much carbon does your website emit, and what should you do about it?
An awareness site from the Future 17 Challenge project *Globalising Website
Sustainability Practices*, with the Eco-Friendly Web Alliance (EFWA). It
follows EFWA's **Measure, Act, Inspire** method.

- **Calculator**: measures a page with Lighthouse (PageSpeed Insights API),
  estimates emissions with CO2.js (Sustainable Web Design Model v4) and checks
  green hosting (Green Web Foundation).
- **Adviser**: a decision tree. Jev, TypeSafe's decision model, matches free-text
  answers to written options and decides which reviewed fixes apply, through
  OpenRouter's Decisions API. It never generates text; every sentence comes
  from [`src/data/fixes.json`](src/data/fixes.json) and [`src/data/tree.json`](src/data/tree.json).
- **Meter**: bytes, grams and adviser tokens of the current visit, on every page.

Vocabulary: [GLOSSARY.md](GLOSSARY.md).

## Develop

```sh
pnpm install
cp .env.example .env   # add OPENROUTER_API_KEY and PAGESPEED_API_KEY
pnpm dev               # http://localhost:4321
pnpm typecheck && pnpm test && pnpm build && pnpm budget
```

`pnpm budget` fails if any page, with its CSS and JS, exceeds 272 KB (rating A+).

## Deploy

Pushes to `main` deploy to Cloud Run in `europe-north1` (a low-carbon region)
with `min-instances 0`, so nothing runs when nobody visits. GitHub Actions signs
in to Google Cloud with Workload Identity Federation; there are no stored keys.
API keys live in Secret Manager (`openrouter-api-key`, `pagespeed-api-key`).

First-time setup: [`infra/bootstrap.sh`](infra/bootstrap.sh), then set the
repository variables it prints (`GCP_PROJECT_ID`, `GCP_REGION`,
`GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA`).

## Authors

Mishari Albuhairi and Anas Alhamdan, King Saud University.
