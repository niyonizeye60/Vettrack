"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useLanguage } from "@/contexts/LanguageContext"
import { localizeError } from "@/lib/error-messages"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useToast } from "@/hooks/use-toast"
import { AlertTriangle, CalendarPlus, Loader2, Pencil, Plus, RefreshCw, Search } from "lucide-react"
import { formatDay, type SubscriptionStateView } from "@/lib/subscription-rules"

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
  adjustment: "bg-purple-100 text-purple-800",
}

/** Rows shown at once in the farmers list; search narrows it further. */
const MAX_ROWS = 200

interface Plan {
  _id: string
  name: string
  description: string
  maxAnimals: number | null
  monthlyPrice: number
  active: boolean
  sortOrder: number
}

interface FarmerRow {
  farmerId: string
  name: string
  phone: string
  district: string
  accountStatus: string
  herdSize: number
  state: SubscriptionStateView
}

interface Payment {
  _id: string
  kind: "payment" | "adjustment"
  farmerName: string
  phone: string | null
  planName: string | null
  months: number | null
  amount: number
  status: string
  paymentMethod: string | null
  confirmationCode: string | null
  periodEnd: string | null
  days: number | null
  reason: string | null
  byName: string | null
  createdAt: string
  paidAt: string | null
}

type FarmerFilter = "all" | "trial" | "active" | "ending" | "expired"

const isoDay = (date: Date) => date.toISOString().slice(0, 10)

