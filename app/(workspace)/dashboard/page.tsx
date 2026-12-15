import { Suspense } from "react";
import { Dashboard } from "@/components/dashboard";
export const metadata = { title: "Location overview" };
export default function Page() { return <Suspense fallback={<main className="initial">Loading workspace…</main>}><Dashboard view="dashboard"/></Suspense>; }
