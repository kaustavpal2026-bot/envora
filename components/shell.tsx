"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Activity, ArrowLeftRight, Bookmark, Compass, Footprints, Info, LayoutGrid, Menu, Settings, Wind, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { remember, useHistory } from "@/lib/client";
import { locationUrl, type Location } from "@/lib/location";
import { LocationSearch } from "./search";
import { Brand, Button } from "./ui";

const links = [
  ["Overview", "/dashboard", LayoutGrid], ["Explore", "/explore", Compass],
  ["Air Quality", "/air-quality", Wind], ["Walkability", "/walkability", Footprints],
  ["Risk Analysis", "/risk", Activity], ["Compare Locations", "/compare", ArrowLeftRight],
  ["Saved Locations", "/saved", Bookmark], ["Settings", "/settings", Settings], ["About & Methodology", "/methodology", Info],
] as const;

export function Workspace({ children, location }: { children: ReactNode; location?: Location | null }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [, setHistory] = useHistory();
  const heading = links.find(([, url]) => url === path)?.[0] ?? "Overview";
  return <div className="workspace">
    <a href="#main" className="skip-link">Skip to content</a>
    {open && <button type="button" className="sidebar-overlay" aria-label="Close navigation" onClick={() => setOpen(false)}/>}
    <aside className={`sidebar ${open ? "is-open" : ""}`} onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}>
      <div className="sidebar-brand"><Brand/><Button className="mobile-toggle icon-button" aria-label="Close navigation" onClick={() => setOpen(false)}><X size={20}/></Button></div>
      <nav aria-label="Workspace">
        {links.map(([name, href, Icon], index) => <div key={href}>
          {[0, 5, 7].includes(index) && <p className="nav-label">{index === 0 ? "Workspace" : index === 5 ? "Library" : "Preferences"}</p>}
          <Link className={path === href ? "nav-link active" : "nav-link"} aria-current={path === href ? "page" : undefined}
            href={location && index < 5 ? locationUrl(location, href) : href} onClick={() => setOpen(false)}><Icon size={17}/>{name}</Link>
        </div>)}
      </nav>
      <div className="sidebar-foot"><span className="status-dot"/> Environmental intelligence <small>Powered by open geospatial data</small></div>
    </aside>
    <div className="workspace-body">
      <header className="topbar">
        <div className="breadcrumb"><Button className="mobile-toggle icon-button" aria-label="Open navigation" aria-expanded={open} onClick={() => setOpen(!open)}><Menu size={21}/></Button>
          <Compass size={17}/><span>Workspace</span><span className="slash">/</span><strong>{heading}</strong></div>
        <LocationSearch compact label="Search any location" onSelect={item => {
          setHistory(remember(item));
          router.push(locationUrl(item, ["/explore", "/air-quality", "/walkability", "/risk"].includes(path) ? path : "/dashboard"));
        }}/>
      </header>
      <main id="main" className="workspace-main">{children}</main>
    </div>
  </div>;
}

