"use client"

import { Flame, Lightbulb, PartyPopper, Star, Sun, TreePine, Wheat, X, type LucideIcon } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import type { ActiveSeason, SeasonId } from "@/lib/seasons"
import { SantaHat } from "./christmas-scene"
import { PartyHat } from "./new-year-scene"
import { useDismissed, useSeasonToday } from "./use-season"

/** Who is reading: picks the practical tip under the greeting, where a season has one. */
export type SeasonAudience = "farmer" | "vet" | "seller"

type Decoration = "lights" | "confetti" | "harvest" | "flag" | null

interface Theme {
  icon: LucideIcon
  frame: string
  iconWrap: string
  body: string
  tip: string
  close: string
  /** The icon's colour on the home page's dark hero. */
  heroAccent: string
  decoration: Decoration
}

const ON_COLOUR = {
  tip: "bg-white/10 text-white",
  close: "text-white/80 hover:bg-white/15 hover:text-white",
}
const ON_WHITE = {
  tip: "bg-gray-50 text-gray-700",
  close: "text-gray-400 hover:bg-gray-100 hover:text-gray-600",
}

// Rwanda's flag: sky blue, yellow, green.
const NATIONAL: Theme = {
  icon: Sun,
  frame: "bg-white text-gray-900 border border-gray-200 pt-1.5",
  iconWrap: "bg-[#00A1DE] text-[#FAD201]",
  body: "text-gray-600",
  heroAccent: "text-[#FAD201]",
  decoration: "flag",
  ...ON_WHITE,
}

const THEMES: Record<SeasonId, Theme> = {
  christmas: {
    icon: TreePine,
    frame: "bg-gradient-to-r from-green-800 via-green-700 to-emerald-600 text-white pt-3",
    iconWrap: "bg-white/15 text-yellow-200",
    body: "text-green-50/90",
    heroAccent: "text-yellow-200",
    decoration: "lights",
    ...ON_COLOUR,
  },
  newYear: {
    icon: PartyPopper,
    frame: "bg-gradient-to-r from-indigo-950 via-indigo-900 to-violet-800 text-white",
    iconWrap: "bg-white/10 text-amber-300",
    body: "text-indigo-100",
    heroAccent: "text-amber-300",
    decoration: "confetti",
    ...ON_COLOUR,
  },
  umuganura: {
    icon: Wheat,
    frame: "bg-gradient-to-r from-amber-700 via-amber-600 to-green-700 text-white",
    iconWrap: "bg-white/15 text-amber-100",
    body: "text-amber-50",
    heroAccent: "text-amber-300",
    decoration: "harvest",
    ...ON_COLOUR,
  },
  heroes: NATIONAL,
  liberation: NATIONAL,
  // Kwibuka: plain on purpose. No colour, no movement, nothing to celebrate.
  kwibuka: {
    icon: Flame,
    frame: "bg-white text-gray-900 border border-gray-200 border-l-4 border-l-violet-800",
    iconWrap: "bg-violet-50 text-violet-800",
    body: "text-gray-600",
    heroAccent: "text-violet-300",
    decoration: null,
    ...ON_WHITE,
  },
}

const LIGHT_COLOURS = ["bg-red-400", "bg-yellow-300", "bg-sky-300", "bg-pink-300", "bg-lime-300"]
const LIGHTS = 16

/** A string of fairy lights hanging along the top edge. */
function Lights() {
  const step = 400 / LIGHTS
  let wire = "M0 2"
  for (let i = 0; i < LIGHTS; i++) wire += ` Q ${step * i + step / 2} 12 ${step * (i + 1)} 2`
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-4">
      <svg viewBox="0 0 400 14" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <path d={wire} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      {Array.from({ length: LIGHTS }, (_, i) => (
        <span
          key={i}
          className={`season-twinkle absolute top-[5px] h-2.5 w-2 -translate-x-1/2 rounded-full shadow-[0_0_6px_rgba(255,255,255,0.6)] ${LIGHT_COLOURS[i % LIGHT_COLOURS.length]}`}
          style={{ left: `${((i + 0.5) / LIGHTS) * 100}%`, animationDelay: `${(i % 5) * 0.45}s` }}
        />
      ))}
    </div>
  )
}

const CONFETTI_COLOURS = ["bg-amber-300", "bg-pink-400", "bg-sky-300", "bg-lime-300", "bg-white"]

/** One burst when the banner appears, then gone. */
function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {Array.from({ length: 22 }, (_, i) => (
        <span
          key={i}
          className={`season-confetti absolute top-0 h-2.5 w-1.5 rounded-[1px] opacity-0 ${CONFETTI_COLOURS[i % CONFETTI_COLOURS.length]}`}
          style={{ left: `${(i * 4.4 + 2) % 98}%`, animationDelay: `${(i % 7) * 0.18}s` }}
        />
      ))}
      <Star className="absolute right-16 top-3 h-3 w-3 text-amber-200/70" />
      <Star className="absolute right-28 bottom-3 h-2 w-2 text-amber-200/50" />
    </div>
  )
}

