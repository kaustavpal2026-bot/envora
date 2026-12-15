# Envora

**Beyond the address.**

Envora is a real estate micro-climate scorer built for the ADG Web Domain task. It puts environmental and neighborhood context in one report for an address or coordinate, including modeled air quality, proximity to mapped amenities, recorded earthquakes, and relative river discharge.

**Public repository:** Pending publication.

**Live deployment:** Pending Vercel deployment.

## Screenshots

### Landing page

![Envora landing page](docs/screenshots/landing.png)

### Location overview

![Envora dashboard showing the scoring pillars and interactive map](docs/screenshots/dashboard.png)

## Features

- Search addresses, cities, landmarks or postal codes with live Photon autocomplete. Use the arrow keys and Enter to choose a suggestion, submit a full search, or enter coordinates directly.
- Read US AQI, PM2.5, PM10, CO, NO₂, SO₂ and ozone, with recent-model and forecast trends.
- Explore mapped amenities in 500 m, 1 km, 1.5 km or 2 km radii. The map supports clustering, amenity popups, layers, optional historical earthquake markers, zoom and fullscreen.
- View historical earthquake counts, maximum magnitude, nearest event, annual trends and magnitude bands.
- View modeled river discharge, forecast and seasonal percentiles when a comparable historical baseline is present.
- See four contributing pillar scores and a default or provisional Envora Index. Use personalized weights separately from the default index.
- Compare two locations, save and rename local bookmarks, revisit recent searches, share reports, and print report summaries.

## Stack and project structure

Next.js App Router, React, strict TypeScript, Tailwind CSS, small shadcn-style UI primitives, Lucide, Framer Motion, Recharts, React Leaflet, Zod, native Fetch, LocalStorage, Vitest and Playwright. Next.js uses webpack with Tailwind’s PostCSS integration.

```text
app/                  Landing, workspace sections, routing and design tokens
  (workspace)/        Dashboard and eight workspace sections
  api/[provider]/     Autocomplete, geocoding, four data routes and aggregate analysis
components/           Search, dashboard, charts, map, library and methodology
lib/
  api/                Validated providers, request handling, cache and rate limits
  scoring/            Pillar formulas, weights and completeness
  client.ts           Independent fetches and local preferences
  location.ts         Location validation, distance and share URLs
public/               Brand assets and topographic artwork
docs/screenshots/     Captured application screens
scripts/              Live smoke checks
tests/                Unit, API integration and Playwright browser tests
```

## Architecture and user flow

```mermaid
flowchart LR
  Input["User input"] --> Geocode["OpenCage geocoding"]
  Input --> Photon["Photon suggestions and fallback"]
  Photon --> Coordinates
  Input --> Manual["Manual coordinates"]
  Geocode --> Coordinates["Latitude / longitude"]
  Manual --> Coordinates
  Coordinates --> Parallel["Parallel provider requests"]
  Parallel --> Air["Air quality"]
  Parallel --> OSM["Nearby amenities"]
  Parallel --> USGS["Earthquake catalog"]
  Parallel --> Flood["River discharge"]
  Air --> Process["Validate and process"]
  OSM --> Process
  USGS --> Process
  Flood --> Process
  Process --> Scores["Scoring engine"]
  Scores --> Dashboard["Dashboard, charts and map"]
```

The dashboard requests providers independently to render results as they arrive. API clients can use `GET /api/analyze?lat=12.9165&lon=79.1325&radius=1000` for a combined response using the same providers and scoring formulas. Coordinates and supported radii are validated before upstream requests. API errors include a reason and, when supplied, a retry delay. Valid empty results are represented separately from failures.

## Providers and caching

