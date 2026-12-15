import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Dashboard } from "@/components/dashboard";
import { Compare, Saved, Settings } from "@/components/library";
import { Methodology } from "@/components/methodology";
import { Workspace } from "@/components/shell";

const sections = {
  explore: "Explore",
  "air-quality": "Air Quality",
  walkability: "Walkability",
  risk: "Risk Analysis",
  compare: "Compare Locations",
  saved: "Saved Locations",
  settings: "Settings",
  methodology: "About & Methodology",
};
type Section = keyof typeof sections;
function isSection(value: string): value is Section { return Object.hasOwn(sections, value); }
export function generateStaticParams() { return Object.keys(sections).map(section => ({ section })); }
export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return { title: isSection(section) ? sections[section] : "Page not found" };
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!isSection(section)) notFound();
  if (section === "explore" || section === "air-quality" || section === "walkability" || section === "risk")
    return <Suspense fallback={<main className="initial">Loading workspace…</main>}><Dashboard view={section}/></Suspense>;
  return <Workspace>{section === "compare" ? <Compare/> : section === "saved" ? <Saved/> : section === "settings" ? <Settings/> : <Methodology/>}</Workspace>;
}
