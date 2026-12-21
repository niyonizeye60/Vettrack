import { ObjectId, type Db } from "mongodb"
import { loadFarmPnl } from "./farm-pnl"
import { kigaliToday } from "./product-rules"

/**
 * A farm's year, told in a few numbers, for /farmer/year-review.
 *
 * The money and the record counts come from loadFarmPnl over the same days, so they
 * match what the Reports page says for that range. A year still running is counted
 * up to today. Calves count by birth date, illness by diagnosis date, consultations by
 * the day they were booked - the same fields the dashboard's day summary uses.
 */
export interface FarmYearReview {
  year: number
  /** The last day counted: 31 December, or today while the year is still running. */
  through: string
  partial: boolean
  milk: {
    liters: number
    soldLiters: number
    homeLiters: number
    /** Days with any milk recorded. */
    days: number
    cows: number
    /** Litres per month, January first. */
    byMonth: number[]
    bestCow: { name: string | null; liters: number } | null
    /** 1-12. */
    bestMonth: { month: number; liters: number } | null
    bestDay: { date: string; liters: number } | null
  }
  breeding: { calvesBorn: number; heifers: number; bulls: number; inseminations: number; heats: number }
  health: { vaccinations: number; cases: number; recovered: number; treatments: number }
  vets: { consultations: number; names: string[] }
  money: {
    income: number
    /** Expenses and the budgeted milking-supplies loss together, as the dashboard shows them. */
    expenses: number
    net: number
    /** Keys are the report's field names, so `farmer.<key>` translates them. */
    topIncome: { key: string; amount: number } | null
    topExpense: { key: string; amount: number } | null
  }
  /** Animals on the farm now (not at the end of that year: the herd has no history). */
  animals: number
  /** Nothing recorded in the year at all: the page shows how to start instead. */
  empty: boolean
}

const round1 = (n: number) => Math.round(n * 10) / 10
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0)

function largest(entries: [string, number][]): { key: string; amount: number } | null {
  let best: { key: string; amount: number } | null = null
  for (const [key, amount] of entries) {
    if (key !== "total" && amount > 0 && (!best || amount > best.amount)) best = { key, amount }
  }
  return best
}

function maxEntry<K>(map: Map<K, number>): [K, number] | null {
  let best: [K, number] | null = null
  for (const entry of map) if (entry[1] > 0 && (!best || entry[1] > best[1])) best = entry
  return best
}

/** The first year a review can be asked for: before it there were no farm records. */
export const FIRST_REVIEW_YEAR = 2025

function isEmptyReview(r: Omit<FarmYearReview, "empty">): boolean {
  return (
    r.milk.liters === 0 &&
    r.breeding.calvesBorn + r.breeding.inseminations + r.breeding.heats === 0 &&
    r.health.vaccinations + r.health.cases + r.health.treatments === 0 &&
    r.vets.consultations === 0 &&
    r.money.income === 0 &&
    r.money.expenses === 0
  )
}

