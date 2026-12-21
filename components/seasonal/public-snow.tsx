"use client"

import { Snowflake } from "lucide-react"
import { usePathname } from "next/navigation"
import { useLanguage } from "@/contexts/LanguageContext"
import Snowfall from "./snowfall"
import { useChristmas, useSnowWanted } from "./use-season"

// The site's own pages, and signing in, registering and the password forms.
// Not the shop or checkout, where snow would get in the way of buying.
const SNOWY_PAGES = ["/services", "/about", "/blog", "/contact"]
// Here the snow falls behind the form (raised with `relative z-10`), not over the fields.
const FORM_PAGES = ["/login", "/register", "/forgot-password", "/reset-password"]

function isSnowyPage(pathname: string | null) {
  if (!pathname) return false
  if (FORM_PAGES.includes(pathname)) return true
  return pathname === "/" || SNOWY_PAGES.some((p) => pathname === p || pathname.startsWith(p + "/"))
}

/**
 * Snow over the public pages while the Christmas greeting is on, with a small button
 * to stop it (remembered on this device). Nothing for anyone who asks for less motion.
 */
export default function PublicSnow() {
  const pathname = usePathname()
  const christmas = useChristmas()
  const [on, setOn] = useSnowWanted()
  const { t } = useLanguage()
  if (!christmas || !isSnowyPage(pathname)) return null
  const label = on ? t("season.snow.stop") : t("season.snow.start")
  return (
    <>
      {on && <Snowfall behind={FORM_PAGES.includes(pathname ?? "")} />}
      <button
        type="button"
        onClick={() => setOn(!on)}
        aria-pressed={on}
        aria-label={label}
        title={label}
        className="fixed bottom-6 left-6 z-[45] flex h-12 w-12 items-center justify-center rounded-full bg-white text-primary shadow-lg ring-1 ring-black/5 transition-transform hover:scale-105 motion-reduce:hidden print:hidden"
      >
        <Snowflake aria-hidden className={`h-6 w-6 transition-opacity ${on ? "" : "opacity-35"}`} />
      </button>
    </>
  )
}
