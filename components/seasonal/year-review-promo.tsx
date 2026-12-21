"use client"

import Link from "next/link"
import { ArrowRight, Sparkles, X } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { useDismissed, useSeasonToday } from "./use-season"

/**
 * The farmer dashboard's invitation to /farmer/year-review, from mid-December through
 * January while a superadmin has it switched on (lib/seasons.ts). Closing it hides it
 * on this device until the next sign-in here; the page itself stays open to the farmer
 * all year.
 */
export default function YearReviewPromo() {
  const { t } = useLanguage()
  const today = useSeasonToday()
  const year = today?.yearReview ?? null
  const [hidden, dismiss] = useDismissed(year ? `yearReview:${year}` : null)
  if (!year || hidden) return null

  return (
    <section className="season-rise relative overflow-hidden rounded-xl bg-gradient-to-br from-emerald-900 via-green-800 to-teal-700 text-white shadow-sm print:hidden">
      <Sparkles aria-hidden className="season-twinkle pointer-events-none absolute right-24 top-4 hidden h-4 w-4 text-amber-200/80 sm:block" />
      <Sparkles aria-hidden className="pointer-events-none absolute -bottom-6 -right-4 h-28 w-28 text-white/10" />
      <div className="relative flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl bg-white/15 text-lg font-bold tabular-nums">
            {String(year).slice(2)}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold leading-snug sm:text-lg">
              {t("yearReview.promoTitle").replace("{year}", String(year))}
            </h2>
            <p className="mt-0.5 text-sm text-emerald-50/90">{t("yearReview.promoBody")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/farmer/year-review?year=${year}`}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-emerald-900 shadow-sm transition-colors hover:bg-emerald-50 sm:flex-none"
          >
            {t("yearReview.promoCta")}
            <ArrowRight className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={dismiss}
            aria-label={t("season.hide")}
            className="shrink-0 rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  )
}
