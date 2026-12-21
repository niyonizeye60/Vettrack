// app/layout.tsx
import type React from "react"
import type { Metadata } from "next"
import { Inter } from "next/font/google"
import "./globals.css"
// Bundle Leaflet's stylesheet locally so the epidemic/tracking maps render
// correctly even when the browser cannot reach a CDN (offline, blocked, etc.).
import "leaflet/dist/leaflet.css"
import GoogleAnalytics from "@/components/analytics/google-analytics"
import BodyWrapper from "@/components/layout/body-wrapper"
import { LanguageProvider } from "@/contexts/LanguageContext"
import { CartProvider } from "@/contexts/CartContext"
import { Toaster } from "@/components/ui/toaster"
import RegisterServiceWorker from "@/components/pwa/register-service-worker"
import AppPrompts from "@/components/pwa/app-prompts"
import OfflineRecordsSync from "@/components/pwa/offline-records-sync"
import ChristmasTabIcon from "@/components/seasonal/christmas-tab-icon"

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-inter",
})

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'),
  title: "NTDM Vettrack",
  description:
    "Leading Vettrack in Rwanda offering tracking devices, veterinary consultations, disease monitoring, and animal sales.",
  keywords: "Vettrack, veterinary care, animal tracking, disease monitoring, pet care, livestock management",
  openGraph: {
    title: "NTDM Vettrack - Track, Consult, and Care",
    description:
      "Leading Vettrack in Rwanda offering tracking devices, veterinary consultations, disease monitoring, and animal sales.",
    siteName: "NTDM Vettrack",
    // The share image comes from app/opengraph-image.jpg. Listing `images` here would
    // take precedence over that file, so leave it out.
    type: "website",
    locale: "en_RW",
  },
  // iPhones read these when the site is added to the home screen (see app/manifest.ts).
  appleWebApp: {
    capable: true,
    title: "VetTrack",
    statusBarStyle: "default",
  },
  generator: 'v0.dev'
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans`}>
        <GoogleAnalytics />
        <LanguageProvider>
          <CartProvider>
            <BodyWrapper>{children}</BodyWrapper>
          </CartProvider>
          <AppPrompts />
        </LanguageProvider>
        <RegisterServiceWorker />
        <OfflineRecordsSync />
        <ChristmasTabIcon />
        <Toaster />
      </body>
    </html>
  )
}
