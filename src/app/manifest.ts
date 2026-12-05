import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SuaraUbat — Medicine Label Reader & Reminder",
    short_name: "SuaraUbat",
    description:
      "Read, hear, and schedule Malaysian clinic medicine bag instructions in Bahasa Melayu, Mandarin, Cantonese, and Tamil.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f5f0",
    theme_color: "#1f3fb8",
    orientation: "portrait",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
