import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Front Run",
    short_name: "Front Run",
    description: "Trade any token from one USDC balance on Base, with thesis posts from people who actually hold.",
    start_url: "/discovery",
    display: "standalone",
    orientation: "portrait",
    background_color: "#070908",
    theme_color: "#070908",
    categories: ["finance"],
    icons: [
      { src: "/brand/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
      { src: "/brand/icon-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
