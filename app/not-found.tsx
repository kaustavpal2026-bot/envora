import Link from "next/link";
import { Brand } from "@/components/ui";
export default function NotFound() { return <main className="initial"><Brand/><h1>Page not found</h1><p>Choose a location to start a new report.</p><Link className="button primary" href="/">Return home</Link></main>; }
