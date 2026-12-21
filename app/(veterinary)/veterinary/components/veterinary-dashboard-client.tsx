"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Stethoscope, ClipboardCheck, Mail, Clock,
  CheckCircle, ArrowRight, Check, X, Phone,
  Calendar, PawPrint, FileText, AlertTriangle
} from "lucide-react"
import Link from "next/link"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { PersonAvatar } from "@/components/ui/person-avatar"
import { useLanguage } from "@/contexts/LanguageContext"
import { localizeError } from "@/lib/error-messages"
import { useToast } from "@/hooks/use-toast"
import { updateConsultationStatus } from "@/lib/actions"
import { getRecentMessagesData } from "@/lib/actions/veterinary-dashboard"
import AnnouncementsBanner from "@/components/ui/announcements-banner"
import SeasonalBanner from "@/components/seasonal/seasonal-banner"

const RECENT_MESSAGES_POLL_MS = 4000

interface VeterinaryDashboardClientProps {
  currentUser: any
  consultations: any[]
  pendingConsultations: any[]
  acceptedConsultations: any[]
  completedCases: any[]
  unreadMessages: number
  recentMessages: any[]
  upcomingAppointments: any[]
  missedAppointments: any[]
  recentPatients: any[]
}

export default function VeterinaryDashboardClient({
  currentUser,
  consultations,
  pendingConsultations,
  acceptedConsultations,
  completedCases,
  unreadMessages: initialUnreadMessages,
  recentMessages: initialRecentMessages,
  upcomingAppointments,
  missedAppointments,
  recentPatients,
}: VeterinaryDashboardClientProps) {
  const { t, language } = useLanguage()
  const { toast } = useToast()

  const [pending, setPending] = useState(pendingConsultations.slice(0, 5))
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [unreadMessages, setUnreadMessages] = useState(initialUnreadMessages)
  const [recentMessages, setRecentMessages] = useState(initialRecentMessages)

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const data = await getRecentMessagesData()
        setUnreadMessages(data.unreadMessages)
        setRecentMessages(data.recentMessages)
      } catch { /* ignore, retry on next tick */ }
    }, RECENT_MESSAGES_POLL_MS)
    return () => clearInterval(interval)
  }, [])

  const handleQuickAction = async (id: string, action: "accept" | "reject") => {
    setLoadingId(id)
    try {
      const newStatus = action === "accept" ? "accepted" : "rejected"
      const result = await updateConsultationStatus(id, newStatus)
      if (result.success) {
        setPending(prev => prev.filter(c => c._id !== id))
        toast({
          title: action === "accept" ? t("vet.consultationAccepted") : t("vet.consultationRejected"),
          description: action === "accept" ? t("vet.consultationAcceptedDesc") : t("vet.consultationRejectedDesc"),
          variant: action === "accept" ? "default" : "destructive",
        })
      } else {
        throw new Error(localizeError(result.error, language) || t("vetDashboard.actionFailed"))
      }
    } catch {
      toast({ title: t("common.error") || "Error", description: t("vet.statusUpdateFailed"), variant: "destructive" })
    } finally {
      setLoadingId(null)
    }
  }

  const today = new Date().toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" })

  return (
    <div className="p-4 sm:p-6 min-h-full">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Seasonal greeting (lib/seasons.ts) */}
        <SeasonalBanner audience="vet" />

        {/* Announcements */}
        <AnnouncementsBanner />

        {/* Greeting */}
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 tracking-tight">
            Dr. {currentUser.name}
          </h1>
          <p className="text-green-600 font-medium text-sm mt-1">{t('vet.veterinarian')}</p>
          <p className="text-gray-400 text-xs mt-0.5">{today}</p>
        </div>

        {/* Stat cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">

          {/* Pending — black */}
          <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
            <CardContent className="p-4 sm:p-5">
              <div className="flex items-start justify-between">
                <p className="text-sm text-gray-500 font-medium">{t('vet.pendingConsultations')}</p>
                <Clock className="h-5 w-5 text-gray-400 flex-shrink-0" />
              </div>
              <h3 className="text-3xl font-bold text-gray-900 mt-2">{pendingConsultations.length}</h3>
              <p className="text-xs text-gray-400 mt-1">{t('vet.awaitingResponse')}</p>
            </CardContent>
          </Card>

          {/* Accepted / In Progress — green */}
          <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
            <CardContent className="p-4 sm:p-5">
              <div className="flex items-start justify-between">
                <p className="text-sm text-gray-500 font-medium">{t('vet.activeCases')}</p>
                <Stethoscope className="h-5 w-5 text-gray-400 flex-shrink-0" />
              </div>
              <h3 className="text-3xl font-bold text-green-600 mt-2">{acceptedConsultations.length}</h3>
              <p className="text-xs text-gray-400 mt-1">{t('vet.inProgress')}</p>
            </CardContent>
          </Card>

          {/* Completed — blue */}
          <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
            <CardContent className="p-4 sm:p-5">
              <div className="flex items-start justify-between">
                <p className="text-sm text-gray-500 font-medium">{t('vet.completedCases')}</p>
                <CheckCircle className="h-5 w-5 text-gray-400 flex-shrink-0" />
              </div>
              <h3 className="text-3xl font-bold text-blue-600 mt-2">{completedCases.length}</h3>
              <p className="text-xs text-gray-400 mt-1">{t('vet.successfullyTreated')}</p>
            </CardContent>
          </Card>

          {/* Messages — orange */}
          <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
            <CardContent className="p-4 sm:p-5">
              <div className="flex items-start justify-between">
                <p className="text-sm text-gray-500 font-medium">{t('vet.newMessages')}</p>
                <Mail className="h-5 w-5 text-gray-400 flex-shrink-0" />
              </div>
              <h3 className="text-3xl font-bold text-orange-600 mt-2">{unreadMessages}</h3>
              <p className="text-xs text-gray-400 mt-1">{t('vet.unreadMessages')}</p>
            </CardContent>
          </Card>

          {/* Missed — red */}
          <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
            <CardContent className="p-4 sm:p-5">
              <div className="flex items-start justify-between">
                <p className="text-sm text-gray-500 font-medium">{t('vet.missed')}</p>
                <AlertTriangle className="h-5 w-5 text-gray-400 flex-shrink-0" />
              </div>
              <h3 className="text-3xl font-bold text-red-600 mt-2">{missedAppointments.length}</h3>
              <p className="text-xs text-gray-400 mt-1">{t('vet.missedVisits')}</p>
            </CardContent>
          </Card>
        </div>

        {/* Activity panels */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Requires Action */}
          <Card className="border border-gray-200 shadow-sm hover:shadow-md transition-shadow duration-200">
            <CardHeader className="pb-3 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base font-semibold text-gray-900">
                  <ClipboardCheck className="h-5 w-5 text-green-600" />
                  {t('vet.requiresAction')}
                  {pending.length > 0 && (
                    <Badge className="bg-green-600 text-white text-xs px-1.5 py-0 h-5">
                      {pending.length}
                    </Badge>
                  )}
                </CardTitle>
                <Link href="/veterinary/consultations" className="flex items-center gap-1 text-xs text-green-600 hover:text-green-800 font-medium">
                  {t('vet.viewAll')} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </CardHeader>
            <CardContent className="pt-3">
              {pending.length > 0 ? (
                <div className="space-y-2">
                  {pending.map((consultation) => (
                    <div
                      key={consultation._id}
                      className="flex items-center justify-between p-3 rounded-lg hover:bg-gray-50 transition-colors duration-150 gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PersonAvatar name={consultation.fullName} image={consultation.farmerImage} />
                        <div className="min-w-0">
                          <p className="font-medium text-gray-800 text-sm truncate">{consultation.fullName}</p>
                          <div className="flex items-center gap-2 text-xs text-gray-400 mt-0.5">
                            <span className="truncate">{consultation.service}</span>
                            {consultation.phoneNumber && (
                              <>
                                <span>·</span>
                                <span className="flex items-center gap-0.5 flex-shrink-0">
                                  <Phone className="h-2.5 w-2.5" />
                                  {consultation.phoneNumber}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-1.5 flex-shrink-0">
                        <Button
                          size="sm"
                          className="h-7 px-2.5 bg-green-600 hover:bg-green-700 text-white text-xs"
                          disabled={loadingId === consultation._id}
                          onClick={() => handleQuickAction(consultation._id, "accept")}
                        >
                          <Check className="h-3.5 w-3.5 mr-1" />
                          {t('vet.accept')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-red-600 border-red-200 hover:bg-red-50 text-xs"
                          disabled={loadingId === consultation._id}
                          onClick={() => handleQuickAction(consultation._id, "reject")}
                        >
                          <X className="h-3.5 w-3.5 mr-1" />
                          {t('vet.reject')}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-10">
                  <div className="bg-gray-100 rounded-full w-12 h-12 mx-auto mb-3 flex items-center justify-center">
                    <ClipboardCheck className="h-5 w-5 text-gray-400" />
                  </div>
                  <p className="text-gray-500 text-sm font-medium">{t('vet.noPendingConsultations')}</p>
                  <p className="text-gray-400 text-xs mt-1">{t('vet.allCaughtUp')}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent Messages */}
          <Card className="border border-gray-200 shadow-sm hover:shadow-md transition-shadow duration-200">
            <CardHeader className="pb-3 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base font-semibold text-gray-900">
                  <Mail className="h-5 w-5 text-violet-500" />
                  {t('vet.recentMessages')}
                  {unreadMessages > 0 && (
                    <Badge className="bg-orange-500 text-white text-xs px-1.5 py-0 h-5">
                      {unreadMessages}
                    </Badge>
                  )}
                </CardTitle>
                <Link href="/veterinary/messages" className="flex items-center gap-1 text-xs text-green-600 hover:text-green-800 font-medium">
                  {t('vet.viewAll')} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </CardHeader>
            <CardContent className="pt-3">
              {recentMessages.length > 0 ? (
                <div className="space-y-2">
                  {recentMessages.map((message) => (
                    <Link
                      key={message.id}
                      href={`/veterinary/messages?conversationId=${message.conversationId}`}
                      className="flex items-start gap-3 p-3 rounded-lg transition-colors duration-150 bg-green-50/60 hover:bg-green-50"
                    >
                      <div className="relative flex-shrink-0">
                        <Avatar className="h-9 w-9">
                          <AvatarImage src={message.image ?? undefined} alt={message.senderName} className="object-cover" />
                          <AvatarFallback className="bg-green-100 text-xs font-bold text-green-700">{message.initials}</AvatarFallback>
                        </Avatar>
                        <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-orange-500 rounded-full border border-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm truncate font-semibold text-gray-900">
                            {message.senderName}
                          </p>
                          <span className="text-xs text-gray-400 flex-shrink-0">
                            {new Date(message.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-xs mt-0.5 truncate text-gray-700">
                          {message.content}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="text-center py-10">
                  <div className="bg-gray-100 rounded-full w-12 h-12 mx-auto mb-3 flex items-center justify-center">
                    <Mail className="h-5 w-5 text-gray-400" />
                  </div>
                  <p className="text-gray-500 text-sm font-medium">{t('vet.noRecentMessages')}</p>
                  <p className="text-gray-400 text-xs mt-1">{t('vet.noMessagesYet')}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Upcoming & Recent Patients */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Upcoming */}
          <Card className="border border-gray-200 shadow-sm hover:shadow-md transition-shadow duration-200">
            <CardHeader className="pb-3 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base font-semibold text-gray-900">
                  <Calendar className="h-5 w-5 text-green-600" />
                  {t('vet.upcoming')}
                </CardTitle>
                <Link href="/veterinary/appointments" className="flex items-center gap-1 text-xs text-green-600 hover:text-green-800 font-medium">
                  {t('vet.viewAll')} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </CardHeader>
            <CardContent className="pt-3">
              {missedAppointments.length > 0 && (
                <Link
                  href="/veterinary/appointments?tab=missed"
                  className="flex items-center justify-between gap-2 p-2.5 mb-2 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 transition-colors duration-150"
                >
                  <span className="flex items-center gap-1.5 text-xs font-medium text-red-700">
                    <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                    {missedAppointments.length} {t('vet.missed')}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-red-600 flex-shrink-0" />
                </Link>
              )}
              {upcomingAppointments.length > 0 ? (
                <div className="space-y-2">
                  {upcomingAppointments.map((appt) => (
                    <Link
                      key={appt._id}
                      href="/veterinary/appointments"
                      className="flex items-center justify-between p-3 rounded-lg hover:bg-gray-50 transition-colors duration-150 gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PersonAvatar name={appt.fullName} image={appt.farmerImage} />
                        <div className="min-w-0">
                          <p className="font-medium text-gray-800 text-sm truncate">{appt.fullName}</p>
                          <div className="flex items-center gap-2 text-xs text-gray-400 mt-0.5">
                            <span className="truncate">{appt.animalName || appt.service}</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-xs font-medium text-gray-700">{appt.date}</p>
                        <p className="text-xs text-gray-400 flex items-center gap-1 justify-end mt-0.5">
                          <Clock className="h-2.5 w-2.5" />{appt.time}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="text-center py-10">
                  <div className="bg-gray-100 rounded-full w-12 h-12 mx-auto mb-3 flex items-center justify-center">
                    <CheckCircle className="h-5 w-5 text-gray-400" />
                  </div>
                  <p className="text-gray-500 text-sm font-medium">{t('vet.allClearForNow')}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent Patients */}
          <Card className="border border-gray-200 shadow-sm hover:shadow-md transition-shadow duration-200">
            <CardHeader className="pb-3 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base font-semibold text-gray-900">
                  <FileText className="h-5 w-5 text-green-600" />
                  {t('vet.recentPatients')}
                </CardTitle>
                <Link href="/veterinary/patients" className="flex items-center gap-1 text-xs text-green-600 hover:text-green-800 font-medium">
                  {t('vet.viewAll')} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </CardHeader>
            <CardContent className="pt-3">
              {recentPatients.length > 0 ? (
                <div className="space-y-2">
                  {recentPatients.map((patient) => (
                    <Link
                      key={patient._id}
                      href="/veterinary/patients"
                      className="flex items-center justify-between p-3 rounded-lg hover:bg-gray-50 transition-colors duration-150 gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="bg-amber-100 p-1.5 rounded-lg flex-shrink-0">
                          <PawPrint className="h-3.5 w-3.5 text-amber-600" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-gray-800 text-sm truncate">{patient.animalName}</p>
                          <p className="text-xs text-gray-400 truncate mt-0.5">
                            {patient.animalBreed ? `${patient.animalBreed} · ` : ''}{patient.fullName}
                          </p>
                        </div>
                      </div>
                      {patient.animalType && (
                        <Badge variant="outline" className="text-xs bg-gray-50 text-gray-600 border-gray-200 flex-shrink-0">
                          {patient.animalType}
                        </Badge>
                      )}
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="text-center py-10">
                  <div className="bg-gray-100 rounded-full w-12 h-12 mx-auto mb-3 flex items-center justify-center">
                    <FileText className="h-5 w-5 text-gray-400" />
                  </div>
                  <p className="text-gray-500 text-sm font-medium">{t('vet.noPatientsYet')}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

      </div>
    </div>
  )
}
