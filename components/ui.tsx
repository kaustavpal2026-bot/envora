import { Orbit, Wind, Footprints, Activity, Waves } from "lucide-react";
import Link from "next/link";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ComponentProps } from "react";

export const pillarIcons = { air: Wind, walk: Footprints, quake: Activity, flood: Waves };
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export function Brand() {
  return <Link href="/" className="brand" aria-label="Envora home">
    <span className="brand-mark"><Orbit size={24}/></span>
    <span><strong>envora<span>.</span></strong><small>Beyond the address.</small></span>
  </Link>;
}
export function Button({ className, type = "button", ...props }: ComponentProps<"button">) {
  return <button type={type} className={cn("button", className)} {...props}/>;
}
export function format(value: number | null | undefined, digits = 0) {
  return value == null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en", { maximumFractionDigits: digits }).format(value);
}
export function utc(value: string) {
  return `${value.slice(0, 10)} ${value.slice(11, 16)} UTC`.replace("  ", " ");
}
