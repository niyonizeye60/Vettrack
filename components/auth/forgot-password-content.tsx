"use client"

import ForgotPasswordForm from "@/components/auth/forgot-password-form"
import Image from "next/image"
import { useLanguage } from "@/contexts/LanguageContext"
import SeasonalBanner from "@/components/seasonal/seasonal-banner"
import ChristmasScenery, { ChristmasHat } from "@/components/seasonal/christmas-scene"
import NewYearScenery, { NewYearHat, NewYearSky } from "@/components/seasonal/new-year-scene"
import { useFestiveScene } from "@/components/seasonal/use-season"

export default function ForgotPasswordContent() {
  const { t } = useLanguage()
  const festive = useFestiveScene()

  return (
    <div className="min-h-screen flex pt-20">
      <div className="hidden lg:block lg:w-1/2 relative overflow-hidden">
        <Image
          src="https://images.unsplash.com/photo-1527153857715-3908f2bae5e8?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8NHx8Y293c3xlbnwwfHwwfHx8MA%3D%3D"
          alt={t("alt.vetWithAnimals")}
          fill
          className="object-cover"
        />
        <NewYearSky area="panel" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/60 to-transparent flex items-center">
          <div className="p-12 max-w-md">
            <SeasonalBanner variant="hero" />
            <h1 className="text-4xl font-bold text-white mb-6">{t('auth.resetPasswordHeading')}</h1>
            <p className="text-white/90 text-lg">
              {t('auth.forgotPasswordWelcomeDesc')}
            </p>
          </div>
        </div>
        <ChristmasScenery size="panel" />
        <NewYearScenery size="panel" />
      </div>
      {/* At Christmas and New Year, room at the bottom on phones for the trees or balloons under the form. */}
      <div className={`relative w-full lg:w-1/2 flex items-center justify-center p-8 ${festive ? "pb-36 lg:pb-8" : ""}`}>
        {/* Raised above the falling snow or confetti (components/seasonal/public-snow.tsx). */}
        <div className="relative z-10 w-full max-w-md">
          <ForgotPasswordForm />
          <ChristmasHat className="absolute -left-4 -top-6 w-12 -rotate-[24deg]" />
          <NewYearHat className="absolute -left-3 -top-9 w-9 -rotate-[24deg]" />
        </div>
        <ChristmasScenery size="form" />
        <NewYearScenery size="form" />
      </div>
    </div>
  )
}
