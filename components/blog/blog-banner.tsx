"use client"

import Image from "next/image"
import ChristmasScenery from "@/components/seasonal/christmas-scene"
import NewYearScenery, { NewYearSky } from "@/components/seasonal/new-year-scene"
import { useLanguage } from "@/contexts/LanguageContext"

export default function BlogBanner() {
  const { t } = useLanguage()
  return (
    <section className="relative pt-32 pb-20">
      {/* Background Image with Overlay */}
      <div className="absolute inset-0 z-0">
        <Image
          src="https://images.unsplash.com/photo-1516734212186-a967f81ad0d7?w=1920&h=600&fit=crop&crop=focalpoint&auto=format&q=80"
          alt={t("alt.animalCareBlog")}
          fill
          className="object-cover"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/70 to-black/40"></div>
        <NewYearSky area="banner" />
      </div>
      <ChristmasScenery size="banner" />
      <NewYearScenery size="banner" />

      <div className="container-custom relative z-10">
        <div className="max-w-2xl text-white">
          <h1 className="heading-xl mb-4 text-blue-600">{t('nav.blog')}</h1>
          <p className="text-lg md:text-xl text-white/90">
            {t('blog.subtitle')}
          </p>
        </div>
      </div>
    </section>
  )
}
