"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { useSeasonToday } from "./use-season"

const CHRISTMAS_ICON = "/icons/christmas/tab-icon.png"

/**
 * Puts Santa's hat on the cow in the browser tab's icon while the Christmas greeting is
 * on (lib/seasons.ts), and takes it off when the switch goes off. Next.js writes the
 * usual icon links from app/icon.png and app/favicon.ico; this points them at the hatted
 * icon and back. It checks again on every page change, which also covers links Next.js
 * has written afresh. The iPhone home-screen icon (apple-touch-icon) is left alone: an
 * iPhone keeps the icon it had when the app was added, so a hat would never come off.
 * The installed app's icon follows app/manifest.ts.
 */
export default function ChristmasTabIcon() {
  const pathname = usePathname()
  const christmas = useSeasonToday(pathname)?.season?.id === "christmas"

  useEffect(() => {
    document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]').forEach((link) => {
      const wearing = link.dataset.usualHref !== undefined
      if (christmas && !wearing) {
        link.dataset.usualHref = link.getAttribute("href") ?? ""
        link.dataset.usualType = link.getAttribute("type") ?? ""
        link.setAttribute("href", CHRISTMAS_ICON)
        link.setAttribute("type", "image/png")
      } else if (!christmas && wearing) {
        link.setAttribute("href", link.dataset.usualHref ?? "")
        if (link.dataset.usualType) link.setAttribute("type", link.dataset.usualType)
        else link.removeAttribute("type")
        delete link.dataset.usualHref
        delete link.dataset.usualType
      }
    })
  }, [christmas, pathname])

  return null
}
