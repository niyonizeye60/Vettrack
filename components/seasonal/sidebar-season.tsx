"use client"

import { PartyPopper, TreePine } from "lucide-react"
import type { SeasonToday } from "@/lib/seasons"
import { useLanguage } from "@/contexts/LanguageContext"
import { SantaHat } from "./christmas-scene"

/**
 * Seasonal touches for every portal sidebar - farmer, vet, superadmin and the shared
 * staff one (admin, finance, marketplace, pharmacy, feed supplier): a Santa hat on the
 * logo and fairy lights while the Christmas greeting is on, and a countdown through
 * Christmas and New Year. Each follows its occasion's switch (lib/seasons.ts). The
 * sidebar passes in useSeasonToday(pathname), so a switch flipped while it is open
 * reaches it on the next page change.
 */

/** A Santa hat for the sidebar's logo icon; put it in a `relative` box around the icon. */
export function SidebarLogoHat() {
  return <SantaHat className="pointer-events-none absolute -left-[10px] -top-[12px] w-[21px] -rotate-[22deg] print:hidden" />
}

// The site's green, yellow and blue, with Santa's red: bright enough on a white sidebar.
const BULBS = ["bg-red-500", "bg-yellow-400", "bg-green-500", "bg-sky-500"]

/** Fairy lights hanging from the bottom edge of the logo row; make the row `relative`. */
export function SidebarLights({ count }: { count: number }) {
  const step = 400 / count
  let wire = "M0 1"
  for (let i = 0; i < count; i++) wire += ` Q ${step * i + step / 2} 11 ${step * (i + 1)} 1`
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-full z-10 h-4 print:hidden">
      <svg viewBox="0 0 400 12" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <path d={wire} fill="none" stroke="#9ca3af" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={`season-twinkle absolute top-[5px] h-2.5 w-[7px] -translate-x-1/2 rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.15)] ${BULBS[i % BULBS.length]}`}
          style={{ left: `${((i + 0.5) / count) * 100}%`, animationDelay: `${(i % 4) * 0.5}s` }}
        />
      ))}
    </div>
  )
}

interface Countdown {
  kind: "christmas" | "newYear"
  /** Days left; 0 on the day itself. */
  days: number
  /** The year a New Year countdown leads to. */
  year: number
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/**
 * What the countdown says on `info.today` (a Kigali date): days to Christmas, Merry
 * Christmas on the 25th and 26th, then days to the new year and Happy New Year from the
 * 1st. Null outside the Christmas and New Year greetings, or while they're switched off.
 */
export function seasonCountdown(info: SeasonToday | null): Countdown | null {
  const season = info?.season
  if (!info || !season) return null
  const today = info.today
  const year = Number(today.slice(0, 4))
  if (season.id === "christmas") {
    const christmas = `${year}-12-25`
    if (today < christmas) return { kind: "christmas", days: daysBetween(today, christmas), year }
    // Christmas Day and Boxing Day are both public holidays.
    if (today <= `${year}-12-26`) return { kind: "christmas", days: 0, year }
    return { kind: "newYear", days: daysBetween(today, `${year + 1}-01-01`), year: year + 1 }
  }
  if (season.id === "newYear") {
    const newYear = season.number ?? year
    const first = `${newYear}-01-01`
    return { kind: "newYear", days: today < first ? daysBetween(today, first) : 0, year: newYear }
  }
  return null
}

const TONES = {
  christmas: { box: "bg-green-50 text-green-800 ring-green-100", icon: "text-green-600", Icon: TreePine },
  newYear: { box: "bg-blue-50 text-blue-800 ring-blue-100", icon: "text-blue-600", Icon: PartyPopper },
}

/** The countdown for the sidebar's footer; `compact` for the sidebar shrunk to icons. */
export function SeasonCountdown({ info, compact }: { info: SeasonToday | null; compact: boolean }) {
  const { t } = useLanguage()
  const countdown = seasonCountdown(info)
  if (!countdown) return null

  const { kind, days, year } = countdown
  const fill = (text: string) => text.replace(/\{year\}/g, String(year))
  const caption =
    kind === "christmas"
      ? t(days === 1 ? "season.countdown.dayToChristmas" : "season.countdown.daysToChristmas")
      : fill(t(days === 1 ? "season.countdown.dayToNewYear" : "season.countdown.daysToNewYear"))
  const greeting = kind === "christmas" ? t("season.countdown.christmas") : fill(t("season.countdown.newYear"))
  const label = days > 0 ? `${days} ${caption}` : greeting
  const tone = TONES[kind]
  const Icon = tone.Icon

  if (compact) {
    return (
      <div className="flex justify-center print:hidden" title={label}>
        <span className={`relative flex h-9 w-9 items-center justify-center rounded-full ring-1 ${tone.box}`}>
          <Icon aria-hidden className={`h-4 w-4 ${tone.icon} ${days === 0 ? "season-twinkle" : ""}`} />
          {days > 0 && (
            <span
              aria-hidden
              className="absolute -right-1.5 -top-1.5 min-w-[18px] rounded-full bg-yellow-400 px-1 text-center text-[10px] font-bold leading-[18px] text-gray-900"
            >
              {days}
            </span>
          )}
          <span className="sr-only">{label}</span>
        </span>
      </div>
    )
  }

  return (
    <div className={`mb-3 flex items-center gap-2.5 rounded-lg px-3 py-2 ring-1 print:hidden ${tone.box}`}>
      <Icon aria-hidden className={`h-5 w-5 shrink-0 ${tone.icon} ${days === 0 ? "season-twinkle" : ""}`} />
      {days > 0 ? (
        <p className="flex min-w-0 items-baseline gap-1.5">
          <span className="text-xl font-bold leading-none tabular-nums">{days}</span>
          <span className="text-xs font-medium leading-tight">{caption}</span>
        </p>
      ) : (
        <p className="text-sm font-semibold leading-tight">{greeting}</p>
      )}
    </div>
  )
}
