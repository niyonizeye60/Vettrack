/**
 * The occasions Vettrack marks through the year, and which one (if any) is on today.
 *
 * Pure and dependency-free, so the greeting banner, the superadmin Settings card and
 * /api/system/season all read the same calendar. Dates are Kigali calendar days,
 * yyyy-mm-dd, inclusive. Whether each occasion shows is a superadmin switch
 * (lib/seasonal-settings.ts); `defaultOn` applies until someone flips it.
 *
 * Kwibuka works the other way round from the rest. From 7 April to 3 July - the 100
 * days of commemoration, which end on Liberation Day - nothing festive or national
 * shows, whatever is switched on, and the commemoration week itself gets a quiet
 * remembrance message instead (off until a superadmin switches it on). A festive
 * occasion added later that can land in April (Easter, Eid) is covered by that rule.
 */

export const SEASON_IDS = ["christmas", "newYear", "heroes", "kwibuka", "liberation", "umuganura"] as const
export type SeasonId = (typeof SEASON_IDS)[number]

/** festive: lights and colour. national: the flag, calm. remembrance: plain, no decoration. */
export type SeasonMood = "festive" | "national" | "remembrance"

/** What a superadmin can switch: every season, plus the farmer's year in review. */
export const OCCASION_IDS = [...SEASON_IDS, "yearReview"] as const
export type OccasionId = (typeof OCCASION_IDS)[number]

export interface DayWindow {
  start: string
  end: string
}

export interface ActiveSeason extends DayWindow {
  id: SeasonId
  mood: SeasonMood
  /** The number in the greeting: the new year, or the anniversary (Kwibuka 33). Null if none. */
  number: number | null
}

/** What /api/system/season answers. */
export interface SeasonToday {
  today: string
  season: ActiveSeason | null
  /** The year farmers are invited to look back on, or null outside its window or when off. */
  yearReview: number | null
}

interface SeasonDef {
  id: SeasonId
  mood: SeasonMood
  defaultOn: boolean
  /** The days it shows for occurrence `year`. A window may start in the year before. */
  window(year: number): DayWindow
  number?(year: number): number
}

const pad = (n: number) => String(n).padStart(2, "0")
const day = (year: number, month: number, date: number) => `${year}-${pad(month)}-${pad(date)}`

/** 1994: the Genocide against the Tutsi (7 April) and the liberation (4 July). */
const anniversary = (year: number) => year - 1994

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Umuganura, the national harvest day: the first Friday of August. */
export function umuganuraDay(year: number): string {
  const first = new Date(Date.UTC(year, 7, 1))
  const offset = (5 - first.getUTCDay() + 7) % 7
  return day(year, 8, 1 + offset)
}

const SEASONS: SeasonDef[] = [
  { id: "christmas", mood: "festive", defaultOn: true, window: (y) => ({ start: day(y, 12, 18), end: day(y, 12, 27) }) },
  {
    id: "newYear",
    mood: "festive",
    defaultOn: true,
    // Jan 1 and 2 are both public holidays.
    window: (y) => ({ start: day(y - 1, 12, 28), end: day(y, 1, 4) }),
    number: (y) => y,
  },
  { id: "heroes", mood: "national", defaultOn: true, window: (y) => ({ start: day(y, 2, 1), end: day(y, 2, 1) }) },
  {
    id: "kwibuka",
    mood: "remembrance",
    // Off until someone has approved the wording: it is the one message that must be right.
    defaultOn: false,
    window: (y) => ({ start: day(y, 4, 7), end: day(y, 4, 13) }),
    number: anniversary,
  },
  {
    id: "liberation",
    mood: "national",
    defaultOn: true,
    window: (y) => ({ start: day(y, 7, 4), end: day(y, 7, 4) }),
    number: anniversary,
  },
  {
    id: "umuganura",
    mood: "festive",
    defaultOn: true,
    // The Friday holiday and the weekend after it.
    window: (y) => {
      const friday = umuganuraDay(y)
      return { start: friday, end: addDays(friday, 2) }
    },
  },
]

const SEASON_BY_ID = new Map(SEASONS.map((s) => [s.id, s]))

/** The commemoration period: no festive or national greeting shows in it. */
export function quietPeriod(year: number): DayWindow {
  return { start: day(year, 4, 7), end: day(year, 7, 3) }
}

export function isQuietDay(today: string): boolean {
  const q = quietPeriod(Number(today.slice(0, 4)))
  return today >= q.start && today <= q.end
}

/**
 * The year whose review farmers are invited to open on `today`: from 15 December the
 * year still running, through January the year just ended. Null the rest of the year
 * (the page still opens on request; only the invitation is seasonal).
 */
export function yearReviewWindowYear(today: string): number | null {
  const year = Number(today.slice(0, 4))
  const monthDay = today.slice(5)
  if (monthDay >= "12-15") return year
  if (monthDay <= "01-31") return year - 1
  return null
}

/** The year a review opens on when none is asked for: this year in December, else last year. */
export function defaultReviewYear(today: string): number {
  const year = Number(today.slice(0, 4))
  return today.slice(5, 7) === "12" ? year : year - 1
}

export function yearReviewWindow(year: number): DayWindow {
  return { start: day(year, 12, 15), end: day(year + 1, 1, 31) }
}

export function occasionDefaultOn(id: OccasionId): boolean {
  return id === "yearReview" ? true : (SEASON_BY_ID.get(id)?.defaultOn ?? false)
}

export function seasonMood(id: SeasonId): SeasonMood {
  return SEASON_BY_ID.get(id)!.mood
}

function occurrence(def: SeasonDef, year: number): ActiveSeason {
  return { id: def.id, mood: def.mood, ...def.window(year), number: def.number ? def.number(year) : null }
}

/**
 * The season showing on `today`, or null. `isOn` says whether each one is switched on.
 * Windows never overlap, so at most one matches.
 */
export function activeSeason(today: string, isOn: (id: SeasonId) => boolean): ActiveSeason | null {
  const year = Number(today.slice(0, 4))
  const quiet = isQuietDay(today)
  for (const def of SEASONS) {
    if (!isOn(def.id)) continue
    if (quiet && def.mood !== "remembrance") continue
    // The new year's window starts in the December before the year it greets.
    for (const y of [year, year + 1]) {
      const season = occurrence(def, y)
      if (today >= season.start && today <= season.end) return season
    }
  }
  return null
}

/** This occasion's window that is on now or next to come, for the Settings card. */
export function currentOrNextWindow(id: OccasionId, today: string): DayWindow {
  const year = Number(today.slice(0, 4))
  for (const y of [year - 1, year, year + 1]) {
    const window = id === "yearReview" ? yearReviewWindow(y) : SEASON_BY_ID.get(id)!.window(y)
    if (window.end >= today) return window
  }
  // Unreachable: some window in year + 1 always ends after today.
  return id === "yearReview" ? yearReviewWindow(year + 1) : SEASON_BY_ID.get(id)!.window(year + 1)
}

/** A sample of each season, as it will look at its next showing, for previews. */
export function seasonPreview(id: SeasonId, today: string): ActiveSeason {
  const window = currentOrNextWindow(id, today)
  const def = SEASON_BY_ID.get(id)!
  // The occurrence a window belongs to is the year of its end (New Year starts in December).
  return occurrence(def, Number(window.end.slice(0, 4)))
}
