import clientPromise, { withDbRetry } from "@/lib/db"
import { ObjectId, type Db } from "mongodb"
import { recordIncome, reverseIncome } from "@/lib/db-income"
import { insertNotification, insertNotifications } from "@/lib/notify"
import { notificationText, type NotificationId, type NotificationParams } from "@/lib/notification-messages"
import { errorMessage } from "@/lib/error-messages"
import { isStaffRole } from "@/lib/roles"
import {
  ALLOWED_MONTHS,
  DEFAULT_TRIAL_DAYS,
  MAX_ADJUST_DAYS,
  MAX_MONTHLY_PRICE,
  MAX_PLAN_ANIMALS,
  MAX_TRIAL_DAYS,
  MIN_MONTHLY_PRICE,
  computeSubscriptionState,
  formatDay,
  herdAllows,
  isAllowedMonths,
  periodFor,
  planFitsHerd,
  reminderMilestone,
  trialEndFor,
  type PlanLimits,
  type SubscriptionSettings,
  type SubscriptionState,
  type SubscriptionStateView,
  stateView,
} from "@/lib/subscription-rules"

export { stateView, type SubscriptionStateView }

/**
 * Farmer subscriptions: plans, each farm's paid-until date, payments, and the
 * read-only rule. The rules themselves (state, periods, proration) are in
 * lib/subscription-rules.ts so the screens compute the same answers.
 *
 * A "farm" is the farmer's own user account, as everywhere else (lib/farm-access.ts),
 * so everything here keys on the farmer's id as a string.
 */

const DB = "ntdm_animal_hospital"
const PLANS = "subscription_plans"
const FARM_SUBSCRIPTIONS = "farm_subscriptions"
const PAYMENTS = "subscription_payments"

// ── Settings ─────────────────────────────────────────────────────────

/**
 * Stored on the system_settings "global" document with the rest of the superadmin
 * settings, but written only by the audited actions (setSubscriptionsEnabled,
 * setTrialDays) - updateSystemSettings drops these fields from its input so a stale
 * Settings form can't revert them.
 */
export const SUBSCRIPTION_SETTINGS_FIELDS = [
  "subscriptionsEnabled",
  "subscriptionsFirstEnabledAt",
  "subscriptionsUpdatedAt",
  "subscriptionsUpdatedBy",
  "subscriptionTrialDays",
  "subscriptionTrialUpdatedAt",
  "subscriptionTrialUpdatedBy",
] as const

export interface SubscriptionSettingsView extends SubscriptionSettings {
  updatedAt: Date | null
  updatedByName: string | null
}

async function getDb(): Promise<Db> {
  const client = await clientPromise
  return client.db(DB)
}

export async function getSubscriptionSettings(): Promise<SubscriptionSettingsView> {
  const db = await getDb()
  const doc = await withDbRetry(() =>
    db.collection<{ _id: string } & Record<string, any>>("system_settings").findOne(
      { _id: "global" },
      {
        projection: {
          subscriptionsEnabled: 1,
          subscriptionsFirstEnabledAt: 1,
          subscriptionTrialDays: 1,
          subscriptionsUpdatedAt: 1,
          subscriptionsUpdatedBy: 1,
        },
      }
    )
  )
  const trialDays = Number(doc?.subscriptionTrialDays)
  return {
    // Off unless a superadmin switched it on: subscriptions are new, so a database
    // that never saw the switch must not start locking farms.
    enabled: doc?.subscriptionsEnabled === true,
    firstEnabledAt: doc?.subscriptionsFirstEnabledAt ? new Date(doc.subscriptionsFirstEnabledAt) : null,
    trialDays: Number.isInteger(trialDays) && trialDays >= 0 && trialDays <= MAX_TRIAL_DAYS ? trialDays : DEFAULT_TRIAL_DAYS,
    updatedAt: doc?.subscriptionsUpdatedAt ? new Date(doc.subscriptionsUpdatedAt) : null,
    updatedByName: doc?.subscriptionsUpdatedBy?.name ?? null,
  }
}

interface Actor {
  _id: string
  name?: string
  role?: string
}

export async function setSubscriptionsEnabled(enabled: boolean, actor: Actor): Promise<SubscriptionSettingsView> {
  const db = await getDb()
  const now = new Date()
  await db.collection<{ _id: string } & Record<string, any>>("system_settings").updateOne(
    { _id: "global" },
    {
      $set: {
        subscriptionsEnabled: enabled,
        subscriptionsUpdatedAt: now,
        subscriptionsUpdatedBy: { id: actor._id, name: actor.name || "" },
      },
    },
    { upsert: true }
  )
  if (enabled) {
    // Set once and never moved: trials count from the first switch-on, so turning
    // subscriptions off and on again doesn't hand everyone a fresh trial.
    await db
      .collection<{ _id: string } & Record<string, any>>("system_settings")
      .updateOne({ _id: "global", subscriptionsFirstEnabledAt: { $exists: false } }, { $set: { subscriptionsFirstEnabledAt: now } })
  }
  return getSubscriptionSettings()
}

export async function setTrialDays(days: number, actor: Actor): Promise<void> {
  const db = await getDb()
  await db.collection<{ _id: string } & Record<string, any>>("system_settings").updateOne(
    { _id: "global" },
    {
      $set: {
        subscriptionTrialDays: days,
        subscriptionTrialUpdatedAt: new Date(),
        subscriptionTrialUpdatedBy: { id: actor._id, name: actor.name || "" },
      },
    },
    { upsert: true }
  )
}

