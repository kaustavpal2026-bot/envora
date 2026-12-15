# Envora

*Beyond the address.*

A listing can show you the floor plan and still leave you guessing about the neighborhood. Envora puts local air quality, nearby essentials, recorded earthquakes, and modeled river discharge on one map and dashboard. I built it for the ADG Web Domain task.

## Screenshots

**Home** · Search for a place or jump straight to Vellore, Bengaluru, or Delhi.

![Envora home page with location search and shortcuts for Vellore, Bengaluru, and Delhi](docs/screenshots/landing.png)

**Location report** · Vellore, Tamil Nadu, with live data and nearby amenities from Photon.

![Vellore dashboard with the Envora Index, interactive map, and environmental readings](docs/screenshots/dashboard.png)

## Run it locally

Use Node.js 22.12+, 24, or 26.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Search, autocomplete, the map, and all four data panels work without API keys. You can also paste coordinates or use one of the city shortcuts. Open two reports in **Compare Locations** to see the same measures side by side. Saved locations, search history, and scoring preferences stay in your browser. Report links can be shared or printed.

For optional providers, copy `.env.example` to `.env.local`.

| Variable | When to set it |
| --- | --- |
| `OPENCAGE_API_KEY` | Use OpenCage for submitted searches. Keep this key on the server. Photon supplies autocomplete and handles searches when OpenCage is unavailable. |
| `NEXT_PUBLIC_CARTO_BASEMAP_KEY` | Use CARTO’s dark basemap. This browser key can be restricted to your domains. The default uses OpenStreetMap tiles with a dark style. |
| `ENVORA_WALKABILITY_PROVIDER` | Set to `overpass` to prefer the broader Overpass query. Photon is the default and also handles failures or Overpass snapshots over seven days old. |
| `ENVORA_OVERPASS_INSTANCE` | Defaults to `private-coffee`. The `fossgis` option is for eligible one-off OpenStreetMap QA. |
| `ENVORA_CONTACT_URL` | Include a public project contact URL in Overpass requests. Vercel’s production hostname is used when available. |

## How it works

```mermaid
flowchart LR
  A["Address or coordinates"] --> B["Geocoding / coordinate validation"]
  B --> C["Latitude and longitude"]
  C --> D["Fetch air, amenities, earthquake and river data in parallel"]
  D --> E["Validate and process responses"]
  E --> F["Calculate pillar scores"]
  F --> G["Dashboard, charts and map"]
```

The app uses Next.js App Router, React, strict TypeScript, and Tailwind CSS. Leaflet handles the map and Recharts draws the charts. Zod validates provider responses. Start in [app/](app/) for routes, [components/](components/) for the UI, [lib/api/](lib/api/) for data fetching, and [lib/scoring/](lib/scoring/) for the formulas.

The dashboard requests the four data sources independently. A failed request leaves its own panel unavailable while the others can still load. To fetch the same report in one request, call `GET /api/analyze?lat=12.9165&lon=79.1325&radius=1000`.

