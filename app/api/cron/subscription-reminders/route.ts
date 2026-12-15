export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server"
import { sendSubscriptionReminders } from "@/lib/subscriptions"
import { notifyCronFailure } from "@/lib/cron-failure"

/** Daily: remind farmers before their trial or subscription ends, and tell them when it has. */
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization")
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const result = await sendSubscriptionReminders()
    return NextResponse.json(result)
  } catch (error) {
    console.error("Error running subscription reminders cron:", error)
    await notifyCronFailure("subscription-reminders", error)
    return NextResponse.json({ error: "Failed to send subscription reminders" }, { status: 500 })
  }
}
