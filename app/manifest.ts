import type { MetadataRoute } from "next"
import { getSeasonToday } from "@/lib/seasonal-settings"

// Built per request: the icons follow the Christmas switch (below), which lives in the
// database, and building it at deploy time would need the database during the build.
export const dynamic = "force-dynamic"

// Lets phones and computers install Vettrack as an app: its own icon on the home
// screen, opening without the browser's address bar. public/sw.js is the other half -
// it shows a "You're offline" page when there's no connection.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  // While the Christmas greeting is on (lib/seasons.ts), the cow in the icon wears
  // Santa's hat. Installed apps only pick that up when the phone or computer checks this
  // file again, which can take a day or more, and drop it the same way after Christmas;
  // iPhones never do (they keep app/apple-icon.png from when the app was added). If the
  // switches can't be read, getSeasonToday says no season, so the usual icons show.
  const { season } = await getSeasonToday()
  const icons = season?.id === "christmas" ? "/icons/christmas" : "/icons"

  return {
    // Fixed, so a later start_url change doesn't make phones see a different app.
    id: "/",
    name: "NTDM Vettrack",
    short_name: "VetTrack",
    description: "Track, consult and care for your animals.",
    // /login sends a signed-in user straight to their portal, so the app opens on
    // their dashboard rather than the public home page.
    start_url: "/login",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#16a34a", // the site's --primary
    icons: [
      { src: `${icons}/icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${icons}/icon-512.png`, sizes: "512x512", type: "image/png" },
      { src: `${icons}/icon-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
