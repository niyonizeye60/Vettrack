"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { AlertTriangle, Clock } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { formatDay } from "@/lib/subscription-rules"
import { useFarmSubscription } from "./farm-subscription-context"

/** Days before the end at which the farmer starts seeing the reminder bar. */
const WARN_DAYS = 7

/**
 * The bar across the top of the farmer portal: amber in the last week of a trial or
 * paid period, red once it has ended and the farm is read-only. Not shown on the
 * Subscription page itself, which says the same thing in full.
 */
export default function SubscriptionBanner() {
  const { t } = useLanguage()
  const pathname = usePathname()
  const state = useFarmSubscription()

  if (!state || state.status === "off" || !state.endsAt || state.daysLeft == null) return null
  if (pathname?.startsWith("/farmer/subscription")) return null

  // Ended without ever paying past the trial: it was the trial that ran out.
  const onTrial =
    state.status === "trial" ||
    (state.status === "expired" && (!state.paidUntil || (!!state.trialEndsAt && state.paidUntil <= state.trialEndsAt)))
  const date = formatDay(new Date(state.endsAt))

  if (state.readOnly) {
    return (
      <div className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800 print:hidden" role="alert">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="flex-1 min-w-0">
            {(onTrial ? t("subscription.bannerTrialEnded") : t("subscription.bannerEnded")).replace("{date}", date)}
          </span>
          <Link href="/farmer/subscription" className="font-semibold underline underline-offset-2 hover:text-red-900">
            {onTrial ? t("subscription.choosePlan") : t("subscription.renew")}
          </Link>
        </div>
      </div>
    )
  }

  if (state.daysLeft > WARN_DAYS) return null

  const days = Math.max(1, state.daysLeft)
  const message =
    days === 1
      ? onTrial ? t("subscription.bannerTrialEndsOneDay") : t("subscription.bannerEndsOneDay")
      : (onTrial ? t("subscription.bannerTrialEnds") : t("subscription.bannerEnds")).replace("{days}", String(days))

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 print:hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Clock className="h-4 w-4 shrink-0" />
        <span className="flex-1 min-w-0">{message.replace("{date}", date)}</span>
        <Link href="/farmer/subscription" className="font-semibold underline underline-offset-2 hover:text-amber-950">
          {onTrial ? t("subscription.choosePlan") : t("subscription.renew")}
        </Link>
      </div>
    </div>
  )
}
