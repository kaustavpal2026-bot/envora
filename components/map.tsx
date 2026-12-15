"use client";
import { useEffect, useState } from "react";
import { Circle, LayerGroup, LayersControl, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents, ZoomControl } from "react-leaflet";
import { divIcon } from "leaflet";
import { Maximize, Minimize } from "lucide-react";
import { categoryNames, type Category } from "@/lib/scoring";
import type { Location, Radius } from "@/lib/location";
import type { Amenity } from "@/lib/api/amenities";
import type { earthquakes } from "@/lib/api/earthquake";
import { Button, format } from "./ui";

const iconDetails = {
  grocery: ["<path d=\"M3 10h18l-2 9H5zM8 10l4-6 4 6\"/>", "#34d399"], transport: ["<rect x=\"5\" y=\"3\" width=\"14\" height=\"16\" rx=\"3\"/><path d=\"M5 11h14M8 19v3m8-3v3M8 15h1m6 0h1\"/>", "#60a5fa"], health: ["<path d=\"M12 21c-4-3-8-6-8-11a4 4 0 0 1 8-2 4 4 0 0 1 8 2c0 5-4 8-8 11zM6 12h3l2-3 2 6 2-3h3\"/>", "#fb879a"],
  education: ["<path d=\"m2 9 10-5 10 5-10 5zM6 11v5q6 5 12 0v-5m4-2v7\"/>", "#c4a5ff"], dining: ["<path d=\"M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zm13 1h2a2 2 0 0 1 0 4h-2M3 21h17M8 5V2m5 3V2\"/>", "#ffc879"], recreation: ["<path d=\"m12 3-5 7h3l-5 7h14l-5-7h3zM12 17v4\"/>", "#a3e635"], services: ["<path d=\"m3 9 9-6 9 6zM5 20h14M8 10v7m4-7v7m4-7v7\"/>", "#67e8f9"],
} as const;
const marker = (shape: string, color: string, size = 26) => divIcon({
  className: "map-symbol", iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  html: `<span style="color:${color};width:${size}px;height:${size}px"><svg viewBox="0 0 24 24" width="${size / 1.75}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg></span>`,
});
const selectedIcon = marker('<path d="M20 10c0 6-8 11-8 11s-8-5-8-11a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="2.5"/>', "#6ee7b7", 39);
const quakeIcon = marker('<path d="M2 12h5l3-8 4 16 3-8h5"/>', "#f59e0b");
const poiIcons = Object.fromEntries(Object.entries(iconDetails).map(([key, [Icon, color]]) => [key, marker(Icon, color)])) as Record<Category, ReturnType<typeof marker>>;
const osmAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';
const cartoKey = process.env.NEXT_PUBLIC_CARTO_BASEMAP_KEY;
const tiles = cartoKey ? `https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png?key=${encodeURIComponent(cartoKey)}` :
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const darkAttribution = osmAttribution + (cartoKey ? ', &copy; <a href="https://carto.com/attribution/">CARTO</a>' : "");

function MapSize({ expanded }: { expanded: boolean }) {
  const map = useMap();
  useEffect(() => { const frame = requestAnimationFrame(() => map.invalidateSize()); return () => cancelAnimationFrame(frame); }, [expanded, map]);
  return null;
}

function AmenityMarkers({ items }: { items: Amenity[] }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const groups = new Map<string, Amenity[]>();
  for (const item of items) {
    const pixel = map.project([item.lat, item.lon], zoom);
    const key = zoom < 17 ? `${Math.floor(pixel.x / 52)}:${Math.floor(pixel.y / 52)}` : item.id;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return Array.from(groups, ([key, group]) => {
    const item = group[0];
    const name = item.name || item.kind;
    if (group.length > 1) return <Marker key={`cluster:${key}`} title={`${group.length} amenities`} alt={`${group.length} amenities, zoom in`}
      position={[item.lat, item.lon]} icon={divIcon({ className: "map-cluster", html: String(group.length), iconSize: [32, 32] })}
      eventHandlers={{ click: () => map.setView([item.lat, item.lon], Math.min(17, zoom + 2)) }}/>;
    return <Marker key={item.id} position={[item.lat, item.lon]} icon={poiIcons[item.category]} title={name} alt={name}>
      <Popup><strong>{name}</strong><br/>{categoryNames[item.category]} · {format(item.distance)} m straight-line</Popup>
    </Marker>;
  });
}

export default function LocationMap({ location, radius, amenities, events }: {
  location: Location; radius: Radius; amenities: Amenity[]; events: Awaited<ReturnType<typeof earthquakes>>["events"];
}) {
  const [expanded, setExpanded] = useState(false);
  const [tileError, setTileError] = useState(false);
  const center: [number, number] = [location.lat, location.lon];
  useEffect(() => {
    if (!expanded) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [expanded]);
  return <div className={`map-frame ${expanded ? "map-expanded" : ""}`} aria-label="Interactive location map" role="region">
    <MapContainer center={center} zoom={14} minZoom={2} maxZoom={19} zoomControl={false} scrollWheelZoom={false} zoomAnimation={false} fadeAnimation={false}>
      <MapSize expanded={expanded}/>
      <ZoomControl position="bottomright"/>
      <LayersControl position="topright">
        <LayersControl.BaseLayer name="Dark" checked><TileLayer url={tiles} className={cartoKey ? "carto-tiles" : "dark-osm"}
          attribution={darkAttribution} eventHandlers={{ tileerror: () => setTileError(true), tileload: () => setTileError(false) }}/></LayersControl.BaseLayer>
        <LayersControl.BaseLayer name="Standard"><TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution={osmAttribution}
          eventHandlers={{ tileerror: () => setTileError(true), tileload: () => setTileError(false) }}/></LayersControl.BaseLayer>
        <LayersControl.Overlay name="Nearby amenities" checked><AmenityLayer items={amenities}/></LayersControl.Overlay>
        <LayersControl.Overlay name="Historical earthquakes"><QuakeLayer events={events}/></LayersControl.Overlay>
      </LayersControl>
      <Circle center={center} radius={radius} pathOptions={{ color: "#34d399", fillColor: "#34d399", fillOpacity: 0.08, weight: 1, dashArray: "5 7" }}/>
      <Marker position={center} icon={selectedIcon} title={location.name} alt={location.name} zIndexOffset={1000}>
        <Popup><strong>{location.name}</strong><br/>{location.address}</Popup>
      </Marker>
    </MapContainer>
    <Button className="map-full icon-button" aria-label={expanded ? "Exit fullscreen map" : "Fullscreen map"}
      onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize size={17}/> : <Maximize size={17}/>}</Button>
    {tileError && <span className="map-error chip" role="status">Some basemap tiles could not load.</span>}
  </div>;
}

function AmenityLayer({ items }: { items: Amenity[] }) { return <LayerGroup><AmenityMarkers items={items}/></LayerGroup>; }
function QuakeLayer({ events }: { events: Awaited<ReturnType<typeof earthquakes>>["events"] }) {
  return <LayerGroup>{events.map(event => <Marker key={event.id} position={[event.lat, event.lon]} icon={quakeIcon} title={event.place ?? "Recorded earthquake"}
    alt={event.place ?? "Recorded earthquake"}><Popup><strong>{event.place ?? "Recorded earthquake"}</strong><br/>
      M {format(event.magnitude, 1)} · {event.time.slice(0, 10)} · {format(event.distance / 1000, 1)} km</Popup></Marker>)}</LayerGroup>;
}