export function parseTrialDays(raw: unknown): number | null {
  const days = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw
  return typeof days === "number" && Number.isInteger(days) && days >= 0 && days <= MAX_TRIAL_DAYS ? days : null
}

// ── Plans ────────────────────────────────────────────────────────────

export interface SubscriptionPlan {
  _id: string
  name: string
  description: string
  /** null = unlimited. */
  maxAnimals: number | null
  monthlyPrice: number
  active: boolean
  sortOrder: number
  createdAt: Date
  updatedAt: Date
}

interface PlanDoc extends Omit<SubscriptionPlan, "_id"> {
  _id: ObjectId
  updatedBy?: { id: string; name: string }
}

function hydratePlan(doc: PlanDoc): SubscriptionPlan {
  return {
    _id: doc._id.toString(),
    name: doc.name,
    description: doc.description || "",
    maxAnimals: typeof doc.maxAnimals === "number" ? doc.maxAnimals : null,
    monthlyPrice: doc.monthlyPrice,
    active: doc.active !== false,
    sortOrder: Number(doc.sortOrder) || 0,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }
}

export async function listPlans({ includeArchived = false } = {}): Promise<SubscriptionPlan[]> {
  const db = await getDb()
  const docs = await withDbRetry(() =>
    db
      .collection<PlanDoc>(PLANS)
      .find(includeArchived ? {} : { active: { $ne: false } })
      .sort({ sortOrder: 1, monthlyPrice: 1 })
      .toArray()
  )
  return docs.map(hydratePlan)
}

export async function getPlan(id: string): Promise<SubscriptionPlan | null> {
  if (!ObjectId.isValid(id)) return null
  const db = await getDb()
  const doc = await withDbRetry(() => db.collection<PlanDoc>(PLANS).findOne({ _id: new ObjectId(id) }))
  return doc ? hydratePlan(doc) : null
}

export interface PlanInput {
  name: string
  description: string
  maxAnimals: number | null
  monthlyPrice: number
  sortOrder: number
}

/** Validate a plan from a request body. Returns the cleaned plan or the English error to send back. */
export function parsePlanInput(raw: any): { ok: true; value: PlanInput } | { ok: false; error: string } {
  const name = typeof raw?.name === "string" ? raw.name.trim() : ""
  if (!name || name.length > 60) return { ok: false, error: errorMessage("planNameRequired") }

  const description = typeof raw?.description === "string" ? raw.description.trim().slice(0, 300) : ""

  const priceRaw = typeof raw?.monthlyPrice === "string" ? Number(raw.monthlyPrice) : raw?.monthlyPrice
  if (typeof priceRaw !== "number" || !Number.isInteger(priceRaw) || priceRaw < MIN_MONTHLY_PRICE || priceRaw > MAX_MONTHLY_PRICE) {
    return { ok: false, error: errorMessage("planPriceInvalid", { min: MIN_MONTHLY_PRICE, max: MAX_MONTHLY_PRICE }) }
  }

  let maxAnimals: number | null = null
  const limitRaw = raw?.maxAnimals
  if (limitRaw !== null && limitRaw !== undefined && limitRaw !== "") {
    const limit = typeof limitRaw === "string" ? Number(limitRaw) : limitRaw
    if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > MAX_PLAN_ANIMALS) {
      return { ok: false, error: errorMessage("planLimitInvalid", { max: MAX_PLAN_ANIMALS }) }
    }
    maxAnimals = limit
  }

  const sortRaw = typeof raw?.sortOrder === "string" ? Number(raw.sortOrder) : raw?.sortOrder
  const sortOrder = typeof sortRaw === "number" && Number.isInteger(sortRaw) ? sortRaw : 0

  return { ok: true, value: { name, description, maxAnimals, monthlyPrice: priceRaw, sortOrder } }
}

export async function createPlan(input: PlanInput, actor: Actor): Promise<SubscriptionPlan> {
  const db = await getDb()
  const now = new Date()
  const doc: Omit<PlanDoc, "_id"> = {
    ...input,
    active: true,
    createdAt: now,
    updatedAt: now,
    updatedBy: { id: actor._id, name: actor.name || "" },
  }
  const result = await db.collection<PlanDoc>(PLANS).insertOne(doc as PlanDoc)
  return hydratePlan({ ...(doc as PlanDoc), _id: result.insertedId })
}

/**
 * Change a plan. Farmers already on it keep the time they paid for; a new price only
 * applies to their next payment, and a lower animal limit only stops them adding more.
 */
export async function updatePlan(id: string, input: Partial<PlanInput> & { active?: boolean }, actor: Actor): Promise<SubscriptionPlan | null> {
  if (!ObjectId.isValid(id)) return null
  const db = await getDb()
  const doc = await db.collection<PlanDoc>(PLANS).findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: { ...input, updatedAt: new Date(), updatedBy: { id: actor._id, name: actor.name || "" } } },
    { returnDocument: "after" }
  )
  return doc ? hydratePlan(doc) : null
}

// ── Farm state ───────────────────────────────────────────────────────

interface FarmSubscriptionDoc {
  _id?: ObjectId
  farmerId: string
  /** The plan last paid for. Null when the farm only ever got time from finance. */
  planId: string | null
  /** That plan's monthly price when it was paid for, frozen for plan-change conversions. */
  monthlyPrice: number | null
  paidUntil: Date | null
  /** Payments already counted into paidUntil. Lets a payment confirmed twice (IPN and callback) only ever extend it once. */
  appliedPayments: string[]
  lastReminderKey?: string | null
  createdAt: Date
  updatedAt: Date
}

