import type { MetadataRoute } from "next";

/** Web app manifest: makes NEXORA installable on phones and desktops. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "NEXORA — Retail Intelligence & Management System",
    short_name: "NEXORA",
    description: "See Performance. Build Excellence.",
    lang: "id",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0b1a3f",
    theme_color: "#0b1a3f",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Input penjualan", short_name: "Penjualan", url: "/sales/new", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Executive Dashboard", short_name: "Dashboard", url: "/", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Reports & Business Insights", short_name: "Laporan", url: "/reports", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
