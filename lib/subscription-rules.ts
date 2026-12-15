/**
 * Farmer subscription rules the server and the screens must agree on. Dependency-free
 * so the browser can import it, the same reason lib/feeding-plan-rules.ts is split out.
 * The storage, payments and enforcement live in lib/subscriptions.ts.
 *
 * A farm is in one of four states:
 * - off:     subscriptions are switched off system-wide; nothing is enforced
 * - trial:   the free trial still covers today
 * - active:  a paid (or finance-granted) period covers today
 * - expired: neither does - the farm is read-only for the farmer and their vets
 */

export const DAY_MS = 86_400_000

/** How many months a farmer may pay for at once. Mobile money can't renew by itself, so longer periods save them coming back every month. */
export const ALLOWED_MONTHS = [1, 3, 6, 12] as const
export type AllowedMonths = (typeof ALLOWED_MONTHS)[number]

export function isAllowedMonths(value: unknown): value is AllowedMonths {
  return typeof value === "number" && (ALLOWED_MONTHS as readonly number[]).includes(value)
}

export const DEFAULT_TRIAL_DAYS = 30
export const MAX_TRIAL_DAYS = 365

/** Plan limits finance may set. Pesapal won't take a payment below its minimum, so a price of a few francs would fail at the gateway. */
export const MIN_MONTHLY_PRICE = 100
export const MAX_MONTHLY_PRICE = 10_000_000
export const MAX_PLAN_ANIMALS = 100_000

/** Days before the end of a trial or paid period that the farmer is reminded; 0 is "it has ended". */
export const REMINDER_DAYS = [7, 3, 1, 0] as const

/** Finance may move a farmer's end date by at most this many days in one adjustment. */
export const MAX_ADJUST_DAYS = 366

export type SubscriptionStatus = "off" | "trial" | "active" | "expired"

export interface SubscriptionSettings {
  enabled: boolean
  /** The first time subscriptions were switched on. Every trial counts from no earlier than this. */
  firstEnabledAt: Date | null
  trialDays: number
}

export interface PlanLimits {
  id: string
  name: string
  /** null = no limit. */
  maxAnimals: number | null
}

export interface SubscriptionInputs {
  settings: SubscriptionSettings
  /** When the farmer's account was created. Old accounts may not have it. */
  accountCreatedAt: Date | null
  paidUntil: Date | null
  /** The plan last paid for, or null if the farmer never paid (or only got time from finance). */
  plan: PlanLimits | null
  now?: Date
}

export interface SubscriptionState {
  status: SubscriptionStatus
  /** True only when expired: the farmer and their vets can view but not change records. */
  readOnly: boolean
  trialEndsAt: Date | null
  paidUntil: Date | null
  /** When the farm turns read-only: the later of the trial's end and the paid period's. Null when off. */
  endsAt: Date | null
  /** Whole days until endsAt, rounded up; 0 or less once ended. Null when off. */
  daysLeft: number | null
  /** The herd limit in force now. Null means none: off, trial, finance-granted time, or an unlimited plan. */
  maxAnimals: number | null
  planId: string | null
  planName: string | null
}

export function trialEndFor(settings: SubscriptionSettings, accountCreatedAt: Date | null, now: Date = new Date()): Date {
  // Existing farmers start their trial on the day subscriptions were switched on, so
  // nobody is read-only on day one. A missing switch-on date (it is set whenever the
  // switch is first turned on) falls back to now rather than failing closed.
  const switchedOn = settings.firstEnabledAt ?? now
  const created = accountCreatedAt && !Number.isNaN(accountCreatedAt.getTime()) ? accountCreatedAt : switchedOn
  const start = created > switchedOn ? created : switchedOn
  return new Date(start.getTime() + settings.trialDays * DAY_MS)
}

export function computeSubscriptionState(input: SubscriptionInputs): SubscriptionState {
  const now = input.now ?? new Date()
  const planFields = { planId: input.plan?.id ?? null, planName: input.plan?.name ?? null }

  if (!input.settings.enabled) {
    return {
      status: "off",
      readOnly: false,
      trialEndsAt: null,
      paidUntil: input.paidUntil,
      endsAt: null,
      daysLeft: null,
      maxAnimals: null,
      ...planFields,
    }
  }

  const trialEndsAt = trialEndFor(input.settings, input.accountCreatedAt, now)
  const paidUntil = input.paidUntil
  const endsAt = paidUntil && paidUntil > trialEndsAt ? paidUntil : trialEndsAt
  const daysLeft = Math.ceil((endsAt.getTime() - now.getTime()) / DAY_MS)

  let status: SubscriptionStatus
  if (paidUntil && paidUntil > now) status = "active"
  else if (trialEndsAt > now) status = "trial"
  else status = "expired"

  return {
    status,
    readOnly: status === "expired",
    trialEndsAt,
    paidUntil,
    endsAt,
    daysLeft,
    // The trial is unlimited so farmers can try everything. Once they pay, the plan's
    // limit applies - they can't have bought a plan their herd doesn't fit.
    maxAnimals: status === "active" ? input.plan?.maxAnimals ?? null : null,
    ...planFields,
  }
}

