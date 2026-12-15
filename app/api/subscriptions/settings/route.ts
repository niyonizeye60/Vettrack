export const dynamic = "force-dynamic"
import { NextRequest, NextResponse } from "next/server"
import { logActivity } from "@/lib/activity-log"
import { errorMessage } from "@/lib/error-messages"
import { requireSubscriptionManager } from "@/lib/subscription-guard"
import { getSubscriptionSettings, parseTrialDays, setTrialDays } from "@/lib/subscriptions"
import { MAX_TRIAL_DAYS } from "@/lib/subscription-rules"

/**
 * Finance: the free trial's length. It applies to every farm's trial, including those
 * running now - so shortening it can end some trials at once.
 */
export async function PUT(request: NextRequest) {
  const auth = await requireSubscriptionManager()
  if (auth.refused) return auth.refused

  const body = await request.json().catch(() => null)
  const days = parseTrialDays(body?.trialDays)
  if (days == null) return NextResponse.json({ error: errorMessage("trialDaysInvalid", { max: MAX_TRIAL_DAYS }) }, { status: 400 })

  const before = await getSubscriptionSettings()
  await setTrialDays(days, { _id: auth.user._id, name: auth.user.name })
  await logActivity(auth.user._id, "finance.subscription_trial.updated", `${before.trialDays} → ${days} days`)
  return NextResponse.json({ success: true, message: errorMessage("trialSaved"), trialDays: days })
}
