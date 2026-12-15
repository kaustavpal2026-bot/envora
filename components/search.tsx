"use client";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowRight, Crosshair, LoaderCircle, MapPin, Search } from "lucide-react";
import { coordinates, locationSchema, type Location } from "@/lib/location";
import { useHistory } from "@/lib/client";
import { Button } from "./ui";

type Lookup = "suggest" | "geocode";

async function requestLocations(lookup: Lookup, query: string, signal: AbortSignal) {
  const response = await fetch(`/api/${lookup}?q=${encodeURIComponent(query)}`, { signal });
  const json = await response.json();
  if (!response.ok) throw new Error(typeof json.message === "string" ? json.message : "Location search is temporarily unavailable.");
  const parsed = locationSchema.array().safeParse(json.data);
  if (!parsed.success) throw new Error("Location search returned an unreadable response.");
  return parsed.data;
}

export function LocationSearch({ onSelect, compact = false, label = "Search a city, address or landmark" }: {
  onSelect: (location: Location) => void; compact?: boolean; label?: string;
}) {
  const [query, setQuery] = useState("");
  const [manual, setManual] = useState(false);
  const [mode, setMode] = useState<Lookup | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<Location[]>([]);
  const [active, setActive] = useState(-1);
  const [history] = useHistory();
  const wrapper = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const listId = useId();
  const term = query.trim();

  function cancel() {
    controller.current?.abort();
    setBusy(false);
    setMode(null);
    setResults([]);
    setActive(-1);
    setMessage("");
  }

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) {
        controller.current?.abort();
        setBusy(false); setMode(null); setResults([]); setActive(-1); setManual(false); setMessage("");
      }
    };
    document.addEventListener("pointerdown", close);
    return () => { document.removeEventListener("pointerdown", close); controller.current?.abort(); };
  }, []);

  useEffect(() => {
    if (mode !== "suggest" || term.length < 3 || manual) return;
    const request = new AbortController();
    controller.current = request;
    const timer = window.setTimeout(async () => {
      setBusy(true);
      try {
        const locations = await requestLocations("suggest", term, request.signal);
        if (request.signal.aborted) return;
        setResults(locations);
        if (!locations.length) setMessage("No suggestions. Press Enter to search or try a nearby city.");
      } catch {
        if (!request.signal.aborted) setMessage("Suggestions are unavailable. You can still submit a search or use coordinates.");
      } finally {
        if (!request.signal.aborted) setBusy(false);
      }
    }, 650);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [mode, term, manual]);

  function select(location: Location) {
    cancel();
    setQuery("");
    setManual(false);
    onSelect(location);
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    if ((mode === "geocode" && busy) || term.length < 2) return;
    cancel();
    const request = new AbortController();
    controller.current = request;
    setMode("geocode");
    setBusy(true);
    setManual(false);
    try {
      const locations = await requestLocations("geocode", term, request.signal);
      if (request.signal.aborted) return;
      setResults(locations);
      if (!locations.length) setMessage("No matching locations. Try a city, postal code or coordinates.");
    } catch (error) {
      if (!request.signal.aborted) setMessage(error instanceof Error && !(error instanceof TypeError) ?
        error.message : "Location search could not connect. Try again.");
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  function submitCoordinates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const lat = String(data.get("lat")).trim();
    const lon = String(data.get("lon")).trim();
    const parsed = coordinates.safeParse({ lat: lat ? Number(lat) : NaN, lon: lon ? Number(lon) : NaN });
    if (!parsed.success) { setMessage("Use latitude from −90 to 90 and longitude from −180 to 180."); return; }
    const location = `${parsed.data.lat.toFixed(4)}, ${parsed.data.lon.toFixed(4)}`;
    select({ ...parsed.data, name: location, address: location });
  }

  const matches = !manual && mode ? (term ? results : history) : [];
  const keyboard = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && matches[active]) {
      event.preventDefault();
      select(matches[active]);
    }
    if (matches.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const index = active === -1 ? (delta === 1 ? 0 : matches.length - 1) : (active + delta + matches.length) % matches.length;
      setActive(index);
      document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: "nearest" });
    }
  };

  return <div ref={wrapper} className={`location-search ${compact ? "compact" : ""}`} onKeyDown={event => {
    if (event.key === "Escape") { cancel(); setManual(false); }
  }} onBlur={event => {
    if (event.relatedTarget && !wrapper.current?.contains(event.relatedTarget)) { cancel(); setManual(false); }
  }}>
    <form className="search-field" onSubmit={search}>
      <Search size={19}/>
      <input role="combobox" aria-label={label} aria-autocomplete="list" aria-expanded={matches.length > 0}
        aria-controls={matches.length ? listId : undefined} aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
        autoComplete="off" placeholder={label} maxLength={180} value={query}
        onFocus={() => { if (!mode && !manual) setMode("suggest"); }} onKeyDown={keyboard}
        onChange={event => {
          if (event.target.value.trim() !== term || mode !== "suggest") {
            cancel();
            setMode("suggest");
          }
          setQuery(event.target.value);
          setManual(false);
        }}/>
      <Button type="submit" className={compact ? "icon-button" : "primary"} aria-label="Search locations" disabled={(mode === "geocode" && busy) || term.length < 2}>
        {busy ? <LoaderCircle className="spin" size={17}/> : compact ? <ArrowRight size={17}/> : <>Search <ArrowRight size={16}/></>}
      </Button>
      <Button className="icon-button coords" aria-label="Enter coordinates" title="Enter coordinates" aria-expanded={manual}
        onClick={() => { cancel(); setManual(!manual); }}><Crosshair size={18}/></Button>
    </form>
    {manual && <form className="search-pop coordinate-form" onSubmit={submitCoordinates}>
      <label>Latitude<input name="lat" required type="number" step="any" min={-90} max={90} placeholder="12.9165"/></label>
      <label>Longitude<input name="lon" required type="number" step="any" min={-180} max={180} placeholder="79.1325"/></label>
      <Button type="submit" className="primary">Analyze</Button>
      {message && <p className="coordinate-message" role="status">{message}</p>}
    </form>}
    {!manual && matches.length > 0 && <div className="search-pop">
      <div className="search-pop-label">{term ? "Select a location" : "Recent locations"}</div>
      <ul className="search-options" id={listId} role="listbox" aria-label={term ? "Location matches" : "Recent locations"}>
        {matches.map((item, index) => <li className="search-result" role="option" id={`${listId}-${index}`}
          aria-selected={index === active} key={`${item.lat},${item.lon},${index}`}
          onMouseDown={event => event.preventDefault()} onClick={() => select(item)}>
          <MapPin size={17}/><span><strong>{item.name}</strong><small>{item.address}</small></span>
          {item.kind && <span className="chip search-kind">{item.kind}</span>}<ArrowRight size={16}/>
        </li>)}
      </ul>
    </div>}
    {!manual && (message || busy) && <p className="search-message" role="status">{message ||
      (mode === "suggest" ? "Finding suggestions…" : "Searching locations…")}</p>}
  </div>;
}
