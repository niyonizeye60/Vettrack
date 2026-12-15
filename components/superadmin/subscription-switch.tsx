"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { CreditCard } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Skeleton } from "@/components/ui/skeleton"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useLanguage } from "@/contexts/LanguageContext"
import { useToast } from "@/hooks/use-toast"
import { localizeError } from "@/lib/error-messages"
import { getSubscriptionSwitch, setSubscriptionsSwitch } from "@/lib/actions/superadmin"
import type { SubscriptionSwitchStatus } from "@/lib/subscriptions"

/**
 * Farmer subscriptions on or off for everyone. Applies at once through its own audited
 * action, not the Settings page's Save button - same as the farm location restriction.
 * Plans, prices and the trial length are managed by finance (/finance/subscriptions).
 */
export default function SubscriptionSwitch() {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const [status, setStatus] = useState<SubscriptionSwitchStatus | null | undefined>(undefined)
  const [pending, setPending] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    getSubscriptionSwitch().then(setStatus).catch(() => setStatus(null))
  }, [])

  const confirm = async () => {
    const next = pending
    setConfirmOpen(false)
    setSaving(true)
    try {
      const result = await setSubscriptionsSwitch(next)
      if (result.success && result.status) {
        setStatus(result.status)
        toast({ title: localizeError(result.message, language) || "" })
      } else {
        toast({ title: t("common.error"), description: localizeError(result.message, language), variant: "destructive" })
      }
    } catch {
      toast({ title: t("common.error"), description: t("saSubs.failed"), variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card id="subscriptions">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center space-x-2">
            <CreditCard className="h-5 w-5" />
            <span>{t("saSubs.title")}</span>
          </span>
          {status && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                status.enabled ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-600"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${status.enabled ? "bg-green-500" : "bg-gray-400"}`} />
              {status.enabled ? t("saSettings.enabled") : t("saSettings.disabled")}
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {status === undefined ? (
          <Skeleton className="h-12 w-full" />
        ) : status === null ? (
          <p className="text-sm text-red-600">{t("saSettings.couldntLoadTheCurrentStatusRefresh")}</p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="subscriptionsEnabled">{t("saSubs.label")}</Label>
                <p className="text-sm text-gray-500">{status.enabled ? t("saSubs.onDesc") : t("saSubs.offDesc")}</p>
              </div>
              <Switch
                id="subscriptionsEnabled"
                checked={status.enabled}
                disabled={saving}
                onCheckedChange={(checked) => {
                  setPending(checked)
                  setConfirmOpen(true)
                }}
              />
            </div>
            <p className="text-sm text-gray-500">
              {t("saSubs.summary")
                .replace("{plans}", String(status.activePlans))
                .replace("{trial}", String(status.trialDays))
                .replace("{farmers}", String(status.farmers))}
            </p>
            {status.activePlans === 0 && <p className="text-sm text-amber-700">{t("saSubs.needsPlan")}</p>}
            <Link href="/finance/subscriptions" className="inline-block text-sm font-medium text-primary hover:underline">
              {t("saSubs.managePlans")}
            </Link>
            {status.updatedAt && (
              <p className="text-xs text-gray-400">
                {status.updatedByName
                  ? t("saSettings.lastChangedBy").replace("{name}", status.updatedByName).replace("{date}", new Date(status.updatedAt).toLocaleString())
                  : t("saSettings.lastChanged").replace("{date}", new Date(status.updatedAt).toLocaleString())}
              </p>
            )}
          </>
        )}
      </CardContent>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pending ? t("saSubs.enableTitle") : t("saSubs.disableTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {pending
                ? (status?.firstEnabledAt ? t("saSubs.enableAgainDesc") : t("saSubs.enableDesc").replace("{trial}", String(status?.trialDays ?? 0))) +
                  (status && status.readOnlyNow > 0 ? " " + t("saSubs.readOnlyNow").replace("{count}", String(status.readOnlyNow)) : "")
                : t("saSubs.disableDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={confirm} className={pending ? "" : "bg-red-600 hover:bg-red-700 text-white"}>
              {pending ? t("saSubs.enable") : t("saSubs.disable")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