let indexesEnsured = false
async function ensureIndexes(db: Db) {
  if (indexesEnsured) return
  try {
    await db.collection(FARM_SUBSCRIPTIONS).createIndex({ farmerId: 1 }, { unique: true })
    await db.collection(PAYMENTS).createIndex({ farmerId: 1, createdAt: -1 })
    await db.collection(PAYMENTS).createIndex({ createdAt: -1 })
    indexesEnsured = true
  } catch (error) {
    console.error("Failed to ensure subscription indexes:", error)
  }
}

async function getFarmSubscriptionDoc(db: Db, farmerId: string): Promise<FarmSubscriptionDoc | null> {
  return withDbRetry(() => db.collection<FarmSubscriptionDoc>(FARM_SUBSCRIPTIONS).findOne({ farmerId }))
}

async function getAccountCreatedAt(db: Db, farmerId: string): Promise<Date | null> {
  if (!ObjectId.isValid(farmerId)) return null
  const user = await withDbRetry(() =>
    db.collection("users").findOne({ _id: new ObjectId(farmerId) }, { projection: { createdAt: 1 } })
  )
  return user?.createdAt ? new Date(user.createdAt) : null
}

function planLimits(plan: SubscriptionPlan | null): PlanLimits | null {
  return plan ? { id: plan._id, name: plan.name, maxAnimals: plan.maxAnimals } : null
}

export async function getFarmSubscriptionState(
  farmerId: string,
  opts: { settings?: SubscriptionSettings; now?: Date } = {}
): Promise<SubscriptionState> {
  const settings = opts.settings ?? (await getSubscriptionSettings())
  if (!settings.enabled) {
    // Nothing is enforced while off, so skip the farm's own reads.
    return computeSubscriptionState({ settings, accountCreatedAt: null, paidUntil: null, plan: null, now: opts.now })
  }
  const db = await getDb()
  const [sub, accountCreatedAt] = await Promise.all([getFarmSubscriptionDoc(db, farmerId), getAccountCreatedAt(db, farmerId)])
  const plan = sub?.planId ? await getPlan(sub.planId) : null
  return computeSubscriptionState({
    settings,
    accountCreatedAt,
    paidUntil: sub?.paidUntil ? new Date(sub.paidUntil) : null,
    plan: planLimits(plan),
    now: opts.now,
  })
}

/**
 * Animals counted against a plan's limit: the farm's animals that are alive, plus its
 * calves that haven't moved to the animals list. Graduating a calf moves it from one
 * count to the other, so it never changes the total.
 *
 * Same legacy owner shapes as animalBelongsToFarm() in lib/farm-access.ts.
 */
export async function getHerdSize(farmerId: string): Promise<number> {
  const db = await getDb()
  const [animals, calves] = await Promise.all([
    withDbRetry(() =>
      db.collection("animals").countDocuments({
        $or: [{ ownerId: farmerId }, { "owner._id": farmerId }, { owner: farmerId }],
        status: { $ne: "Deceased" },
      })
    ),
    withDbRetry(() =>
      db.collection("calves").countDocuments({ farmerId, graduatedAt: { $exists: false }, status: { $ne: "graduated" } })
    ),
  ])
  return animals + calves
}

export interface WriteBlock {
  status: 403
  code: "SUBSCRIPTION_REQUIRED" | "HERD_LIMIT"
  error: string
}

/**
 * Whether `actor` is refused changing this farm's records because the farm's
 * subscription has ended. Null means go ahead.
 *
 * Staff are never blocked. Fails OPEN when the subscription can't be read: wrongly
 * refusing would cost a farmer the record they were entering, while wrongly allowing
 * one write on a lapsed farm costs nothing that matters. (The on-farm location check
 * fails closed for the opposite reason.)
 */
export async function farmWriteBlock(farmerId: string, actor?: { role?: unknown } | null): Promise<WriteBlock | null> {
  if (actor && isStaffRole(actor.role)) return null
  try {
    const state = await getFarmSubscriptionState(farmerId)
    if (!state.readOnly) return null
    return {
      status: 403,
      code: "SUBSCRIPTION_REQUIRED",
      error: errorMessage(actor?.role === "doctor" ? "subscriptionReadOnlyVet" : "subscriptionReadOnly"),
    }
  } catch (error) {
    console.error("Error reading farm subscription (allowing the write):", error)
    return null
  }
}

/**
 * Whether the farm may take on `adding` more animals or calves under its plan.
 * Also refuses when the farm is read-only, so callers need only this one check on create.
 */
export async function herdLimitBlock(farmerId: string, actor?: { role?: unknown } | null, adding = 1): Promise<WriteBlock | null> {
  if (actor && isStaffRole(actor.role)) return null
  try {
    const state = await getFarmSubscriptionState(farmerId)
    if (state.readOnly) {
      return {
        status: 403,
        code: "SUBSCRIPTION_REQUIRED",
        error: errorMessage(actor?.role === "doctor" ? "subscriptionReadOnlyVet" : "subscriptionReadOnly"),
      }
    }
    if (state.maxAnimals == null) return null
    const herd = await getHerdSize(farmerId)
    if (herdAllows(herd, state.maxAnimals, adding)) return null
    return {
      status: 403,
      code: "HERD_LIMIT",
      error: errorMessage("herdLimitReached", { plan: state.planName || "", max: state.maxAnimals }),
    }
  } catch (error) {
    console.error("Error checking the herd limit (allowing the write):", error)
    return null
  }
}

// ── Payments ─────────────────────────────────────────────────────────

export type SubscriptionPaymentStatus = "pending" | "completed" | "failed" | "reversed"

