export const dynamic = "force-dynamic"

import { redirect } from "next/navigation"
import { getCurrentUser } from "@/lib/auth"
import { getFarmerSubscriptionOverview } from "@/lib/subscriptions"
import SubscriptionPageClient from "./subscription-page-client"

/** The farmer's plan, what their time covers, and paying for more. See lib/subscriptions.ts. */
export default async function FarmerSubscriptionPage() {
  const user = await getCurrentUser()
  if (!user || user.role !== "farmer") redirect("/login")

  const overview = await getFarmerSubscriptionOverview(user._id)
  return <SubscriptionPageClient overview={overview} />
}
