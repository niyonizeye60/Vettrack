"use client"

import { useMemo, useState } from "react"
import { AlertTriangle, Check, CreditCard, Loader2, PawPrint } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { localizeError } from "@/lib/error-messages"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ALLOWED_MONTHS, DAY_MS, formatDay, periodFor, planFitsHerd } from "@/lib/subscription-rules"
import type { FarmerSubscriptionOverview } from "@/lib/subscriptions"

const money = (amount: number) => `RWF ${Math.round(amount).toLocaleString()}`

const STATUS_BADGE: Record<string, string> = {
  trial: "bg-blue-100 text-blue-800",
  active: "bg-green-100 text-green-800",
  expired: "bg-red-100 text-red-800",
  off: "bg-gray-100 text-gray-600",
}

const PAYMENT_BADGE: Record<string, string> = {
  completed: "bg-green-100 text-green-800",
  failed: "bg-gray-100 text-gray-600",
  reversed: "bg-red-100 text-red-800",
  pending: "bg-amber-100 text-amber-800",
}

export default function SubscriptionPageClient({ overview }: { overview: FarmerSubscriptionOverview }) {
  const { t, language } = useLanguage()
  const { state, plans, herdSize, payments } = overview

  // Start on the farmer's current plan if it is still offered and still fits the herd.
  const initialPlan = plans.find((p) => p._id === state.planId && planFitsHerd(p.maxAnimals, herdSize))?._id ?? null
  const [planId, setPlanId] = useState<string | null>(initialPlan)
  const [months, setMonths] = useState<number>(1)
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const plan = plans.find((p) => p._id === planId) ?? null

  // What this payment would buy - the same calculation the server makes when it lands.
  const preview = useMemo(() => {
    if (!plan) return null
    const now = new Date()
    const period = periodFor({
      now,
      trialEndsAt: state.trialEndsAt ? new Date(state.trialEndsAt) : null,
      paidUntil: state.paidUntil ? new Date(state.paidUntil) : null,
      currentPlanId: state.planId,
      currentMonthlyPrice: overview.currentMonthlyPrice,
      newPlanId: plan._id,
      newMonthlyPrice: plan.monthlyPrice,
      months,
    })
    // Paid time left before the change, to explain a plan change converting it.
    const base = state.trialEndsAt && new Date(state.trialEndsAt) > now ? new Date(state.trialEndsAt) : now
    const remainingMs = state.paidUntil ? Math.max(0, new Date(state.paidUntil).getTime() - base.getTime()) : 0
    const changing = !!state.planId && state.planId !== plan._id && remainingMs > 0
    return {
      period,
      total: plan.monthlyPrice * months,
      changing,
      remainingDays: Math.round(remainingMs / DAY_MS),
      carriedDays: Math.round(period.carriedMs / DAY_MS),
    }
  }, [plan, months, state.trialEndsAt, state.paidUntil, state.planId, overview.currentMonthlyPrice])

  const pay = async () => {
    if (!plan) return
    setPaying(true)
    setError(null)
    try {
      const res = await fetch("/api/subscriptions/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: plan._id, months }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.redirectUrl) {
        setError(localizeError(data.error, language) || t("subscription.payFailed"))
        setPaying(false)
        return
      }
      // Pesapal's own page, where the farmer picks mobile money or card.
      window.location.href = data.redirectUrl
    } catch {
      setError(t("subscription.payFailed"))
      setPaying(false)
    }
  }

  if (!overview.enabled) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold text-gray-900">{t("subscription.title")}</h1>
        <Card>
          <CardContent className="p-8 text-center text-sm text-gray-500">{t("subscription.notSwitchedOn")}</CardContent>
        </Card>
      </div>
    )
  }

  const endsAt = state.endsAt ? formatDay(new Date(state.endsAt)) : ""
  const onTrial =
    state.status === "trial" ||
    (state.status === "expired" && (!state.paidUntil || (!!state.trialEndsAt && state.paidUntil <= state.trialEndsAt)))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">{t("subscription.title")}</h1>
        <p className="text-sm text-gray-500 mt-1">{t("subscription.desc")}</p>
      </div>

      {/* Where the farm stands now */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className={STATUS_BADGE[state.status]}>
                {t(`subscription.status.${state.status}`)}
              </Badge>
              {state.status === "active" && state.planName && (
                <span className="text-sm font-medium text-gray-900">
                  {t("subscription.planName").replace("{plan}", state.planName)}
                </span>
              )}
            </div>
            {state.endsAt && (
              <p className="text-sm text-gray-700">
                {state.readOnly
                  ? t("subscription.endedOn").replace("{date}", endsAt)
                  : (onTrial ? t("subscription.trialEndsOn") : t("subscription.paidUntil")).replace("{date}", endsAt)}
                {!state.readOnly && state.daysLeft != null && (
                  <span className="text-gray-500">
                    {" "}
                    · {state.daysLeft === 1 ? t("subscription.oneDayLeft") : t("subscription.daysLeft").replace("{days}", String(state.daysLeft))}
                  </span>
                )}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 text-sm text-gray-700">
            <PawPrint className="h-4 w-4 text-gray-400" />
            {state.maxAnimals != null
              ? t("subscription.herdOfLimit").replace("{count}", String(herdSize)).replace("{max}", String(state.maxAnimals))
              : t("subscription.herd").replace("{count}", String(herdSize))}
          </div>

          {state.readOnly && (
            <div className="flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <p>{onTrial ? t("subscription.readOnlyTrialExplain") : t("subscription.readOnlyExplain")}</p>
            </div>
          )}
          {state.status === "trial" && (
            <p className="text-sm text-gray-500">{t("subscription.trialExplain")}</p>
          )}
        </CardContent>
      </Card>

      {/* Choose a plan */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{onTrial || state.readOnly ? t("subscription.choosePlan") : t("subscription.renewOrChange")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {plans.length === 0 ? (
            <p className="text-sm text-gray-500">{t("subscription.noPlans")}</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {plans.map((p) => {
                const fits = planFitsHerd(p.maxAnimals, herdSize)
                const selected = p._id === planId
                return (
                  <button
                    key={p._id}
                    type="button"
                    disabled={!fits}
                    onClick={() => setPlanId(p._id)}
                    aria-pressed={selected}
                    className={`relative rounded-xl border p-4 text-left transition ${
                      selected ? "border-primary ring-2 ring-primary/30 bg-primary/5" : "border-gray-200 bg-white hover:border-gray-300"
                    } ${fits ? "" : "cursor-not-allowed opacity-60"}`}
                  >
                    {selected && <Check className="absolute right-3 top-3 h-4 w-4 text-primary" />}
                    <div className="flex flex-wrap items-center gap-2 pr-6">
                      <span className="font-semibold text-gray-900">{p.name}</span>
                      {p._id === state.planId && state.status === "active" && (
                        <Badge variant="secondary" className="bg-green-100 text-green-800">{t("subscription.currentPlan")}</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-lg font-semibold text-gray-900">
                      {money(p.monthlyPrice)} <span className="text-sm font-normal text-gray-500">{t("subscription.perMonth")}</span>
                    </p>
                    <p className="mt-1 text-sm text-gray-700">
                      {p.maxAnimals == null
                        ? t("subscription.unlimitedAnimals")
                        : t("subscription.upToAnimals").replace("{max}", String(p.maxAnimals))}
                    </p>
                    {p.description && <p className="mt-1 text-xs text-gray-500">{p.description}</p>}
                    {!fits && (
                      <p className="mt-2 text-xs text-red-700">
                        {t("subscription.herdTooBig").replace("{count}", String(herdSize))}
                      </p>
                    )}
                  </button>
                )
              })}
            </div>
          )}

          {plan && preview && (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-medium text-gray-900 mb-2">{t("subscription.howManyMonths")}</p>
                <div className="flex flex-wrap gap-2">
                  {ALLOWED_MONTHS.map((m) => (
                    <Button key={m} type="button" size="sm" variant={m === months ? "default" : "outline"} onClick={() => setMonths(m)}>
                      {m === 1 ? t("subscription.oneMonth") : t("subscription.months").replace("{months}", String(m))}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg bg-gray-50 p-4 space-y-1.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-700">
                    {plan.name} · {months === 1 ? t("subscription.oneMonth") : t("subscription.months").replace("{months}", String(months))}
                  </span>
                  <span className="text-lg font-semibold text-gray-900">{money(preview.total)}</span>
                </div>
                <p className="text-gray-600">
                  {t("subscription.coversUntil")
                    .replace("{start}", formatDay(preview.period.start))
                    .replace("{end}", formatDay(preview.period.end))}
                </p>
                {preview.changing && (
                  <p className="text-gray-600">
                    {t("subscription.changeover")
                      .replace("{days}", String(preview.remainingDays))
                      .replace("{oldPlan}", state.planName || "")
                      .replace("{newDays}", String(preview.carriedDays))
                      .replace("{newPlan}", plan.name)}
                  </p>
                )}
              </div>

              {error && <p className="text-sm text-red-700">{error}</p>}

              <Button onClick={pay} disabled={paying} className="w-full sm:w-auto">
                {paying ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CreditCard className="h-4 w-4 mr-2" />}
                {t("subscription.payAmount").replace("{amount}", money(preview.total))}
              </Button>
              <p className="text-xs text-gray-500">{t("subscription.payHint")}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("subscription.history")}</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-gray-500">{t("subscription.noHistory")}</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {payments.map((p) => (
                <div key={p._id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div className="min-w-0">
                    {p.kind === "adjustment" ? (
                      <p className="text-gray-900">
                        {(p.days ?? 0) > 0
                          ? t("subscription.daysAdded").replace("{days}", String(p.days))
                          : t("subscription.daysRemoved").replace("{days}", String(Math.abs(p.days ?? 0)))}
                      </p>
                    ) : (
                      <p className="text-gray-900">
                        {p.planName} · {p.months === 1 ? t("subscription.oneMonth") : t("subscription.months").replace("{months}", String(p.months))}
                        {p.paymentMethod ? <span className="text-gray-500"> · {p.paymentMethod}</span> : null}
                      </p>
                    )}
                    <p className="text-xs text-gray-500">
                      {formatDay(new Date(p.paidAt || p.createdAt))}
                      {p.periodEnd && p.status === "completed" ? ` · ${t("subscription.until").replace("{date}", formatDay(new Date(p.periodEnd)))}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {p.kind === "payment" && <span className="font-medium text-gray-900">{money(p.amount)}</span>}
                    <Badge variant="secondary" className={PAYMENT_BADGE[p.status]}>
                      {t(`subscription.paymentStatus.${p.kind === "adjustment" ? "adjustment" : p.status}`)}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
