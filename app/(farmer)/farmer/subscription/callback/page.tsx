"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

type Result = "checking" | "completed" | "pending" | "failed"

/** How long to keep asking while a mobile money payment waits for the farmer's PIN. */
const POLL_MS = 4000
const POLL_TRIES = 15

/**
 * Where Pesapal sends the farmer back after paying. Asks the server to check with
 * Pesapal (the IPN may not have landed yet) and shows the answer.
 */
function SubscriptionCallback() {
  const { t } = useLanguage()
  const router = useRouter()
  const searchParams = useSearchParams()
  const paymentId = searchParams.get("OrderMerchantReference")
  const [result, setResult] = useState<Result>(paymentId ? "checking" : "failed")

  useEffect(() => {
    if (!paymentId) return
    let cancelled = false
    let tries = 0

    const check = async () => {
      tries++
      try {
        const res = await fetch("/api/payments/pesapal/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: paymentId, type: "subscription" }),
        })
        const data = await res.json().catch(() => ({}))
        if (cancelled) return
        const status = data.paymentStatus
        if (status === "completed") {
          setResult("completed")
          // The layout read the subscription before paying: refresh the banner and buttons.
          router.refresh()
          return
        }
        if (status === "failed" || status === "reversed" || res.status === 404) {
          setResult("failed")
          return
        }
      } catch {
        // No answer this time; try again below.
      }
      if (cancelled) return
      if (tries >= POLL_TRIES) {
        setResult("pending")
        return
      }
      setTimeout(check, POLL_MS)
    }

    check()
    return () => {
      cancelled = true
    }
  }, [paymentId, router])

  return (
    <div className="mx-auto max-w-lg py-8">
      <Card>
        <CardContent className="p-8 text-center space-y-4">
          {result === "checking" && (
            <>
              <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
              <p className="text-gray-700">{t("subscription.checkingPayment")}</p>
            </>
          )}
          {result === "completed" && (
            <>
              <CheckCircle2 className="mx-auto h-12 w-12 text-green-600" />
              <h1 className="text-xl font-semibold text-gray-900">{t("subscription.paymentReceived")}</h1>
              <p className="text-sm text-gray-600">{t("subscription.paymentReceivedDesc")}</p>
            </>
          )}
          {result === "pending" && (
            <>
              <Clock className="mx-auto h-12 w-12 text-amber-500" />
              <h1 className="text-xl font-semibold text-gray-900">{t("subscription.paymentPending")}</h1>
              <p className="text-sm text-gray-600">{t("subscription.paymentPendingDesc")}</p>
            </>
          )}
          {result === "failed" && (
            <>
              <XCircle className="mx-auto h-12 w-12 text-red-600" />
              <h1 className="text-xl font-semibold text-gray-900">{t("subscription.paymentFailed")}</h1>
              <p className="text-sm text-gray-600">{t("subscription.paymentFailedDesc")}</p>
            </>
          )}
          {result !== "checking" && (
            <Button asChild>
              <Link href="/farmer/subscription">{t("subscription.backToSubscription")}</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default function SubscriptionCallbackPage() {
  return (
    <Suspense fallback={null}>
      <SubscriptionCallback />
    </Suspense>
  )
}