export default function FinanceSubscriptionsPage() {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const [tab, setTab] = useState<"farmers" | "plans" | "payments">("farmers")

  // ── Farmers ──
  const [farmers, setFarmers] = useState<FarmerRow[] | null>(null)
  const [settings, setSettings] = useState<{ enabled: boolean; trialDays: number } | null>(null)
  const [filter, setFilter] = useState<FarmerFilter>("all")
  const [query, setQuery] = useState("")
  const [loadingFarmers, setLoadingFarmers] = useState(true)

  const loadFarmers = useCallback(async () => {
    setLoadingFarmers(true)
    try {
      const res = await fetch("/api/subscriptions/farmers")
      if (res.ok) {
        const data = await res.json()
        setFarmers(data.farmers)
        setSettings(data.settings)
      }
    } finally {
      setLoadingFarmers(false)
    }
  }, [])

  // ── Plans ──
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const loadPlans = useCallback(async () => {
    const res = await fetch("/api/subscriptions/plans")
    if (res.ok) setPlans((await res.json()).plans)
  }, [])

  // ── Payments ──
  const [payments, setPayments] = useState<Payment[] | null>(null)
  const [from, setFrom] = useState(isoDay(new Date(Date.now() - 30 * 86_400_000)))
  const [to, setTo] = useState(isoDay(new Date()))
  const [loadingPayments, setLoadingPayments] = useState(false)
  const loadPayments = useCallback(async () => {
    setLoadingPayments(true)
    try {
      const res = await fetch(`/api/subscriptions/payments?from=${from}&to=${to}`)
      if (res.ok) setPayments((await res.json()).payments)
    } finally {
      setLoadingPayments(false)
    }
  }, [from, to])

  useEffect(() => {
    loadFarmers()
    loadPlans()
  }, [loadFarmers, loadPlans])

  useEffect(() => {
    if (tab === "payments") loadPayments()
  }, [tab, loadPayments])

  const counts = useMemo(() => {
    const c = { trial: 0, active: 0, ending: 0, expired: 0 }
    for (const f of farmers ?? []) {
      if (f.state.status === "trial") c.trial++
      if (f.state.status === "active") c.active++
      if (f.state.status === "expired") c.expired++
      if (isEnding(f.state)) c.ending++
    }
    return c
  }, [farmers])

  const shownFarmers = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (farmers ?? [])
      .filter((f) => {
        if (filter === "ending") return isEnding(f.state)
        if (filter !== "all") return f.state.status === filter
        return true
      })
      .filter((f) => !q || `${f.name} ${f.phone} ${f.district}`.toLowerCase().includes(q))
      .sort((a, b) => (a.state.endsAt ?? "").localeCompare(b.state.endsAt ?? ""))
  }, [farmers, filter, query])

  // ── Adjust dialog ──
  const [adjusting, setAdjusting] = useState<FarmerRow | null>(null)
  const [adjustDays, setAdjustDays] = useState("")
  const [adjustReason, setAdjustReason] = useState("")
  const [adjustError, setAdjustError] = useState<string | null>(null)
  const [adjustSaving, setAdjustSaving] = useState(false)

  const openAdjust = (farmer: FarmerRow) => {
    setAdjusting(farmer)
    setAdjustDays("")
    setAdjustReason("")
    setAdjustError(null)
  }

  const saveAdjust = async () => {
    if (!adjusting) return
    setAdjustSaving(true)
    setAdjustError(null)
    try {
      const res = await fetch("/api/subscriptions/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ farmerId: adjusting.farmerId, days: Number(adjustDays), reason: adjustReason }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setAdjustError(localizeError(data.error, language) || t("subsFinance.saveFailed"))
        return
      }
      toast({ title: localizeError(data.message, language) || t("subsFinance.adjusted") })
      setAdjusting(null)
      await loadFarmers()
    } catch {
      setAdjustError(t("subsFinance.saveFailed"))
    } finally {
      setAdjustSaving(false)
    }
  }

  // ── Plan dialog ──
  const [editing, setEditing] = useState<Plan | "new" | null>(null)
  const [form, setForm] = useState({ name: "", monthlyPrice: "", maxAnimals: "", description: "", sortOrder: "0" })
  const [planError, setPlanError] = useState<string | null>(null)
  const [planSaving, setPlanSaving] = useState(false)

  const openPlan = (plan: Plan | "new") => {
    setEditing(plan)
    setPlanError(null)
    setForm(
      plan === "new"
        ? { name: "", monthlyPrice: "", maxAnimals: "", description: "", sortOrder: String((plans?.length ?? 0) + 1) }
        : {
            name: plan.name,
            monthlyPrice: String(plan.monthlyPrice),
            maxAnimals: plan.maxAnimals == null ? "" : String(plan.maxAnimals),
            description: plan.description,
            sortOrder: String(plan.sortOrder),
          }
    )
  }

  const savePlan = async () => {
    if (!editing) return
    setPlanSaving(true)
    setPlanError(null)
    try {
      const body = {
        name: form.name,
        monthlyPrice: Number(form.monthlyPrice),
        maxAnimals: form.maxAnimals.trim() === "" ? null : Number(form.maxAnimals),
        description: form.description,
        sortOrder: Number(form.sortOrder) || 0,
      }
      const res = await fetch(editing === "new" ? "/api/subscriptions/plans" : `/api/subscriptions/plans/${editing._id}`, {
        method: editing === "new" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setPlanError(localizeError(data.error, language) || t("subsFinance.saveFailed"))
        return
      }
      toast({ title: t("subsFinance.planSaved") })
      setEditing(null)
      await loadPlans()
    } catch {
      setPlanError(t("subsFinance.saveFailed"))
    } finally {
      setPlanSaving(false)
    }
  }

  const setPlanActive = async (plan: Plan, active: boolean) => {
    const res = await fetch(`/api/subscriptions/plans/${plan._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active }),
    })
    if (res.ok) {
      toast({ title: active ? t("subsFinance.planRestored") : t("subsFinance.planArchived") })
      await loadPlans()
    } else {
      const data = await res.json().catch(() => ({}))
      toast({ title: t("common.error"), description: localizeError(data.error, language) || t("subsFinance.saveFailed"), variant: "destructive" })
    }
  }

  // ── Trial length ──
  const [trialDays, setTrialDaysInput] = useState("")
  const [trialSaving, setTrialSaving] = useState(false)
  useEffect(() => {
    if (settings) setTrialDaysInput(String(settings.trialDays))
  }, [settings])

  const saveTrial = async () => {
    setTrialSaving(true)
    try {
      const res = await fetch("/api/subscriptions/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trialDays: Number(trialDays) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast({ title: t("common.error"), description: localizeError(data.error, language) || t("subsFinance.saveFailed"), variant: "destructive" })
        return
      }
      toast({ title: localizeError(data.message, language) || t("subsFinance.trialSaved") })
      await loadFarmers()
    } finally {
      setTrialSaving(false)
    }
  }

  const refresh = () => {
    if (tab === "farmers") loadFarmers()
    if (tab === "plans") loadPlans()
    if (tab === "payments") loadPayments()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{t("subsFinance.title")}</h1>
          <p className="text-sm text-gray-500 mt-1">{t("subsFinance.desc")}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={refresh} disabled={loadingFarmers || loadingPayments}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loadingFarmers || loadingPayments ? "animate-spin" : ""}`} />
            {t("notifications.refresh")}
          </Button>
          {tab === "plans" && (
            <Button size="sm" onClick={() => openPlan("new")}>
              <Plus className="h-4 w-4 mr-2" />
              {t("subsFinance.addPlan")}
            </Button>
          )}
        </div>
      </div>

      {settings && !settings.enabled && (
        <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <p>{t("subsFinance.switchedOff")}</p>
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="farmers">{t("subsFinance.farmers")}</TabsTrigger>
          <TabsTrigger value="plans">{t("subsFinance.plans")}</TabsTrigger>
          <TabsTrigger value="payments">{t("subsFinance.payments")}</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "farmers" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(["trial", "active", "ending", "expired"] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(filter === key ? "all" : key)}
                className={`rounded-xl border bg-white p-4 text-left transition ${filter === key ? "border-primary ring-2 ring-primary/20" : "border-gray-200 hover:border-gray-300"}`}
              >
                <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{t(`subsFinance.count.${key}`)}</p>
                <p className="mt-1 text-2xl font-semibold text-gray-900">{farmers ? counts[key] : "–"}</p>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("subsFinance.search")} className="pl-9" />
            </div>
            <Select value={filter} onValueChange={(v) => setFilter(v as FarmerFilter)}>
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("subsFinance.filter.all")}</SelectItem>
                <SelectItem value="trial">{t("subsFinance.count.trial")}</SelectItem>
                <SelectItem value="active">{t("subsFinance.count.active")}</SelectItem>
                <SelectItem value="ending">{t("subsFinance.count.ending")}</SelectItem>
                <SelectItem value="expired">{t("subsFinance.count.expired")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {loadingFarmers && !farmers ? (
            <Card>
              <CardContent className="p-4 space-y-3">
                {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
              </CardContent>
            </Card>
          ) : shownFarmers.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center text-sm text-gray-500">{t("subsFinance.noFarmers")}</CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">{t("subsFinance.farmer")}</th>
                        <th className="px-4 py-3 font-medium">{t("subsFinance.status")}</th>
                        <th className="px-4 py-3 font-medium">{t("subsFinance.plan")}</th>
                        <th className="px-4 py-3 font-medium">{t("subsFinance.ends")}</th>
                        <th className="px-4 py-3 font-medium">{t("subsFinance.herd")}</th>
                        <th className="px-4 py-3" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {shownFarmers.slice(0, MAX_ROWS).map((f) => (
                        <tr key={f.farmerId}>
                          <td className="px-4 py-3">
                            <p className="font-medium text-gray-900">{f.name || "—"}</p>
                            <p className="text-xs text-gray-500">{[f.phone, f.district].filter(Boolean).join(" · ")}</p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="secondary" className={STATUS_BADGE[f.state.status]}>
                              {t(`subscription.status.${f.state.status}`)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-gray-700">{f.state.status === "active" ? f.state.planName || t("subsFinance.grantedTime") : "—"}</td>
                          <td className="px-4 py-3 text-gray-700">
                            {f.state.endsAt ? formatDay(new Date(f.state.endsAt)) : "—"}
                            {f.state.daysLeft != null && f.state.daysLeft > 0 && (
                              <span className="text-xs text-gray-500"> · {t("subscription.daysLeft").replace("{days}", String(f.state.daysLeft))}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-gray-700">
                            {f.herdSize}
                            {f.state.maxAnimals != null && <span className="text-gray-500"> / {f.state.maxAnimals}</span>}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button variant="outline" size="sm" onClick={() => openAdjust(f)}>
                              <CalendarPlus className="h-4 w-4 mr-1.5" />
                              {t("subsFinance.adjust")}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {shownFarmers.length > MAX_ROWS && (
                  <p className="border-t border-gray-100 px-4 py-3 text-xs text-gray-500">
                    {t("subsFinance.showingOf").replace("{shown}", String(MAX_ROWS)).replace("{total}", String(shownFarmers.length))}
                  </p>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "plans" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="p-4 flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="trialDays">{t("subsFinance.trialDays")}</Label>
                <Input id="trialDays" type="number" min={0} className="w-32" value={trialDays} onChange={(e) => setTrialDaysInput(e.target.value)} />
              </div>
              <Button variant="outline" onClick={saveTrial} disabled={trialSaving || !settings || trialDays === String(settings.trialDays)}>
                {trialSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {t("common.save")}
              </Button>
              <p className="basis-full text-xs text-gray-500">{t("subsFinance.trialHint")}</p>
            </CardContent>
          </Card>

          {!plans ? (
            <Card>
              <CardContent className="p-4 space-y-3">
                {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
              </CardContent>
            </Card>
          ) : plans.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center text-sm text-gray-500">{t("subsFinance.noPlans")}</CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {plans.map((plan) => (
                <Card key={plan._id} className={plan.active ? "" : "opacity-70"}>
                  <CardContent className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-gray-900">{plan.name}</span>
                      <Badge variant="secondary" className={plan.active ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-600"}>
                        {plan.active ? t("subsFinance.offered") : t("subsFinance.archived")}
                      </Badge>
                    </div>
                    <p className="text-lg font-semibold text-gray-900">
                      {money(plan.monthlyPrice)} <span className="text-sm font-normal text-gray-500">{t("subscription.perMonth")}</span>
                    </p>
                    <p className="text-sm text-gray-700">
                      {plan.maxAnimals == null
                        ? t("subscription.unlimitedAnimals")
                        : t("subscription.upToAnimals").replace("{max}", String(plan.maxAnimals))}
                    </p>
                    {plan.description && <p className="text-xs text-gray-500">{plan.description}</p>}
                    <div className="flex gap-2 pt-1">
                      <Button variant="outline" size="sm" onClick={() => openPlan(plan)}>
                        <Pencil className="h-3.5 w-3.5 mr-1.5" />
                        {t("common.edit")}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setPlanActive(plan, !plan.active)}>
                        {plan.active ? t("subsFinance.archive") : t("subsFinance.restore")}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
          <p className="text-xs text-gray-500">{t("subsFinance.planChangesHint")}</p>
        </div>
      )}

      {tab === "payments" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="from">{t("subsFinance.from")}</Label>
              <Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-44" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="to">{t("subsFinance.to")}</Label>
              <Input id="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-44" />
            </div>
          </div>

          {loadingPayments && !payments ? (
            <Card>
              <CardContent className="p-4 space-y-3">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
              </CardContent>
            </Card>
          ) : !payments || payments.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center text-sm text-gray-500">{t("subsFinance.noPayments")}</CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0 divide-y divide-gray-100">
                {payments.map((p) => (
                  <div key={p._id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-medium text-gray-900">
                        {p.farmerName || "—"}
                        {p.phone && <span className="font-normal text-gray-500"> · {p.phone}</span>}
                      </p>
                      {p.kind === "adjustment" ? (
                        <p className="text-gray-700">
                          {(p.days ?? 0) > 0
                            ? t("subscription.daysAdded").replace("{days}", String(p.days))
                            : t("subscription.daysRemoved").replace("{days}", String(Math.abs(p.days ?? 0)))}
                          {p.reason && <span className="text-gray-500"> · {p.reason}</span>}
                        </p>
                      ) : (
                        <p className="text-gray-700">
                          {p.planName} · {p.months === 1 ? t("subscription.oneMonth") : t("subscription.months").replace("{months}", String(p.months))}
                          {p.paymentMethod && <span className="text-gray-500"> · {p.paymentMethod}</span>}
                          {p.confirmationCode && <span className="font-mono text-xs text-gray-500"> · {p.confirmationCode}</span>}
                        </p>
                      )}
                      <p className="text-xs text-gray-400">
                        {new Date(p.paidAt || p.createdAt).toLocaleString()}
                        {p.byName && ` · ${t("subsFinance.by").replace("{name}", p.byName)}`}
                        {p.periodEnd && p.status === "completed" && ` · ${t("subscription.until").replace("{date}", formatDay(new Date(p.periodEnd)))}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {p.kind === "payment" && <span className="font-semibold text-gray-900">{money(p.amount)}</span>}
                      <Badge variant="secondary" className={PAYMENT_BADGE[p.kind === "adjustment" ? "adjustment" : p.status]}>
                        {t(`subscription.paymentStatus.${p.kind === "adjustment" ? "adjustment" : p.status}`)}
                      </Badge>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Adjust a farmer's end date */}
      <Dialog open={!!adjusting} onOpenChange={(open) => !open && setAdjusting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("subsFinance.adjustTitle").replace("{name}", adjusting?.name || "")}</DialogTitle>
          </DialogHeader>
          {adjusting && (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                {adjusting.state.endsAt
                  ? t("subsFinance.currentlyUntil").replace("{date}", formatDay(new Date(adjusting.state.endsAt)))
                  : t("subsFinance.noEndDate")}
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="adjustDays">{t("subsFinance.days")}</Label>
                <Input id="adjustDays" type="number" value={adjustDays} onChange={(e) => setAdjustDays(e.target.value)} placeholder="30" />
                <p className="text-xs text-gray-500">{t("subsFinance.daysHint")}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="adjustReason">{t("subsFinance.reason")}</Label>
                <Textarea id="adjustReason" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} rows={3} placeholder={t("subsFinance.reasonPlaceholder")} />
              </div>
              {adjustError && <p className="text-sm text-red-700">{adjustError}</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdjusting(null)}>{t("common.cancel")}</Button>
            <Button onClick={saveAdjust} disabled={adjustSaving || !adjustDays || !adjustReason.trim()}>
              {adjustSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add or edit a plan */}
      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing === "new" ? t("subsFinance.addPlan") : t("subsFinance.editPlan")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="planName">{t("subsFinance.planName")}</Label>
              <Input id="planName" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t("subsFinance.planNamePlaceholder")} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="planPrice">{t("subsFinance.monthlyPrice")}</Label>
                <Input id="planPrice" type="number" min={0} value={form.monthlyPrice} onChange={(e) => setForm({ ...form, monthlyPrice: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="planLimit">{t("subsFinance.animalLimit")}</Label>
                <Input id="planLimit" type="number" min={1} value={form.maxAnimals} onChange={(e) => setForm({ ...form, maxAnimals: e.target.value })} placeholder={t("subsFinance.unlimited")} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="planDesc">{t("subsFinance.description")}</Label>
              <Textarea id="planDesc" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="planOrder">{t("subsFinance.order")}</Label>
              <Input id="planOrder" type="number" className="w-28" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
            </div>
            {editing !== "new" && <p className="text-xs text-gray-500">{t("subsFinance.planChangesHint")}</p>}
            {planError && <p className="text-sm text-red-700">{planError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>{t("common.cancel")}</Button>
            <Button onClick={savePlan} disabled={planSaving}>
              {planSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** In the last week of a trial or paid period, not yet ended. */
function isEnding(state: SubscriptionStateView): boolean {
  return (state.status === "trial" || state.status === "active") && state.daysLeft != null && state.daysLeft <= 7
}
