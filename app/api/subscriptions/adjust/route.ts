export const dynamic = "force-dynamic"
import { NextRequest, NextResponse } from "next/server"
import { logActivity } from "@/lib/activity-log"
import { errorMessage } from "@/lib/error-messages"
import { requireSubscriptionManager } from "@/lib/subscription-guard"
import { adjustSubscription } from "@/lib/subscriptions"
import { formatDay } from "@/lib/subscription-rules"

/**
 * Finance: add days to a farm's time (paid in cash, a goodwill extension) or take them
 * off, with a reason. Recorded among the payments and in the activity log.
 */
export async function POST(request: NextRequest) {
  const auth = await requireSubscriptionManager()
  if (auth.refused) return auth.refused

  const body = await request.json().catch(() => null)
  const farmerId = typeof body?.farmerId === "string" ? body.farmerId : ""
  const result = await adjustSubscription(farmerId, body?.days, body?.reason, { _id: auth.user._id, name: auth.user.name })
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })

  await logActivity(
    auth.user._id,
    "finance.subscription.adjusted",
    `Farmer ${farmerId}: ${Number(body.days) > 0 ? "+" : ""}${body.days} days, now until ${formatDay(result.paidUntil)}. Reason: ${String(body.reason).trim()}`
  )
  return NextResponse.json({ success: true, message: errorMessage("subscriptionAdjusted"), paidUntil: result.paidUntil.toISOString() })
}
