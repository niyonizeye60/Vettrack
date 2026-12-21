"use client"

import { useEffect, useState } from "react"
import { Eye, EyeOff, PartyPopper } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Skeleton } from "@/components/ui/skeleton"
import { useLanguage } from "@/contexts/LanguageContext"
import { useToast } from "@/hooks/use-toast"
import { localizeError } from "@/lib/error-messages"
import { kigaliToday } from "@/lib/product-rules"
import { getSeasonalSettings, setSeasonSwitch } from "@/lib/actions/superadmin"
import type { SeasonalSettings } from "@/lib/seasonal-settings"
import { OCCASION_IDS, currentOrNextWindow, seasonPreview, type DayWindow, type OccasionId } from "@/lib/seasons"
import { SeasonalBannerView } from "@/components/seasonal/seasonal-banner"
import { forgetSeason } from "@/components/seasonal/use-season"

function formatWindow({ start, end }: DayWindow) {
  const fmt = (date: string, withYear: boolean) =>
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: withYear ? "numeric" : undefined, timeZone: "UTC" }).format(
      new Date(`${date}T00:00:00Z`)
    )
  return start === end ? fmt(start, true) : `${fmt(start, start.slice(0, 4) !== end.slice(0, 4))} – ${fmt(end, true)}`
}

/**
 * Seasonal greetings and the farm year in review, on or off one by one (lib/seasons.ts).
 * Each switch applies at once through its own audited action, not the Settings page's
 * Save button. Previews show the greeting as a farmer would see it.
 */
export default function SeasonalSwitch() {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const [settings, setSettings] = useState<SeasonalSettings | null | undefined>(undefined)
  const [saving, setSaving] = useState<OccasionId | null>(null)
  const [preview, setPreview] = useState<OccasionId | null>(null)
  const today = kigaliToday()

  useEffect(() => {
    getSeasonalSettings().then(setSettings).catch(() => setSettings(null))
  }, [])

  const toggle = async (id: OccasionId, enabled: boolean) => {
    setSaving(id)
    try {
      const result = await setSeasonSwitch(id, enabled)
      if (result.success && result.settings) {
        setSettings(result.settings)
        forgetSeason()
        toast({ title: enabled ? t("saSeason.switchedOn") : t("saSeason.switchedOff"), description: t(`saSeason.name.${id}`) })
      } else {
        toast({ title: t("common.error"), description: localizeError(result.message, language), variant: "destructive" })
      }
    } catch {
      toast({ title: t("common.error"), description: t("saSeason.failed"), variant: "destructive" })
    } finally {
      setSaving(null)
    }
  }

  return (
    <Card id="seasonal-greetings">
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <PartyPopper className="h-5 w-5" />
          <span>{t("saSeason.title")}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-gray-500">{t("saSeason.description")}</p>
        <p className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900">{t("saSeason.quietRule")}</p>

        {settings === undefined ? (
          <Skeleton className="h-40 w-full" />
        ) : settings === null ? (
          <p className="text-sm text-red-600">{t("saSettings.couldntLoadTheCurrentStatusRefresh")}</p>
        ) : (
          <>
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {OCCASION_IDS.map((id) => {
                const dates = currentOrNextWindow(id, today)
                const live = settings.switches[id] && today >= dates.start && today <= dates.end
                const isSeason = id !== "yearReview"
                const note = id === "kwibuka" ? t("saSeason.kwibukaNote") : id === "yearReview" ? t("saSeason.yearReviewNote") : null
                return (
                  <li key={id} className="space-y-3 p-3 sm:p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Label htmlFor={`season-${id}`} className="font-medium">
                            {t(`saSeason.name.${id}`)}
                          </Label>
                          {live && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                              {t("saSeason.showingNow")}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm text-gray-500">{formatWindow(dates)}</p>
                        {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
                        {isSeason && (
                          <button
                            type="button"
                            onClick={() => setPreview(preview === id ? null : id)}
                            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            {preview === id ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            {preview === id ? t("saSeason.hidePreview") : t("saSeason.preview")}
                          </button>
                        )}
                      </div>
                      <Switch
                        id={`season-${id}`}
                        checked={settings.switches[id]}
                        disabled={saving !== null}
                        onCheckedChange={(checked) => toggle(id, checked)}
                      />
                    </div>
                    {isSeason && preview === id && (
                      <div className="rounded-lg bg-gray-50 p-3">
                        <SeasonalBannerView season={seasonPreview(id, today)} audience="farmer" />
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {settings.updatedAt && (
              <p className="text-xs text-gray-400">
                {settings.updatedByName
                  ? t("saSettings.lastChangedBy").replace("{name}", settings.updatedByName).replace("{date}", new Date(settings.updatedAt).toLocaleString())
                  : t("saSettings.lastChanged").replace("{date}", new Date(settings.updatedAt).toLocaleString())}
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
