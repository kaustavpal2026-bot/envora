"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeftRight, ArrowRight, Bookmark, Check, MapPin, SlidersHorizontal, Trash2 } from "lucide-react";
import { remember, useAnalysis, useHistory, usePreferences, useSaved } from "@/lib/client";
import { locationId, locationUrl, vellore, type Location } from "@/lib/location";
import { defaults, normalize, overall, pillarKeys, pillars } from "@/lib/scoring";
import { LocationSearch } from "./search";
import { Button, format } from "./ui";

const Chart = dynamic(() => import("./charts"), { loading: () => <div className="chart skeleton"/> });
const chennai: Location = { name: "Chennai", address: "Chennai, Tamil Nadu, India", region: "Chennai · Tamil Nadu · India", lat: 13.0827, lon: 80.2707 };

export function PageHeading({ label, title, description }: { label: string; title: string; description: string }) {
  return <header className="page-heading"><p className="eyebrow">{label}</p><h1>{title}</h1><p>{description}</p></header>;
}

export function Compare() {
  const [first, setFirst] = useState<Location | null>(null);
  const [second, setSecond] = useState<Location | null>(null);
  const [saved] = useSaved();
  const [, setHistory] = useHistory();
  const a = useAnalysis(first);
  const b = useAnalysis(second);
  const results = [a, b];
  const selected = [first, second];
  const indices = results.map(result => overall(result.scores));
  const options = [...new Map([...saved, vellore, chennai].map(item => [locationId(item), item])).values()];
  const display = (text: string, read: (result: typeof a, index: number) => string) =>
    <tr key={text}><th scope="row">{text}</th>{results.map((result, index) => <td key={index}>{selected[index] ? read(result, index) : "Select a location"}</td>)}</tr>;
  const unavailable = Object.values(a.data).some(item => item?.status === "error") || Object.values(b.data).some(item => item?.status === "error");
  const usesSample = results.some(({ data }) => data.walk?.status === "ok" && data.walk.data.source === "photon");
  const differences = first && second && indices.every(item => item.originalCoverage === 100) ?
    Math.abs(indices[0].score! - indices[1].score!) : null;
  return <>
    <PageHeading label="Library" title="Compare locations" description="Review the same environmental measures side by side using a 1 km amenity radius."/>
    <div className="compare-selectors">{selected.map((item, index) => {
      const set = index ? setSecond : setFirst;
      return <section className="panel compare-select" key={index}>
        <h2><MapPin size={17}/> {item?.name ?? (index ? "Second location" : "First location")}</h2>
        <LocationSearch compact label={index ? "Search second location" : "Search first location"} onSelect={location => {
          set(location); setHistory(remember(location));
        }}/>
        <label className="select-row">Or choose a location<select aria-label={index ? "Choose second location" : "Choose first location"} value={item && options.some(option => locationId(option) === locationId(item)) ? locationId(item) : ""}
          onChange={event => set(options.find(option => locationId(option) === event.target.value) ?? null)}>
          <option value="">Choose…</option>{options.map(option => <option key={locationId(option)} value={locationId(option)}>{("nickname" in option && typeof option.nickname === "string") ? option.nickname : option.name}</option>)}</select></label>
        {item && <Link className="text-button" href={locationUrl(item)}>Open report <ArrowRight size={15}/></Link>}
      </section>;
    })}</div>
    {unavailable && <div className="inline-alert" role="status">Some providers are unavailable. <Button onClick={() => { if (first) a.retry(); if (second) b.retry(); }}>Retry comparison</Button></div>}
    {first && second && usesSample && <p className="footnote">Photon counts reflect indexed matches. Walkability comparisons depend on local index coverage.</p>}
    {first && second && <p className="inline-alert" role="status">{differences === null ?
      "Coverage is incomplete or data is loading. Compare individual indicators with care." :
      differences === 0 ? "The complete indices have the same score." : `The complete indices differ by ${differences} points.`}</p>}
    <section className="panel comparison-table"><div className="panel-heading"><ArrowLeftRight size={18}/><h2>Location indicators</h2></div>
      <div className="table-wrap"><table><thead><tr><th scope="col">Indicator</th><th scope="col">{first?.name ?? "First location"}</th><th scope="col">{second?.name ?? "Second location"}</th></tr></thead>
        <tbody>
          {display("Envora Index", (_, i) => `${format(indices[i].score)}${indices[i].provisional ? " · Provisional" : ""}`)}
          {display("Data completeness", (_, i) => `${indices[i].originalCoverage}%`)}
          {display("Current US AQI", ({ data }) => data.air?.status === "ok" ? format(data.air.data.aqi) : "—")}
          {display("PM2.5 (µg/m³)", ({ data }) => data.air?.status === "ok" ? format(data.air.data.current?.pm2_5, 1) : "—")}
          {display("Walkability", ({ scores }) => format(scores.walk))}
          {display("Nearby amenities", ({ data }) => data.walk?.status === "ok" ? `${format(data.walk.data.total)}${data.walk.data.source === "photon" ? " · Photon sample" : ""}` : "—")}
          {display("Earthquake activity score", ({ scores }) => format(scores.quake))}
          {display("Recorded earthquakes", ({ data }) => data.quake?.status === "ok" ? format(data.quake.data.count) : "—")}
          {display("River discharge indicator", ({ data }) => data.flood?.status === "ok" ? data.flood.data.classification ?? "Unavailable" : "—")}
          {display("River discharge (m³/s)", ({ data }) => data.flood?.status === "ok" ? format(data.flood.data.discharge, 1) : "—")}
        </tbody></table></div>
      <p className="footnote">Scores summarize measured inputs and do not establish property-level safety. A dash marks a pending or unavailable value.</p>
    </section>
    {first && second && <div className="compare-selectors">{(["bar", "radar"] as const).map(type =>
      <section className="panel chart-panel" key={type}><h2>{type === "bar" ? "Pillar score comparison" : "Score profile"}</h2>
        <Chart type={type} large title={first.name} second={second.name} rows={pillarKeys.map(key => ({
          label: pillars[key], value: a.scores[key], second: b.scores[key],
        }))}/></section>)}</div>}
  </>;
}

