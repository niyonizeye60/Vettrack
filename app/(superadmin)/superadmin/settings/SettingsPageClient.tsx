'use client'

import { useState, useRef, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Separator } from "@/components/ui/separator"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Settings,
  Database,
  Mail,
  Shield,
  Bell,
  Save,
  AlertTriangle,
  Image,
  Upload,
  X,
  MapPin,
  User as UserIcon
} from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { localizeError } from "@/lib/error-messages"
import { useToast } from "@/hooks/use-toast"
import { updateSystemSettings, performDatabaseAction, setFarmLocationRestriction } from "@/lib/actions/superadmin"
import type { FarmLocationRestrictionStatus } from "@/lib/farm-location-restriction"
import { getCurrentUser } from "@/lib/auth"
import { useRouter } from "next/navigation"
import ProductRulesSettings from "@/components/superadmin/product-rules-settings"
import SubscriptionSwitch from "@/components/superadmin/subscription-switch"
import SeasonalSwitch from "@/components/superadmin/seasonal-switch"

interface SettingsPageClientProps {
  settings: any
  farmLocationRestriction: FarmLocationRestrictionStatus | null
}

export default function SettingsPageClient({ settings, farmLocationRestriction }: SettingsPageClientProps) {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const router = useRouter()
  const [isSaving, setIsSaving] = useState(false)
  const [formData, setFormData] = useState(settings || {})
  const [bannerPreview, setBannerPreview] = useState<string | null>(settings?.bannerImage ?? null)
  const [bannerUploading, setBannerUploading] = useState(false)
  const bannerInputRef = useRef<HTMLInputElement>(null)
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false)
  const [removeBannerConfirmOpen, setRemoveBannerConfirmOpen] = useState(false)

  // Farm Location Restriction applies immediately through its own audited action, not
  // the Save Settings button - pendingRestriction holds the value awaiting confirmation.
  const [restriction, setRestriction] = useState<FarmLocationRestrictionStatus | null>(farmLocationRestriction)
  const [pendingRestriction, setPendingRestriction] = useState(false)
  const [restrictionConfirmOpen, setRestrictionConfirmOpen] = useState(false)
  const [restrictionSaving, setRestrictionSaving] = useState(false)

  // Profile (this superadmin's own account) - separate from the system-wide settings above
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const [profileUser, setProfileUser] = useState<any>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [profileName, setProfileName] = useState("")
  const [profileEmail, setProfileEmail] = useState("")
  const [profilePhone, setProfilePhone] = useState("")
  const [profileBio, setProfileBio] = useState("")
  const [profileCurrentPassword, setProfileCurrentPassword] = useState("")
  const [profilePassword, setProfilePassword] = useState("")
  const [profileConfirmPassword, setProfileConfirmPassword] = useState("")
  const [profileSaving, setProfileSaving] = useState(false)

  async function loadProfile() {
    try {
      const userData = await getCurrentUser()
      if (userData) {
        setProfileUser(userData)
        setAvatarPreview((userData as any).image ?? null)
        setProfileName(userData.name ?? "")
        setProfileEmail(userData.email ?? "")
        setProfilePhone((userData as any).phone ?? "")
        setProfileBio((userData as any).bio ?? "")
      }
    } catch (err) {
      console.error("Failed to load profile:", err)
    }
  }

  useEffect(() => { loadProfile() }, [])

  const profileInitials = profileUser?.name
    ? profileUser.name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2)
    : "SA"

  const handleProfileAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setAvatarUploading(true)
    try {
      const form = new FormData()
      form.append("file", file)
      const res = await fetch("/api/upload/avatar", { method: "POST", body: form })
      const data = await res.json()
      if (data.success) {
        setAvatarPreview(data.image)
        toast({ title: t("superadmin.profileUpdated"), description: t("superadmin.profileUpdatedDesc") })
      } else {
        toast({ title: t("common.error"), description: localizeError(data.message, language) ?? t("saSettings.uploadFailed"), variant: "destructive" })
      }
    } catch {
      toast({ title: t("common.error"), description: t("saSettings.uploadFailed"), variant: "destructive" })
    } finally {
      setAvatarUploading(false)
      e.target.value = ""
    }
  }

  const handleSaveProfile = async () => {
    if (profilePassword && profilePassword !== profileConfirmPassword) {
      toast({ title: t("common.error"), description: t("superadmin.passwordMismatch"), variant: "destructive" })
      return
    }
    if (profilePassword && !profileCurrentPassword) {
      toast({ title: t("common.error"), description: t("superadmin.currentPasswordRequired"), variant: "destructive" })
      return
    }
    setProfileSaving(true)
    try {
      const payload: Record<string, string> = {
        name: profileName,
        email: profileEmail,
        phone: profilePhone,
        bio: profileBio,
      }
      if (profilePassword) {
        payload.password = profilePassword
        payload.currentPassword = profileCurrentPassword
      }

      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => null)

      if (!res.ok || !data?.success) {
        throw new Error(data?.message ?? t("saSettings.saveFailed"))
      }

      toast({ title: t("superadmin.profileUpdated"), description: t("superadmin.profileUpdatedDesc") })
      setProfileCurrentPassword("")
      setProfilePassword("")
      setProfileConfirmPassword("")
      await loadProfile()
    } catch (err: any) {
      toast({ title: t("common.error"), description: err?.message ?? t("saSettings.failedToSave"), variant: "destructive" })
    } finally {
      setProfileSaving(false)
    }
  }

  const handleInputChange = (field: string, value: any) => {
    setFormData((prev: any) => ({ ...prev, [field]: value }))
  }

  const handleSaveSettings = async () => {
    setIsSaving(true)
    try {
      const result = await updateSystemSettings(formData)
      if (result.success) {
        toast({ title: t("saSettings.settingsSaved"), description: t("saSettings.yourChangesHaveBeenSavedSuccessfully") })
        router.refresh()
      } else {
        toast({ title: t("common.error"), description: t("saSettings.saveFailedWith").replace("{error}", localizeError(result.message, language) ?? ""), variant: "destructive" })
      }
    } catch (error) {
      toast({ title: t("common.error"), description: t("saSettings.errorSavingSettings"), variant: "destructive" })
    }
    setIsSaving(false)
  }

  const handleDatabaseAction = async (action: string) => {
    try {
      const result = await performDatabaseAction(action)
      toast({ title: t("saSettings.success"), description: localizeError(result.message, language) })
    } catch (error) {
      toast({ title: t("common.error"), description: t("saSettings.errorPerformingAction"), variant: "destructive" })
    }
  }

  const handleConfirmRestriction = async () => {
    const next = pendingRestriction
    setRestrictionConfirmOpen(false)
    setRestrictionSaving(true)
    try {
      const result = await setFarmLocationRestriction(next)
      if (result.success && result.status) {
        setRestriction(result.status)
        toast({ title: next ? t("saSettings.restrictionEnabled") : t("saSettings.restrictionDisabled"), description: localizeError(result.message, language) })
        router.refresh()
      } else {
        toast({ title: t("common.error"), description: localizeError(result.message, language), variant: "destructive" })
      }
    } catch {
      toast({ title: t("common.error"), description: t("saSettings.failedToUpdateFarmLocationRestriction"), variant: "destructive" })
    } finally {
      setRestrictionSaving(false)
    }
  }

  const handleRestartServices = () => {
    setRestartConfirmOpen(false)
    toast({ title: t("saSettings.notImplemented"), description: t("saSettings.systemRestartWouldBeInitiatedNot") })
  }

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setBannerUploading(true)
    try {
      const form = new FormData()
      form.append("file", file)
      const res = await fetch("/api/upload/banner", { method: "POST", body: form })
      const data = await res.json()
      if (data.success) {
        setBannerPreview(data.bannerImage)
        toast({ title: t("saSettings.bannerUpdated"), description: t("saSettings.bannerImageUpdatedSuccessfully") })
        router.refresh()
      } else {
        toast({ title: t("common.error"), description: t("saSettings.bannerUploadFailedWith").replace("{error}", localizeError(data.message, language) ?? t("saSettings.unknownError")), variant: "destructive" })
      }
    } catch {
      toast({ title: t("common.error"), description: t("saSettings.errorUploadingBanner"), variant: "destructive" })
    } finally {
      setBannerUploading(false)
      e.target.value = ""
    }
  }

  const handleRemoveBanner = async () => {
    setRemoveBannerConfirmOpen(false)
    try {
      const res = await fetch("/api/system/banner", { method: "DELETE" })
      const data = await res.json()
      if (data.success) {
        setBannerPreview(null)
        toast({ title: t("saSettings.bannerRemoved"), description: t("saSettings.theProfilePageWillFallBack") })
        router.refresh()
      } else {
        toast({ title: t("common.error"), description: t("saSettings.failedToRemoveBanner"), variant: "destructive" })
      }
    } catch {
      toast({ title: t("common.error"), description: t("saSettings.errorRemovingBanner"), variant: "destructive" })
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t('superadmin.systemSettings') || 'System Settings'}</h1>
        <p className="text-sm text-gray-500 mt-0.5">{t('superadmin.configureSystemWideSettings') || 'Configure system-wide settings and preferences'}</p>
      </div>

      <div className="space-y-6">
        {/* Profile - this superadmin's own account, separate from system-wide settings below */}
        <Card id="profile">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <UserIcon className="h-5 w-5" />
              <span>{t('superadmin.profile')}</span>
            </CardTitle>
            <p className="text-sm text-gray-500">{t('superadmin.updateYourPersonalDetails')}</p>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center gap-4">
              <Avatar className="w-16 h-16 border-2 border-gray-100">
                <AvatarImage src={avatarPreview ?? undefined} alt={profileUser?.name} />
                <AvatarFallback className="bg-purple-100 text-purple-600 text-xl font-bold">
                  {profileInitials}
                </AvatarFallback>
              </Avatar>
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={avatarUploading}
                  onClick={() => avatarInputRef.current?.click()}
                >
                  {avatarUploading ? `${t('superadmin.saving')}` : t('superadmin.changeAvatar')}
                </Button>
                <p className="text-xs text-gray-400 mt-1">{t('superadmin.avatarHint')}</p>
              </div>
            </div>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              className="hidden"
              onChange={handleProfileAvatarChange}
            />

            <Separator />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="profileName">{t('superadmin.fullName')}</Label>
                <Input
                  id="profileName"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder={t('superadmin.fullName')}
                />
              </div>
              <div>
                <Label htmlFor="profileEmail">{t('superadmin.email')}</Label>
                <Input
                  id="profileEmail"
                  type="email"
                  value={profileEmail}
                  onChange={(e) => setProfileEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="profilePhone">{t('superadmin.phone')}</Label>
              <Input
                id="profilePhone"
                type="tel"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                placeholder={t('superadmin.phoneNumber')}
              />
            </div>

            <div>
              <Label htmlFor="profileBio">{t('superadmin.bio')}</Label>
              <Textarea
                id="profileBio"
                value={profileBio}
                onChange={(e) => setProfileBio(e.target.value)}
                placeholder={t('superadmin.tellUsAboutYourself')}
                rows={4}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <Label htmlFor="profileCurrentPassword">{t('superadmin.currentPassword')}</Label>
                <Input
                  id="profileCurrentPassword"
                  type="password"
                  value={profileCurrentPassword}
                  onChange={(e) => setProfileCurrentPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              <div>
                <Label htmlFor="profilePassword">{t('superadmin.newPassword')}</Label>
                <Input
                  id="profilePassword"
                  type="password"
                  value={profilePassword}
                  onChange={(e) => setProfilePassword(e.target.value)}
                  placeholder={t('superadmin.leaveBlankPassword')}
                />
              </div>
              <div>
                <Label htmlFor="profileConfirmPassword">{t('superadmin.confirmPassword')}</Label>
                <Input
                  id="profileConfirmPassword"
                  type="password"
                  value={profileConfirmPassword}
                  onChange={(e) => setProfileConfirmPassword(e.target.value)}
                  placeholder={t('superadmin.confirmPassword')}
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button onClick={handleSaveProfile} disabled={profileSaving}>
                {profileSaving ? t('superadmin.saving') : t('superadmin.saveChanges')}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* General Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Settings className="h-5 w-5" />
              <span>{t('superadmin.generalSettings') || 'General Settings'}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="siteName">{t('superadmin.siteName') || 'Site Name'}</Label>
                <Input
                  id="siteName"
                  value={formData.siteName || ''}
                  onChange={(e) => handleInputChange('siteName', e.target.value)}
                  placeholder={t('superadmin.enterSiteName') || 'Enter site name'}
                />
              </div>
              <div>
                <Label htmlFor="siteEmail">{t('superadmin.siteEmail') || 'Site Email'}</Label>
                <Input
                  id="siteEmail"
                  type="email"
                  value={formData.siteEmail || ''}
                  onChange={(e) => handleInputChange('siteEmail', e.target.value)}
                  placeholder={t('superadmin.enterSiteEmail') || 'Enter site email'}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="siteDescription">{t('superadmin.siteDescription') || 'Site Description'}</Label>
              <Textarea
                id="siteDescription"
                value={formData.siteDescription || ''}
                onChange={(e) => handleInputChange('siteDescription', e.target.value)}
                placeholder={t('superadmin.enterSiteDescription') || 'Enter site description'}
                rows={3}
              />
            </div>
          </CardContent>
        </Card>

        {/* User Management Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Shield className="h-5 w-5" />
              <span>{t('superadmin.userManagement') || 'User Management'}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="autoApproveUsers">{t('superadmin.autoApproveUsers') || 'Auto-approve new users'}</Label>
                <p className="text-sm text-gray-500">
                  {t('superadmin.autoApproveUsersDesc') || 'Automatically approve new user registrations'}
                </p>
              </div>
              <Switch 
                id="autoApproveUsers" 
                checked={formData.autoApproveUsers || false}
                onCheckedChange={(checked) => handleInputChange('autoApproveUsers', checked)}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="requireEmailVerification">{t('superadmin.requireEmailVerification') || 'Require email verification'}</Label>
                <p className="text-sm text-gray-500">
                  {t('superadmin.requireEmailVerificationDesc') || 'Users must verify their email before accessing the system'}
                </p>
              </div>
              <Switch 
                id="requireEmailVerification" 
                checked={formData.requireEmailVerification || false}
                onCheckedChange={(checked) => handleInputChange('requireEmailVerification', checked)}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="allowUserDeletion">{t('superadmin.allowUserDeletion') || 'Allow user deletion'}</Label>
                <p className="text-sm text-gray-500">
                  {t('superadmin.allowUserDeletionDesc') || 'Allow super admins to permanently delete user accounts'}
                </p>
              </div>
              <Switch 
                id="allowUserDeletion" 
                checked={formData.allowUserDeletion || false}
                onCheckedChange={(checked) => handleInputChange('allowUserDeletion', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* System Security & Access Control */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Shield className="h-5 w-5" />
              <span>{t("saSettings.systemSecurity")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="enableTwoFactor">{t("saSettings.require2faForAdmins")}</Label>
                <p className="text-sm text-gray-500">
                  {t("saSettings.forceTwoFactorAuthenticationForAdmin")}
                </p>
              </div>
              <Switch 
                id="enableTwoFactor" 
                checked={formData.enableTwoFactor || false}
                onCheckedChange={(checked) => handleInputChange('enableTwoFactor', checked)}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="sessionTimeout">{t("saSettings.autoLogoutInactiveSessions")}</Label>
                <p className="text-sm text-gray-500">
                  {t("saSettings.automaticallyLogOutUsersAfterPeriod")}
                </p>
              </div>
              <Switch 
                id="sessionTimeout" 
                checked={formData.sessionTimeout || false}
                onCheckedChange={(checked) => handleInputChange('sessionTimeout', checked)}
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="sessionDuration">{t("saSettings.sessionDurationHours")}</Label>
                <Input
                  id="sessionDuration"
                  type="number"
                  value={formData.sessionDuration || 8}
                  onChange={(e) => handleInputChange('sessionDuration', parseInt(e.target.value))}
                  placeholder={t("saSettings.enterSessionDuration")}
                />
              </div>
              <div>
                <Label htmlFor="maxLoginAttempts">{t("saSettings.maxLoginAttempts")}</Label>
                <Input
                  id="maxLoginAttempts"
                  type="number"
                  value={formData.maxLoginAttempts || 5}
                  onChange={(e) => handleInputChange('maxLoginAttempts', parseInt(e.target.value))}
                  placeholder={t("saSettings.enterMaxAttempts")}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Farm Location Restriction - applies immediately, not via Save Settings below */}
        <Card id="farm-location-restriction">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center space-x-2">
                <MapPin className="h-5 w-5" />
                <span>{t("saSettings.farmLocationRestriction")}</span>
              </span>
              {restriction && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    restriction.enabled ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${restriction.enabled ? "bg-green-500" : "bg-red-500"}`} />
                  {restriction.enabled ? t("saSettings.enabled") : t("saSettings.disabled")}
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {restriction ? (
              <>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label htmlFor="farmLocationRestriction">{t("saSettings.requireUsersToBeOnThe")}</Label>
                    <p className="text-sm text-gray-500">
                      {restriction.enabled
                        ? t("saSettings.onUsersMustBeWithinThe")
                        : t("saSettings.offUsersCanRecordLivestockActivities")}
                    </p>
                  </div>
                  <Switch
                    id="farmLocationRestriction"
                    checked={restriction.enabled}
                    disabled={restrictionSaving}
                    onCheckedChange={(checked) => {
                      setPendingRestriction(checked)
                      setRestrictionConfirmOpen(true)
                    }}
                  />
                </div>
                <p className="text-sm text-gray-500">
                  {t("saSettings.appliesTo")}
                </p>
                {restriction.updatedAt && (
                  <p className="text-xs text-gray-400">
                    {restriction.updatedByName
                      ? t("saSettings.lastChangedBy").replace("{name}", restriction.updatedByName).replace("{date}", new Date(restriction.updatedAt).toLocaleString())
                      : t("saSettings.lastChanged").replace("{date}", new Date(restriction.updatedAt).toLocaleString())}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-red-600">{t("saSettings.couldntLoadTheCurrentStatusRefresh")}</p>
            )}
          </CardContent>
        </Card>

        {/* Farmer subscriptions on/off - applies immediately, not via Save Settings below */}
        <SubscriptionSwitch />

        {/* Seasonal greetings and the year in review - each applies immediately */}
        <SeasonalSwitch />

        {/* Sell-by cutoff for drugs and feed - saved on its own, not via Save Settings below */}
        <ProductRulesSettings />

        {/* System Limits & Performance */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Settings className="h-5 w-5" />
              <span>{t("saSettings.systemLimits")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="maxUsersPerRole">{t("saSettings.maxUsersPerRole")}</Label>
                <Input
                  id="maxUsersPerRole"
                  type="number"
                  value={formData.maxUsersPerRole || 1000}
                  onChange={(e) => handleInputChange('maxUsersPerRole', parseInt(e.target.value))}
                  placeholder={t("saSettings.enterMaxUsers")}
                />
              </div>
              <div>
                <Label htmlFor="maxConsultationsPerDay">{t("saSettings.maxConsultationsDay")}</Label>
                <Input
                  id="maxConsultationsPerDay"
                  type="number"
                  value={formData.maxConsultationsPerDay || 500}
                  onChange={(e) => handleInputChange('maxConsultationsPerDay', parseInt(e.target.value))}
                  placeholder={t("saSettings.enterMaxConsultations")}
                />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="maintenanceMode">{t("saSettings.maintenanceMode")}</Label>
                <p className="text-sm text-gray-500">
                  {t("saSettings.enableMaintenanceModeToRestrictSystem")}
                </p>
              </div>
              <Switch 
                id="maintenanceMode" 
                checked={formData.maintenanceMode || false}
                onCheckedChange={(checked) => handleInputChange('maintenanceMode', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Notification Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Bell className="h-5 w-5" />
              <span>{t('superadmin.notifications') || 'Admin Notifications'}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="systemAlerts">{t("saSettings.systemAlerts")}</Label>
                <p className="text-sm text-gray-500">
                  {t("saSettings.getNotifiedAboutSystemErrorsDowntime")}
                </p>
              </div>
              <Switch 
                id="systemAlerts" 
                checked={formData.systemAlerts || false}
                onCheckedChange={(checked) => handleInputChange('systemAlerts', checked)}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="userRegistrationAlerts">{t('superadmin.userRegistrationAlerts') || 'User registration alerts'}</Label>
                <p className="text-sm text-gray-500">
                  {t('superadmin.userRegistrationAlertsDesc') || 'Get notified when new users register'}
                </p>
              </div>
              <Switch 
                id="userRegistrationAlerts" 
                checked={formData.userRegistrationAlerts || false}
                onCheckedChange={(checked) => handleInputChange('userRegistrationAlerts', checked)}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="suspiciousActivity">{t("saSettings.suspiciousActivityAlerts")}</Label>
                <p className="text-sm text-gray-500">
                  {t("saSettings.getNotifiedAboutFailedLoginAttempts")}
                </p>
              </div>
              <Switch 
                id="suspiciousActivity" 
                checked={formData.suspiciousActivityAlerts || false}
                onCheckedChange={(checked) => handleInputChange('suspiciousActivityAlerts', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Database Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Database className="h-5 w-5" />
              <span>{t('superadmin.databaseMaintenance') || 'Database & Maintenance'}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="backupFrequency">{t('superadmin.backupFrequency') || 'Backup Frequency'}</Label>
                <Select 
                  value={formData.backupFrequency || 'daily'} 
                  onValueChange={(value) => handleInputChange('backupFrequency', value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hourly">{t('superadmin.hourly') || 'Hourly'}</SelectItem>
                    <SelectItem value="daily">{t('superadmin.daily') || 'Daily'}</SelectItem>
                    <SelectItem value="weekly">{t('superadmin.weekly') || 'Weekly'}</SelectItem>
                    <SelectItem value="monthly">{t('superadmin.monthly') || 'Monthly'}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="retentionPeriod">{t('superadmin.dataRetention') || 'Data Retention (days)'}</Label>
                <Input
                  id="retentionPeriod"
                  type="number"
                  value={formData.dataRetention || 365}
                  onChange={(e) => handleInputChange('dataRetention', parseInt(e.target.value))}
                  placeholder={t('superadmin.enterRetentionPeriod') || 'Enter retention period'}
                />
              </div>
            </div>
            <Separator />
            <div className="space-y-2">
              <h4 className="font-medium">{t('superadmin.databaseActions') || 'Database Actions'}</h4>
              <div className="flex flex-wrap gap-2">
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={() => handleDatabaseAction('backup')}
                >
                  {t('superadmin.createBackup') || 'Create Backup'}
                </Button>
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={() => handleDatabaseAction('optimize')}
                >
                  {t('superadmin.optimizeDatabase') || 'Optimize Database'}
                </Button>
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={() => handleDatabaseAction('clearCache')}
                >
                  {t('superadmin.clearCache') || 'Clear Cache'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-red-600 hover:text-red-700"
                  onClick={() => setRestartConfirmOpen(true)}
                >
                  {t("saSettings.restartServices")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Email Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Mail className="h-5 w-5" />
              <span>{t('superadmin.emailConfiguration') || 'Email Configuration'}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="smtpHost">{t('superadmin.smtpHost') || 'SMTP Host'}</Label>
                <Input
                  id="smtpHost"
                  value={formData.smtpHost || ''}
                  onChange={(e) => handleInputChange('smtpHost', e.target.value)}
                  placeholder={t('superadmin.enterSmtpHost') || 'Enter SMTP host'}
                />
              </div>
              <div>
                <Label htmlFor="smtpPort">{t('superadmin.smtpPort') || 'SMTP Port'}</Label>
                <Input
                  id="smtpPort"
                  type="number"
                  value={formData.smtpPort || 587}
                  onChange={(e) => handleInputChange('smtpPort', parseInt(e.target.value))}
                  placeholder={t('superadmin.enterSmtpPort') || 'Enter SMTP port'}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="smtpUser">{t('superadmin.smtpUsername') || 'SMTP Username'}</Label>
                <Input
                  id="smtpUser"
                  type="email"
                  value={formData.smtpUser || ''}
                  onChange={(e) => handleInputChange('smtpUser', e.target.value)}
                  placeholder={t('superadmin.enterSmtpUsername') || 'Enter SMTP username'}
                />
              </div>
              <div>
                <Label htmlFor="smtpPass">{t('superadmin.smtpPassword') || 'SMTP Password'}</Label>
                <Input
                  id="smtpPass"
                  type="password"
                  value={formData.smtpPass || ''}
                  onChange={(e) => handleInputChange('smtpPass', e.target.value)}
                  placeholder={t('superadmin.enterSmtpPassword') || 'Enter SMTP password'}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="bookingNotificationEmail">{t("saSettings.bookingNotificationRecipient")}</Label>
              <Input
                id="bookingNotificationEmail"
                type="email"
                value={formData.bookingNotificationEmail || ''}
                onChange={(e) => handleInputChange('bookingNotificationEmail', e.target.value)}
                placeholder={t("saSettings.emailThatReceivesNewBookingNotifications")}
              />
              <p className="text-xs text-gray-500 mt-1">
                {t("saSettings.leaveEmptyToSendBookingNotifications")}
              </p>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="smtpSecure">{t('superadmin.useSslTls') || 'Use SSL/TLS'}</Label>
                <p className="text-sm text-gray-500">
                  {t('superadmin.useSslTlsDesc') || 'Enable secure connection for email sending'}
                </p>
              </div>
              <Switch
                id="smtpSecure"
                checked={formData.smtpSecure || false}
                onCheckedChange={(checked) => handleInputChange('smtpSecure', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Farmer Profile Banner */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Image className="h-5 w-5" />
              <span>{t("saSettings.farmerProfileBanner")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-gray-500">
              {t("saSettings.thisBannerIsShownAtThe")}
            </p>
            <div className="relative h-36 rounded-lg overflow-hidden border border-gray-200 bg-gray-50">
              {bannerPreview ? (
                <img src={bannerPreview} alt={t("saSettings.profileBanner")} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-gradient-to-r from-emerald-600 to-green-500 flex items-center justify-center">
                  <span className="text-white/70 text-sm">{t("saSettings.defaultGradientNoImageSet")}</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                disabled={bannerUploading}
                onClick={() => bannerInputRef.current?.click()}
              >
                <Upload className="h-4 w-4 mr-2" />
                {bannerUploading ? t("saSettings.uploading") : t("saSettings.uploadBanner")}
              </Button>
              {bannerPreview && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-500 hover:text-red-600 hover:bg-red-50"
                  onClick={() => setRemoveBannerConfirmOpen(true)}
                >
                  <X className="h-4 w-4 mr-1" />
                  {t("common.remove")}
                </Button>
              )}
              <span className="text-xs text-gray-400">{t("saSettings.jpegPngWebpOrGifMax")}</span>
            </div>
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={handleBannerUpload}
            />
          </CardContent>
        </Card>

        {/* Save Button */}
        <div className="flex justify-between items-center">
          <div className="flex items-center space-x-2 text-amber-600">
            <AlertTriangle className="h-4 w-4" />
            <span className="text-sm">{t("saSettings.changesRequireSystemRestartToTake")}</span>
          </div>
          <Button 
            className="flex items-center space-x-2" 
            onClick={handleSaveSettings}
            disabled={isSaving}
          >
            <Save className="h-4 w-4" />
            <span>{isSaving ? t("saSettings.saving") : (t('superadmin.saveSettings') || 'Save Settings')}</span>
          </Button>
        </div>
      </div>

      <AlertDialog open={restartConfirmOpen} onOpenChange={setRestartConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("saSettings.restartAllServices")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("saSettings.thisWillRestartAllServicesAny")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleRestartServices} className="bg-red-600 hover:bg-red-700 text-white">
              {t("saSettings.restartServices")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={removeBannerConfirmOpen} onOpenChange={setRemoveBannerConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("saSettings.removeTheCurrentBannerImage")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("saSettings.theProfilePageWillFallBack")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemoveBanner} className="bg-red-600 hover:bg-red-700 text-white">
              {t("common.remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={restrictionConfirmOpen} onOpenChange={setRestrictionConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingRestriction ? t("saSettings.enableTheFarmLocationRestriction") : t("saSettings.disableTheFarmLocationRestriction")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingRestriction
                ? t("saSettings.farmersAndVetsWillAgainHave")
                : t("saSettings.farmersAndVetsOnEveryFarm")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmRestriction}
              className={pendingRestriction ? "" : "bg-red-600 hover:bg-red-700 text-white"}
            >
              {pendingRestriction ? t("saSettings.enableRestriction") : t("saSettings.disableRestriction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}