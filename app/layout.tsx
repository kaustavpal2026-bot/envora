import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Envora — Beyond the address.", template: "%s | Envora" },
  description: "Explore environmental quality, nearby amenities, and historical and modeled hazard indicators for a location.",
  applicationName: "Envora",
  icons: { icon: "/envora.svg" },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}><body>{children}</body></html>;
}
