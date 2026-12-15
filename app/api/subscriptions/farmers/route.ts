export const dynamic = "force-dynamic"
import { NextResponse } from "next/server"
import { requireSubscriptionManager } from "@/lib/subscription-guard"
import { listFarmerSubscriptions } from "@/lib/subscriptions"

/** Finance: every farmer's subscription state and herd size. Filtered and searched on the page. */
export async function GET() {
  const auth = await requireSubscriptionManager()
  if (auth.refused) return auth.refused

  const { rows, settings } = await listFarmerSubscriptions()
  return NextResponse.json({
    farmers: rows,
    settings: { enabled: settings.enabled, trialDays: settings.trialDays, firstEnabledAt: settings.firstEnabledAt?.toISOString() ?? null },
  })
}
