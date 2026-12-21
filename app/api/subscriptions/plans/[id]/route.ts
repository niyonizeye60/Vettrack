export const dynamicParams = true;
export const dynamic = "force-dynamic"
import { NextRequest, NextResponse } from "next/server"
import { logActivity } from "@/lib/activity-log"
import { errorMessage } from "@/lib/error-messages"
import { requireSubscriptionManager } from "@/lib/subscription-guard"
import { getPlan, parsePlanInput, updatePlan } from "@/lib/subscriptions"

/**
 * Finance: edit a plan, or archive/restore it with { active }. Archiving only stops new
 * payments for it - farmers already on it keep the time they paid for. Plans are never
 * deleted, since payments name them.
 */
export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireSubscriptionManager()
  if (auth.refused) return auth.refused

  const before = await getPlan(params.id)
  if (!before) return NextResponse.json({ error: errorMessage("planNotAvailable") }, { status: 404 })

  const body = await request.json().catch(() => null)
  const actor = { _id: auth.user._id, name: auth.user.name }

  if (typeof body?.active === "boolean" && Object.keys(body).length === 1) {
    const plan = await updatePlan(params.id, { active: body.active }, actor)
    await logActivity(auth.user._id, body.active ? "finance.subscription_plan.restored" : "finance.subscription_plan.archived", before.name)
    return NextResponse.json({ plan })
  }

  const parsed = parsePlanInput(body)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })

  const plan = await updatePlan(params.id, parsed.value, actor)
  await logActivity(
    auth.user._id,
    "finance.subscription_plan.updated",
    `${before.name} → ${parsed.value.name}: RWF ${before.monthlyPrice} → ${parsed.value.monthlyPrice}/month, ` +
      `${before.maxAnimals ?? "unlimited"} → ${parsed.value.maxAnimals ?? "unlimited"} animals`
  )
  return NextResponse.json({ plan })
}
