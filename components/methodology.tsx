import { PageHeading } from "./library";

const sources = [
  ["OpenCage", "https://opencagedata.com/api", "Worldwide address results for submitted searches. Coverage and precision vary by local source. Each candidate includes returned coordinates and a formatted address."],
  ["Open-Meteo Air Quality · CAMS", "https://open-meteo.com/en/docs/air-quality-api", "Hourly modeled air quality and US AQI. Global model resolution is roughly 45 km and European coverage is roughly 11 km. Forecast and recent model hours are labeled separately."],
  ["OpenStreetMap · Photon", "https://github.com/komoot/photon", "Default nearby-amenity source. Photon indexes a subset of OpenStreetMap and returns up to 50 matches per search. Amenities that are absent from the result may still exist."],
  ["OpenStreetMap · Overpass", "https://wiki.openstreetmap.org/wiki/Overpass_API", "Community-mapped features. Successful empty results describe matching mapped records only. The estimate omits sidewalks, crossings, routing, road safety and opening hours."],
  ["USGS Earthquake Catalog", "https://earthquake.usgs.gov/fdsnws/event/1/", "Worldwide catalog queried for M4+ earthquakes within 200 km and the preceding ten years. Detection and catalog completeness vary across regions and time."],
  ["Open-Meteo Flood · GloFAS", "https://open-meteo.com/en/docs/flood-api", "Daily modeled river discharge from a roughly 5 km grid. The selected model cell can represent a different river from the nearest stream."],
  ["OpenStreetMap contributors", "https://www.openstreetmap.org/copyright", "Default basemap and amenity attribution. CARTO attribution appears when its optional dark basemap is configured."],
];

export function Methodology() {
  return <>
    <PageHeading label="About Envora" title="Methodology and sources" description="How the location indicators are calculated, where they come from, and what each one covers."/>
    <div className="method-grid">
      <section id="index" className="panel method-card"><h2>Envora Index</h2>
        <p>The default index assigns 30% each to air quality and amenity-based walkability, and 20% each to earthquake activity and river discharge. Each pillar uses a 0–100 scale with higher values representing more favorable measured conditions. The weighted average is rounded to the nearest integer.</p>
        <p>Excellent starts at 80, Good at 60, Moderate at 40 and Poor at 20. Values below 20 are Very Poor. These classifications are defined by Envora.</p>
        <p>At least 60% of original weights must be present. Missing pillars are excluded and available weights are renormalized. The result is labeled provisional until all inputs are present. Coverage is the weight of present inputs and represents data availability.</p>
      </section>
      <section className="panel method-card"><h2>Air quality · 30%</h2>
        <p>Envora interpolates between US AQI and favorable score pairs (0, 100), (50, 85), (100, 65), (150, 45), (200, 25), (300, 10) and (500, 0). AQI above 500 receives 0. PM2.5 is reported separately and carries no additional index weight.</p>
      </section>
      <section className="panel method-card"><h2>Walkability · 30%</h2>
        <p>Groceries and transit carry 20 points each, healthcare and education 15 each, and dining, recreation and essentials 10 each. Distances use Haversine straight-line calculation. Node coordinates and way/relation centers are filtered to the radius.</p>
        <p>Photon’s score uses the indexed results. An empty Photon result leaves walkability unavailable. An optional Overpass lookup can use a broader set of mapped records. Within each category, the closest amenity supplies 75% of the category’s weight and the top four supply 25%, averaging their distance factors over four slots. Each factor is exp(−distance in meters / 650). Matching names within 30 m in a category are consolidated.</p>
      </section>
      <section className="panel method-card"><h2>Earthquake activity · 20%</h2>
        <p>Each event adds min(25, 2^(magnitude − 4)) × exp(−distance in km / 80) to activity. The favorable score is 100 × exp(−activity / 24). A zero-record query only describes the catalog and filters used. Historical activity cannot predict future earthquakes.</p>
      </section>
      <section className="panel method-card"><h2>River discharge · 20%</h2>
        <p>Today’s model value is compared with the same grid cell’s 2012–2021 historical discharge, using days within 30 calendar days of this season. The baseline needs at least 180 valid samples across five years and nonconstant values. Ties count halfway toward the percentile.</p>
        <p>Below the 75th percentile is Normal, 75th to below 90th is Elevated, 90th through 95th is High, and above 95th is Very High. The favorable score is 100 − 0.2 × percentile below 75, then 85 − 3 × (percentile − 75) above that boundary, floored at zero.</p>
      </section>
      <section className="panel method-card"><h2>Property-level assessment</h2>
        <p>Use local authorities and qualified assessments for official flood or seismic information. River discharge does not represent stormwater drainage, flash flooding, coastal inundation, elevation or building vulnerability. Environmental and hazard conditions can change beyond the model or catalog intervals.</p>
      </section>
    </div>
    <section className="panel method-card sources"><h2>Data coverage and freshness</h2>
      <p>Results are normally reused for 15 minutes for air, one hour for discharge and earthquakes, six hours for amenities and 24 hours for address searches. If an outage forces reuse of older data, affected cards display their cached timestamp.</p>
      {sources.map(([name, url, copy]) => <div key={name}><h3><a href={url}>{name}</a></h3><p>{copy}</p></div>)}
    </section>
  </>;
}
