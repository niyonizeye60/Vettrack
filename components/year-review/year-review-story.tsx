"use client"

import Link from "next/link"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import {
  Baby, ChevronLeft, ChevronRight, Crown, Download, FileBarChart, HeartPulse, Loader2, Milk,
  RotateCcw, Share2, Sparkles, Stethoscope, Wallet, X, CalendarDays,
} from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { useToast } from "@/hooks/use-toast"
import { formatRwf } from "@/lib/finance-period"
import type { FarmYearReview } from "@/lib/year-review"
import { renderShareCard } from "./share-image"

const MONTHS: Record<"en" | "rw", string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  rw: ["Mutarama", "Gashyantare", "Werurwe", "Mata", "Gicurasi", "Kamena", "Nyakanga", "Kanama", "Nzeri", "Ukwakira", "Ugushyingo", "Ukuboza"],
}

/** A jerrycan: how milk is carried to the collection centre. */
const JERRYCAN_LITERS = 20

function prefersLessMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
}

const whole = (n: number) => Math.round(n).toLocaleString()
/** Whole litres from 100 L up: a decimal on a big number is noise. */
const liters = (n: number) => `${(n >= 100 ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString()} L`

/** Counts up to `value` when it first appears. */
function CountUp({ value, format = whole }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(() => (prefersLessMotion() ? value : 0))
  useEffect(() => {
    if (prefersLessMotion() || value === 0) {
      setShown(value)
      return
    }
    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 1000)
      setShown(value * (1 - Math.pow(1 - p, 3)))
      if (p < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <span className="tabular-nums">{format(shown)}</span>
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-white/15 px-3 py-2.5 backdrop-blur-sm">
      <p className="break-words text-base font-bold leading-tight tabular-nums sm:text-xl">{value}</p>
      <p className="text-xs leading-snug text-white/80">{label}</p>
    </div>
  )
}

function Eyebrow({ icon: Icon, children }: { icon: typeof Milk; children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-white/80">
      <Icon className="h-4 w-4" />
      {children}
    </p>
  )
}

interface Slide {
  key: string
  bg: string
  body: ReactNode
}

export default function YearReviewStory({
  review,
  farmerName,
  years,
}: {
  review: FarmYearReview
  farmerName: string
  years: number[]
}) {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const [index, setIndex] = useState(0)
  const [sharing, setSharing] = useState(false)
  const [canShareFiles, setCanShareFiles] = useState(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)

  const months = MONTHS[language === "rw" ? "rw" : "en"]
  const dayLabel = (date: string, withYear = false) => {
    const [y, m, d] = date.split("-").map(Number)
    return `${d} ${months[m - 1]}${withYear ? ` ${y}` : ""}`
  }
  const { year, milk, breeding, health, vets, money } = review
  const nextYear = year + 1
  const plural = (n: number, one: string, many: string) => (n === 1 ? t(one) : t(many))
  const cowName = milk.bestCow?.name || t("yearReview.unnamedCow")

  useEffect(() => {
    try {
      const probe = new File([""], "probe.png", { type: "image/png" })
      setCanShareFiles(!!navigator.canShare?.({ files: [probe] }))
    } catch {
      setCanShareFiles(false)
    }
  }, [])

  // ---- What the picture shows: no money, on purpose ----
  const summaryTiles = [
    milk.liters > 0 && { value: liters(milk.liters), label: t("yearReview.tileMilk") },
    breeding.calvesBorn > 0 && { value: whole(breeding.calvesBorn), label: t("yearReview.tileCalves") },
    health.vaccinations > 0 && { value: whole(health.vaccinations), label: t("yearReview.tileVaccinations") },
    breeding.inseminations > 0 && { value: whole(breeding.inseminations), label: t("yearReview.inseminations") },
    vets.consultations > 0 && { value: whole(vets.consultations), label: t("yearReview.tileConsultations") },
    milk.days > 0 && { value: whole(milk.days), label: t("yearReview.milkingDays") },
    review.animals > 0 && { value: whole(review.animals), label: t("yearReview.animalsNow") },
  ].filter((x): x is { value: string; label: string } => !!x).slice(0, 6)
  const highlight = milk.bestCow ? t("yearReview.starCowShort").replace("{name}", cowName) : null
  const partialNote = review.partial ? t("yearReview.countedTo").replace("{date}", dayLabel(review.through, true)) : null

  const share = async () => {
    setSharing(true)
    try {
      const blob = await renderShareCard({
        brand: "Vettrack",
        title: t("yearReview.shareTitle").replace("{year}", String(year)),
        subtitle: farmerName,
        tiles: summaryTiles,
        highlight,
        note: partialNote,
        site: "vettrack.rw",
      })
      const file = new File([blob], `vettrack-${year}.png`, { type: "image/png" })
      if (canShareFiles && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: t("yearReview.shareTitle").replace("{year}", String(year)) })
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = file.name
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      }
    } catch (error) {
      // Closing the share sheet isn't a failure.
      if ((error as DOMException)?.name !== "AbortError") {
        toast({ title: t("common.error"), description: t("yearReview.shareFailed"), variant: "destructive" })
      }
    } finally {
      setSharing(false)
    }
  }

  // ---- The slides: each one only if there's something to say ----
  const slides: Slide[] = []

  slides.push({
    key: "intro",
    bg: "bg-gradient-to-br from-emerald-900 via-green-800 to-teal-700",
    body: (
      <div className="relative flex h-full flex-col justify-between">
        <span aria-hidden className="pointer-events-none absolute -right-4 top-10 select-none text-[8rem] font-black leading-none text-white/10 sm:text-[9rem]">
          {year}
        </span>
        <Eyebrow icon={Sparkles}>{t("yearReview.eyebrow")}</Eyebrow>
        <div className="relative">
          <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">
            {(farmerName ? t("yearReview.introTitle").replace("{name}", farmerName) : t("yearReview.introTitleNoName")).replace("{year}", String(year))}
          </h1>
          {partialNote && <p className="mt-3 text-sm text-white/80">{partialNote}</p>}
        </div>
        <div className="space-y-4">
          {years.length > 1 && (
            <div className="flex flex-wrap gap-2" aria-label={t("yearReview.otherYears")}>
              {years.map((y) => (
                <Link
                  key={y}
                  href={`/farmer/year-review?year=${y}`}
                  prefetch={false}
                  aria-current={y === year ? "page" : undefined}
                  className={`rounded-full px-3 py-1 text-sm font-semibold transition-colors ${
                    y === year ? "bg-white text-emerald-900" : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  {y}
                </Link>
              ))}
            </div>
          )}
          <p className="flex items-center gap-1 text-sm text-white/80">
            {t("yearReview.tapToStart")}
            <ChevronRight className="h-4 w-4" />
          </p>
        </div>
      </div>
    ),
  })

  if (review.empty) {
    slides.push({
      key: "empty",
      bg: "bg-gradient-to-br from-slate-800 via-slate-700 to-emerald-800",
      body: (
        <div className="flex h-full flex-col justify-center gap-6">
          <CalendarDays className="h-10 w-10 text-emerald-200" />
          <div>
            <h2 className="text-2xl font-bold leading-tight">{t("yearReview.emptyTitle").replace("{year}", String(year))}</h2>
            <p className="mt-3 text-white/85">{t("yearReview.emptyBody")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/farmer/milk" className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50">
              {t("yearReview.recordMilk")}
            </Link>
            <Link href="/farmer" className="rounded-lg bg-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/25">
              {t("yearReview.backToDashboard")}
            </Link>
          </div>
        </div>
      ),
    })
  } else {
    if (milk.liters > 0) {
      const cans = Math.round(milk.liters / JERRYCAN_LITERS)
      slides.push({
        key: "milk",
        bg: "bg-gradient-to-br from-sky-800 via-sky-700 to-cyan-600",
        body: (
          <div className="flex h-full flex-col justify-between">
            <Eyebrow icon={Milk}>{t("yearReview.milkLabel")}</Eyebrow>
            <div>
              <p className={`font-black leading-none ${liters(milk.liters).length > 8 ? "text-5xl" : "text-6xl sm:text-7xl"}`}>
                <CountUp value={milk.liters} format={liters} />
              </p>
              <p className="mt-2 text-xl font-semibold">{t("yearReview.milkOf")}</p>
              {cans >= 1 && (
                <p className="mt-4 text-white/85">{t("yearReview.jerrycans").replace("{n}", whole(cans))}</p>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {milk.soldLiters > 0 && <Tile label={t("yearReview.sold")} value={liters(milk.soldLiters)} />}
              {milk.homeLiters > 0 && <Tile label={t("yearReview.home")} value={liters(milk.homeLiters)} />}
              {milk.days > 0 && <Tile label={t("yearReview.milkingDays")} value={whole(milk.days)} />}
            </div>
          </div>
        ),
      })
    }

    if (milk.bestCow) {
      slides.push({
        key: "starCow",
        bg: "bg-gradient-to-br from-amber-700 via-orange-600 to-rose-600",
        body: (
          <div className="flex h-full flex-col justify-between">
            <Eyebrow icon={Crown}>{t("yearReview.starCowLabel")}</Eyebrow>
            <div>
              <Crown aria-hidden className="mb-3 h-12 w-12 text-amber-200" />
              <p className="break-words text-5xl font-black leading-tight">{cowName}</p>
              <p className="mt-3 text-lg">
                {(milk.cows > 1 ? t("yearReview.starCowMore") : t("yearReview.starCowOnly")).replace("{liters}", liters(milk.bestCow.liters))}
              </p>
            </div>
            {milk.bestDay && (
              <div className="rounded-2xl bg-white/15 px-4 py-3">
                <p className="text-xs uppercase tracking-wider text-white/75">{t("yearReview.bestDay")}</p>
                <p className="mt-0.5 text-lg font-bold">
                  {dayLabel(milk.bestDay.date)} · {liters(milk.bestDay.liters)}
                </p>
              </div>
            )}
          </div>
        ),
      })
    }

    if (milk.byMonth.filter((l) => l > 0).length >= 2 && milk.bestMonth) {
      const max = Math.max(...milk.byMonth)
      slides.push({
        key: "months",
        bg: "bg-gradient-to-br from-indigo-900 via-indigo-800 to-blue-700",
        body: (
          <div className="flex h-full flex-col justify-between">
            <Eyebrow icon={CalendarDays}>{t("yearReview.monthsLabel")}</Eyebrow>
            <p className="text-2xl font-bold leading-snug">
              {t("yearReview.bestMonth")
                .replace("{month}", months[milk.bestMonth.month - 1])
                .replace("{liters}", liters(milk.bestMonth.liters))}
            </p>
            <div>
              <div className="flex h-44 items-end gap-1 sm:h-52" role="img" aria-label={t("yearReview.monthsLabel")}>
                {milk.byMonth.map((l, i) => (
                  <div key={i} className="flex h-full flex-1 flex-col justify-end">
                    <div
                      className={`season-rise w-full rounded-t-md ${i === milk.bestMonth!.month - 1 ? "bg-amber-300" : "bg-white/45"}`}
                      style={{ height: `${max > 0 ? Math.max(l > 0 ? 3 : 0, (l / max) * 100) : 0}%`, animationDelay: `${i * 0.05}s` }}
                      title={`${months[i]}: ${liters(l)}`}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex gap-1">
                {months.map((m, i) => (
                  <span key={i} className="flex-1 truncate text-center text-[10px] text-white/75">
                    {m.slice(0, 3)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ),
      })
    }

    if (breeding.calvesBorn + breeding.inseminations + breeding.heats > 0) {
      const calves = breeding.calvesBorn > 0
      slides.push({
        key: "newLife",
        bg: "bg-gradient-to-br from-pink-800 via-rose-700 to-orange-600",
        body: (
          <div className="flex h-full flex-col justify-between">
            <Eyebrow icon={Baby}>{t("yearReview.newLifeLabel")}</Eyebrow>
            <div>
              <p className="text-7xl font-black leading-none">
                <CountUp value={calves ? breeding.calvesBorn : breeding.inseminations || breeding.heats} />
              </p>
              <p className="mt-2 text-xl font-semibold">
                {calves
                  ? plural(breeding.calvesBorn, "yearReview.calfBorn", "yearReview.calvesBorn")
                  : breeding.inseminations > 0
                    ? t("yearReview.inseminationsDone")
                    : t("yearReview.heats")}
              </p>
              {calves && breeding.heifers + breeding.bulls > 0 && (
                <p className="mt-3 text-white/85">
                  {t("yearReview.calvesSplit").replace("{heifers}", whole(breeding.heifers)).replace("{bulls}", whole(breeding.bulls))}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {calves && breeding.inseminations > 0 && <Tile label={t("yearReview.inseminations")} value={whole(breeding.inseminations)} />}
              {(calves || breeding.inseminations > 0) && breeding.heats > 0 && <Tile label={t("yearReview.heats")} value={whole(breeding.heats)} />}
            </div>
          </div>
        ),
      })
    }

    if (health.vaccinations + health.cases + health.treatments > 0) {
      const vaccinations = health.vaccinations > 0
      slides.push({
        key: "health",
        bg: "bg-gradient-to-br from-teal-900 via-emerald-800 to-green-700",
        body: (
          <div className="flex h-full flex-col justify-between">
            <Eyebrow icon={HeartPulse}>{t("yearReview.healthLabel")}</Eyebrow>
            <div>
              <p className="text-7xl font-black leading-none">
                <CountUp value={vaccinations ? health.vaccinations : health.cases || health.treatments} />
              </p>
              <p className="mt-2 text-xl font-semibold">
                {vaccinations
                  ? plural(health.vaccinations, "yearReview.vaccination", "yearReview.vaccinations")
                  : health.cases > 0
                    ? t("yearReview.cases")
                    : t("yearReview.treatments")}
              </p>
              {health.recovered > 0 && (
                <p className="mt-3 text-white/85">{t("yearReview.recoveredLine").replace("{n}", whole(health.recovered))}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {vaccinations && health.cases > 0 && <Tile label={t("yearReview.cases")} value={whole(health.cases)} />}
              {health.treatments > 0 && (vaccinations || health.cases > 0) && (
                <Tile label={t("yearReview.treatments")} value={whole(health.treatments)} />
              )}
            </div>
          </div>
        ),
      })
    }

    if (vets.consultations > 0 || vets.names.length > 0) {
      const names = vets.names.length > 1 ? `${vets.names.slice(0, -1).join(", ")} & ${vets.names[vets.names.length - 1]}` : vets.names[0]
      slides.push({
        key: "vets",
        bg: "bg-gradient-to-br from-violet-900 via-purple-800 to-fuchsia-700",
        body: (
          <div className="flex h-full flex-col justify-between">
            <Eyebrow icon={Stethoscope}>{t("yearReview.vetsLabel")}</Eyebrow>
            <div>
              {vets.consultations > 0 && (
                <>
                  <p className="text-7xl font-black leading-none">
                    <CountUp value={vets.consultations} />
                  </p>
                  <p className="mt-2 text-xl font-semibold">
                    {plural(vets.consultations, "yearReview.consultation", "yearReview.consultations")}
                  </p>
                </>
              )}
              {names && <p className="mt-5 text-lg leading-snug">{t("yearReview.thanksTo").replace("{names}", names)}</p>}
            </div>
            <span />
          </div>
        ),
      })
    }

    if (money.income > 0 || money.expenses > 0) {
      const positive = money.net >= 0
      slides.push({
        key: "money",
        bg: "bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-900",
        body: (
          <div className="flex h-full flex-col justify-between">
            <Eyebrow icon={Wallet}>{t("yearReview.moneyLabel")}</Eyebrow>
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-white/80">{t("yearReview.income")}</span>
                <span className="text-xl font-bold tabular-nums">{formatRwf(money.income)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-white/80">{t("yearReview.costs")}</span>
                <span className="text-xl font-bold tabular-nums">{formatRwf(money.expenses)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-3 border-t border-white/20 pt-3">
                <span className="font-semibold">{t("yearReview.result")}</span>
                <span className={`text-2xl font-black tabular-nums ${positive ? "text-emerald-300" : "text-rose-300"}`}>
                  {positive ? formatRwf(money.net) : `(${formatRwf(Math.abs(money.net))})`}
                </span>
              </div>
              <div className="space-y-1 pt-2 text-sm text-white/85">
                {money.topIncome && <p>{t("yearReview.topIncome").replace("{source}", t(`farmer.${money.topIncome.key}`))}</p>}
                {money.topExpense && <p>{t("yearReview.topCost").replace("{source}", t(`farmer.${money.topExpense.key}`))}</p>}
              </div>
            </div>
            <p className="text-xs text-white/60">{t("yearReview.moneyPrivate")}</p>
          </div>
        ),
      })
    }

    slides.push({
      key: "summary",
      bg: "bg-gradient-to-br from-emerald-900 via-green-800 to-teal-700",
      body: (
        <div className="flex h-full flex-col justify-between gap-4">
          <div>
            <Eyebrow icon={Sparkles}>{t("yearReview.eyebrow")}</Eyebrow>
            <h2 className="mt-2 text-3xl font-extrabold">{t("yearReview.summaryTitle").replace("{year}", String(year))}</h2>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {summaryTiles.map((tile) => (
              <Tile key={tile.label} label={tile.label} value={tile.value} />
            ))}
          </div>
          {highlight && <p className="font-semibold text-amber-200">{highlight}</p>}
          <div className="space-y-3">
            <p className="text-sm text-white/85">{t("yearReview.thanks").replace("{year}", String(nextYear))}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={share}
                disabled={sharing}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-emerald-900 shadow-sm hover:bg-emerald-50 disabled:opacity-70"
              >
                {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : canShareFiles ? <Share2 className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                {canShareFiles ? t("yearReview.share") : t("yearReview.savePicture")}
              </button>
              <Link
                href="/farmer/reports"
                className="inline-flex items-center gap-2 rounded-lg bg-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/25"
              >
                <FileBarChart className="h-4 w-4" />
                {t("yearReview.fullReport")}
              </Link>
              <button
                type="button"
                onClick={() => setIndex(0)}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-white/85 hover:bg-white/10"
              >
                <RotateCcw className="h-4 w-4" />
                {t("yearReview.startOver")}
              </button>
            </div>
          </div>
        </div>
      ),
    })
  }

  const last = slides.length - 1
  const current = slides[Math.min(index, last)]
  const go = useCallback((step: number) => setIndex((i) => Math.max(0, Math.min(last, i + step))), [last])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1)
      else if (e.key === "ArrowLeft") go(-1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go])

  // Tap the left third to go back, anywhere else to go on - except on links and buttons.
  const onFrameClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (swiped.current) {
      swiped.current = false
      return
    }
    if ((e.target as HTMLElement).closest("a, button")) return
    const box = e.currentTarget.getBoundingClientRect()
    go(e.clientX - box.left < box.width / 3 ? -1 : 1)
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1" aria-hidden>
          {slides.map((s, i) => (
            <span key={s.key} className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200">
              <span className={`block h-full rounded-full bg-emerald-600 transition-all duration-300 ${i <= index ? "w-full" : "w-0"}`} />
            </span>
          ))}
        </div>
        <Link href="/farmer" aria-label={t("yearReview.close")} className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700">
          <X className="h-5 w-5" />
        </Link>
      </div>

      <div
        className={`relative h-[min(640px,calc(100dvh_-_12rem))] min-h-[460px] w-full cursor-pointer select-none overflow-hidden rounded-3xl text-white shadow-lg transition-colors duration-500 ${current.bg}`}
        onClick={onFrameClick}
        onTouchStart={(e) => {
          touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
        }}
        onTouchEnd={(e) => {
          const start = touch.current
          touch.current = null
          if (!start) return
          const dx = e.changedTouches[0].clientX - start.x
          const dy = e.changedTouches[0].clientY - start.y
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
            swiped.current = true
            go(dx < 0 ? 1 : -1)
          }
        }}
      >
        <div key={current.key} className="season-rise h-full p-6 sm:p-8" aria-live="polite">
          {current.body}
        </div>
      </div>

      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={index === 0}
          className="inline-flex items-center gap-1 rounded-lg px-3 py-2 font-medium text-gray-600 hover:bg-gray-100 disabled:invisible"
        >
          <ChevronLeft className="h-4 w-4" />
          {t("yearReview.back")}
        </button>
        <span className="tabular-nums text-gray-400">
          {Math.min(index, last) + 1} / {slides.length}
        </span>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={index >= last}
          className="inline-flex items-center gap-1 rounded-lg px-3 py-2 font-medium text-emerald-700 hover:bg-emerald-50 disabled:invisible"
        >
          {t("yearReview.next")}
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