export interface SubscriptionPaymentDoc {
  _id: ObjectId
  /** A Pesapal payment, or a change finance made by hand (no money involved). */
  kind: "payment" | "adjustment"
  farmerId: string
  farmerName: string
  phone: string | null
  planId: string | null
  planName: string | null
  months: number | null
  /** The plan's monthly price at the time, frozen. */
  monthlyPrice: number | null
  amount: number
  currency: "RWF"
  status: SubscriptionPaymentStatus
  /** Whether this payment has been counted into the farm's paid-until date. */
  applied: boolean
  pesapalOrderTrackingId?: string | null
  confirmationCode?: string | null
  paymentMethod?: string | null
  periodStart: Date | null
  periodEnd: Date | null
  /** Adjustments: days added (or taken off, when negative), why, and by whom. */
  days?: number
  reason?: string
  by?: { id: string; name: string }
  createdAt: Date
  updatedAt: Date
  paidAt: Date | null
}

export interface SubscriptionPaymentView {
  _id: string
  kind: "payment" | "adjustment"
  farmerId: string
  farmerName: string
  phone: string | null
  planName: string | null
  months: number | null
  amount: number
  status: SubscriptionPaymentStatus
  paymentMethod: string | null
  confirmationCode: string | null
  periodStart: string | null
  periodEnd: string | null
  days: number | null
  reason: string | null
  byName: string | null
  createdAt: string
  paidAt: string | null
}

export function paymentView(doc: SubscriptionPaymentDoc): SubscriptionPaymentView {
  const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null)
  return {
    _id: doc._id.toString(),
    kind: doc.kind,
    farmerId: doc.farmerId,
    farmerName: doc.farmerName,
    phone: doc.phone ?? null,
    planName: doc.planName ?? null,
    months: doc.months ?? null,
    amount: doc.amount,
    status: doc.status,
    paymentMethod: doc.paymentMethod ?? null,
    confirmationCode: doc.confirmationCode ?? null,
    periodStart: iso(doc.periodStart),
    periodEnd: iso(doc.periodEnd),
    days: typeof doc.days === "number" ? doc.days : null,
    reason: doc.reason ?? null,
    byName: doc.by?.name ?? null,
    createdAt: new Date(doc.createdAt).toISOString(),
    paidAt: iso(doc.paidAt),
  }
}

export async function getPayment(id: string): Promise<SubscriptionPaymentDoc | null> {
  if (!ObjectId.isValid(id)) return null
  const db = await getDb()
  return withDbRetry(() => db.collection<SubscriptionPaymentDoc>(PAYMENTS).findOne({ _id: new ObjectId(id) }))
}

export async function listFarmerPayments(farmerId: string, limit = 50): Promise<SubscriptionPaymentView[]> {
  const db = await getDb()
  const docs = await withDbRetry(() =>
    db
      .collection<SubscriptionPaymentDoc>(PAYMENTS)
      // A payment the farmer started and walked away from isn't history worth showing.
      .find({ farmerId, $or: [{ kind: "adjustment" }, { status: { $ne: "pending" } }] })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray()
  )
  return docs.map(paymentView)
}

