# Right-Size

**How much carbon does your website emit, and what should you do about it?**

[![Live site](https://img.shields.io/badge/live-right--size.cloud.run-1f4e79)](https://right-size.cloud.run)
[![Paper](https://img.shields.io/badge/paper-PDF-555)](paper/right-sizing-the-web.pdf)
[![SDG 9](https://img.shields.io/badge/SDG_9-Industry%2C_innovation_%26_infrastructure-F36D25)](https://sdgs.un.org/goals/goal9)
[![SDG 12](https://img.shields.io/badge/SDG_12-Responsible_consumption_%26_production-BF8B2E)](https://sdgs.un.org/goals/goal12)
[![SDG 13](https://img.shields.io/badge/SDG_13-Climate_action-3F7E44)](https://sdgs.un.org/goals/goal13)
[![SDG 17](https://img.shields.io/badge/SDG_17-Partnerships_for_the_goals-19486A)](https://sdgs.un.org/goals/goal17)

Live at **<https://right-size.cloud.run>**

![Right-Size home page](docs/images/home.png)

## Why

Every page view uses electricity in a data centre, across networks and on the
visitor's device. Information and communication technology causes an estimated
1.4–3.9% of global greenhouse-gas emissions, comparable to aviation. The median
web page now weighs 2.3–2.6 MB, and about half the web is over the
Eco-Friendly Web Alliance's (EFWA) 1 g CO₂e-per-view limit. The
footprint is invisible, so nobody manages it.

Right-Size is the prototype from the Future 17 Challenge project
*Globalising Website Sustainability Practices*, run with EFWA. It follows
EFWA's **Measure, Act, Inspire** method and makes the footprint of a page
visible, then tells the owner what to fix first.

## What it does

- **Calculator**: measures the real transfer size of a page with Lighthouse
  (PageSpeed Insights API), estimates emissions with CO2.js (Sustainable Web
  Design Model v4) and checks green hosting (Green Web Foundation).
- **Adviser**: a decision tree. Jev, TypeSafe's decision model, matches
  free-text answers to written options and decides which reviewed fixes apply,
  through OpenRouter's Decisions API. It never generates text; every sentence
  comes from [`src/data/fixes.json`](src/data/fixes.json) and
  [`src/data/tree.json`](src/data/tree.json).
- **Whole-site mode**: finds up to 10 main pages (home-page links and sitemap,
  at most two per section), measures them and ranks them heaviest first.
- **PDF report**: after an analysis, a report with the measurement, a
  screenshot of each page, links to its largest images and videos, the
  ranking, the fixes and their estimated savings, saved from the browser.
- **Meter**: bytes, grams and adviser tokens of the current visit, on every page.
- **Universities**: the pilot results for the team's universities, with a
  report for each.

The site practises what it preaches. Measured with its own method on
11 December 2026, every page is 12–38 KB, rated A+ (at most 0.0045 g CO₂e per
view) and scores 100 in Lighthouse performance, accessibility, best practices
and SEO. No web fonts, no cookies, no trackers; Google Cloud Run in
`europe-north1` (Finland, 98% carbon-free energy in 2025), scaled to zero when
idle; verified green hosting (Green Web Foundation). We do not claim EFWA
accreditation, which only EFWA can grant. Details: <https://right-size.cloud.run/about>.
Re-measure with `node scripts/self-audit.mjs`.

| Universities | PDF report | Methodology |
|---|---|---|
| ![Universities page](docs/images/universities.png) | ![PDF report](docs/images/report.png) | ![Methodology page](docs/images/methodology.png) |

## Pilot results: our universities

On 11 December 2026 we measured the home pages of the team's universities in
six countries (PageSpeed Insights mobile, 3 runs each, CO2.js SWDM v4, global
grid). Five of the six are rated F. Images and video are 88% of all bytes.
Two quick wins (compress and resize images; stop autoplaying video) would cut
the combined weight from 83.1 MB to 22.1 MB (−73%) and bring every home page
under 1 g.

| University | Country | Size | g CO₂e / view | Rating | After quick wins | g after | Report |
|---|---|--:|--:|:-:|--:|--:|:-:|
| [American University of Sharjah](https://www.aus.edu) | United Arab Emirates | 6.13 MB | 0.742 | F | 5.48 MB | 0.664 | [PDF](https://right-size.cloud.run/reports/american-university-of-sharjah.pdf) |
| [Arizona State University](https://www.asu.edu) | United States | 8.30 MB | 1.004 | F | 5.66 MB | 0.685 | [PDF](https://right-size.cloud.run/reports/arizona-state-university.pdf) |
| [Baku State University](http://bsu.edu.az) | Azerbaijan | 37.89 MB | 5.616 | F | 4.15 MB | 0.615 | [PDF](https://right-size.cloud.run/reports/baku-state-university.pdf) |
| [Istanbul Technical University](https://www.itu.edu.tr) | Türkiye | 12.79 MB | 1.896 | F | 3.36 MB | 0.498 | [PDF](https://right-size.cloud.run/reports/istanbul-technical-university.pdf) |
| [King Saud University](https://ksu.edu.sa) | Saudi Arabia | 1.07 MB | 0.159 | C | 1.06 MB | 0.158 | [PDF](https://right-size.cloud.run/reports/king-saud-university.pdf) |
| [Stellenbosch University](https://www.su.ac.za) | South Africa | 16.90 MB | 2.045 | F | 2.35 MB | 0.285 | [PDF](https://right-size.cloud.run/reports/stellenbosch-university.pdf) |

Interactive table: <https://right-size.cloud.run/universities>.
Raw data: [`paper/data/pilot-2026-12.json`](paper/data/pilot-2026-12.json),
script: [`scripts/pilot-audit.mjs`](scripts/pilot-audit.mjs).

## Paper

*Right-Sizing the Web* describes the problem, the method, the decision tree
and the pilot.

- PDF: [`paper/right-sizing-the-web.pdf`](paper/right-sizing-the-web.pdf),
  also at <https://right-size.cloud.run/paper/right-sizing-the-web.pdf>
- LaTeX source: [`paper/source/`](paper/source/)

## Sustainable Development Goals

| Goal | How Right-Size contributes |
|---|---|
| **SDG 9** Industry, innovation and infrastructure | Lighter, more efficient digital infrastructure that also loads on slow, expensive connections. |
| **SDG 12** Responsible consumption and production | Less data transferred, stored and processed for the same content. |
| **SDG 13** Climate action | Makes website emissions measurable and gives a ranked plan to reduce them. |
| **SDG 17** Partnerships for the goals | Built with EFWA and a team across six countries; open source and free to use. |

## Develop

```sh
pnpm install
cp .env.example .env   # add OPENROUTER_API_KEY and PAGESPEED_API_KEY
pnpm dev               # http://localhost:4321
pnpm typecheck && pnpm test && pnpm build && pnpm budget
```

`pnpm budget` fails if any page, with its CSS and JS, exceeds 272 KB (rating A+).
Vocabulary: [GLOSSARY.md](GLOSSARY.md).

## Deploy

Pushes to `main` deploy to Cloud Run in `europe-north1` (a low-carbon region)
with `min-instances 0`, so nothing runs when nobody visits. GitHub Actions signs
in to Google Cloud with Workload Identity Federation; there are no stored keys.
API keys live in Secret Manager (`openrouter-api-key`, `pagespeed-api-key`).

First-time setup: [`infra/bootstrap.sh`](infra/bootstrap.sh), then set the
repository variables it prints (`GCP_PROJECT_ID`, `GCP_REGION`,
`GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA`).

## Team

Future 17 Challenge, with Shane Herath (Chair, Eco-Friendly Web Alliance).
Mentors: Lucy Tawidian (American University of Sharjah) and Ulviyya
Mirzayeva (Baku State University).

Future 17 Team 36:

- Anas Alhamdan, King Saud University
- Dalia Maeroff, Arizona State University
- Karabo Phenya, Stellenbosch University
- Kelly Jessica Hirwa, Arizona State University
- Metehan Çalışkan, Istanbul Technical University
- Mishari Albuhairi, King Saud University
- Nefise Nur Yıldız, Istanbul Technical University
- Shahd Alqurashi, King Saud University

Individual contributions are listed in the paper's author contributions
statement.