function Decor({ kind }: { kind: Decoration }) {
  if (kind === "lights")
    return (
      <>
        <Lights />
        <Star aria-hidden className="pointer-events-none absolute -bottom-5 -right-3 h-24 w-24 text-white/10" />
      </>
    )
  if (kind === "confetti") return <Confetti />
  if (kind === "harvest")
    return <Wheat aria-hidden className="pointer-events-none absolute -bottom-4 -right-2 h-24 w-24 text-white/15" />
  if (kind === "flag")
    return (
      <div aria-hidden className="absolute inset-x-0 top-0 flex h-1.5">
        <span className="w-1/2 bg-[#00A1DE]" />
        <span className="w-1/4 bg-[#FAD201]" />
        <span className="w-1/4 bg-[#20603D]" />
      </div>
    )
  return null
}

/** The greeting's words for a season, in the reader's language. */
export function useSeasonText(season: ActiveSeason, audience?: SeasonAudience) {
  const { t } = useLanguage()
  const n = season.number != null ? String(season.number) : ""
  const fill = (text: string) => text.replace(/\{n\}/g, n)
  const base = `season.${season.id}`
  const tipKey = audience ? `${base}.tip.${audience}` : null
  // t() hands back the key itself when there's no such text: not every season has tips.
  const tip = tipKey && t(tipKey) !== tipKey ? fill(t(tipKey)) : null
  return { title: fill(t(`${base}.title`)), body: fill(t(`${base}.body`)), tip, hideLabel: t("season.hide") }
}

/** The greeting itself, for a given season. The Settings page uses it for previews. */
export function SeasonalBannerView({
  season,
  audience,
  variant = "card",
  onDismiss,
}: {
  season: ActiveSeason
  audience?: SeasonAudience
  variant?: "card" | "hero"
  onDismiss?: () => void
}) {
  const theme = THEMES[season.id]
  const { title, body, tip, hideLabel } = useSeasonText(season, audience)
  const Icon = theme.icon

  if (variant === "hero") {
    const christmas = season.id === "christmas"
    return (
      <section
        aria-label={title}
        className={`season-rise relative mb-8 mt-6 inline-flex max-w-full items-start gap-3 rounded-2xl px-4 text-left text-white ring-1 ring-white/20 backdrop-blur-sm sm:mt-0 ${
          christmas ? "bg-green-950/40 pb-3 pt-5" : "bg-white/10 py-3"
        }`}
      >
        {christmas && (
          <>
            <Lights />
            <SantaHat className="pointer-events-none absolute -left-4 -top-6 w-11 -rotate-[24deg]" />
          </>
        )}
        {theme.decoration === "confetti" && (
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
            <Confetti />
          </div>
        )}
        {season.id === "newYear" && <PartyHat className="pointer-events-none absolute -left-3 -top-8 w-8 -rotate-[22deg]" />}
        <Icon aria-hidden className={`mt-0.5 h-5 w-5 shrink-0 ${theme.heroAccent}`} />
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{title}</p>
          <p className="mt-0.5 hidden text-sm text-gray-200 sm:block">{body}</p>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={hideLabel}
            className="-mr-1 shrink-0 rounded-full p-1 text-white/70 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </section>
    )
  }

  return (
    <section
      aria-label={title}
      className={`season-rise relative overflow-hidden rounded-xl shadow-sm print:hidden ${theme.frame}`}
    >
      <Decor kind={theme.decoration} />
      <div className="relative flex items-start gap-3 p-4 sm:p-5">
        <div className={`flex-shrink-0 rounded-full p-2 ${theme.iconWrap}`}>
          <Icon aria-hidden className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold leading-snug sm:text-lg">{title}</h2>
          <p className={`mt-0.5 text-sm leading-relaxed ${theme.body}`}>{body}</p>
          {tip && (
            <p className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm leading-relaxed ${theme.tip}`}>
              <Lightbulb aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{tip}</span>
            </p>
          )}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={hideLabel}
            className={`-mr-1 -mt-1 shrink-0 rounded-full p-1.5 transition-colors ${theme.close}`}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </section>
  )
}

/**
 * Today's seasonal greeting (lib/seasons.ts), if there is one and it's switched on.
 * Closing it hides this occasion on this device until the next sign-in here; the next
 * occasion still shows.
 */
export default function SeasonalBanner({ audience, variant = "card" }: { audience?: SeasonAudience; variant?: "card" | "hero" }) {
  const today = useSeasonToday()
  const season = today?.season ?? null
  const [hidden, dismiss] = useDismissed(season ? `${season.id}:${season.start}` : null)
  if (!season || hidden) return null
  return <SeasonalBannerView season={season} audience={audience} variant={variant} onDismiss={dismiss} />
}
