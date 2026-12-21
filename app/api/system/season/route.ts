export const dynamic = "force-dynamic"
import { NextResponse } from "next/server"
import { getSeasonToday } from "@/lib/seasonal-settings"

// Which seasonal greeting shows today (lib/seasons.ts), and whether farmers are invited
// to their year in review. Public: the greeting is on the home page too, and the answer
// is the same for everyone, so the CDN may keep it for a few minutes - a switch flipped
// on the Settings page shows within that time.
export async function GET() {
  const body = await getSeasonToday()
  return NextResponse.json(body, {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600" },
  })
}
