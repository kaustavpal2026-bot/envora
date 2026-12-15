"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Bookmark, Check, Clock3, Compass, Info, Link2, MapPin, Orbit, Printer, RefreshCw, Sparkles } from "lucide-react";
import { useAnalysis, usePreferences, useSaved } from "@/lib/client";
import { locationFromParams, locationId, locationUrl, radii, vellore, type Radius } from "@/lib/location";
import { categoryNames, classify, defaults, overall, pillarKeys, pillars } from "@/lib/scoring";
import type { Envelope } from "@/lib/api/modules";
import { Workspace } from "./shell";
import { Button, format, pillarIcons, utc } from "./ui";

const Map = dynamic(() => import("./map"), { ssr: false, loading: () => <div className="map-frame skeleton" role="status">Loading map…</div> });
const Chart = dynamic(() => import("./charts"), { loading: () => <div className="chart skeleton" aria-label="Loading chart"/> });
const colors = { air: "#34d399", walk: "#60a5fa", quake: "#fbbf24", flood: "#a78bfa" };
const source = { air: "Open-Meteo · CAMS", quake: "USGS Earthquake Catalog", flood: "Open-Meteo · GloFAS" };

function Panel({ title, icon, aside, children, className = "" }: { title: string; icon: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel analytics-panel ${className}`} aria-label={title}>
    <header className="panel-heading"><span className="panel-icon">{icon}</span><h2>{title}</h2>{aside && <div className="panel-aside">{aside}</div>}</header>
    {children}
  </section>;
}

function ProviderState<T>({ result, retry, children }: { result: Envelope<T> | undefined; retry: () => void; children: (data: T) => ReactNode }) {
  if (!result) return <div className="provider-state" role="status"><div className="skeleton skeleton-line"/><div className="skeleton skeleton-line short"/><span>Fetching provider data…</span></div>;
  if (result.status === "error") return <div className="provider-state" role="status">
    <strong>Data unavailable</strong><p>{result.message}</p><Button onClick={retry}><RefreshCw size={14}/> Retry</Button>
  </div>;
  return <>{result.stale && <p className="stale">Cached data · fetched {utc(result.fetchedAt)}</p>}{children(result.data)}</>;
}

function Metric({ value, unit, label }: { value: string | number; unit?: string; label: string }) {
  return <div className="metric"><span className="metric-label">{label}</span><div><strong>{value}</strong>{unit && <small>{unit}</small>}</div></div>;
}

export function Dashboard({ view }: { view: "dashboard" | "explore" | "air-quality" | "walkability" | "risk" }) {
  const query = useSearchParams();
  const invalid = (query.has("lat") || query.has("lon")) && !locationFromParams(new URLSearchParams(query.toString()));
  const location = locationFromParams(new URLSearchParams(query.toString())) ?? vellore;
  const [radius, setRadius] = useState<Radius>(1000);
  const [saved, setSaved] = useSaved();
  const [preferences] = usePreferences();
  const [notice, setNotice] = useState("");
  const reduce = useReducedMotion();
  const { data, scores, retry } = useAnalysis(invalid ? null : location, radius);
  const index = overall(scores);
  const personalized = preferences.personal ? overall(scores, preferences.weights) : null;
  const matched = saved.some(item => locationId(item) === locationId(location));
  const timestamps = pillarKeys.flatMap(key => {
    const result = data[key];
    return result?.status === "ok" ? [result.fetchedAt] : [];
  }).sort();
  const busy = pillarKeys.some(key => !data[key]);
  const air = data.air?.status === "ok" ? data.air.data : null;
  const walk = data.walk?.status === "ok" ? data.walk.data : null;
  const walkSample = walk?.source === "photon";
  const quake = data.quake?.status === "ok" ? data.quake.data : null;
  const flood = data.flood?.status === "ok" ? data.flood.data : null;
  const noun = view === "dashboard" ? "Location overview" : view === "explore" ? "Explore the area" :
    view === "air-quality" ? "Air quality" : view === "walkability" ? "Walkability" : "Risk indicators";
  const radiusInput = <label className="radius-select"><span>Radius</span><select aria-label="Amenity search radius" value={radius}
    onChange={event => { const value = radii.find(item => item === Number(event.target.value)); if (value) setRadius(value); }}>
    {radii.map(value => <option key={value} value={value}>{value < 1000 ? `${value} m` : `${value / 1000} km`}</option>)}</select></label>;
  const hasMap = view === "dashboard" || view === "explore" || view === "walkability" || view === "risk";
  const chartScores = pillarKeys.map(key => ({ label: pillars[key], value: scores[key], color: colors[key] }));
  const airTrend = (metric: "aqi" | "pm25") => {
    const moment = air?.current?.time ?? new Date().toISOString().slice(0, 16);
    return air?.trend.map(row => ({ label: row.time.slice(5, 16).replace("T", " "), detail: utc(row.time),
      value: row.time <= moment ? row[metric] : null, second: row.time >= moment ? row[metric] : null })) ?? [];
  };
  const floodTrend = flood?.trend.map(row => ({ label: row.time.slice(5), detail: row.time, value: row.time <= flood.date ? row.discharge : null,
    second: row.time >= flood.date ? row.discharge : null })) ?? [];
  const coverageMissing = index.missing.map(key => pillars[key]).join(", ");

  if (invalid) return <Workspace><div className="panel empty"><MapPin size={30}/><h1>Invalid location link</h1><p>Choose a location using search or enter valid coordinates.</p>
    <Link href="/dashboard" className="button primary">Open overview</Link></div></Workspace>;

  return <Workspace location={location}>
    <header className="location-header">
      <div><p className="eyebrow"><Compass size={15}/>{noun}</p><h1>{location.name}</h1>
        <p className="address"><MapPin size={16}/>{location.address}</p>
        <div className="location-meta"><span>{location.lat.toFixed(5)}°, {location.lon.toFixed(5)}°</span>
          {location.region && <span>{location.region}</span>}
          <span><Clock3 size={14}/>{timestamps.length ? `Last fetched ${utc(timestamps.at(-1)!)}` : busy ? "Fetching data" : "No provider data fetched"}</span></div>
      </div>
      <div className="location-actions">
        <Button onClick={() => retry()} aria-label="Refresh data"><RefreshCw size={16}/> Refresh</Button>
        <Button aria-pressed={matched} onClick={() => {
          const ok = setSaved(items => matched ? items.filter(item => locationId(item) !== locationId(location)) :
            [...items, { ...location, nickname: location.name }]);
          setNotice(ok ? matched ? "Bookmark removed." : "Location saved." : "Local storage is unavailable.");
        }}><Bookmark size={16}/>{matched ? "Saved" : "Save"}</Button>
        <Button onClick={async () => {
          const url = new URL(locationUrl(location), window.location.origin).href;
          try { await navigator.clipboard.writeText(url); setNotice("Location link copied."); }
          catch { setNotice(url); }
        }}><Link2 size={16}/> Share</Button>
        <Button className="icon-button" aria-label="Print report" title="Print report" onClick={() => window.print()}><Printer size={17}/></Button>
      </div>
      {notice && <p className="action-notice" role="status">{notice}</p>}
    </header>

    <div className="dashboard-grid">
      {view === "dashboard" && <Panel title="Envora Index" icon={<Orbit size={18}/>} className="index-panel"
        aside={<Link href="/methodology#index" className="icon-link" aria-label="Read score methodology" title="The index combines four relative pillar scores."><Info size={17}/></Link>}>
        <div className="gauge" role="img" aria-label={index.score === null ? "Envora Index unavailable" : `${index.provisional ? "Provisional Envora Index" : "Envora Index"} ${index.score} out of 100`}>
          <svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="68" fill="none" stroke="#233b30" strokeWidth="9"/>
            <motion.circle cx="80" cy="80" r="68" fill="none" stroke="#34d399" strokeWidth="9" strokeLinecap="round"
              transform="rotate(-90 80 80)" initial={false} animate={{ pathLength: (index.score ?? 0) / 100 }} transition={{ duration: reduce ? 0 : 0.55 }}/></svg>
          <div><strong>{format(index.score)}</strong><small>/ 100</small></div>
        </div>
        <p className={`gauge-label ${index.score !== null && index.score < 40 ? "negative" : index.score !== null && index.score < 60 ? "caution" : ""}`}>
          {index.score === null ? busy ? "Calculating index" : "Insufficient coverage" : classify(index.score)}</p>
        {index.provisional && <p className="provisional">Provisional Envora Index</p>}
        <div className="coverage"><span>Data completeness</span><strong>{index.originalCoverage}%</strong></div>
        <progress value={index.originalCoverage} max={100} aria-label="Data completeness"/>
        <div className="index-breakdown">{pillarKeys.map(key => <div key={key}><span style={{ background: colors[key] }}/>{pillars[key]}
          <strong>{format(scores[key])}</strong></div>)}</div>
        {coverageMissing && <p className="footnote">Pending or unavailable · {coverageMissing}</p>}
        {personalized && <p className="personal-score">Personalized index <strong>{format(personalized.score)}</strong>{personalized.provisional && " · provisional"} · {personalized.coverage}% weighted coverage</p>}
      </Panel>}

      {hasMap && <Panel title="Location Intelligence Map" icon={<MapPin size={18}/>} aside={radiusInput} className={view === "dashboard" ? "map-panel" : "map-panel wide"}>
        <Map key={locationId(location)} location={location} radius={radius} amenities={walk?.amenities ?? []} events={quake?.events ?? []}/>
        <div className="map-meta"><span><i className="status-dot"/> Selected location</span><span>Radius {radius.toLocaleString()} m</span>
          <span>{walk ? `${format(walk.total)} ${walkSample ? "indexed" : "mapped"} ${walk.total === 1 ? "amenity" : "amenities"}` : data.walk?.status === "error" ? "Amenity overlay unavailable" : "Amenity overlay awaiting data"}</span></div>
      </Panel>}

      {(view === "dashboard" || view === "air-quality") && <Panel title="Air Quality" icon={<WindIcon/>} aside={<span className="chip">US AQI</span>}>
        <ProviderState result={data.air} retry={() => retry("air")}>{value => <>
          <div className="metric-row"><Metric value={format(value.aqi)} label="Current modeled AQI"/><Metric value={format(value.current?.pm2_5, 1)}
            label="PM2.5" unit="µg/m³"/><Metric value={format(value.current?.pm10, 1)} label="PM10" unit="µg/m³"/></div>
          <p className={`condition ${value.aqi != null && value.aqi > 100 ? "negative" : value.aqi != null && value.aqi > 50 ? "caution" : ""}`}>
            {value.classification ?? "Current AQI unavailable"}</p>
          <p className="footnote">{source.air}{value.current ? ` · ${utc(value.current.time)}` : ""} · Model estimates</p>
          {<details className="pollutant-details" open={view === "air-quality" || undefined}><summary>Additional pollutants</summary><div className="metric-row pollutants">
            {([["carbon_monoxide", "CO"], ["nitrogen_dioxide", "NO₂"], ["sulphur_dioxide", "SO₂"], ["ozone", "O₃"]] as const).map(([key, label]) =>
              <Metric key={key} label={label} unit="µg/m³" value={format(value.current?.[key], 1)}/>)}</div></details>}
        </>}</ProviderState>
      </Panel>}

      {(view === "dashboard" || view === "walkability" || view === "explore") && <Panel title="Walkability" icon={<WalkIcon/>} aside={view === "dashboard" ? <span className="chip">{radius} m</span> : undefined}>
        <ProviderState result={data.walk} retry={() => retry("walk")}>{value => <>
          <div className="metric-row"><Metric value={format(value.score)} unit={value.score === null ? undefined : "/ 100"} label={value.source === "photon" ? "Score from indexed amenities" : "Amenity-based estimate"}/>
            <Metric value={format(value.total)} label={value.source === "photon" ? "Indexed matches" : "Unique amenities"}/></div>
          <p className="condition">{value.score === null ? "Walkability unavailable · No indexed amenities found" :
            `${classify(value.score)} · ${value.source === "photon" ? "Limited coverage" : value.total ? "Mapped amenities" : "No matching amenities mapped"}`}</p>
          <p className="footnote">OpenStreetMap · {value.source === "photon" ? "Photon" : "Overpass"} · Straight-line distances.</p>
          {value.source === "photon" ? <p className="footnote">{value.capped ? "The 50-result limit was reached. " : ""}Photon returns a sample of indexed places. Other amenities may exist within the radius.</p> :
            <p className="footnote">Map coverage and pedestrian conditions vary.</p>}
          {value.osmTime && <p className="footnote">OSM snapshot {utc(value.osmTime)}</p>}
          {view === "dashboard" && value.total > 0 && <details className="pollutant-details"><summary>Categories and nearest amenities</summary>
            <ul className="amenity-summary">{value.summary.map(row => <li key={row.category}>{categoryNames[row.category]} · {row.count}
              {row.nearest !== null && ` · ${format(row.nearest)} m`}</li>)}</ul></details>}
          {view !== "dashboard" && <div className="table-wrap"><table><thead><tr><th scope="col">Category</th><th scope="col">Count</th><th scope="col">Nearest</th></tr></thead>
            <tbody>{value.summary.map(row => <tr key={row.category}><th scope="row">{categoryNames[row.category]}</th><td>{row.count}</td>
              <td>{row.nearest === null ? "—" : `${format(row.nearest)} m`}</td></tr>)}</tbody></table></div>}
        </>}</ProviderState>
      </Panel>}

      {(view === "dashboard" || view === "risk") && <>
        <Panel title="Earthquake Activity" icon={<QuakeIcon/>} aside={<span className="chip">Historical</span>}>
          <ProviderState result={data.quake} retry={() => retry("quake")}>{value => <>
            <div className="metric-row"><Metric value={format(value.count)} label="Recorded events"/><Metric value={format(value.max, 1)} label="Max magnitude"/>
              <Metric value={format(value.nearest === null ? null : value.nearest / 1000, 1)} unit="km" label="Nearest"/></div>
            <p className="condition">Historical activity score · {format(value.score)} / 100</p>
            <p className="footnote">{source.quake} · M{value.minMagnitude}+ · {value.radiusKm} km · {value.start.slice(0, 10)} to {value.end.slice(0, 10)}.</p>
            <p className="footnote">Catalog activity cannot predict future earthquakes or establish seismic safety.</p>
          </>}</ProviderState>
        </Panel>
        <Panel title="Flood Indicator" icon={<FloodIcon/>} aside={<span className="chip">Modeled</span>}>
          <ProviderState result={data.flood} retry={() => retry("flood")}>{value => <>
            <div className="metric-row"><Metric value={format(value.discharge, 1)} unit="m³/s" label="Daily river discharge"/>
              <Metric value={format(value.rank, 1)} unit="%" label="Seasonal percentile"/></div>
            <p className={`condition ${value.rank != null && value.rank >= 90 ? "negative" : value.rank != null && value.rank >= 75 ? "caution" : ""}`}>
              {value.classification ?? "Discharge indicator unavailable"}</p>
            <p className="footnote">{source.flood} · {value.date} UTC · {value.samples} comparable days across {value.years} baseline years.</p>
            {value.baselineIssue && <p className="footnote">{value.baselineIssue} <button className="text-button" onClick={() => retry("flood")}>Retry</button></p>}
            <p className="footnote">River discharge covers one flood driver. It cannot assess property-level flooding.</p>
          </>}</ProviderState>
        </Panel>
      </>}

      {(view === "dashboard" || view === "air-quality") && <>
        <Panel title="US AQI Trend" icon={<WindIcon/>} className="chart-panel"><Chart pending={!data.air} title="Recent model" second="Forecast" rows={airTrend("aqi")}/></Panel>
        <Panel title="PM2.5 Trend" icon={<WindIcon/>} className="chart-panel"><Chart pending={!data.air} title="Recent model (µg/m³)" second="Forecast (µg/m³)" rows={airTrend("pm25")}/></Panel>
      </>}
      {(view === "dashboard" || view === "walkability" || view === "explore") && <Panel title="Amenities by Category" icon={<WalkIcon/>} className="chart-panel">
        <Chart pending={!data.walk} type="bar" title={walkSample ? "Indexed matches" : "Mapped amenities"} rows={walk?.summary.map(row => ({ label: categoryNames[row.category], value: row.count })) ?? []}/>
      </Panel>}
      {(view === "dashboard" || view === "risk") && <>
        <Panel title="River Discharge Trend" icon={<FloodIcon/>} className="chart-panel"><Chart pending={!data.flood} title="Recent model (m³/s)" second="Forecast (m³/s)" rows={floodTrend}/></Panel>
        <Panel title="Recorded Earthquakes by Year" icon={<QuakeIcon/>} className="chart-panel"><Chart pending={!data.quake} type="bar" title="Events" rows={quake?.trend.map(row => ({ label: row.time, value: row.count })) ?? []}/></Panel>
        {view === "risk" && <Panel title="Magnitude Distribution" icon={<QuakeIcon/>} className="chart-panel"><Chart pending={!data.quake} type="bar" title="Events" rows={quake?.distribution.map(row => ({ label: row.band, value: row.count })) ?? []}/></Panel>}
      </>}
      {view === "dashboard" && <>
        <Panel title="Pillar Scores" icon={<Orbit size={18}/>} className="chart-panel"><Chart pending={busy} type="radar" title="Pillar score" rows={chartScores}/></Panel>
        <Panel title="Score Composition" icon={<Orbit size={18}/>} className="chart-panel"><Chart pending={busy} type="pie" title="Weighted points" rows={chartScores.map((row, i) =>
          ({ ...row, value: row.value === null ? null : row.value * defaults[pillarKeys[i]] / 100 }))}/></Panel>
        <Panel title="Location Insights" icon={<Sparkles size={18}/>} className="chart-panel">
          <ul className="insights">
            {air?.classification && <li><Check size={15}/> Modeled air quality is {air.classification} on the US AQI scale.</li>}
            {walk && <li><Check size={15}/> {walkSample ? "Photon found" : "OpenStreetMap shows"} {walk.total.toLocaleString()} matching amenities within {radius.toLocaleString()} m.</li>}
            {walk?.summary[0].nearest != null && <li><Check size={15}/> The closest mapped grocery is {format(walk.summary[0].nearest)} m away in a straight line.</li>}
            {quake && <li><Check size={15}/> USGS recorded {quake.count.toLocaleString()} matching events in this query.</li>}
            {flood?.classification && <li><Check size={15}/> Modeled river discharge is {flood.classification.toLowerCase()} relative to the seasonal baseline.</li>}
          </ul>
          {!air?.classification && !walk && !quake && !flood?.classification && <p className="footnote">Insights appear when supporting data is available.</p>}
          <Link className="text-button" href="/methodology">Review scoring limitations <ArrowRight size={15}/></Link>
        </Panel>
      </>}
    </div>
  </Workspace>;
}
function WindIcon() { const Icon = pillarIcons.air; return <Icon size={18}/>; }
function WalkIcon() { const Icon = pillarIcons.walk; return <Icon size={18}/>; }
function QuakeIcon() { const Icon = pillarIcons.quake; return <Icon size={18}/>; }
function FloodIcon() { const Icon = pillarIcons.flood; return <Icon size={18}/>; }