export async function listPayments(from: Date, to: Date, limit = 500): Promise<SubscriptionPaymentView[]> {
  const db = await getDb()
  const docs = await withDbRetry(() =>
    db
      .collection<SubscriptionPaymentDoc>(PAYMENTS)
      .find({ createdAt: { $gte: from, $lte: to } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray()
  )
  return docs.map(paymentView)
}

export type CheckoutRefusal = "subscriptionsOff" | "planNotAvailable" | "invalidMonths" | "planTooSmall"

/**
 * Create a payment waiting for Pesapal. The amount is the plan's current price times
 * the months, worked out here - never taken from the request.
 */
export async function createPendingPayment(
  farmer: { _id: string; name?: string; phone?: string | null },
  planId: string,
  months: unknown
): Promise<{ ok: true; payment: SubscriptionPaymentDoc; plan: SubscriptionPlan } | { ok: false; error: string; code: CheckoutRefusal }> {
  const settings = await getSubscriptionSettings()
  if (!settings.enabled) return { ok: false, error: errorMessage("subscriptionsOff"), code: "subscriptionsOff" }
  if (!isAllowedMonths(months)) {
    return { ok: false, error: errorMessage("invalidMonths", { months: ALLOWED_MONTHS.join(", ") }), code: "invalidMonths" }
  }
  const plan = await getPlan(planId)
  if (!plan || !plan.active) return { ok: false, error: errorMessage("planNotAvailable"), code: "planNotAvailable" }

  const herd = await getHerdSize(farmer._id)
  if (!planFitsHerd(plan.maxAnimals, herd)) {
    return { ok: false, error: errorMessage("planTooSmall", { count: herd, max: plan.maxAnimals ?? 0 }), code: "planTooSmall" }
  }

  const db = await getDb()
  await ensureIndexes(db)
  const now = new Date()
  const payment: Omit<SubscriptionPaymentDoc, "_id"> = {
    kind: "payment",
    farmerId: farmer._id,
    farmerName: farmer.name || "",
    phone: farmer.phone || null,
    planId: plan._id,
    planName: plan.name,
    months,
    monthlyPrice: plan.monthlyPrice,
    amount: plan.monthlyPrice * months,
    currency: "RWF",
    status: "pending",
    applied: false,
    pesapalOrderTrackingId: null,
    periodStart: null,
    periodEnd: null,
    createdAt: now,
    updatedAt: now,
    paidAt: null,
  }
  const result = await db.collection<SubscriptionPaymentDoc>(PAYMENTS).insertOne(payment as SubscriptionPaymentDoc)
  return { ok: true, payment: { ...(payment as SubscriptionPaymentDoc), _id: result.insertedId }, plan }
}

export async function attachPesapalTracking(paymentId: ObjectId, orderTrackingId: string): Promise<void> {
  const db = await getDb()
  await db
    .collection<SubscriptionPaymentDoc>(PAYMENTS)
    .updateOne({ _id: paymentId }, { $set: { pesapalOrderTrackingId: orderTrackingId, updatedAt: new Date() } })
}

/** A payment Pesapal never got: there is nothing for the farmer to come back to. */
export async function abandonPayment(paymentId: ObjectId): Promise<void> {
  const db = await getDb()
  await db
    .collection<SubscriptionPaymentDoc>(PAYMENTS)
    .updateOne({ _id: paymentId, status: "pending" }, { $set: { status: "failed", updatedAt: new Date() } })
}

export interface GatewayResult {
  /** Pesapal's payment_status_description, upper-cased: COMPLETED, FAILED, INVALID, REVERSED or PENDING. */
  status: string
  amount: number | null
  currency: string | null
  confirmationCode: string | null
  paymentMethod: string | null
  orderTrackingId: string
}

/**
 * Act on what Pesapal says about a subscription payment. Called by the IPN and by the
 * farmer's return from Pesapal, which can race, and either can repeat - every step is
 * safe to run twice. Returns the payment's status afterwards.
 */
export async function settleSubscriptionPayment(payment: SubscriptionPaymentDoc, gateway: GatewayResult): Promise<SubscriptionPaymentStatus> {
  const status = gateway.status.toUpperCase()
  if (status === "COMPLETED") return completePayment(payment, gateway)
  if (status === "REVERSED") return reversePayment(payment)
  if (status === "FAILED" || status === "INVALID") {
    const db = await getDb()
    // Only from pending: Pesapal lets the farmer try again on the same order, so a
    // failure can be followed by success, but never the other way round.
    await db
      .collection<SubscriptionPaymentDoc>(PAYMENTS)
      .updateOne({ _id: payment._id, status: "pending" }, { $set: { status: "failed", updatedAt: new Date() } })
    return payment.status === "pending" ? "failed" : payment.status
  }
  return payment.status
}

async function completePayment(payment: SubscriptionPaymentDoc, gateway: GatewayResult): Promise<SubscriptionPaymentStatus> {
  const db = await getDb()
  const payments = db.collection<SubscriptionPaymentDoc>(PAYMENTS)

  // The amount Pesapal took must be the amount this payment is for. Anything else is
  // left pending for someone to look at rather than granting time that wasn't paid for.
  const currencyOk = !gateway.currency || gateway.currency.toUpperCase() === payment.currency
  if (gateway.amount == null || Math.round(gateway.amount) !== payment.amount || !currencyOk) {
    throw new Error(
      `Subscription payment ${payment._id} amount mismatch: expected ${payment.amount} ${payment.currency}, Pesapal reported ${gateway.amount} ${gateway.currency}`
    )
  }

  const now = new Date()
  const claimed = await payments.findOneAndUpdate(
    { _id: payment._id, status: { $in: ["pending", "failed"] } },
    {
      $set: {
        status: "completed",
        paidAt: now,
        updatedAt: now,
        confirmationCode: gateway.confirmationCode,
        paymentMethod: gateway.paymentMethod,
        pesapalOrderTrackingId: gateway.orderTrackingId,
      },
    },
    { returnDocument: "after" }
  )
  const current = claimed ?? (await payments.findOne({ _id: payment._id }))
  if (!current || current.status !== "completed") return current?.status ?? payment.status
  // Already counted - a repeat of the same confirmation.
  if (current.applied) return "completed"

  const period = await applyPeriod(db, current)
  await payments.updateOne(
    { _id: current._id },
    {
      $set: {
        applied: true,
        updatedAt: new Date(),
        // Only the call that counted it knows its period. A racing call that found it
        // already counted (the IPN and the farmer's return at the same moment) must not
        // overwrite those dates with its own guess.
        ...(period.newlyApplied ? { periodStart: period.start, periodEnd: period.end } : {}),
      },
    }
  )

  await recordIncome({
    sourceType: "subscription",
    sourceId: current._id.toString(),
    grossAmount: current.amount,
    // Vettrack keeps all of it - there is no seller on the other side.
    platformRevenue: current.amount,
    buyerName: current.farmerName,
    buyerPhone: current.phone,
    reference: `${current.planName ?? "Subscription"} × ${current.months ?? 1} mo`,
    occurredAt: current.paidAt ?? now,
  })

  if (period.newlyApplied) {
    await notifyFarmer(current.farmerId, "subscriptionPaid", { plan: current.planName ?? "", date: formatDay(period.end) })
  }
  return "completed"
}

/**
 * Count a completed payment into the farm's paid-until date, once.
 *
 * Read, work out the new period, then write only if paidUntil is still what was read
 * and this payment isn't already counted - two payments confirming at the same moment
 * can't both build on the same old date. A conflict just reads again.
 */
async function applyPeriod(db: Db, payment: SubscriptionPaymentDoc): Promise<{ start: Date; end: Date; newlyApplied: boolean }> {
  await ensureIndexes(db)
  const subs = db.collection<FarmSubscriptionDoc>(FARM_SUBSCRIPTIONS)
  const id = payment._id.toString()
  const settings = await getSubscriptionSettings()
  const accountCreatedAt = await getAccountCreatedAt(db, payment.farmerId)

  for (let attempt = 0; attempt < 5; attempt++) {
    const sub = await subs.findOne({ farmerId: payment.farmerId })
    if (sub?.appliedPayments?.includes(id)) {
      return { start: payment.periodStart ?? new Date(), end: sub.paidUntil ?? new Date(), newlyApplied: false }
    }

    const now = new Date()
    const period = periodFor({
      now,
      // Paying before subscriptions are switched on still starts the time now.
      trialEndsAt: settings.enabled ? trialEndFor(settings, accountCreatedAt, now) : null,
      paidUntil: sub?.paidUntil ? new Date(sub.paidUntil) : null,
      currentPlanId: sub?.planId ?? null,
      currentMonthlyPrice: sub?.monthlyPrice ?? null,
      newPlanId: payment.planId!,
      newMonthlyPrice: payment.monthlyPrice!,
      months: payment.months ?? 1,
    })

    try {
      const result = await subs.updateOne(
        { farmerId: payment.farmerId, paidUntil: sub?.paidUntil ?? null, appliedPayments: { $ne: id } },
        {
          $set: { planId: payment.planId, monthlyPrice: payment.monthlyPrice, paidUntil: period.end, updatedAt: now },
          $push: { appliedPayments: id },
          $setOnInsert: { createdAt: now },
        },
        // Insert only when the farm has no document yet. Otherwise a stale read simply
        // matches nothing and the loop reads again.
        { upsert: !sub }
      )
      if (result.modifiedCount === 1 || result.upsertedCount === 1) {
        return { start: period.start, end: period.end, newlyApplied: true }
      }
    } catch (error: any) {
      // The upsert lost a race with another write creating the farm's document.
      if (error?.code !== 11000) throw error
    }
  }
  throw new Error(`Could not apply subscription payment ${id}: the farm's subscription kept changing`)
}

/** Pesapal reversed a payment it had confirmed: stop counting the money and take the time back. */
async function reversePayment(payment: SubscriptionPaymentDoc): Promise<SubscriptionPaymentStatus> {
  const db = await getDb()
  const reversed = await db
    .collection<SubscriptionPaymentDoc>(PAYMENTS)
    .findOneAndUpdate(
      { _id: payment._id, status: "completed" },
      { $set: { status: "reversed", updatedAt: new Date() } },
      { returnDocument: "after" }
    )
  if (!reversed) return payment.status === "completed" ? "reversed" : payment.status

  await reverseIncome("subscription", payment._id.toString())
  if (reversed.applied && reversed.periodStart && reversed.periodEnd) {
    const ms = new Date(reversed.periodEnd).getTime() - new Date(reversed.periodStart).getTime()
    await shiftPaidUntil(db, reversed.farmerId, -ms)
  }
  return "reversed"
}

/** Move a farm's paid-until date by `ms`, with the same read-then-guarded-write as applyPeriod. */
async function shiftPaidUntil(db: Db, farmerId: string, ms: number, floor: Date = new Date()): Promise<Date> {
  await ensureIndexes(db)
  const subs = db.collection<FarmSubscriptionDoc>(FARM_SUBSCRIPTIONS)
  for (let attempt = 0; attempt < 5; attempt++) {
    const sub = await subs.findOne({ farmerId })
    const now = new Date()
    const current = sub?.paidUntil ? new Date(sub.paidUntil) : null
    // Adding time to a farm whose paid time has run out (or never existed) starts from
    // `floor` - now, or the end of the trial - not from a date in the past.
    const from = ms > 0 ? (current && current > floor ? current : floor) : current ?? now
    const next = new Date(from.getTime() + ms)
    try {
      const result = await subs.updateOne(
        { farmerId, paidUntil: sub?.paidUntil ?? null },
        {
          $set: { paidUntil: next, updatedAt: now },
          $setOnInsert: { createdAt: now, planId: null, monthlyPrice: null, appliedPayments: [] },
        },
        { upsert: !sub }
      )
      if (result.matchedCount === 1 || result.upsertedCount === 1) return next
    } catch (error: any) {
      if (error?.code !== 11000) throw error
    }
  }
  throw new Error(`Could not change the paid-until date for farm ${farmerId}`)
}

/**
 * Finance adds days to a farm's time (a farmer who paid in cash, a goodwill extension)
 * or takes them off. Recorded as an adjustment with the reason, so the payments list
 * shows every change to a farm's end date. No money moves.
 */
export async function adjustSubscription(
  farmerId: string,
  daysRaw: unknown,
  reasonRaw: unknown,
  actor: Actor
): Promise<{ ok: true; paidUntil: Date } | { ok: false; error: string }> {
  const days = typeof daysRaw === "string" ? Number(daysRaw) : daysRaw
  if (typeof days !== "number" || !Number.isInteger(days) || days === 0 || Math.abs(days) > MAX_ADJUST_DAYS) {
    return { ok: false, error: errorMessage("adjustDaysInvalid", { max: MAX_ADJUST_DAYS }) }
  }
  const reason = typeof reasonRaw === "string" ? reasonRaw.trim().slice(0, 300) : ""
  if (!reason) return { ok: false, error: errorMessage("adjustReasonRequired") }
  if (!ObjectId.isValid(farmerId)) return { ok: false, error: errorMessage("invalidId") }

  const db = await getDb()
  const farmer = await db
    .collection("users")
    .findOne({ _id: new ObjectId(farmerId), role: "farmer" }, { projection: { name: 1, phone: 1, createdAt: 1 } })
  if (!farmer) return { ok: false, error: errorMessage("invalidId") }

  const settings = await getSubscriptionSettings()
  const now = new Date()
  // Extra days go after the trial too, so extending a farmer mid-trial isn't wasted.
  const trialEnd = settings.enabled ? trialEndFor(settings, farmer.createdAt ? new Date(farmer.createdAt) : null, now) : now
  const floor = trialEnd > now ? trialEnd : now
  const before = (await getFarmSubscriptionDoc(db, farmerId))?.paidUntil ?? null
  const paidUntil = await shiftPaidUntil(db, farmerId, days * 86_400_000, floor)

  await db.collection<SubscriptionPaymentDoc>(PAYMENTS).insertOne({
    kind: "adjustment",
    farmerId,
    farmerName: farmer.name || "",
    phone: farmer.phone || null,
    planId: null,
    planName: null,
    months: null,
    monthlyPrice: null,
    amount: 0,
    currency: "RWF",
    status: "completed",
    applied: true,
    periodStart: before ? new Date(before) : null,
    periodEnd: paidUntil,
    days,
    reason,
    by: { id: actor._id, name: actor.name || "" },
    createdAt: now,
    updatedAt: now,
    paidAt: null,
  } as SubscriptionPaymentDoc)

  if (days > 0) await notifyFarmer(farmerId, "subscriptionExtended", { date: formatDay(paidUntil) })
  return { ok: true, paidUntil }
}

// ── Farmer and finance views ─────────────────────────────────────────

export interface FarmerSubscriptionOverview {
  enabled: boolean
  trialDays: number
  state: SubscriptionStateView
  plans: (Omit<SubscriptionPlan, "createdAt" | "updatedAt">)[]
  herdSize: number
  /** What the farmer last paid per month, for showing how a plan change converts their remaining days. */
  currentMonthlyPrice: number | null
  payments: SubscriptionPaymentView[]
}

/** Everything the farmer's Subscription page shows. */
export async function getFarmerSubscriptionOverview(farmerId: string): Promise<FarmerSubscriptionOverview> {
  const settings = await getSubscriptionSettings()
  const db = await getDb()
  const [state, plans, herdSize, sub, payments] = await Promise.all([
    getFarmSubscriptionState(farmerId, { settings }),
    listPlans(),
    getHerdSize(farmerId),
    getFarmSubscriptionDoc(db, farmerId),
    listFarmerPayments(farmerId),
  ])
  return {
    enabled: settings.enabled,
    trialDays: settings.trialDays,
    state: stateView(state),
    plans: plans.map(({ createdAt: _c, updatedAt: _u, ...plan }) => plan),
    herdSize,
    currentMonthlyPrice: sub?.monthlyPrice ?? null,
    payments,
  }
}

export interface FarmerSubscriptionRow {
  farmerId: string
  name: string
  phone: string
  district: string
  accountStatus: string
  herdSize: number
  state: SubscriptionStateView
}

/** Every farmer with their subscription state and herd size, for the finance screen. */
export async function listFarmerSubscriptions(): Promise<{ rows: FarmerSubscriptionRow[]; settings: SubscriptionSettingsView }> {
  const db = await getDb()
  const settings = await getSubscriptionSettings()
  const [farmers, subs, plans, animalCounts, calfCounts] = await Promise.all([
    db
      .collection("users")
      .find({ role: "farmer" })
      .project({ name: 1, phone: 1, district: 1, status: 1, createdAt: 1 })
      .toArray(),
    db.collection<FarmSubscriptionDoc>(FARM_SUBSCRIPTIONS).find({}).toArray(),
    listPlans({ includeArchived: true }),
    db
      .collection("animals")
      .aggregate<{ _id: string | null; count: number }>([
        { $match: { status: { $ne: "Deceased" } } },
        {
          $group: {
            _id: {
              $convert: {
                input: { $ifNull: ["$ownerId", { $ifNull: ["$owner._id", "$owner"] }] },
                to: "string",
                onError: null,
                onNull: null,
              },
            },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    db
      .collection("calves")
      .aggregate<{ _id: string | null; count: number }>([
        { $match: { graduatedAt: { $exists: false }, status: { $ne: "graduated" } } },
        { $group: { _id: "$farmerId", count: { $sum: 1 } } },
      ])
      .toArray(),
  ])

  const subByFarmer = new Map(subs.map((s) => [s.farmerId, s]))
  const planById = new Map(plans.map((p) => [p._id, p]))
  const herd = new Map<string, number>()
  for (const row of [...animalCounts, ...calfCounts]) {
    if (row._id) herd.set(String(row._id), (herd.get(String(row._id)) ?? 0) + row.count)
  }

  const now = new Date()
  const rows = farmers.map((f) => {
    const farmerId = f._id.toString()
    const sub = subByFarmer.get(farmerId)
    const plan = sub?.planId ? planById.get(sub.planId) ?? null : null
    const state = computeSubscriptionState({
      settings,
      accountCreatedAt: f.createdAt ? new Date(f.createdAt) : null,
      paidUntil: sub?.paidUntil ? new Date(sub.paidUntil) : null,
      plan: planLimits(plan),
      now,
    })
    return {
      farmerId,
      name: f.name || "",
      phone: f.phone || "",
      district: f.district || "",
      accountStatus: f.status || "",
      herdSize: herd.get(farmerId) ?? 0,
      state: stateView(state),
    }
  })
  return { rows, settings }
}

export interface SubscriptionSwitchStatus {
  enabled: boolean
  firstEnabledAt: string | null
  trialDays: number
  updatedAt: string | null
  updatedByName: string | null
  activePlans: number
  farmers: number
  /** Farmers who are read-only now - or would be the moment it's switched on. */
  readOnlyNow: number
}

/** What the superadmin's on/off switch shows, including what switching on would do right now. */
export async function getSubscriptionSwitchStatus(): Promise<SubscriptionSwitchStatus> {
  const db = await getDb()
  const settings = await getSubscriptionSettings()
  const now = new Date()
  // Counted as if on, from the date the switch would record if flipped now.
  const asIfOn: SubscriptionSettings = { enabled: true, firstEnabledAt: settings.firstEnabledAt ?? now, trialDays: settings.trialDays }
  const [plans, farmers, subs] = await Promise.all([
    listPlans(),
    db.collection("users").find({ role: "farmer" }).project({ createdAt: 1 }).toArray(),
    db.collection<FarmSubscriptionDoc>(FARM_SUBSCRIPTIONS).find({}, { projection: { farmerId: 1, paidUntil: 1 } }).toArray(),
  ])
  const paidUntil = new Map(subs.map((s) => [s.farmerId, s.paidUntil ? new Date(s.paidUntil) : null]))
  const readOnlyNow = farmers.filter(
    (f) =>
      computeSubscriptionState({
        settings: asIfOn,
        accountCreatedAt: f.createdAt ? new Date(f.createdAt) : null,
        paidUntil: paidUntil.get(f._id.toString()) ?? null,
        plan: null,
        now,
      }).readOnly
  ).length
  return {
    enabled: settings.enabled,
    firstEnabledAt: settings.firstEnabledAt?.toISOString() ?? null,
    trialDays: settings.trialDays,
    updatedAt: settings.updatedAt?.toISOString() ?? null,
    updatedByName: settings.updatedByName,
    activePlans: plans.length,
    farmers: farmers.length,
    readOnlyNow,
  }
}

// ── Notifications and reminders ──────────────────────────────────────

function notificationDoc(farmerId: string, id: NotificationId, params: NotificationParams) {
  return {
    ...notificationText(id, params),
    type: "account",
    priority: id === "subscriptionEnded" || id === "trialEnded" ? "high" : "normal",
    read: false,
    deletedBy: [],
    userId: new ObjectId(farmerId),
    actionUrl: "/farmer/subscription",
    expiresAt: new Date(Date.now() + 30 * 86_400_000),
    createdAt: new Date(),
  }
}

async function notifyFarmer(farmerId: string, id: NotificationId, params: NotificationParams) {
  try {
    if (!ObjectId.isValid(farmerId)) return
    await insertNotification(await getDb(), notificationDoc(farmerId, id, params))
  } catch (error) {
    // A missing notification must never undo the payment it accompanies.
    console.error("Failed to send subscription notification:", error)
  }
}

/**
 * Remind farmers before their trial or paid time ends, and tell them when it has.
 * Run once a day by the cron; `lastReminderKey` (the end date plus the milestone) means
 * a second run the same day, or a retry, sends nothing new.
 */
export async function sendSubscriptionReminders(now: Date = new Date()): Promise<{ sent: number }> {
  const settings = await getSubscriptionSettings()
  if (!settings.enabled) return { sent: 0 }

  const db = await getDb()
  await ensureIndexes(db)
  const [farmers, subs] = await Promise.all([
    db
      .collection("users")
      // Suspended and deactivated farmers can't sign in to renew.
      .find({ role: "farmer", status: { $nin: ["suspended", "inactive"] } })
      .project({ createdAt: 1 })
      .toArray(),
    db.collection<FarmSubscriptionDoc>(FARM_SUBSCRIPTIONS).find({}).toArray(),
  ])
  const subByFarmer = new Map(subs.map((s) => [s.farmerId, s]))

  const notifications: ReturnType<typeof notificationDoc>[] = []
  const keys: { farmerId: string; key: string }[] = []

  for (const farmer of farmers) {
    const farmerId = farmer._id.toString()
    const sub = subByFarmer.get(farmerId)
    const state = computeSubscriptionState({
      settings,
      accountCreatedAt: farmer.createdAt ? new Date(farmer.createdAt) : null,
      paidUntil: sub?.paidUntil ? new Date(sub.paidUntil) : null,
      plan: null,
      now,
    })
    if (!state.endsAt || state.daysLeft == null) continue
    const milestone = reminderMilestone(state.daysLeft)
    if (milestone == null) continue

    const key = `${state.endsAt.toISOString()}|${milestone}`
    if (sub?.lastReminderKey === key) continue

    const onTrial = !state.paidUntil || state.paidUntil <= (state.trialEndsAt ?? now)
    const date = formatDay(state.endsAt)
    const id: NotificationId =
      milestone === 0
        ? onTrial ? "trialEnded" : "subscriptionEnded"
        : milestone === 1
          ? onTrial ? "trialEndingOneDay" : "subscriptionEndingOneDay"
          : onTrial ? "trialEnding" : "subscriptionEnding"
    notifications.push(notificationDoc(farmerId, id, { days: milestone, date }))
    keys.push({ farmerId, key })
  }

  if (notifications.length === 0) return { sent: 0 }
  await insertNotifications(db, notifications)
  const at = new Date()
  await db.collection<FarmSubscriptionDoc>(FARM_SUBSCRIPTIONS).bulkWrite(
    keys.map(({ farmerId, key }) => ({
      updateOne: {
        filter: { farmerId },
        update: {
          $set: { lastReminderKey: key, updatedAt: at },
          $setOnInsert: { createdAt: at, planId: null, monthlyPrice: null, paidUntil: null, appliedPayments: [] },
        },
        upsert: true,
      },
    })),
    { ordered: false }
  )
  return { sent: notifications.length }
}
