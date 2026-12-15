export const dynamic = "force-dynamic"
import { NextRequest, NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { submitPesapalOrder } from "@/lib/payments/pesapal"
import { logPaymentEvent } from "@/lib/db-payment-audit"
import { logSystemError } from "@/lib/activity-log"
import { errorMessage } from "@/lib/error-messages"
import { abandonPayment, attachPesapalTracking, createPendingPayment } from "@/lib/subscriptions"

/**
 * A farmer starts paying for a plan. Creates the payment, hands it to Pesapal and
 * returns Pesapal's payment page for the browser to go to. Pesapal then confirms it
 * through the IPN and the farmer's return to /farmer/subscription/callback.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: errorMessage("unauthorized") }, { status: 401 })
  if (user.role !== "farmer") return NextResponse.json({ error: errorMessage("forbidden") }, { status: 403 })
  if (user.status === "suspended" || user.status === "inactive") {
    return NextResponse.json({ error: errorMessage("forbidden") }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  const planId = typeof body?.planId === "string" ? body.planId : ""
  const months = typeof body?.months === "string" ? Number(body.months) : body?.months

  const created = await createPendingPayment(
    { _id: user._id, name: user.name, phone: typeof user.phone === "string" ? user.phone : null },
    planId,
    months
  )
  if (!created.ok) return NextResponse.json({ error: created.error, code: created.code }, { status: 400 })

  const { payment, plan } = created
  const reference = payment._id.toString()
  try {
    const result = await submitPesapalOrder({
      reference,
      amount: payment.amount,
      currency: payment.currency,
      description: `Vettrack ${plan.name} plan, ${payment.months} month(s)`,
      callbackPath: "/farmer/subscription/callback",
      billing: { name: user.name, phone: payment.phone, email: user.email },
    })
    await attachPesapalTracking(payment._id, result.orderTrackingId)
    await logPaymentEvent("pesapal_initiated", {
      orderId: reference,
      paymentMethod: "pesapal",
      amount: payment.amount,
      currency: payment.currency,
      buyerName: payment.farmerName,
      buyerPhone: payment.phone ?? undefined,
      pesapalOrderTrackingId: result.orderTrackingId,
      pesapalMerchantReference: result.merchantReference,
      payload: { type: "subscription", planId: plan._id, months: payment.months },
    })
    return NextResponse.json({ redirectUrl: result.redirectUrl, paymentId: reference })
  } catch (error) {
    await abandonPayment(payment._id)
    console.error("Error starting a subscription payment:", error)
    await logSystemError({
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      action: "subscription.checkout",
    })
    return NextResponse.json({ error: errorMessage("paymentStartFailed") }, { status: 502 })
  }
}
