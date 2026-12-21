import clientPromise, { withDbRetry } from "./db"
import { OCCASION_IDS, activeSeason, occasionDefaultOn, yearReviewWindowYear, type OccasionId, type SeasonToday } from "./seasons"
import { kigaliToday } from "./product-rules"

// Which seasonal greetings (lib/seasons.ts) and the farm year in review are switched
// on. Stored on the system_settings "global" document like the other superadmin
// switches, but written only by setSeasonSwitch in lib/actions/superadmin.ts so every
// change is audited - updateSystemSettings drops these fields from its input.

const DB = "ntdm_animal_hospital"

export const SEASONAL_SETTINGS_FIELDS = ["seasonSwitches", "seasonsUpdatedAt", "seasonsUpdatedBy"] as const

interface SeasonalSettingsDoc {
  _id: string
  /** Only the occasions someone has switched; the rest follow occasionDefaultOn. */
  seasonSwitches?: Partial<Record<OccasionId, boolean>>
  seasonsUpdatedAt?: Date
  seasonsUpdatedBy?: { id: string; name: string }
}

export interface SeasonalSettings {
  switches: Record<OccasionId, boolean>
  updatedAt: string | null
  updatedByName: string | null
}

export function isOccasionId(value: unknown): value is OccasionId {
  return typeof value === "string" && (OCCASION_IDS as readonly string[]).includes(value)
}

export async function getSeasonalSettings(): Promise<SeasonalSettings> {
  const client = await clientPromise
  const doc = await withDbRetry(() =>
    client
      .db(DB)
      .collection<SeasonalSettingsDoc>("system_settings")
      .findOne({ _id: "global" }, { projection: { seasonSwitches: 1, seasonsUpdatedAt: 1, seasonsUpdatedBy: 1 } })
  )
  const stored = doc?.seasonSwitches ?? {}
  const switches = Object.fromEntries(
    OCCASION_IDS.map((id) => [id, typeof stored[id] === "boolean" ? stored[id] : occasionDefaultOn(id)])
  ) as Record<OccasionId, boolean>
  return {
    switches,
    updatedAt: doc?.seasonsUpdatedAt ? new Date(doc.seasonsUpdatedAt).toISOString() : null,
    updatedByName: doc?.seasonsUpdatedBy?.name ?? null,
  }
}

export async function setSeasonSwitchValue(
  id: OccasionId,
  enabled: boolean,
  actor: { _id: string; name: string }
): Promise<SeasonalSettings> {
  const client = await clientPromise
  await client
    .db(DB)
    .collection<SeasonalSettingsDoc>("system_settings")
    .updateOne(
      { _id: "global" },
      {
        $set: {
          [`seasonSwitches.${id}`]: enabled,
          seasonsUpdatedAt: new Date(),
          seasonsUpdatedBy: { id: actor._id, name: actor.name },
        },
      },
      { upsert: true }
    )
  return getSeasonalSettings()
}

/**
 * What to show today. Fails quiet: if the switches can't be read nothing shows, so a
 * database hiccup can never put up a greeting someone had switched off.
 */
export async function getSeasonToday(today: string = kigaliToday()): Promise<SeasonToday> {
  try {
    const { switches } = await getSeasonalSettings()
    const reviewYear = yearReviewWindowYear(today)
    return {
      today,
      season: activeSeason(today, (id) => switches[id]),
      yearReview: switches.yearReview ? reviewYear : null,
    }
  } catch (error) {
    console.error("Error reading seasonal settings:", error)
    return { today, season: null, yearReview: null }
  }
}
