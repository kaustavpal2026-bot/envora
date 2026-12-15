"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowRight, ChevronRight, CircleHelp, Crosshair, Layers3, MapPin, Orbit, Radar } from "lucide-react";
import { useHistory, remember } from "@/lib/client";
import { locationUrl, vellore, type Location } from "@/lib/location";
import { pillarKeys, pillars } from "@/lib/scoring";
import { LocationSearch } from "./search";
import { Brand, pillarIcons } from "./ui";

const summaries = { air: "Modeled US AQI, fine particles and hourly outlooks.", walk: "Nearby groceries, transit, healthcare and essential services.",
  quake: "Ten years of recorded activity around your location.", flood: "Seasonal context for daily modeled river conditions." };

const quickLocations: Location[] = [
  vellore,
  { name: "Bengaluru", address: "Bengaluru, Karnataka, India", region: "Bengaluru · Karnataka · India", lat: 12.9716, lon: 77.5946 },
  { name: "Delhi", address: "New Delhi, Delhi, India", region: "Delhi · India", lat: 28.6139, lon: 77.209 },
];

export function Landing() {
  const router = useRouter();
  const [, setHistory] = useHistory();
  return <div className="landing">
    <header className="landing-nav"><Brand/><nav aria-label="Main"><a href="#pillars">What we measure</a><Link href="/methodology">Methodology</Link>
      <Link href="/dashboard" className="button">Open workspace <ArrowRight size={16}/></Link></nav></header>
    <main>
      <section className="hero">
        <div className="hero-topography" aria-hidden="true"/><div className="hero-grid" aria-hidden="true"/>
        <div className="hero-content">
          <p className="eyebrow"><Orbit size={16}/> Environmental intelligence</p>
          <h1>Discover what lies<br className="hero-break"/> <em>beyond the address.</em></h1>
          <p className="hero-copy">Explore the air, nearby essentials and natural hazard indicators around any location before deciding where to live.</p>
          <LocationSearch onSelect={location => { setHistory(remember(location)); router.push(locationUrl(location)); }}/>
          <nav className="quick-locations" aria-label="Quick locations">
            {quickLocations.map(location => <Link key={location.name} className="sample-link" href={locationUrl(location)}>
              <MapPin size={15}/> Explore {location.name}, India <ChevronRight size={14}/>
            </Link>)}
          </nav>
        </div>
        <a className="hero-down" href="#pillars" aria-label="Explore the scoring pillars"><ArrowDown size={19}/></a>
      </section>
      <section className="landing-section" id="pillars">
        <div className="section-title"><p className="eyebrow">The Envora Index</p><h2>Four perspectives on one place</h2></div>
        <div className="pillar-grid">{pillarKeys.map(key => {
          const Icon = pillarIcons[key];
          return <article className="panel pillar-tile" key={key}><div className={`icon-box ${key}`}><Icon size={21}/></div>
            <h3>{pillars[key]}</h3><p>{summaries[key]}</p></article>;
        })}</div>
      </section>
      <section className="landing-section landing-flow">
        <div className="section-title"><p className="eyebrow">From coordinates to context</p><h2>How Envora works</h2>
          <p>Every report shows the sources behind the numbers and flags gaps in coverage.</p>
          <Link href="/methodology" className="button"><CircleHelp size={17}/> Read the methodology</Link>
        </div>
        <div className="panel flow-preview">
          <div className="panel-heading"><Radar size={19}/> Location report <span className="chip">Workspace preview</span></div>
          {[[Crosshair, "Find a place", "Select an address or enter its coordinates."],
            [Layers3, "Explore the neighborhood", "View amenity markers, air trends and hazard indicators."],
            [Orbit, "Review the Envora Index", "See the score, its contributing pillars and data coverage."]].map(([Icon, title, copy]) => {
            const Illustration = Icon as typeof Radar;
            return <div className="flow-row" key={String(title)}><div className="icon-box air"><Illustration size={18}/></div><div><strong>{String(title)}</strong><p>{String(copy)}</p></div></div>;
          })}
          <Link href={locationUrl(vellore)} className="button primary">Open a location report <ArrowRight size={16}/></Link>
        </div>
      </section>
    </main>
    <footer className="landing-footer"><Brand/><p>ADG Web Development project · Built with OpenCage, Open-Meteo, OpenStreetMap and USGS.</p><Link href="/methodology">Sources and limitations</Link></footer>
  </div>;
}