export function Saved() {
  const [saved, setSaved] = useSaved();
  const [message, setMessage] = useState("");
  return <>
    <PageHeading label="Library" title="Saved locations" description="Revisit places you bookmarked on this browser."/>
    {message && <p role="status" className="inline-alert">{message}</p>}
    {!saved.length ? <div className="panel empty"><Bookmark size={30}/><h2>No saved locations</h2><p>Save a location from its report to find it here.</p>
      <Link href="/dashboard" className="button primary">Explore a location <ArrowRight size={16}/></Link></div> :
      <div className="saved-grid">{saved.map(item => <section className="panel saved-card" key={locationId(item)}>
        <div className="icon-box walk"><MapPin size={20}/></div><h2>{item.nickname}</h2><p>{item.address}</p>
        <form className="rename" onSubmit={event => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("nickname") ?? "").trim();
          if (!name) { setMessage("Enter a name for this bookmark."); return; }
          setMessage(setSaved(items => items.map(old => locationId(old) === locationId(item) ? { ...old, nickname: name } : old)) ?
            "Bookmark renamed." : "Local storage is unavailable.");
        }}><input aria-label={`Rename ${item.name}`} defaultValue={item.nickname} name="nickname" required maxLength={100}/>
          <Button type="submit" aria-label={`Apply name for ${item.name}`}><Check size={16}/> Rename</Button></form>
        <div className="saved-actions"><Link href={locationUrl(item)} className="button">Open report <ArrowRight size={15}/></Link>
          <Button aria-label={`Remove ${item.nickname}`} onClick={() => setMessage(setSaved(items => items.filter(old => locationId(old) !== locationId(item))) ?
            "Bookmark removed." : "Local storage is unavailable.")}><Trash2 size={16}/></Button></div>
      </section>)}</div>}
  </>;
}

export function Settings() {
  const [preferences, setPreferences] = usePreferences();
  const [history, setHistory] = useHistory();
  const [message, setMessage] = useState("");
  const weights = normalize(preferences.weights);
  return <>
    <PageHeading label="Preferences" title="Settings" description="Adjust how the personalized view reflects your priorities."/>
    {message && <p className="inline-alert" role="status">{message}</p>}
    <div className="settings-grid">
      <section className="panel settings-card">
        <header className="panel-heading"><SlidersHorizontal size={19}/><h2>Personalized scoring</h2></header>
        <label className="check-row"><input type="checkbox" checked={preferences.personal} onChange={event => {
          if (!setPreferences({ ...preferences, personal: event.target.checked })) setMessage("Local storage is unavailable.");
        }}/> Show a personalized score in location reports</label>
        {pillarKeys.map(key => <label className="weight-control" key={key}>{pillars[key]}
          <span>{format(weights[key], 1)}% effective</span><input type="range" min={0} max={100} value={preferences.weights[key]}
            onChange={event => { if (!setPreferences({ ...preferences, weights: { ...preferences.weights, [key]: Number(event.target.value) } })) setMessage("Local storage is unavailable."); }}/></label>)}
        <p className="footnote">Slider values are normalized to 100%. Setting all sliders to zero restores the default proportions.</p>
        <Button onClick={() => setMessage(setPreferences({ ...preferences, weights: defaults }) ? "Default weights restored." : "Local storage is unavailable.")}>Reset weights</Button>
      </section>
      <section className="panel settings-card"><h2>Search history</h2><p>{history.length} recent {history.length === 1 ? "location" : "locations"} on this browser.</p>
        <Button disabled={!history.length} onClick={() => setMessage(setHistory([]) ? "Search history cleared." : "Local storage is unavailable.")}><Trash2 size={15}/> Clear history</Button>
      </section>
    </div>
  </>;
}
