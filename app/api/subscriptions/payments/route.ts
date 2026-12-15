export const dynamic = "force-dynamic"
import { NextRequest, NextResponse } from "next/server"
import { errorMessage } from "@/lib/error-messages"
import { requireSubscriptionManager } from "@/lib/subscription-guard"
import { listPayments } from "@/lib/subscriptions"

/** Finance: subscription payments and finance's own adjustments in a period (?from=YYYY-MM-DD&to=YYYY-MM-DD). */
export async function GET(request: NextRequest) {
  const auth = await requireSubscriptionManager()
  if (auth.refused) return auth.refused

  const from = request.nextUrl.searchParams.get("from")
  const to = request.nextUrl.searchParams.get("to")
  const fromDate = from ? new Date(`${from}T00:00:00.000Z`) : new Date(Date.now() - 30 * 86_400_000)
  const toDate = to ? new Date(`${to}T23:59:59.999Z`) : new Date()
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    return NextResponse.json({ error: errorMessage("invalidRequest") }, { status: 400 })
  }

  const payments = await listPayments(fromDate, toDate)
  return NextResponse.json({ payments })
}