| Route | What it fetches | Cache |
| --- | --- | --- |
| `/api/suggest` and `/api/geocode` | Photon autocomplete starts after three characters and a 650 ms pause. Submitted searches use OpenCage when configured. [Photon](https://github.com/komoot/photon) · [OpenCage](https://opencagedata.com/api) | 6 hours for Photon, 24 hours for OpenCage |
| `/api/air-quality` | Modeled US AQI, PM2.5, and other pollutants, with recent hours and a forecast. [Open-Meteo Air Quality](https://open-meteo.com/en/docs/air-quality-api) | 15 minutes |
| `/api/walkability` | Amenities within 500 m, 1 km, 1.5 km, or 2 km. Markers and counts come from the same deduplicated results. [Photon reverse lookup](https://github.com/komoot/photon/blob/master/docs/api-v1.md#reverse) · [Overpass](https://overpass.private.coffee/) | 6 hours |
| `/api/earthquake` | Catalog events of magnitude 4 or greater within 200 km over the past ten years. [USGS Earthquake Catalog](https://earthquake.usgs.gov/fdsnws/event/1/) | 1 hour |
| `/api/flood` | Recent and forecast daily river discharge, with a 2012–2021 baseline for seasonal comparison. [Open-Meteo Flood API](https://open-meteo.com/en/docs/flood-api) | 1 hour for the report, 30 days for the baseline |

Identical in-flight requests share one lookup per server instance. Production also uses the Next.js Data Cache for air quality, amenities, earthquake data, and the historical flood baseline. When Envora serves eligible cached data after an upstream error, the card shows when it was fetched. [Vercel Data Cache](https://vercel.com/docs/runtime-cache/data-cache)

## The Envora Index

```text
Envora Index = 30% air + 30% walkability + 20% earthquake activity + 20% river discharge
```

Each pillar runs from 0 to 100, with higher values representing more favorable conditions in the data. If a pillar is unavailable, the report shows the missing input. With at least 60% of the original weights available, the remaining weights are scaled to produce a **provisional** score. Below 60%, the index is unavailable. A personalized score appears separately.

| Pillar | How it is scored |
| --- | --- |
| Air quality | Linear interpolation between US AQI and score pairs `0→100, 50→85, 100→65, 150→45, 200→25, 300→10, 500→0`. PM2.5 is shown separately. |
| Walkability | Grocery and transit categories can earn 20 points each, health and education 15 each, and dining, recreation, and other services 10 each. For each category, 75% comes from the nearest place and 25% from the top four. Each place is weighted by `exp(−distance in meters / 650)`. |
| Earthquakes | Each event contributes `min(25, 2^(magnitude − 4)) × exp(−distance in km / 80)`. The score is `100 × exp(−total activity / 24)`. |
| River discharge | Today’s result is ranked against the same grid cell within ±30 calendar days of this season in 2012–2021. The baseline needs at least 180 valid values over at least five years, with variation. For percentile `p`, the score is `100 − 0.2p` below 75 and `max(0, 85 − 3(p − 75))` from 75 onward. |

### What the numbers can tell you

Air quality is modeled at grid scale. Walkability uses straight-line distance to mapped amenities. Photon returns up to 50 indexed places, and an empty sample leaves the score unavailable. Sidewalks, crossings, and pedestrian routes require separate information.

The earthquake panel summarizes catalog history. The flood panel compares modeled river flow and has limited coverage for local drainage, coastal flooding, and individual buildings. Use official hazard maps or a qualified assessment for property-level decisions. The site’s **About & Methodology** page explains the thresholds and coverage in more detail.

## Tests

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Vitest uses fixtures to test scoring, parsing, and provider failures. Playwright tests browser flows against the production build with controlled API responses. Live provider checks are separate.

```sh
npm run smoke -- --geography
```

The live checks query upstream services through a local production server. Use `ENVORA_BASE_URL` to point checks at an already running instance. Use `ENVORA_BROWSER_PATH` to run Playwright with an existing Chromium executable.

## ADG submission and deployment

The public GitHub repository and live Vercel links are pending. To deploy, import the repository into Vercel as a Next.js project and use the directory containing `package.json` as the root. Use Node.js 22.x or 24.x and add any optional environment variables in the Vercel dashboard. The default build command runs `npm run build`. After deployment, verify search, the four report panels, and a shared location link before submitting the repository and live URLs through the ADG recruitment portal.

<details>
<summary>ADG requirements</summary>

| Requirement | Where it is covered |
| --- | --- |
| Enter an address or location and get coordinates | Autocomplete, submitted search, and manual coordinates |
| Fetch AQI, PM2.5, amenities, earthquake, and flood data | The dashboard and the Air Quality, Walkability, and Risk Analysis pages |
| Show an overall location score | Envora Index with four weighted pillars |
| Responsive dashboard and clear API errors | Responsive workspace, per-panel loading and retries, and coverage labels |
| Optimize calls and keep code modular | Independent provider modules, in-flight deduplication, validation, and caching |
| Setup, scoring logic, and provider details in the README | The sections above |
| Public repository, live site, and portal submission | Pending |

</details>

## What I’d improve next

Add pedestrian routing and sidewalk data to the walkability estimate, then add official regional hazard layers where coverage and licensing allow.

## Data credits

Nearby amenities and default tiles are © OpenStreetMap contributors under the ODbL. Photon indexes OpenStreetMap data and uses it for search and nearby places. Air and river data come from Open-Meteo with CAMS and GloFAS. Earthquake records come from USGS. Optional geocoding and basemap services are provided by OpenCage and CARTO. [OpenStreetMap copyright](https://www.openstreetmap.org/copyright) · [CARTO attribution](https://carto.com/attribution/)
