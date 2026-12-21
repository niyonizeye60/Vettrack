import type { Metadata } from "next"
import { redirect } from "next/navigation"
import clientPromise from "@/lib/db"
import { getCurrentUser } from "@/lib/auth"
import { kigaliToday } from "@/lib/product-rules"
import { defaultReviewYear } from "@/lib/seasons"
import { FIRST_REVIEW_YEAR, buildFarmYearReview } from "@/lib/year-review"
import YearReviewStory from "@/components/year-review/year-review-story"

export const metadata: Metadata = {
  title: "Your year on the farm - NTDM Vettrack",
}

export const dynamic = "force-dynamic"

/**
 * The farmer's year in review. Open all year - the dashboard only invites farmers to it
 * from mid-December through January (lib/seasons.ts). Read-only, so a farm whose
 * subscription has lapsed can still see its own year.
 */
export default async function YearReviewPage({ searchParams }: { searchParams: { year?: string } }) {
  const user = await getCurrentUser()
  if (!user || user.role !== "farmer") redirect("/login")

  const today = kigaliToday()
  const thisYear = Number(today.slice(0, 4))
  const asked = Number(searchParams.year)
  const year = Number.isInteger(asked) && asked >= FIRST_REVIEW_YEAR && asked <= thisYear ? asked : defaultReviewYear(today)

  const client = await clientPromise
  const review = await buildFarmYearReview(client.db("ntdm_animal_hospital"), user._id, year, today)
  const years = Array.from({ length: thisYear - FIRST_REVIEW_YEAR + 1 }, (_, i) => thisYear - i)

  // Keyed by year so switching years starts again from the first card.
  return <YearReviewStory key={year} review={review} farmerName={user.name || ""} years={years} />
}
