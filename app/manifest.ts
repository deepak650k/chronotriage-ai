// app/manifest.ts – Next.js PWA Web App Manifest

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ChronoTriage AI — Student Deadline Planner",
    short_name: "ChronoTriage",
    description:
      "Calm deadline & priority calendar for students: Must Do, Schedule Later, or Safe to Skip with clear reasons.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#FAF9F6",
    theme_color: "#4F46E5",
    categories: ["education", "productivity"],
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Dashboard",
        short_name: "Today",
        url: "/app",
        icons: [{ src: "/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Calendar",
        short_name: "Calendar",
        url: "/app/calendar",
        icons: [{ src: "/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Tasks",
        short_name: "Tasks",
        url: "/app/tasks",
        icons: [{ src: "/icon-192.png", sizes: "192x192" }],
      },
    ],
  };
}
