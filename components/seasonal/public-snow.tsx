"use client"

import { PartyPopper, Snowflake } from "lucide-react"
import { usePathname } from "next/navigation"
import { useLanguage } from "@/contexts/LanguageContext"
import ConfettiFall from "./confetti-fall"
import Snowfall from "./snowfall"
import { useDecorationWanted, useFestiveScene } from "./use-season"

// The site's own pages, and signing in, registering and the password forms.
// Not the shop or checkout, where snow or confetti would get in the way of buying.
const FESTIVE_PAGES = ["/services", "/about", "/blog", "/contact"]
// Here it falls behind the form (raised with `relative z-10`), not over the fields.
const FORM_PAGES = ["/login", "/register", "/forgot-password", "/reset-password"]

function isFestivePage(pathname: string | null) {
  if (!pathname) return false
  if (FORM_PAGES.includes(pathname)) return true
  return pathname === "/" || FESTIVE_PAGES.some((p) => pathname === p || pathname.startsWith(p + "/"))
}

/**
 * Over the public pages, snow while the Christmas greeting is on and confetti while the
 * New Year one is, with a small button to stop it (remembered on this device). At New
 * Year the same button stops the fireworks in the photo headers (new-year-scene.tsx).
 * Nothing for anyone who asks for less motion.
 */
export default function PublicSnow() {
  const pathname = usePathname()
  const scene = useFestiveScene()
  const newYear = scene === "newYear"
  const [on, setOn] = useDecorationWanted(newYear ? "newYear" : "snow")
  const { t } = useLanguage()
  if (!scene || !isFestivePage(pathname)) return null
  const behind = FORM_PAGES.includes(pathname ?? "")
  const prefix = newYear ? "season.newYearFx" : "season.snow"
  const label = t(on ? `${prefix}.stop` : `${prefix}.start`)
  const Icon = newYear ? PartyPopper : Snowflake
  return (
    <>
      {on && (newYear ? <ConfettiFall behind={behind} /> : <Snowfall behind={behind} />)}
      <button
        type="button"
        onClick={() => setOn(!on)}
        aria-pressed={on}
        aria-label={label}
        title={label}
        className="fixed bottom-6 left-6 z-[45] flex h-12 w-12 items-center justify-center rounded-full bg-white text-primary shadow-lg ring-1 ring-black/5 transition-transform hover:scale-105 motion-reduce:hidden print:hidden"
      >
        <Icon aria-hidden className={`h-6 w-6 transition-opacity ${on ? "" : "opacity-35"}`} />
      </button>
    </>
  )
}