export async function buildFarmYearReview(
  db: Db,
  farmerId: string,
  year: number,
  today: string = kigaliToday()
): Promise<FarmYearReview> {
  const start = `${year}-01-01`
  const yearEnd = `${year}-12-31`
  const through = today < yearEnd ? today : yearEnd
  // Kigali is UTC+2 all year; consultations carry a timestamp, not a day.
  const startAt = new Date(`${start}T00:00:00+02:00`)
  const endAt = new Date(`${through}T23:59:59.999+02:00`)
  const days = { $gte: start, $lte: through }

  const [pnl, calves, cases, recovered, consultations, grants, animals] = await Promise.all([
    loadFarmPnl(db, farmerId, start, through),
    db.collection("calves").find({ farmerId, birthDate: days }, { projection: { gender: 1 } }).toArray(),
    db.collection("disease_records").countDocuments({ farmerId, diagnosedDate: days }),
    db.collection("disease_records").countDocuments({ farmerId, resolvedDate: days }),
    db
      .collection("consultations")
      .find(
        { farmerId, createdAt: { $gte: startAt, $lte: endAt }, status: { $regex: /^(accepted|completed)$/i } },
        { projection: { doctor: 1 } }
      )
      .toArray(),
    db.collection("farm_vet_grants").find({ farmerId, status: "active" }, { projection: { vetId: 1 } }).toArray(),
    // Same owner match as getAnimals: older animals carry the owner differently.
    db.collection("animals").countDocuments({ $or: [{ ownerId: farmerId }, { "owner._id": farmerId }, { owner: farmerId }] }),
  ])
  const { milkRecords, vaccinationRecords, treatmentDoses, inseminationRecords, heatRecords } = pnl.records

  // ---- Milk ----
  const byMonth = Array.from({ length: 12 }, () => 0)
  const byDay = new Map<string, number>()
  const byCow = new Map<string, number>()
  const cowNames = new Map<string, string>()
  let liters = 0
  let soldLiters = 0
  let homeLiters = 0
  for (const r of milkRecords) {
    const l = num(r.liters)
    liters += l
    soldLiters += num(r.soldLiters)
    homeLiters += num(r.homeConsumption)
    const date = typeof r.date === "string" ? r.date : ""
    const month = Number(date.slice(5, 7))
    if (month >= 1 && month <= 12) byMonth[month - 1] += l
    if (date) byDay.set(date, (byDay.get(date) || 0) + l)
    const cow = r.cowId ? String(r.cowId) : r.cowName ? `name:${r.cowName}` : null
    if (cow) {
      byCow.set(cow, (byCow.get(cow) || 0) + l)
      if (r.cowName) cowNames.set(cow, String(r.cowName))
    }
  }
  const bestCow = maxEntry(byCow)
  const bestDay = maxEntry(byDay)
  const bestMonthIndex = byMonth.reduce((best, l, i) => (l > 0 && (best < 0 || l > byMonth[best]) ? i : best), -1)

  // ---- Health ----
  // A treatment course is logged one dose per session: count courses, not doses.
  const courses = new Set(treatmentDoses.map((d) => `${d.animalId}:${d.diseaseRecordId}`))

  // ---- Vets: most consultations first, then the farm's own vets ----
  const consultsByVet = new Map<string, number>()
  for (const c of consultations) {
    const id = c.doctor ? String(c.doctor) : ""
    if (ObjectId.isValid(id)) consultsByVet.set(id, (consultsByVet.get(id) || 0) + 1)
  }
  const vetIds = [
    ...Array.from(consultsByVet.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id),
    ...grants.map((g) => String(g.vetId)).filter((id) => ObjectId.isValid(id) && !consultsByVet.has(id)),
  ].slice(0, 4)
  const vetUsers = vetIds.length
    ? await db
        .collection("users")
        .find({ _id: { $in: vetIds.map((id) => new ObjectId(id)) } }, { projection: { name: 1 } })
        .toArray()
    : []
  const nameById = new Map(vetUsers.map((u) => [String(u._id), typeof u.name === "string" ? u.name.trim() : ""]))
  const names = vetIds.map((id) => nameById.get(id)).filter((n): n is string => !!n)

  const review: Omit<FarmYearReview, "empty"> = {
    year,
    through,
    partial: through < yearEnd,
    milk: {
      liters: round1(liters),
      soldLiters: round1(soldLiters),
      homeLiters: round1(homeLiters),
      days: Array.from(byDay.values()).filter((l) => l > 0).length,
      cows: byCow.size,
      byMonth: byMonth.map(round1),
      bestCow: bestCow ? { name: cowNames.get(bestCow[0]) ?? null, liters: round1(bestCow[1]) } : null,
      bestMonth: bestMonthIndex >= 0 ? { month: bestMonthIndex + 1, liters: round1(byMonth[bestMonthIndex]) } : null,
      bestDay: bestDay ? { date: bestDay[0], liters: round1(bestDay[1]) } : null,
    },
    breeding: {
      calvesBorn: calves.length,
      heifers: calves.filter((c) => /^f/i.test(String(c.gender || ""))).length,
      bulls: calves.filter((c) => /^m/i.test(String(c.gender || ""))).length,
      inseminations: inseminationRecords.length,
      heats: heatRecords.length,
    },
    health: {
      vaccinations: vaccinationRecords.length,
      cases,
      recovered,
      treatments: courses.size,
    },
    vets: { consultations: consultations.length, names },
    money: {
      income: pnl.income.total,
      expenses: pnl.expenses.total + pnl.expectedLoss.total,
      net: pnl.netResult,
      topIncome: largest(Object.entries(pnl.income)),
      topExpense: largest([...Object.entries(pnl.expenses), ["milkingSuppliesCosts", pnl.expectedLoss.milkingSuppliesCosts]]),
    },
    animals,
  }
  return { ...review, empty: isEmptyReview(review) }
}
