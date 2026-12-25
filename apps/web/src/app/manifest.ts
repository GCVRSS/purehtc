import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pure Training Club",
    short_name: "Pure",
    description: "Agende aulas, veja o treino do dia e acompanhe sua evolução.",
    lang: "pt-BR",
    id: "/app",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#0b0b09",
    theme_color: "#0b0b09",
    icons: [
      { src: "/icones/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icones/512.png", sizes: "512x512", type: "image/png" },
      { src: "/icones/mascara.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
