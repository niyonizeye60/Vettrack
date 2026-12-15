import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { can } from "@/lib/roles"
import { errorMessage } from "@/lib/error-messages"
import { farmWriteBlock, herdLimitBlock } from "@/lib/subscriptions"

type SessionUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>

/** The finance routes under /api/subscriptions: finance_manager or superadmin, with an account still active. */
export async function requireSubscriptionManager(): Promise<{ user: SessionUser; refused?: never } | { user?: never; refused: NextResponse }> {
  const user = await getCurrentUser()
  if (!user) return { refused: NextResponse.json({ error: errorMessage("unauthorized") }, { status: 401 }) }
  if (!can(user.role, "finance.subscriptions.manage") || user.status === "suspended" || user.status === "inactive") {
    return { refused: NextResponse.json({ error: errorMessage("forbidden") }, { status: 403 }) }
  }
  return { user }
}

/**
 * The refusal an API route sends when a farm's subscription has ended (or its herd is
 * at the plan's limit), or null to carry on. Routes that go through resolveFarmAccess
 * get this from there; the routes that check the owner themselves call it after that
 * check, on every create, update and delete.
 */
export async function readOnlyResponse(farmerId: string, actor: { role?: unknown }): Promise<NextResponse | null> {
  const block = await farmWriteBlock(farmerId, actor)
  return block ? NextResponse.json({ error: block.error, code: block.code }, { status: block.status }) : null
}

export async function herdLimitResponse(farmerId: string, actor: { role?: unknown }, adding = 1): Promise<NextResponse | null> {
  const block = await herdLimitBlock(farmerId, actor, adding)
  return block ? NextResponse.json({ error: block.error, code: block.code }, { status: block.status }) : null
}
