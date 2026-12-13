/**
 * Heat (oestrus) records: a cow brought on heat with hormones, or one the farmer saw
 * come on heat by herself. The Insemination page's "On heat" tab writes them
 * (components/livestock/heat-panel.tsx, app/api/heat) and works out from them when
 * to inseminate. Dependency-free (bar date helpers) so client components can import it.
 *
 * The timings below are the usual field rules, not a vet's advice for one cow: every
 * date they produce is shown as an estimate the farmer can change.
 */
import { addDays, isDateString, kigaliToday } from "./product-rules"

export type HeatKind = "induced" | "natural"

export const HEAT_PROTOCOLS = ["prostaglandin", "progesterone", "ovsynch", "other"] as const
export type HeatProtocol = (typeof HEAT_PROTOCOLS)[number]

/**
 * Days from the first hormone (injection or implant) to the expected heat, or to the
 * fixed insemination time for Ovsynch. "other" has no rule: the vet gives the date.
 * - prostaglandin: one injection, heat 2-5 days later, most often on day 3.
 * - progesterone: implant (CIDR, PRID) taken out on day 7, heat about 2 days later.
 * - ovsynch: GnRH day 0, prostaglandin day 7, GnRH day 9, inseminate day 10.
 */
export const PROTOCOL_HEAT_DAYS: Record<HeatProtocol, number | null> = {
  prostaglandin: 3,
  progesterone: 9,
  ovsynch: 10,
  other: null,
}

export const HEAT_SIGNS = ["standing", "mounting", "mucus", "vulva", "restless", "milkDrop"] as const
export type HeatSign = (typeof HEAT_SIGNS)[number]

/** A cow seen on heat is best inseminated about 12 hours later; up to 18 is fine. */
export const AI_WINDOW_START_HOURS = 12
export const AI_WINDOW_END_HOURS = 18

/** A cow that is not served comes back on heat about three weeks later. */
export const HEAT_CYCLE_DAYS = 21

/**
 * How long after the heat day an insemination still counts as serving this heat. A
 * later one belongs to a later heat (or to a re-insemination).
 */
const SERVED_WITHIN_DAYS = 7

export interface HeatRecordLike {
  animalId?: string | null
  kind?: string | null
  date: string
  expectedHeatDate?: string | null
}

export function heatKind(r: { kind?: string | null }): HeatKind {
  return r.kind === "natural" ? "natural" : "induced"
}

export function isHeatProtocol(value: unknown): value is HeatProtocol {
  return typeof value === "string" && (HEAT_PROTOCOLS as readonly string[]).includes(value)
}

export function isHeatSign(value: unknown): value is HeatSign {
  return typeof value === "string" && (HEAT_SIGNS as readonly string[]).includes(value)
}

/** The expected heat for a protocol started on `date`, or "" when it has no rule. */
export function expectedHeatFor(protocol: string, date: string): string {
  const days = isHeatProtocol(protocol) ? PROTOCOL_HEAT_DAYS[protocol] : null
  return days != null && isDateString(date) ? addDays(date, days) : ""
}

/** The day the cow is (or was) on heat: the day she was seen, or the expected day. */
export function heatDay(r: HeatRecordLike): string {
  if (heatKind(r) === "natural") return r.date
  return r.expectedHeatDate && isDateString(r.expectedHeatDate) ? r.expectedHeatDate : r.date
}

/** When to inseminate a cow seen on heat at `time` on `date`, as local date-times. */
export function inseminationWindow(date: string, time: string): { start: Date; end: Date } | null {
  if (!isDateString(date) || !/^\d{2}:\d{2}$/.test(time)) return null
  const seen = new Date(`${date}T${time}:00`)
  if (Number.isNaN(seen.getTime())) return null
  return {
    start: new Date(seen.getTime() + AI_WINDOW_START_HOURS * 3600_000),
    end: new Date(seen.getTime() + AI_WINDOW_END_HOURS * 3600_000),
  }
}

export type HeatStatus =
  | { state: "served"; date: string }
  | { state: "upcoming"; days: number }
  | { state: "onHeat" }
  | { state: "missed"; nextHeat: string }

/**
 * Days a heat counts as current from its heat day. A heat that was seen lasts about
 * a day; an induced one is an estimate and can come a day or two late.
 */
const ON_HEAT_DAYS: Record<HeatKind, number> = { natural: 1, induced: 2 }

/** Whole days from `from` to `to` (yyyy-mm-dd), negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/**
 * Where a heat stands, given the farm's insemination records:
 * - served: the animal was inseminated from the record's date to a week after the heat
 * - upcoming: an induced heat still to come
 * - onHeat: from the heat day for a day (seen) or two (induced) - inseminate now
 * - missed: past that with no insemination; she should come back on heat 21 days on
 */
export function heatStatus(
  r: HeatRecordLike,
  inseminations: { animalId?: string | null; date: string }[],
  today: string = kigaliToday()
): HeatStatus {
  const day = heatDay(r)
  const lastServeDay = addDays(day, SERVED_WITHIN_DAYS)
  const served = r.animalId
    ? inseminations
        .filter(i => i.animalId === r.animalId && i.date >= r.date && i.date <= lastServeDay)
        .sort((a, b) => a.date.localeCompare(b.date))[0]
    : undefined
  if (served) return { state: "served", date: served.date }
  if (today < day) return { state: "upcoming", days: daysBetween(today, day) }
  if (today <= addDays(day, ON_HEAT_DAYS[heatKind(r)])) return { state: "onHeat" }
  return { state: "missed", nextHeat: addDays(day, HEAT_CYCLE_DAYS) }
}

type CostFields = { hormonePrice?: number | null; vetPrice?: number | null }

/** What the farmer paid for one heat record: the hormones and the vet. */
export function heatCost(record: CostFields | Record<string, any>): number {
  const r = record as CostFields
  return (r.hormonePrice || 0) + (r.vetPrice || 0)
}

/**
 * The fields that depend on the kind, as they're stored: a heat seen naturally has no
 * hormones, vet or expected date, and an induced one has no signs, whatever the form sent.
 */
export function heatKindFields(body: Record<string, unknown>) {
  const kind = heatKind({ kind: typeof body.kind === "string" ? body.kind : null })
  const price = (v: unknown) => {
    const n = Number(v)
    return v !== "" && v != null && Number.isFinite(n) && n >= 0 ? n : null
  }
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null)
  if (kind === "natural") {
    const signs = Array.isArray(body.signs) ? [...new Set(body.signs.filter(isHeatSign))] : []
    return {
      kind, signs,
      protocol: null, product: null, expectedHeatDate: null,
      hormonePrice: null, vetPrice: null, vetName: null,
    }
  }
  return {
    kind, signs: [] as HeatSign[],
    protocol: isHeatProtocol(body.protocol) ? body.protocol : "other",
    product: text(body.product, 200),
    expectedHeatDate: isDateString(body.expectedHeatDate) ? body.expectedHeatDate : null,
    hormonePrice: price(body.hormonePrice),
    vetPrice: price(body.vetPrice),
    vetName: text(body.vetName, 100),
  }
}