| Route | Provider and query | Cache |
| --- | --- | --- |
| `/api/geocode?q=…` | [OpenCage Geocoding](https://opencagedata.com/api) handles submitted searches when configured, with logging disabled by request. Photon handles searches without a key and can recover an unavailable or empty OpenCage response. OpenCage trial limits are one request per second and 2,500/day. | 24 hours for OpenCage, 6 hours for Photon |
| `/api/suggest?q=…` | [Photon](https://github.com/komoot/photon), six OpenStreetMap suggestions after three characters and a 650 ms pause. The public Photon service is intended for modest usage. | 6 hours |
| `/api/air-quality` | [Open-Meteo Air Quality / CAMS](https://open-meteo.com/en/docs/air-quality-api), current values, 24 recent modeled hours and 48 forecast hours, UTC. | 15 minutes |
| `/api/walkability` | [Photon reverse lookup](https://github.com/komoot/photon/blob/master/docs/api-v1.md#reverse) with radius and amenity tags is the default. [Overpass](https://overpass.private.coffee/) can be preferred for explicit node, way and relation queries, with Photon available on an Overpass failure. | 6 hours |
| `/api/earthquake` | [USGS FDSN Catalog](https://earthquake.usgs.gov/fdsnws/event/1/), M4+ within 200 km for the prior ten years. Up to four 5,000-record pages. Maps show up to 300 nearest catalog events. | 1 hour |
| `/api/flood` | [Open-Meteo Flood / GloFAS](https://open-meteo.com/en/docs/flood-api), seven recent days, eight days beginning today, and the fixed 2012–2021 historical baseline, UTC. | 1 hour |
| Browser basemap | [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) with a dark style and standard layer, or [CARTO dark tiles](https://www.carto.com/basemaps/apikey/) with a browser key. Attribution remains visible. | Provider headers |

A bounded per-instance cache deduplicates concurrent identical requests. Production builds also use the [Next.js Data Cache](https://vercel.com/docs/runtime-cache/data-cache) for air quality, amenities, earthquakes and the historical flood baseline. The fixed 2012–2021 baseline is cached for 30 days and reused across refreshes of current discharge. Rate-limit counters remain per-instance. Explicit refresh respects a 30-second anti-burst window. When a provider is temporarily unavailable, eligible cached data can be reused for at most 1 hour for air, 24 hours for amenities and earthquakes, and 3 hours for flood. Cards identify stale data. Overpass makes at most one jittered retry and respects longer `Retry-After` values. For higher-volume deployments, provision shared caching and rate limiting at the edge and verify provider plans. Air and near-term discharge receive up to 22 seconds, and the historical baseline receives up to 30 seconds. Public Open-Meteo endpoints are for non-commercial use.

## Scoring

Higher values correspond to more favorable measured inputs. The default weighted score is rounded to the nearest integer.

```text
Envora Index = 0.30 × air + 0.30 × walkability + 0.20 × earthquake + 0.20 × discharge
```

- **Air quality.** Linear interpolation across US AQI → score pairs `0→100, 50→85, 100→65, 150→45, 200→25, 300→10, 500→0`. PM2.5 is reported independently and carries no separate weight.
- **Walkability.** Each category contributes at most 20 points for groceries and transport, 15 for healthcare and education, and 10 for dining, recreation and essential services. Category points are multiplied by `0.75 × closest factor + 0.25 × sum(top four factors) / 4`, where the distance factor is `exp(−distance in meters / 650)`. Distances use Haversine. Identical OSM element IDs and nearby matching names within a category are deduplicated.
- **Earthquake activity.** Every catalog event contributes `min(25, 2^(magnitude − 4)) × exp(−distance in km / 80)`. The favorable score is `100 × exp(−sum(activity) / 24)`.
- **River discharge.** Today’s modeled value is compared with values from the same grid cell within ±30 calendar days of the same season in 2012–2021. Ranking needs at least 180 valid observations across at least five years with variation in the sample. The percentile uses the midpoint of tied ranks. Thresholds are below 75 Normal, 75–<90 Elevated, 90–95 High, and above 95 Very High. The score is `100 − 0.2 × percentile` below 75, then `max(0, 85 − 3 × (percentile − 75))`.
- **Coverage.** The minimum is 60% of the original weights. Above that threshold Envora renormalizes available weights for a provisional index. Below it the index is unavailable. A personalized index additionally requires 60% of personalized weights. Completeness measures available scoring inputs.
- **Index labels.** 80–100 Excellent, 60–79 Good, 40–59 Moderate, 20–39 Poor, and 0–19 Very Poor.

## Limitations

Air values are grid-level estimates. OpenStreetMap coverage varies, and amenity distances are straight-line estimates. Photon samples up to 50 indexed places, so its counts and scores can differ from Overpass. An empty Photon sample leaves the score unavailable. The card identifies the provider used. The walkability pillar omits sidewalks, route conditions, street crossings and opening hours. Historical earthquake activity cannot predict future events. The discharge indicator covers modeled river flow. Local drainage, flash flooding, coastal inundation, building elevation and vulnerability require separate assessment. Consult local authorities and qualified assessments for property-specific information.

## Run locally

Use Node.js 22.12+, 24 or 26 and npm. From the repository root:

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Search and autocomplete work without an API key through Photon. To enable OpenCage for submitted searches, set **`OPENCAGE_API_KEY`** in `.env.local` and keep it server-side.

| Variable | Purpose |
| --- | --- |
| `OPENCAGE_API_KEY` | Optional server-only key for submitted address and landmark searches through OpenCage. |
| `NEXT_PUBLIC_CARTO_BASEMAP_KEY` | Optional browser key for native CARTO dark tiles. Restrict it to your deployment domains. The fallback uses standard OSM tiles styled dark. |
| `ENVORA_CONTACT_URL` | Optional public project homepage or contact page for the Overpass User-Agent. Vercel’s production hostname is used when available. |
| `ENVORA_WALKABILITY_PROVIDER` | Defaults to `photon`. Set to `overpass` to prefer the broader Overpass query and fall back to Photon if the service fails or its snapshot is older than seven days. |
| `ENVORA_OVERPASS_INSTANCE` | Optional allowlisted selector. Default `private-coffee`; select `fossgis` for eligible one-off OSM QA queries. |

Firebase is optional and was omitted. Bookmarks and preferences remain in the current browser.

## Test

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run smoke -- --geography
```

Vitest uses deterministic provider fixtures for unit and integration tests. Playwright exercises the production build with intercepted provider responses, while Leaflet runs in a real browser. The smoke command uses actual upstream requests through a local production server. It checks live Photon suggestions and submitted geocoding, and marks OpenCage skipped if a search used Photon instead. The `--geography` option adds live air queries for Chennai, New Delhi, Mumbai, Bengaluru, Tokyo, London and rural Kinlochbervie. `ENVORA_BASE_URL` can point Playwright or smoke checks at a running deployment. `ENVORA_BROWSER_PATH` can point Playwright at an existing Chromium executable.

### Local verification

The production build, ESLint and strict TypeScript checks passed. Vitest passed 60 unit and integration tests, and Playwright passed 8 browser tests. Live geocoding verified Vellore autocomplete in the dashboard and full searches for 10 Downing Street, Brandenburg Gate and New Delhi postcode 110001. The deployment-preparation smoke run recorded 12 passed, 1 failed and 1 skipped. Live requests returned air quality for all eight test locations plus earthquake and flood results for Vellore. A repeated Vellore air request reused the original fetch timestamp in 17 ms. The map loaded live OpenStreetMap tiles.

In the original deployment-preparation run, OpenCage was skipped because a key was unavailable. The public Overpass instance returned a backend error during that run. The dashboard screenshot shows the partial-data report captured then. Walkability now defaults to Photon, which returns a labeled sample. Live checks verified Vellore at three radii, Chennai and London, and confirmed radius changes and amenity markers in the browser.

## Deploy to Vercel

1. Publish this project directory as a public GitHub repository. Verify that only `.env.example` is tracked among the environment files.
2. In Vercel, choose **Add New → Project**, import the repository and select **Next.js**. Set the root to the directory containing `package.json` and Node.js to 22.x or 24.x.
3. Optionally set the server-side `OPENCAGE_API_KEY` in Production and Preview for submitted address searches. For sustained Photon autocomplete traffic, use a dedicated Photon instance. Optionally set the public domain-restricted CARTO key. Leave the install and build commands at their defaults, which use the project's npm scripts.
4. Deploy. Verify the landing page, a geocoded address, all four environmental providers, map attribution and a shared coordinate URL on the deployed site.
5. Replace the pending links at the top of this README with the actual URLs. Submit both links through the ADG recruitment portal.

## Official ADG requirement checklist

| PDF requirement | Implementation and evidence |
| --- | --- |
| Responsive HTML, CSS and JavaScript experience | Next.js routes and responsive workspace with mobile browser coverage. |
| Enter an address or location | Landing and workspace search, disambiguation and coordinate fallback. |
| Convert address to latitude and longitude | Validated Photon search and autocomplete with OpenCage support for submitted queries. |
| Fetch and display AQI and PM2.5 | Open-Meteo air card with current model timestamp, units and hourly plots. |
| Fetch nearby amenities and estimate walkability | Radius-filtered Photon POIs or tagged Overpass results, with deduplication, distance decay and radius-aware map markers. |
| Fetch earthquake and flood indicators | USGS catalog analysis and GloFAS discharge with seasonal baseline. |
| Overall location score | Four-component Envora Index with renormalized provisional coverage and documented formulas. |
| Clean, separated environmental, walkability and risk sections | Dashboard cards and working Air Quality, Walkability and Risk Analysis sections. |
| Graceful failures, optimized requests and modular code | Per-provider states, parallel requests, bounded timeouts, deduplication, caching and rate limits. |
| Public repository, live hosting and README | README complete with app flow, setup and provider details. GitHub publication and Vercel deployment remain pending. |
| Submit through the recruitment portal only | Requires the applicant’s portal account, deployment links and deadline confirmation. |

## Future improvements

Explore pedestrian routing and sidewalk data, durable edge caching, local-authority hazard overlays where licensing permits, and optional account synchronization.

## Attribution

Geocoding via Photon and OpenCage. Photon suggestions use OpenStreetMap data. Air data via Open-Meteo and the Copernicus Atmosphere Monitoring Service. River data via Open-Meteo and Copernicus GloFAS. Earthquake data via the USGS Earthquake Catalog. Nearby features and default tiles © OpenStreetMap contributors under the ODbL. CARTO receives attribution when its optional basemap is enabled. Provider documentation and licenses are linked above.
