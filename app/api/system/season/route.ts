export const dynamic = "force-dynamic"
import { NextResponse } from "next/server"
import { getSeasonToday } from "@/lib/seasonal-settings"

// Which seasonal greeting shows today (lib/seasons.ts), and whether farmers are invited
// to their year in review. Public: the greeting is on the home page too, and the answer
// is the same for everyone, so the CDN keeps one copy for 30 seconds - a switch flipped
// on the Settings page reaches everyone within that, and the superadmin's own browser
// asks past the copy (components/seasonal/use-season.ts). No stale-while-revalidate: it
// would hand out the old answer for longer.
export async function GET() {
  const body = await getSeasonToday()
  return NextResponse.json(body, {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=30" },
  })
}
