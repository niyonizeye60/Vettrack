export const dynamic = "force-dynamic"
import { NextRequest, NextResponse } from "next/server"
import { logActivity } from "@/lib/activity-log"
import { requireSubscriptionManager } from "@/lib/subscription-guard"
import { createPlan, listPlans, parsePlanInput } from "@/lib/subscriptions"

/** Finance: every plan, archived ones included. */
export async function GET() {
  const auth = await requireSubscriptionManager()
  if (auth.refused) return auth.refused
  const plans = await listPlans({ includeArchived: true })
  return NextResponse.json({ plans })
}

/** Finance: add a plan. */
export async function POST(request: NextRequest) {
  const auth = await requireSubscriptionManager()
  if (auth.refused) return auth.refused

  const parsed = parsePlanInput(await request.json().catch(() => null))
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })

  const plan = await createPlan(parsed.value, { _id: auth.user._id, name: auth.user.name })
  await logActivity(
    auth.user._id,
    "finance.subscription_plan.created",
    `${plan.name}: RWF ${plan.monthlyPrice}/month, ${plan.maxAnimals ?? "unlimited"} animals`
  )
  return NextResponse.json({ plan })
}