/** Whether a herd of `herdSize` may grow by `adding` under `maxAnimals`. */
export function herdAllows(herdSize: number, maxAnimals: number | null, adding = 1): boolean {
  return maxAnimals == null || herdSize + adding <= maxAnimals
}

/** Whether a plan can be bought by a farm with this many animals. */
export function planFitsHerd(maxAnimals: number | null, herdSize: number): boolean {
  return maxAnimals == null || herdSize <= maxAnimals
}

/**
 * `date` plus `months` calendar months, the day clamped to the end of a shorter month
 * (31 January + 1 month = 28/29 February, not 3 March).
 */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime())
  const day = result.getUTCDate()
  result.setUTCDate(1)
  result.setUTCMonth(result.getUTCMonth() + months)
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate()
  result.setUTCDate(Math.min(day, lastDay))
  return result
}

/**
 * Paid time left over when a farmer moves to a plan at a different price, converted at
 * the ratio of the two monthly prices: 20 days at 5,000 a month become 10 days at
 * 10,000 a month. Moving to a cheaper plan stretches the time the same way.
 *
 * Without an old price (time granted by finance, never paid for) the time carries over
 * unchanged.
 */
export function prorateRemainingMs(remainingMs: number, oldMonthlyPrice: number | null, newMonthlyPrice: number): number {
  if (remainingMs <= 0) return 0
  if (!oldMonthlyPrice || oldMonthlyPrice <= 0 || newMonthlyPrice <= 0 || oldMonthlyPrice === newMonthlyPrice) return remainingMs
  return Math.floor((remainingMs * oldMonthlyPrice) / newMonthlyPrice)
}

export interface PeriodInput {
  now: Date
  /** The farm's trial end, or null when subscriptions are off. A payment never eats into the trial. */
  trialEndsAt: Date | null
  paidUntil: Date | null
  currentPlanId: string | null
  currentMonthlyPrice: number | null
  newPlanId: string
  newMonthlyPrice: number
  months: number
}

export interface Period {
  /** Where the newly bought months start: after the trial and after any time carried over. */
  start: Date
  end: Date
  /** Paid time carried over from before, after any plan-change conversion. */
  carriedMs: number
}

/**
 * The period a payment buys. It always starts after the trial and after time already
 * paid for, so paying early never loses a day. Paid time left on a different plan is
 * first converted to the new plan's price (prorateRemainingMs).
 */
export function periodFor(input: PeriodInput): Period {
  const { now } = input
  const base = input.trialEndsAt && input.trialEndsAt > now ? input.trialEndsAt : now
  const remainingMs = input.paidUntil ? Math.max(0, input.paidUntil.getTime() - base.getTime()) : 0
  const samePlan = input.currentPlanId === input.newPlanId
  const carriedMs = samePlan ? remainingMs : prorateRemainingMs(remainingMs, input.currentMonthlyPrice, input.newMonthlyPrice)
  const start = new Date(base.getTime() + carriedMs)
  return { start, end: addMonths(start, input.months), carriedMs }
}

/** A date as farmers read it, dd/mm/yyyy in Rwanda's time zone. Used in notifications, which store their text. */
export function formatDay(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kigali", day: "2-digit", month: "2-digit", year: "numeric" }).format(date)
}

/** The milestone a reminder is due for, given whole days left, or null if none is due today. */
export function reminderMilestone(daysLeft: number): (typeof REMINDER_DAYS)[number] | null {
  if (daysLeft === 7 || daysLeft === 3 || daysLeft === 1) return daysLeft
  // "It has ended" is sent on the first run after the end - or up to two days late if a
  // run was missed. The reminder key stops it going out twice.
  if (daysLeft <= 0 && daysLeft >= -2) return 0
  return null
}

/** A subscription state as the screens get it: dates as ISO strings. */
export interface SubscriptionStateView {
  status: SubscriptionState["status"]
  readOnly: boolean
  trialEndsAt: string | null
  paidUntil: string | null
  endsAt: string | null
  daysLeft: number | null
  maxAnimals: number | null
  planId: string | null
  planName: string | null
}

export function stateView(state: SubscriptionState): SubscriptionStateView {
  const iso = (d: Date | null) => (d ? d.toISOString() : null)
  return {
    status: state.status,
    readOnly: state.readOnly,
    trialEndsAt: iso(state.trialEndsAt),
    paidUntil: iso(state.paidUntil),
    endsAt: iso(state.endsAt),
    daysLeft: state.daysLeft,
    maxAnimals: state.maxAnimals,
    planId: state.planId,
    planName: state.planName,
  }
}
