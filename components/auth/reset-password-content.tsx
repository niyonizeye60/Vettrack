"use client"

import { Suspense } from "react"
import Image from "next/image"
import { Loader2 } from "lucide-react"
import ResetPasswordForm from "@/components/auth/reset-password-form"
import SeasonalBanner from "@/components/seasonal/seasonal-banner"
import ChristmasScenery, { ChristmasHat } from "@/components/seasonal/christmas-scene"
import { useChristmas } from "@/components/seasonal/use-season"

export default function ResetPasswordContent() {
  const christmas = useChristmas()

  return (
    <div className="min-h-screen flex pt-20">
      <div className="hidden lg:block lg:w-1/2 relative overflow-hidden">
        <Image
          src="https://images.unsplash.com/photo-1568572933382-74d440642117?w=1200&h=1600&fit=crop&crop=focalpoint&auto=format&q=80"
          alt="Veterinarian with animals"
          fill
          className="object-cover"
        />
        <div className="absolute inset-0 bg-black/40 flex items-center">
          <div className="p-12 max-w-md">
            <SeasonalBanner variant="hero" />
          </div>
        </div>
        <ChristmasScenery size="panel" />
      </div>
      {/* At Christmas, room at the bottom on phones for the snowy ground under the form. */}
      <div className={`relative w-full lg:w-1/2 flex items-center justify-center p-8 ${christmas ? "pb-36 lg:pb-8" : ""}`}>
        {/* Raised above the falling snow (components/seasonal/public-snow.tsx). */}
        <div className="relative z-10 w-full max-w-md">
          <Suspense fallback={<Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />}>
            <ResetPasswordForm />
          </Suspense>
          <ChristmasHat className="absolute -left-4 -top-6 w-12 -rotate-[24deg]" />
        </div>
        <ChristmasScenery size="form" />
      </div>
    </div>
  )
}
