"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { getDoctorsList, logPortalExport } from "@/lib/actions"
import type { RecordCapabilities } from "@/components/livestock/capabilities"
import { canModify } from "@/components/livestock/capabilities"
import { cn } from "@/lib/utils"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Combobox } from "@/components/ui/combobox"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Syringe, Plus, Pencil, Trash2, History, ChevronDown, Baby, FlaskConical, BarChart3, Download, FileText, ChevronLeft, ChevronRight, Flame } from "lucide-react"
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts"
import { useLanguage } from "@/contexts/LanguageContext"
import { localizeColumns } from "@/lib/export-columns"
import { useLocationGatedRequest, toQueryFields } from "@/components/livestock/location-gate"
import { useLatestRequest } from "@/hooks/use-latest-request"
import { useActionError } from "@/hooks/use-action-error"
import { useSaveOffline } from "@/hooks/use-save-offline"
import { awaitedBirths } from "@/lib/pregnancy"
import { inseminationCost, inseminationMethod, type InseminationMethod } from "@/lib/insemination"
import { heatCost } from "@/lib/heat"
import HeatPanel, { type HeatRecord } from "@/components/livestock/heat-panel"

interface Animal { _id: string; name: string; type: string; gender?: string | null; insuranceId?: string | null; earTagId?: string | null; status?: string | null }
interface Vet { _id: string; name: string; specialization: string }
interface InseminationRecord {
  _id: string
  animalId: string | null
  animalName: string | null
  /** Missing on records saved before the choice existed - those were all semen. */
  method?: InseminationMethod | null
  semenTypes: string[]
  semenPrice: number | null
  bullName?: string | null
  bullPrice?: number | null
  vetPrice: number | null
  injectionTime: string | null
  expectedBirthDate: string | null
  deliveredBabies: number | null
  vetName: string | null
  vetOrigin: string | null
  date: string
  notes: string | null
  previousRecordId?: string | null
  pregnancyFailed?: boolean | null
  createdById?: string | null
  createdByName?: string | null
}

interface InseminationManagerProps {
  /** The farm these records belong to - the owner's user id. */
  farmerId: string
  can: RecordCapabilities
  /** Hide the page title when the host page already provides one. */
  showHeader?: boolean
}

const SEMEN_TYPES = ["Sexed Freisian", "Sexed Jersey", "Ordinary Freisian", "Ordinary Jersey", "Fleckv", "Girolando"]

const today = new Date().toISOString().split("T")[0]
const PAGE_SIZE = 10

interface Pagination { page: number; pageSize: number; total: number; totalPages: number }
const emptyPagination: Pagination = { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1 }
interface CowSummaryRow { name: string; inseminations: number; failedAttempts: number; babies: number; totalCost: number; lastDate: string }

function PaginationFooter({ pagination, page, setPage, loading, className }: { pagination: Pagination; page: number; setPage: (updater: (p: number) => number) => void; loading: boolean; className?: string }) {
  const { t } = useLanguage()
  if (pagination.totalPages <= 1) return null
  return (
    <div className={cn("flex items-center justify-between flex-wrap gap-3 px-6 py-4 border-t border-gray-100", className)}>
      <p className="text-sm text-gray-500">
        {t("pagination.showing")}{" "}
        <span className="font-medium">{(pagination.page - 1) * pagination.pageSize + 1}</span>
        {" - "}
        <span className="font-medium">{Math.min(pagination.page * pagination.pageSize, pagination.total)}</span>
        {" "}{t("pagination.of")}{" "}
        <span className="font-medium">{pagination.total}</span>
      </p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1 || loading}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        {Array.from({ length: Math.min(pagination.totalPages, 5) }, (_, i) => {
          const startPage = Math.max(1, page - 2)
          const p = startPage + i
          if (p > pagination.totalPages) return null
          return (
            <Button key={p} variant={p === page ? "default" : "outline"} size="sm" onClick={() => setPage(() => p)} disabled={loading} className="min-w-[36px]">
              {p}
            </Button>
          )
        })}
        <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))} disabled={page >= pagination.totalPages || loading}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}

function BirthCountdown({ targetDate }: { targetDate: string }) {
  const { t } = useLanguage()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const target = new Date(targetDate).setHours(0, 0, 0, 0)
  const diff = target - now

  if (diff <= 0) {
    const overMs = Math.abs(diff)
    const overDays = Math.floor(overMs / (1000 * 60 * 60 * 24))
    const overHrs = Math.floor((overMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
    const overMins = Math.floor((overMs % (1000 * 60 * 60)) / (1000 * 60))
    const overSecs = Math.floor((overMs % (1000 * 60)) / 1000)
    return (
      <div className="text-center">
        <span className="text-xs text-red-600 font-semibold block">{targetDate}</span>
        <span className="text-xs text-red-500 font-mono">
          {t("insem.countdownOverdue").replace("{days}", String(overDays)).replace("{hours}", String(overHrs)).replace("{seconds}", String(overSecs))}
        </span>
      </div>
    )
  }

  const days = Math.floor(diff / (1000 * 60 * 60 * 24))
  const hrs = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
  const secs = Math.floor((diff % (1000 * 60)) / 1000)

  const urgency = days <= 7 ? "text-amber-600" : "text-green-600"

  return (
    <div className="text-center">
      {/* <span className="text-xs text-gray-500 block">{targetDate}</span> */}
      <span className={`text-xs font-mono font-semibold ${urgency}`}>
        {days}d {hrs}h {mins}m {secs}s
      </span>
    </div>
  )
}

export default function InseminationManager({ farmerId, can, showHeader = true }: InseminationManagerProps) {
  const { t } = useLanguage()
  const { submitWithLocationGate, dialog: locationGateDialog } = useLocationGatedRequest()
  const [animals, setAnimals] = useState<Animal[]>([])
  const [vets, setVets] = useState<Vet[]>([])
  // include females + animals with undefined/null gender (exclude confirmed males and deceased animals)
  const femaleAnimals = animals.filter(a => a.gender !== "male" && a.status !== "Deceased")
  // Suggested for a bull mating; the farmer can also type a bull from another farm.
  const bulls = animals.filter(a => a.gender === "male" && a.status !== "Deceased")
  const [records, setRecords] = useState<InseminationRecord[]>([])
  // The "On heat" tab's records (components/livestock/heat-panel.tsx).
  const [heatRecords, setHeatRecords] = useState<HeatRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editRecord, setEditRecord] = useState<InseminationRecord | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [genderAlertAnimal, setGenderAlertAnimal] = useState<Animal | null>(null)
  const [semenTypeOpen, setSemenTypeOpen] = useState(false)
  const [reinseminateFrom, setReinseminateFrom] = useState<InseminationRecord | null>(null)
  const [reinseminateConfirm, setReinseminateConfirm] = useState<InseminationRecord | null>(null)
  // A user who can neither create nor edit has nothing to do on the Record tab, so it
  // is hidden and History becomes the landing tab.
  const showRecordTab = can.create || can.update
  const [activeTab, setActiveTab] = useState(showRecordTab ? "record" : "history")
  // The Record tab doubles as the edit form, so a user with update-but-not-create
  // still needs it - but must not be able to submit it as a new record.
  const canSubmitForm = editRecord ? can.update : can.create

  // Form fields
  const [animalId, setAnimalId] = useState("")
  const [method, setMethod] = useState<InseminationMethod>("semen")
  const [semenTypes, setSemenTypes] = useState<string[]>([])
  const [semenPrice, setSemenPrice] = useState("")
  const [bullName, setBullName] = useState("")
  const [bullPrice, setBullPrice] = useState("")
  const [vetPrice, setVetPrice] = useState("")
  const [injectionTime, setInjectionTime] = useState("")
  const [expectedBirthDate, setExpectedBirthDate] = useState("")
  const [deliveredBabies, setDeliveredBabies] = useState("")
  // A delegated vet is the vet who performed the procedure, so the field starts as
  // - and stays - their own name. The farmer instead picks from the roster below.
  const [vetName, setVetName] = useState(can.isDelegate ? can.currentUserName : "")
  const [vetOrigin, setVetOrigin] = useState("")
  const [insuranceId, setInsuranceId] = useState("")
  const [earTagId, setEarTagId] = useState("")
  const [date, setDate] = useState(today)
  const [notes, setNotes] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})

  // One live pregnancy per animal (lib/pregnancy.ts), overdue ones included. It drives
  // the "Expected births" card and which animals the form hides, and the dashboard
  // counts it the same way.
  const births = useMemo(() => awaitedBirths(records), [records])
  const pregnantAnimalIds = useMemo(
    () => new Set([...births.upcoming, ...births.overdue].filter(r => r.animalId).map(r => r.animalId as string)),
    [births]
  )

  const availableAnimals = useMemo(
    () => femaleAnimals.filter(a => !pregnantAnimalIds.has(a._id) || a._id === animalId),
    [femaleAnimals, pregnantAnimalIds, animalId]
  )

  // The farm's males of the chosen animal's kind, suggested in the Bull field.
  const selectedType = animals.find(a => a._id === animalId)?.type?.toLowerCase()
  const matchingBulls = selectedType ? bulls.filter(b => b.type?.toLowerCase() === selectedType) : bulls

  const calcExpectedBirth = (insemDate: string) => {
    if (!insemDate) return ""
    const d = new Date(insemDate)
    d.setDate(d.getDate() + 283)
    return d.toISOString().split("T")[0]
  }

  const handleDateChange = (val: string) => {
    setDate(val)
    const selectedAnimal = animals.find(a => a._id === animalId)
    if (selectedAnimal?.type?.toLowerCase() === "cow") {
      setExpectedBirthDate(calcExpectedBirth(val))
    }
  }

  const handleAnimalChange = (val: string) => {
    setAnimalId(val)
    const selectedAnimal = animals.find(a => a._id === val)
    setInsuranceId(selectedAnimal?.insuranceId || "")
    setEarTagId(selectedAnimal?.earTagId || "")
    if (selectedAnimal?.type?.toLowerCase() === "cow" && date) {
      setExpectedBirthDate(calcExpectedBirth(date))
    }
  }

  const birthCountdown = useMemo(() => {
    if (!expectedBirthDate) return null
    const diff = Math.ceil((new Date(expectedBirthDate).getTime() - new Date().setHours(0, 0, 0, 0)) / (1000 * 60 * 60 * 24))
    return diff
  }, [expectedBirthDate])

  // Filters
  const [filterAnimal, setFilterAnimal] = useState("")
  const [filterMonth, setFilterMonth] = useState("")

  // Backend-paginated History table (10 per page). The filters above now resolve
  // server-side; filteredRecords (below) stays client-side and full-dataset, feeding
  // only the "Total Cost" summary card and export, which must reflect everything.
  const [historyPage, setHistoryPage] = useState(1)
  const [historyRecords, setHistoryRecords] = useState<InseminationRecord[]>([])
  const [historyPagination, setHistoryPagination] = useState<Pagination>(emptyPagination)
  const [historyLoading, setHistoryLoading] = useState(false)
  const isHistoryFirstRun = useRef(true)

  // Backend-paginated Reports "Summary per Animal" table (10 per page). The bar
  // charts below it still use the full, unpaginated cowSummary further down.
  const [reportsPage, setReportsPage] = useState(1)
  const [reportsSummary, setReportsSummary] = useState<CowSummaryRow[]>([])
  const [reportsPagination, setReportsPagination] = useState<Pagination>(emptyPagination)
  const [reportsLoading, setReportsLoading] = useState(false)
  const isReportsFirstRun = useRef(true)

  useEffect(() => {
    async function init() {
      // Animals come from the guarded endpoint rather than the getAnimals() server
      // action, which performs no authorization of its own.
      const animalsRes = await fetch(`/api/farm-animals?farmerId=${farmerId}&module=insemination`)
      const animalsData = animalsRes.ok ? await animalsRes.json() : []
      setAnimals(Array.isArray(animalsData) ? animalsData : [])
      // Only the farmer picks a vet from the roster. Skipping this for a delegated
      // vet avoids pulling every doctor's contact details into a portal that has no
      // use for them.
      if (!can.isDelegate) setVets(await getDoctorsList())
      await Promise.all([
        fetchRecords(farmerId),
        fetchHeatRecords(farmerId),
        fetchHistoryPage(farmerId, 1, "", ""),
        fetchReportsPage(farmerId, 1),
      ])
      setLoading(false)
    }
    init()
  }, [farmerId])

  const recordsRequest = useLatestRequest()
  const heatRequest = useLatestRequest()
  const historyRequest = useLatestRequest()
  const reportsRequest = useLatestRequest()
  const reportError = useActionError()
  const saveOffline = useSaveOffline()

  const fetchRecords = async (id: string) => {
    const isLatest = recordsRequest()
    const res = await fetch(`/api/insemination?farmerId=${id}`)
    const data = await res.json()
    if (!isLatest()) return
    setRecords(Array.isArray(data) ? data : [])
  }

  const fetchHeatRecords = async (id: string) => {
    const isLatest = heatRequest()
    const res = await fetch(`/api/heat?farmerId=${id}`)
    const data = res.ok ? await res.json() : []
    if (!isLatest()) return
    setHeatRecords(Array.isArray(data) ? data : [])
  }

  const fetchHistoryPage = async (id: string, page: number, animalId: string, month: string) => {
    const isLatest = historyRequest()
    setHistoryLoading(true)
    try {
      const params = new URLSearchParams({ farmerId: id, page: String(page), limit: String(PAGE_SIZE) })
      if (animalId) params.set("animalId", animalId)
      if (month) params.set("month", month)
      const res = await fetch(`/api/insemination?${params.toString()}`)
      const data = await res.json()
      if (!isLatest()) return
      const pagination: Pagination = data?.pagination || emptyPagination
      if (pagination.total > 0 && page > pagination.totalPages) {
        await fetchHistoryPage(id, pagination.totalPages, animalId, month)
        return
      }
      setHistoryRecords(Array.isArray(data?.records) ? data.records : [])
      setHistoryPagination(pagination)
    } finally {
      if (isLatest()) setHistoryLoading(false)
    }
  }

  const fetchReportsPage = async (id: string, page: number) => {
    const isLatest = reportsRequest()
    setReportsLoading(true)
    try {
      const params = new URLSearchParams({ farmerId: id, page: String(page), limit: String(PAGE_SIZE), view: "summary" })
      const res = await fetch(`/api/insemination?${params.toString()}`)
      const data = await res.json()
      if (!isLatest()) return
      const pagination: Pagination = data?.pagination || emptyPagination
      if (pagination.total > 0 && page > pagination.totalPages) {
        await fetchReportsPage(id, pagination.totalPages)
        return
      }
      setReportsSummary(Array.isArray(data?.summary) ? data.summary : [])
      setReportsPagination(pagination)
    } finally {
      if (isLatest()) setReportsLoading(false)
    }
  }

  useEffect(() => {
    if (isHistoryFirstRun.current) return
    setHistoryPage(1)
  }, [filterAnimal, filterMonth])

  useEffect(() => {
    if (isHistoryFirstRun.current) { isHistoryFirstRun.current = false; return }
    fetchHistoryPage(farmerId, historyPage, filterAnimal, filterMonth)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyPage, filterAnimal, filterMonth])

  useEffect(() => {
    if (isReportsFirstRun.current) { isReportsFirstRun.current = false; return }
    fetchReportsPage(farmerId, reportsPage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportsPage])

  const filteredRecords = useMemo(() => {
    let data = [...records]
    if (filterAnimal) data = data.filter(r => r.animalId === filterAnimal)
    if (filterMonth) data = data.filter(r => r.date.startsWith(filterMonth))
    return data
  }, [records, filterAnimal, filterMonth])

  const validate = () => {
    const e: Record<string, string> = {}
    if (!animalId) e.animalId = t("insem.selectAnAnimal")
    if (method === "semen" && !semenTypes.length) e.semenTypes = t("insem.selectAtLeastOneSemenType")
    if (!date) e.date = t("insem.selectADate")
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const resetForm = () => {
    setAnimalId(""); setInsuranceId(""); setEarTagId(""); setMethod("semen"); setSemenTypes([]); setSemenPrice("")
    setBullName(""); setBullPrice(""); setVetPrice("")
    setInjectionTime(""); setExpectedBirthDate(""); setDeliveredBabies("")
    setVetName(can.isDelegate ? can.currentUserName : ""); setVetOrigin("")
    setDate(today); setNotes(""); setErrors({}); setEditRecord(null)
    setSemenTypeOpen(false); setReinseminateFrom(null)
  }

  const handleSubmit = async () => {
    if (!validate()) return
    // Block save if selected animal has no gender defined
    const selectedAnimal = animals.find(a => a._id === animalId)
    if (selectedAnimal && !selectedAnimal.gender) {
      setGenderAlertAnimal(selectedAnimal)
      return
    }
    setSaving(true)
    const wasAdd = !editRecord
    const animal = animals.find(a => a._id === animalId)
    const body = {
      farmerId,
      animalId: animalId || null,
      animalName: animal?.name || null,
      method,
      ...(method === "bull" ? { semenTypes: [], semenPrice: "", bullName, bullPrice } : { semenTypes, semenPrice, bullName: "", bullPrice: "" }),
      vetPrice, injectionTime,
      expectedBirthDate, deliveredBabies: deliveredBabies ? Number(deliveredBabies) : null,
      vetName, vetOrigin, date, notes,
      // Preserve lineage/outcome on edit; attach lineage to the previous attempt when re-inseminating
      previousRecordId: editRecord ? (editRecord.previousRecordId || null) : (reinseminateFrom?._id || null),
      pregnancyFailed: editRecord ? !!editRecord.pregnancyFailed : false,
    }

    let located = {}
    const res = await submitWithLocationGate((loc) => {
      located = loc
      return editRecord
        ? fetch("/api/insemination", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editRecord._id, ...body, ...loc }) })
        : fetch("/api/insemination", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, ...loc }) })
    }).catch(() => null)
    // No connection: a new record is kept on the phone, with where it was made.
    if (!res && !editRecord && (await saveOffline("insemination", { ...body, ...located }))) {
      resetForm()
      setSaving(false)
      return
    }
    // Keep the form on a failure (wrong location included) so nothing has to be retyped.
    if (!res?.ok) {
      setSaving(false)
      reportError(res)
      return
    }

    // Saved - free the form now and let the tables catch up in the background, all at once.
    resetForm()
    setSaving(false)
    const refreshes = [fetchRecords(farmerId), fetchReportsPage(farmerId, reportsPage)]
    if (wasAdd && historyPage !== 1) setHistoryPage(1)
    else refreshes.push(fetchHistoryPage(farmerId, historyPage, filterAnimal, filterMonth))
    Promise.all(refreshes).catch(() => {})
  }

  // Mark the previous attempt as a failed pregnancy (keeping it in history) and
  // pre-fill a fresh insemination record for the same animal.
  const handleReinseminate = async (r: InseminationRecord) => {
    const res = await submitWithLocationGate((loc) =>
      fetch("/api/insemination", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: r._id,
          animalId: r.animalId, animalName: r.animalName, method: inseminationMethod(r), semenTypes: r.semenTypes,
          semenPrice: r.semenPrice, bullName: r.bullName ?? null, bullPrice: r.bullPrice ?? null,
          vetPrice: r.vetPrice, injectionTime: r.injectionTime,
          expectedBirthDate: r.expectedBirthDate, deliveredBabies: r.deliveredBabies,
          vetName: r.vetName, vetOrigin: r.vetOrigin, date: r.date, notes: r.notes,
          previousRecordId: r.previousRecordId || null,
          pregnancyFailed: true,
          ...loc,
        }),
      })
    ).catch(() => null)
    // Only start the new attempt once the old one is really marked failed - otherwise the
    // new record would point back at an attempt that still reads as a live pregnancy.
    if (!res?.ok) {
      reportError(res)
      return
    }
    Promise.all([
      fetchRecords(farmerId),
      fetchHistoryPage(farmerId, historyPage, filterAnimal, filterMonth),
      fetchReportsPage(farmerId, reportsPage),
    ]).catch(() => {})

    resetForm()
    setReinseminateFrom(r)
    setAnimalId(r.animalId || "")
    // The new attempt starts with the same method; the farmer can switch it.
    setMethod(inseminationMethod(r))
    const animal = animals.find(a => a._id === r.animalId)
    setInsuranceId(animal?.insuranceId || "")
    setEarTagId(animal?.earTagId || "")
    if (animal?.type?.toLowerCase() === "cow") setExpectedBirthDate(calcExpectedBirth(today))
    setActiveTab("record")
  }

  // From the "On heat" tab: start an insemination record for the cow that is on heat.
  const handleInseminateFromHeat = (h: HeatRecord) => {
    resetForm()
    const animal = animals.find(a => a._id === h.animalId)
    setAnimalId(h.animalId || "")
    setInsuranceId(animal?.insuranceId || "")
    setEarTagId(animal?.earTagId || "")
    if (animal?.type?.toLowerCase() === "cow") setExpectedBirthDate(calcExpectedBirth(today))
    setActiveTab("record")
  }

  const handleEdit = (r: InseminationRecord) => {
    setEditRecord(r)
    setAnimalId(r.animalId || "")
    setInsuranceId(animals.find(a => a._id === r.animalId)?.insuranceId || "")
    setEarTagId(animals.find(a => a._id === r.animalId)?.earTagId || "")
    setMethod(inseminationMethod(r))
    setSemenTypes(r.semenTypes || [])
    setSemenPrice(r.semenPrice != null ? String(r.semenPrice) : "")
    setBullName(r.bullName || "")
    setBullPrice(r.bullPrice != null ? String(r.bullPrice) : "")
    setVetPrice(r.vetPrice != null ? String(r.vetPrice) : "")
    setInjectionTime(r.injectionTime || "")
    setExpectedBirthDate(r.expectedBirthDate || "")
    setDeliveredBabies(r.deliveredBabies != null ? String(r.deliveredBabies) : "")
    setVetName(r.vetName || "")
    setVetOrigin(r.vetOrigin || "")
    setDate(r.date)
    setNotes(r.notes || "")
  }

  // Deletes take the row off straight away; the reload afterwards corrects the reports
  // and paging, and brings the row back if the delete didn't go through.
  const handleDelete = async (id: string) => {
    setDeleteId(null)
    setRecords(prev => prev.filter(r => r._id !== id))
    setHistoryRecords(prev => prev.filter(r => r._id !== id))
    const res = await submitWithLocationGate((loc) => {
      const params = new URLSearchParams({ id, ...toQueryFields(loc) })
      return fetch(`/api/insemination?${params.toString()}`, { method: "DELETE" })
    }).catch(() => null)
    if (!res?.ok) reportError(res)
    Promise.all([
      fetchRecords(farmerId),
      fetchHistoryPage(farmerId, historyPage, filterAnimal, filterMonth),
      fetchReportsPage(farmerId, reportsPage),
    ]).catch(() => {})
  }

  // Breeding spend: inseminations plus the hormones given to bring cows on heat, under
  // the same animal and month filters - as the farm report counts it (lib/farm-pnl.ts).
  const totalCost = useMemo(() => {
    const heat = heatRecords
      .filter(h => (!filterAnimal || h.animalId === filterAnimal) && (!filterMonth || h.date.startsWith(filterMonth)))
      .reduce((s, h) => s + heatCost(h), 0)
    return filteredRecords.reduce((s, r) => s + inseminationCost(r), 0) + heat
  }, [filteredRecords, heatRecords, filterAnimal, filterMonth])

  const upcoming = births.upcoming.length
  const overdue = births.overdue.length

  const totalBabies = useMemo(() =>
    records.reduce((s, r) => s + (r.deliveredBabies || 0), 0),
    [records]
  )

  // Per-cow summary for reports
  const summarizeByAnimal = (list: InseminationRecord[]) => {
    const map: Record<string, { name: string; inseminations: number; failedAttempts: number; babies: number; totalCost: number; lastDate: string }> = {}
    list.forEach(r => {
      const key = r.animalId || "general"
      if (!map[key]) map[key] = { name: r.animalName || t("insem.general"), inseminations: 0, failedAttempts: 0, babies: 0, totalCost: 0, lastDate: "" }
      map[key].inseminations += 1
      if (r.pregnancyFailed) map[key].failedAttempts += 1
      map[key].babies += r.deliveredBabies || 0
      map[key].totalCost += inseminationCost(r)
      if (!map[key].lastDate || r.date > map[key].lastDate) map[key].lastDate = r.date
    })
    return Object.values(map).sort((a, b) => b.inseminations - a.inseminations)
  }

  const cowSummary = useMemo(() => summarizeByAnimal(records), [records])

  const getAnimalInsuranceId = (id: string | null) =>
    animals.find(a => a._id === id)?.insuranceId || "—"

  // Export
  const [exportOpen, setExportOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportAnimalFilter, setExportAnimalFilter] = useState("")

  const exportFilteredRecords = useMemo(
    () => exportAnimalFilter ? records.filter(r => r.animalId === exportAnimalFilter) : records,
    [records, exportAnimalFilter]
  )
  const exportSummary = useMemo(() => summarizeByAnimal(exportFilteredRecords), [exportFilteredRecords])
  const exportTotalBabies = useMemo(
    () => exportFilteredRecords.reduce((s, r) => s + (r.deliveredBabies || 0), 0),
    [exportFilteredRecords]
  )
  const exportTotalCost = useMemo(
    () => exportFilteredRecords.reduce((s, r) => s + inseminationCost(r), 0),
    [exportFilteredRecords]
  )
  const exportAnimalName = exportAnimalFilter ? animals.find(a => a._id === exportAnimalFilter)?.name || "" : ""

  const exportToPDF = async () => {
    setExporting(true)
    try {
      const jsPDF = (await import("jspdf")).default
      const doc = new jsPDF()

      // Header
      doc.setTextColor(17, 24, 39)
      doc.setFontSize(16); doc.setFont("helvetica", "bold")
      doc.text(exportAnimalName ? `${t('farmer.inseminationReportTitle')} — ${exportAnimalName}` : t('farmer.inseminationReportTitle'), 15, 18)
      doc.setTextColor(75, 85, 99)
      doc.setFontSize(10); doc.setFont("helvetica", "normal")
      doc.setDrawColor(226, 232, 240)
      doc.line(0, 38, 210, 38)

      // Meta
      doc.setTextColor(55, 65, 81); doc.setFontSize(10)
      doc.text(t("insem.pdfGenerated").replace("{date}", new Date().toLocaleString()), 15, 50)
      doc.text(t("insem.pdfGeneratedBy").replace("{name}", can.currentUserName || t("insem.unknown")), 15, 58)

      // Summary box
      doc.setFillColor(248, 250, 252); doc.setDrawColor(226, 232, 240)
      doc.rect(15, 66, 180, 28, "FD")
      doc.setTextColor(22, 163, 74); doc.setFontSize(11); doc.setFont("helvetica", "bold")
      doc.text(t("insem.summary"), 20, 77)
      doc.setTextColor(55, 65, 81); doc.setFont("helvetica", "normal"); doc.setFontSize(10)
      doc.text(t("insem.pdfTotalRecords").replace("{count}", String(exportFilteredRecords.length)), 20, 87)
      doc.text(t("insem.pdfTotalBabies").replace("{count}", String(exportTotalBabies)), 80, 87)
      doc.text(t("insem.pdfTotalCost").replace("{amount}", exportTotalCost.toLocaleString()), 145, 87)

      // Per-cow summary table
      let y = 106

      doc.setFontSize(11); doc.setFont("helvetica", "bold"); doc.setTextColor(55, 65, 81)
      doc.text(t("insem.animalDetails"), 15, y - 4)
      y += 6

      const summaryCols = {
        animal: { x: 17, width: 20 },
        insurance: { x: 39, width: 22 },
        earTag: { x: 63, width: 18 },
        inseminations: { x: 84, width: 16 },
        failed: { x: 103, width: 14 },
        babies: { x: 120, width: 14 },
        cost: { x: 138, width: 26 },
      }

      doc.setFillColor(22, 163, 74)
      doc.rect(15, y - 6, 180, 8, "F")
      doc.setTextColor(255, 255, 255)
      doc.setFontSize(8); doc.setFont("helvetica", "bold")
      doc.text(t("insem.animal"), summaryCols.animal.x, y)
      doc.text(t("insem.insuranceId"), summaryCols.insurance.x, y)
      doc.text(t("insem.earTagId"), summaryCols.earTag.x, y)
      doc.text(t("insem.insem"), summaryCols.inseminations.x, y)
      doc.text(t("insem.failed"), summaryCols.failed.x, y)
      doc.text(t("insem.babies"), summaryCols.babies.x, y)
      doc.text(t("insem.cost"), summaryCols.cost.x, y)
      doc.setFont("helvetica", "normal")
      y += 8

      exportSummary.forEach((c, i) => {
        const animal = animals.find(a => a.name === c.name)

        const animalLines = doc.splitTextToSize(c.name || "—", summaryCols.animal.width)
        const insuranceLines = doc.splitTextToSize(animal?.insuranceId || "—", summaryCols.insurance.width)
        const earTagLines = doc.splitTextToSize(animal?.earTagId || "—", summaryCols.earTag.width)

        const rowHeight = Math.max(animalLines.length, insuranceLines.length, earTagLines.length, 1) * 5 + 4

        if (y + rowHeight > 270) { doc.addPage(); y = 20 }

        if (i % 2 === 0) { doc.setFillColor(248, 250, 252); doc.rect(15, y - 4, 180, rowHeight, "F") }
        doc.setDrawColor(226, 232, 240); doc.rect(15, y - 4, 180, rowHeight)
        doc.setTextColor(55, 65, 81)
        doc.text(animalLines, summaryCols.animal.x, y)
        doc.text(insuranceLines, summaryCols.insurance.x, y)
        doc.text(earTagLines, summaryCols.earTag.x, y)
        doc.text(String(c.inseminations), summaryCols.inseminations.x, y)
        doc.setTextColor(220, 38, 38)
        doc.text(c.failedAttempts > 0 ? String(c.failedAttempts) : "—", summaryCols.failed.x, y)
        doc.setTextColor(22, 163, 74)
        doc.text(String(c.babies), summaryCols.babies.x, y)
        doc.setTextColor(55, 65, 81)
        doc.text(c.totalCost > 0 ? c.totalCost.toLocaleString() : "—", summaryCols.cost.x, y)
        y += rowHeight
      })

      // Detailed records section
      y += 16
      if (y > 240) { doc.addPage(); y = 20 }

      doc.setFontSize(11); doc.setFont("helvetica", "bold"); doc.setTextColor(55, 65, 81)
      doc.text(t("insem.semenDetailsDaysToBirth"), 15, y - 4)
      y += 6

      // ── Column layout (narrowed to fit new "Days to Birth" column) ──
      const detailCols = {
        date: { x: 18, width: 18 },
        animal: { x: 37, width: 20 },
        semen: { x: 58, width: 26 },
        semenPrice: { x: 86, width: 17 },
        vetPrice: { x: 105, width: 15 },
        expectedBirth: { x: 122, width: 24 },
        babies: { x: 150, width: 10 },
        daysToBirth: { x: 162, width: 33 },
      }

      const drawDetailHeader = () => {
        doc.setFillColor(22, 163, 74)
        doc.rect(15, y - 6, 180, 8, "F")
        doc.setTextColor(255, 255, 255)
        doc.setFontSize(8); doc.setFont("helvetica", "bold")
        doc.text(t("insem.date"), detailCols.date.x, y)
        doc.text(t("insem.animal"), detailCols.animal.x, y)
        doc.text(t("insem.semenOrBull"), detailCols.semen.x, y)
        doc.text(t("insem.price"), detailCols.semenPrice.x, y)
        doc.text(t("insem.vetPrice"), detailCols.vetPrice.x, y)
        doc.text(t("insem.expBirth"), detailCols.expectedBirth.x, y)
        doc.text(t("insem.babies"), detailCols.babies.x, y)
        doc.text(t("insem.outcome"), detailCols.daysToBirth.x, y)
        doc.setFont("helvetica", "normal")
        y += 8
      }

      drawDetailHeader()

      exportFilteredRecords.forEach((r, i) => {
        const isBull = inseminationMethod(r) === "bull"
        const semenText = isBull
          ? [t("insem.bull"), r.bullName].filter(Boolean).join(": ")
          : Array.isArray(r.semenTypes) ? r.semenTypes.join(", ") : r.semenTypes || "—"
        const breedingPrice = isBull ? r.bullPrice : r.semenPrice
        const semenLines = doc.splitTextToSize(semenText, detailCols.semen.width)
        const animalLines = doc.splitTextToSize(r.animalName || t("insem.general"), detailCols.animal.width)
        const rowHeight = Math.max(semenLines.length, animalLines.length, 1) * 5 + 4

        // ── Compute days to birth ──────────────────────────────────────
        let daysToBirthText = "—"
        let daysToBirthColor: [number, number, number] = [156, 163, 175] // gray

        if (r.pregnancyFailed) {
          daysToBirthText = t("insem.notPregnant")
          daysToBirthColor = [220, 38, 38]   // red
        } else if (r.expectedBirthDate && r.deliveredBabies == null) {
          const diffDays = Math.ceil(
            (new Date(r.expectedBirthDate).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0))
            / (1000 * 60 * 60 * 24)
          )
          if (diffDays > 7) {
            daysToBirthText = t("insem.daysRemaining").replace("{days}", String(diffDays))
            daysToBirthColor = [22, 163, 74]   // green
          } else if (diffDays >= 0) {
            daysToBirthText = diffDays === 0 ? t("insem.dueToday") : t("insem.daysRemaining").replace("{days}", String(diffDays))
            daysToBirthColor = [217, 119, 6]   // amber
          } else {
            daysToBirthText = t("insem.daysOverdue").replace("{days}", String(Math.abs(diffDays)))
            daysToBirthColor = [220, 38, 38]   // red
          }
        } else if (r.deliveredBabies != null) {
          daysToBirthText = r.deliveredBabies === 0 ? t("insem.noLiveCalf") : t("insem.delivered")
          daysToBirthColor = [100, 116, 139]   // slate
        }
        // ──────────────────────────────────────────────────────────────

        if (y + rowHeight > 270) {
          doc.addPage()
          y = 20
          drawDetailHeader()
        }

        if (i % 2 === 0) { doc.setFillColor(248, 250, 252); doc.rect(15, y - 4, 180, rowHeight, "F") }
        doc.setDrawColor(226, 232, 240); doc.rect(15, y - 4, 180, rowHeight)

        doc.setTextColor(55, 65, 81)
        doc.text(new Date(r.date).toLocaleDateString(), detailCols.date.x, y)
        doc.text(animalLines, detailCols.animal.x, y)
        doc.text(semenLines, detailCols.semen.x, y)
        doc.text(breedingPrice != null ? breedingPrice.toLocaleString() : "—", detailCols.semenPrice.x, y)
        doc.text(r.vetPrice != null ? r.vetPrice.toLocaleString() : "—", detailCols.vetPrice.x, y)
        doc.text(r.expectedBirthDate || "—", detailCols.expectedBirth.x, y)

        doc.setTextColor(22, 163, 74)
        doc.text(r.deliveredBabies != null ? String(r.deliveredBabies) : "—", detailCols.babies.x, y)

        // ── Render Days to Birth with its color ──
        doc.setTextColor(...daysToBirthColor)
        doc.text(daysToBirthText, detailCols.daysToBirth.x, y)

        y += rowHeight
      })

      // ── Third table: Vet & Injection Details ──────────────────────────
      y += 16
      if (y > 240) { doc.addPage(); y = 20 }

      doc.setFontSize(11); doc.setFont("helvetica", "bold"); doc.setTextColor(55, 65, 81)
      doc.text(t("insem.vetInjectionDetails"), 15, y - 4)
      y += 6

      const vetCols = {
        animal: { x: 18, width: 30 },
        vetName: { x: 50, width: 40 },
        vetOrigin: { x: 92, width: 45 },
        injection: { x: 139, width: 25 },
        notes: { x: 166, width: 29 },
      }

      const drawVetHeader = () => {
        doc.setFillColor(22, 163, 74)
        doc.rect(15, y - 6, 180, 8, "F")
        doc.setTextColor(255, 255, 255)
        doc.setFontSize(8); doc.setFont("helvetica", "bold")
        doc.text(t("insem.animal"), vetCols.animal.x, y)
        doc.text(t("insem.vetName"), vetCols.vetName.x, y)
        doc.text(t("insem.organization"), vetCols.vetOrigin.x, y)
        doc.text(t("insem.injectionTime"), vetCols.injection.x, y)
        doc.text(t("insem.notes"), vetCols.notes.x, y)
        doc.setFont("helvetica", "normal")
        y += 8
      }

      drawVetHeader()

      exportFilteredRecords.forEach((r, i) => {
        const animalLines = doc.splitTextToSize(r.animalName || t("insem.general"), vetCols.animal.width)
        const vetNameLines = doc.splitTextToSize(r.vetName || "—", vetCols.vetName.width)
        const originLines = doc.splitTextToSize(r.vetOrigin || "—", vetCols.vetOrigin.width)
        const notesLines = doc.splitTextToSize(r.notes || "—", vetCols.notes.width)
        const rowHeight = Math.max(animalLines.length, vetNameLines.length, originLines.length, notesLines.length, 1) * 5 + 4

        if (y + rowHeight > 270) {
          doc.addPage(); y = 20
          drawVetHeader()
        }

        if (i % 2 === 0) { doc.setFillColor(248, 250, 252); doc.rect(15, y - 4, 180, rowHeight, "F") }
        doc.setDrawColor(226, 232, 240); doc.rect(15, y - 4, 180, rowHeight)
        doc.setTextColor(55, 65, 81)
        doc.text(animalLines, vetCols.animal.x, y)
        doc.text(vetNameLines, vetCols.vetName.x, y)
        doc.text(originLines, vetCols.vetOrigin.x, y)
        doc.text(r.injectionTime || "—", vetCols.injection.x, y)
        doc.text(notesLines, vetCols.notes.x, y)
        y += rowHeight
      })
      // ──────────────────────────────────────────────────────────────────

      // Footer
      const totalPages = doc.getNumberOfPages()
      for (let page = 1; page <= totalPages; page++) {
        doc.setPage(page)
        const pageWidth = doc.internal.pageSize.getWidth()
        const pageHeight = doc.internal.pageSize.getHeight()
        doc.setFillColor(248, 250, 252)
        doc.rect(0, pageHeight - 18, pageWidth, 18, "F")
        doc.setDrawColor(226, 232, 240)
        doc.line(0, pageHeight - 18, pageWidth, pageHeight - 18)
        doc.setFontSize(7); doc.setTextColor(107, 114, 128)
        doc.text(t("insem.pdfGeneratedBy").replace("{name}", can.currentUserName || t("insem.unknown")), 15, pageHeight - 7)
        doc.text(t("insem.pdfRights").replace("{year}", String(new Date().getFullYear())), pageWidth / 2, pageHeight - 7, { align: "center" })
        doc.text(t("insem.pdfPage").replace("{page}", String(page)).replace("{total}", String(totalPages)), pageWidth - 15, pageHeight - 7, { align: "right" })
      }

      const pdfSuffix = exportAnimalName ? `-${exportAnimalName.replace(/\s+/g, "_")}` : ""
      doc.save(`insemination-report${pdfSuffix}-${today}.pdf`)
      logPortalExport("Insemination report", "PDF")
      setExportOpen(false)
    } catch (err) {
      console.error("PDF export failed:", err)
    } finally {
      setExporting(false)
    }
  }

  const exportToExcel = async () => {
    setExporting(true)
    try {
      const XLSX = await import("xlsx")
      const wb = XLSX.utils.book_new()

      // Sheet 1 — Per-cow summary with babies counter
      const summaryData = exportSummary.map(c => ({
        Animal: c.name,
        "Insurance ID": animals.find(a => a.name === c.name)?.insuranceId || "—",
        "Ear Tag ID": animals.find(a => a.name === c.name)?.earTagId || "—",
        "Total Inseminations": c.inseminations,
        "Failed Attempts": c.failedAttempts,
        "Calfs Born": c.babies,
        "Total Cost (RWF)": c.totalCost,
        "Last Insemination": c.lastDate,
      }))
      const ws1 = XLSX.utils.json_to_sheet(localizeColumns(summaryData, t))
      ws1["!cols"] = [20, 22, 22, 14, 14, 20, 20].map(w => ({ wch: w }))
      XLSX.utils.book_append_sheet(wb, ws1, t("insem.perCowSummary"))

      // Sheet 2 — All records
      const recordsData = exportFilteredRecords.map(r => ({
        Date: r.date,
        Animal: r.animalName || t("insem.general"),
        "Insurance ID": getAnimalInsuranceId(r.animalId),
        "Ear Tag ID": animals.find(a => a._id === r.animalId)?.earTagId || "—",
        Method: inseminationMethod(r) === "bull" ? t("insem.methodBull") : t("insem.methodSemen"),
        "Semen Types": (r.semenTypes || []).join(", ") || "—",
        Bull: r.bullName || "—",
        "Semen Price (RWF)": r.semenPrice ?? "—",
        "Bull Fee (RWF)": r.bullPrice ?? "—",
        "Vet Price (RWF)": r.vetPrice ?? "—",
        "Injection Time": r.injectionTime || "—",
        "Expected Birth Date": r.expectedBirthDate || "—",
        "Babies Delivered": r.deliveredBabies ?? "—",
        Outcome: r.pregnancyFailed ? t("insem.notPregnant") : r.deliveredBabies === 0 ? t("insem.noLiveCalf") : r.deliveredBabies != null ? t("insem.delivered") : t("insem.pending"),
        "Re-attempt Of": r.previousRecordId ? (records.find(x => x._id === r.previousRecordId)?.date || "—") : "—",
        Vet: r.vetName || "—",
        Organization: r.vetOrigin || "—",
        Notes: r.notes || "—",
      }))
      const ws2 = XLSX.utils.json_to_sheet(localizeColumns(recordsData, t))
      ws2["!cols"] = [14, 18, 22, 22, 20, 18, 18, 16, 14, 16, 16, 20, 18, 16, 16, 22, 22, 30].map(w => ({ wch: w }))
      XLSX.utils.book_append_sheet(wb, ws2, t("insem.allRecords"))

      // Sheet 3 — Vet & Injection Details
      const vetData = exportFilteredRecords.map(r => ({
        Date: r.date,
        Animal: r.animalName || t("insem.general"),
        "Vet Name": r.vetName || "—",
        "Organization": r.vetOrigin || "—",
        "Injection Time": r.injectionTime || "—",
        Notes: r.notes || "—",
      }))
      const ws3 = XLSX.utils.json_to_sheet(localizeColumns(vetData, t))
      ws3["!cols"] = [14, 22, 28, 32, 18, 40].map(w => ({ wch: w }))
      XLSX.utils.book_append_sheet(wb, ws3, t("insem.vetInjectionDetails"))

      const excelSuffix = exportAnimalName ? `-${exportAnimalName.replace(/\s+/g, "_")}` : ""
      XLSX.writeFile(wb, `insemination-report${excelSuffix}-${today}.xlsx`)
      logPortalExport("Insemination report", "Excel")
      setExportOpen(false)
    } catch (err) {
      console.error("Excel export failed:", err)
    } finally {
      setExporting(false)
    }
  }

  if (loading) return (
    <div className="space-y-6 animate-pulse">
      <div>
        <div className="h-7 bg-gray-200 rounded w-40" />
        <div className="h-4 bg-gray-200 rounded w-64 mt-2" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="border border-gray-200 rounded-xl bg-white p-4 sm:p-5 space-y-3">
            <div className="h-4 bg-gray-200 rounded w-20" />
            <div className="h-8 bg-gray-200 rounded w-16" />
            <div className="h-3 bg-gray-200 rounded w-24" />
          </div>
        ))}
      </div>
      <div className="h-10 bg-gray-200 rounded w-full max-w-md" />
      <div className="h-64 bg-gray-200 rounded-xl" />
    </div>
  )

  return (
    <div className="space-y-6">
      {/* Header - suppressed when embedded under a page that already names the farm. */}
      {showHeader && (
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('farmer.insemination')}</h1>
          <p className="text-sm text-gray-500 mt-0.5">{t('farmer.inseminationDesc')}</p>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <p className="text-sm text-gray-500 font-medium">{t('farmer.totalRecords')}</p>
              <Syringe className="h-5 w-5 text-gray-400 flex-shrink-0" />
            </div>
            <h3 className="text-3xl font-bold text-gray-900 mt-2">{records.length}</h3>
            <p className="text-xs text-gray-400 mt-1">{t('farmer.allTime')}</p>
          </CardContent>
        </Card>
        <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <p className="text-sm text-gray-500 font-medium">{t('farmer.totalCostRWF')}</p>
              <FlaskConical className="h-5 w-5 text-gray-400 flex-shrink-0" />
            </div>
            <h3 className="text-3xl font-bold text-orange-600 mt-2">{totalCost.toLocaleString()}</h3>
            <p className="text-xs text-gray-400 mt-1">{t('farmer.cumulativeSpend')}</p>
          </CardContent>
        </Card>
        <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <p className="text-sm text-gray-500 font-medium">{t('farmer.expectedBirths')}</p>
              <Baby className="h-5 w-5 text-gray-400 flex-shrink-0" />
            </div>
            <h3 className="text-3xl font-bold text-green-600 mt-2">{upcoming}</h3>
            <p className="text-xs text-gray-400 mt-1">{t('farmer.upcoming')}</p>
            {overdue > 0 && (
              <p className="text-xs font-medium text-red-600 mt-0.5">{t("insem.pastDueCount").replace("{count}", String(overdue))}</p>
            )}
          </CardContent>
        </Card>
        <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <p className="text-sm text-gray-500 font-medium">{t('farmer.calvesBorn')}</p>
              <Baby className="h-5 w-5 text-gray-400 flex-shrink-0" />
            </div>
            <h3 className="text-3xl font-bold text-blue-600 mt-2">{totalBabies}</h3>
            <p className="text-xs text-gray-400 mt-1">{t('farmer.confirmedBirths')}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        {/* The Record tab is the entry form - it only exists for users who may write.
            A view-only vet still gets the full History and Reports tabs. */}
        <TabsList className={`grid w-full max-w-lg ${showRecordTab ? "grid-cols-4" : "grid-cols-3"}`}>
          {showRecordTab && (
            <TabsTrigger value="record" className="flex items-center gap-1"><Plus className="h-4 w-4" /> {t('farmer.tabRecord')}</TabsTrigger>
          )}
          <TabsTrigger value="heat" className="flex items-center gap-1"><Flame className="h-4 w-4" /> {t('heat.tab')}</TabsTrigger>
          <TabsTrigger value="history" className="flex items-center gap-1"><History className="h-4 w-4" /> {t('farmer.tabHistory')}</TabsTrigger>
          <TabsTrigger value="reports" className="flex items-center gap-1"><BarChart3 className="h-4 w-4" /> {t('farmer.tabReports')}</TabsTrigger>
        </TabsList>

        {/* RECORD TAB */}
        {showRecordTab && (
        <TabsContent value="record">
          <Card className="border border-gray-200 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <div className="w-2 h-2 bg-green-500 rounded-full" />
                {editRecord ? t('farmer.editInseminationRecord') : t('farmer.newInseminationRecord')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {reinseminateFrom && (
                <div className="flex items-center justify-between gap-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800">
                  <span>
                    {t("insem.reinseminatingBanner").replace("{animal}", reinseminateFrom.animalName || t("insem.thisAnimal")).replace("{date}", reinseminateFrom.date)}
                  </span>
                  <Button size="sm" variant="ghost" onClick={resetForm} className="text-amber-700 hover:bg-amber-100 shrink-0">{t("common.cancel")}</Button>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                {/* Semen or bull - decides which of the fields below are asked for. */}
                <div className="space-y-1 md:col-span-2">
                  <p className="text-sm font-medium text-gray-700" id="insem-method-label">{t("insem.method")} *</p>
                  <div role="group" aria-labelledby="insem-method-label" className="grid grid-cols-2 gap-2">
                    {(["semen", "bull"] as const).map(m => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={method === m}
                        onClick={() => { setMethod(m); setErrors(e => ({ ...e, semenTypes: "" })) }}
                        className={cn(
                          "rounded-md border px-3 py-2 text-sm font-medium transition-colors",
                          method === m ? "border-green-600 bg-green-50 text-green-700" : "border-input bg-white text-gray-600 hover:bg-gray-50"
                        )}
                      >
                        {m === "bull" ? t("insem.methodBull") : t("insem.methodSemen")}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Animal — only non-pregnant females */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.animal')} *</label>
                  <Combobox
                    value={animalId}
                    onValueChange={handleAnimalChange}
                    disabled={availableAnimals.length === 0}
                    options={availableAnimals.map(a => ({ value: a._id, label: `${a.name} (${a.type})` }))}
                    placeholder={
                      availableAnimals.length === 0
                        ? (femaleAnimals.length === 0 ? t("insem.noAnimalsRegistered") : t("insem.allAnimalsArePregnant"))
                        : t("insem.selectAnimal")
                    }
                    searchPlaceholder={t('farmer.searchAnimals') || t("insem.searchAnimals")}
                    emptyText={t('farmer.noResultsFound') || t("insem.noAnimalsFound")}
                    className={errors.animalId ? "border-red-500" : ""}
                  />
                  {availableAnimals.length === 0
                    ? (
                      femaleAnimals.length === 0
                        ? <p className="text-xs text-red-500">{t('farmer.noAnimalsRegistered')}</p>
                        : <p className="text-xs text-amber-600">{t('farmer.allAnimalsPregnant')}</p>
                    )
                    : pregnantAnimalIds.size > 0 && <p className="text-xs text-amber-600">{pregnantAnimalIds.size} animal(s) hidden — currently pregnant</p>
                  }
                  {animalId && !animals.find(a => a._id === animalId)?.gender && (
                    <p className="text-xs text-amber-600">{t('farmer.genderNotDefined')}</p>
                  )}
                  {errors.animalId && <p className="text-xs text-red-500">{errors.animalId}</p>}
                </div>

                {/* Insurance ID */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.insuranceId')} <span className="text-gray-400 text-xs">{t('farmer.autoDetected')}</span></label>
                  <Input
                    readOnly
                    value={insuranceId || (animalId ? t("insem.noInsuranceRegistered") : t("insem.selectAnAnimalFirst"))}
                    className={`${insuranceId ? "bg-blue-50 text-blue-700 font-medium" : "bg-gray-50 text-gray-400 italic"}`}
                  />
                </div>

                {/* Ear Tag ID */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.earTagId')} <span className="text-gray-400 text-xs">{t('farmer.autoDetected')}</span></label>
                  <Input
                    readOnly
                    value={earTagId || (animalId ? t("insem.noEarTagRegistered") : t("insem.selectAnAnimalFirst"))}
                    className={`${earTagId ? "bg-amber-50 text-amber-700 font-medium" : "bg-gray-50 text-gray-400 italic"}`}
                  />
                </div>

                {/* Semen Types, or the bull */}
                {method === "bull" ? (
                  <div className="space-y-1">
                    <label htmlFor="insem-bull" className="text-sm font-medium text-gray-700">{t("insem.bull")} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                    <Input id="insem-bull" list="insem-bull-list" autoComplete="off" placeholder={t("insem.bullPlaceholder")} value={bullName} onChange={e => setBullName(e.target.value)} />
                    {matchingBulls.length > 0 && (
                      <>
                        <datalist id="insem-bull-list">
                          {matchingBulls.map(b => <option key={b._id} value={b.name} />)}
                        </datalist>
                        <p className="text-xs text-gray-500">{t("insem.bullHint")}</p>
                      </>
                    )}
                  </div>
                ) : (
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.typesOfSemen')} *</label>
                  <button
                    type="button"
                    onClick={() => setSemenTypeOpen(o => !o)}
                    className={`w-full flex items-center justify-between border rounded-md px-3 py-2 bg-white text-sm text-left${errors.semenTypes ? " border-red-500" : " border-input"}`}
                  >
                    <span className="flex flex-wrap gap-1 flex-1 min-w-0">
                      {semenTypes.length === 0
                        ? <span className="text-gray-400">{t('farmer.selectSemenTypes')}</span>
                        : semenTypes.map(t => (
                          <span key={t} className="inline-flex items-center px-1.5 py-0.5 rounded text-xs border bg-green-50 text-green-700 border-green-200">{t}</span>
                        ))
                      }
                    </span>
                    <ChevronDown className={`h-4 w-4 text-gray-400 ml-2 shrink-0 transition-transform${semenTypeOpen ? " rotate-180" : ""}`} />
                  </button>
                  {semenTypeOpen && (
                    <div className="border border-input rounded-md bg-white shadow-sm p-2 space-y-1">
                      {SEMEN_TYPES.map(t => (
                        <label key={t} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 rounded px-2 py-1">
                          <input
                            type="checkbox"
                            checked={semenTypes.includes(t)}
                            onChange={() => setSemenTypes(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t])}
                            className="accent-green-600 h-4 w-4"
                          />
                          <span className="text-sm">{t}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {errors.semenTypes && <p className="text-xs text-red-500">{errors.semenTypes}</p>}
                </div>
                )}

                {/* Semen Price, or the bull's fee */}
                {method === "bull" ? (
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-gray-700">{t("insem.bullPrice")} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                    <Input type="number" min="0" step="0.01" placeholder="e.g. 5000" value={bullPrice} onChange={e => setBullPrice(e.target.value)} />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-gray-700">{t('farmer.priceOfSemen')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                    <Input type="number" min="0" step="0.01" placeholder="e.g. 5000" value={semenPrice} onChange={e => setSemenPrice(e.target.value)} />
                  </div>
                )}

                {/* Vet Price */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.vetPrice')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input type="number" min="0" step="0.01" placeholder="e.g. 3000" value={vetPrice} onChange={e => setVetPrice(e.target.value)} />
                </div>

                {/* Time of Injection */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{method === "bull" ? t("insem.matingTime") : t('farmer.timeOfInjection')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input type="time" value={injectionTime} onChange={e => setInjectionTime(e.target.value)} />
                </div>

                {/* Date */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.date')} *</label>
                  <Input type="date" value={date} onChange={e => handleDateChange(e.target.value)} className={errors.date ? "border-red-500" : ""} />
                  {errors.date && <p className="text-xs text-red-500">{errors.date}</p>}
                </div>

                {/* Expected Birth Date */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-medium text-gray-700">{t('farmer.expectedBirthDate')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                    {birthCountdown !== null && (
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${birthCountdown > 0
                        ? "bg-green-50 text-green-700"
                        : birthCountdown === 0
                          ? "bg-amber-50 text-amber-700"
                          : "bg-red-50 text-red-600"
                        }`}>
                        {birthCountdown > 0 ? t("insem.daysRemaining").replace("{days}", String(birthCountdown)) : birthCountdown === 0 ? t("insem.dueToday2") : t("insem.daysOverdue").replace("{days}", String(Math.abs(birthCountdown)))}
                      </span>
                    )}
                  </div>
                  <Input type="date" value={expectedBirthDate} onChange={e => setExpectedBirthDate(e.target.value)} />
                  {(() => {
                    const sel = animals.find(a => a._id === animalId)
                    return sel?.type?.toLowerCase() === "cow" && date ? (
                      <p className="text-xs text-green-600">{t("insem.autoEstimatedAiDate283Days")}</p>
                    ) : null
                  })()}
                </div>

                {/* Babies Delivered - the outcome, so it's recorded by editing the record
                    once the birth happens, never at insemination time. A 0 there closes
                    the pregnancy (calf lost), so asking for it up front invited "0 = none
                    yet" and the cow would stop counting as pregnant. */}
                {editRecord && (
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-gray-700">{t('farmer.babiesDelivered')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                    <Input type="number" min="0" placeholder="e.g. 1" value={deliveredBabies} onChange={e => setDeliveredBabies(e.target.value)} />
                    <p className="text-xs text-gray-500">{t("insem.babiesHint")}</p>
                  </div>
                )}

                {/* Vet Name - for the farmer, a roster pick; for a delegated vet, themselves.
                    Shown read-only rather than hidden so the vet can see the attribution
                    that will appear on the farmer's record, and rather than disabled so it
                    does not read as a permission they are missing. */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">
                    {t('farmer.nameOfVet')}{" "}
                    {!can.isDelegate && <span className="text-gray-400 text-xs">({t('common.optional')})</span>}
                  </label>
                  {can.isDelegate ? (
                    <>
                      {/* Mirror exactly what the server will store: your own name on a new
                          record, the untouched original when editing an existing one. */}
                      <div className="flex h-10 items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900">
                        {editRecord ? (
                          <span className="font-medium">{vetName || <span className="font-normal text-gray-400">—</span>}</span>
                        ) : (
                          <span className="font-medium">{can.currentUserName}</span>
                        )}
                        {(editRecord ? vetName : can.currentUserName) === can.currentUserName && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{t('vet.you')}</Badge>
                        )}
                      </div>
                      <p className="text-xs text-gray-500">
                        {editRecord ? t('vet.attributionPreserved') : t('vet.attributionLocked')}
                      </p>
                    </>
                  ) : (
                    <Select
                      value={vetName || "none"}
                      onValueChange={v => {
                        if (v === "none") { setVetName(""); setVetOrigin("") }
                        else {
                          const vet = vets.find(d => d.name === v)
                          setVetName(v)
                          if (vet?.specialization) setVetOrigin(vet.specialization)
                        }
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder={t('farmer.veterinarian')} /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">{t('farmer.selectVet')}</SelectItem>
                        {vets.map(d => (
                          <SelectItem key={d._id} value={d.name}>
                            {d.name}{d.specialization ? ` — ${d.specialization}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {/* Vet Origin */}
                <div className="space-y-1 md:col-span-2">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.vetOrigin')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input placeholder={t("insem.eGRabMinagriPrivateClinic")} value={vetOrigin} onChange={e => setVetOrigin(e.target.value)} />
                </div>

                {/* Notes */}
                <div className="space-y-1 md:col-span-2">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.notes')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input placeholder={t('farmer.anyObservations')} value={notes} onChange={e => setNotes(e.target.value)} />
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <Button onClick={handleSubmit} disabled={saving || !canSubmitForm} className="bg-green-600 hover:bg-green-700 text-white rounded-lg px-6">
                  {saving ? t('farmer.savingRecord') : editRecord ? t('farmer.updateRecord') : t('farmer.saveRecord')}
                </Button>
                {!canSubmitForm && (
                  <p className="text-xs text-gray-500 self-center">{t('vet.selectRecordToEdit')}</p>
                )}
                {editRecord && <Button variant="outline" onClick={resetForm} className="rounded-lg">{t("common.cancel")}</Button>}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        )}

        {/* ON HEAT TAB - cows brought on heat with hormones or seen on heat */}
        <TabsContent value="heat">
          <HeatPanel
            farmerId={farmerId}
            can={can}
            femaleAnimals={femaleAnimals}
            pregnantAnimalIds={pregnantAnimalIds}
            inseminations={records}
            vets={vets}
            records={heatRecords}
            refresh={() => fetchHeatRecords(farmerId)}
            removeLocally={id => setHeatRecords(prev => prev.filter(h => h._id !== id))}
            submitWithLocationGate={submitWithLocationGate}
            onInseminate={can.create ? handleInseminateFromHeat : undefined}
          />
        </TabsContent>

        {/* HISTORY TAB */}
        <TabsContent value="history">
          <Card className="border border-gray-200 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <div className="w-2 h-2 bg-sky-500 rounded-full" />
                {t('farmer.inseminationHistory')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 p-4 bg-gray-50 rounded-xl">
                <Combobox
                  value={filterAnimal || "all"}
                  onValueChange={v => setFilterAnimal(v === "all" ? "" : v)}
                  options={[
                    { value: "all", label: t('farmer.allAnimals') },
                    ...femaleAnimals.map(a => ({ value: a._id, label: a.name })),
                  ]}
                  placeholder={t('farmer.allAnimals')}
                  searchPlaceholder={t('farmer.searchAnimals') || t("insem.searchAnimals")}
                  emptyText={t('farmer.noResultsFound') || t("insem.noAnimalsFound")}
                />
                <Input type="month" value={filterMonth} onChange={e => setFilterMonth(e.target.value)} />
                <div className="flex items-center gap-3 col-span-2 md:col-span-1">
                  <p className="text-sm text-gray-500">{historyPagination.total} record{historyPagination.total !== 1 ? "s" : ""}</p>
                  <Button variant="outline" onClick={() => { setFilterAnimal(""); setFilterMonth("") }} className="rounded-lg ml-auto text-xs">{t("common.clear")}</Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('farmer.date')}</TableHead>
                      <TableHead>{t('farmer.animal')}</TableHead>
                      <TableHead>{t("insem.semenOrBull")}</TableHead>
                      <TableHead>{t("insem.price")}</TableHead>
                      <TableHead>{t('farmer.vetPrice')}</TableHead>
                      <TableHead>{t('farmer.injectionTime')}</TableHead>
                      <TableHead>{t('farmer.expectedBirthOutcome')}</TableHead>
                      <TableHead>{t('farmer.babies')}</TableHead>
                      <TableHead>{t('farmer.veterinarian')}</TableHead>
                      <TableHead>{t('farmer.organization')}</TableHead>
                      <TableHead>{t('farmer.actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {historyLoading ? (
                      <TableRow><TableCell colSpan={11} className="text-center py-8 text-gray-400">{t('common.loading')}</TableCell></TableRow>
                    ) : historyRecords.length === 0 ? (
                      <TableRow><TableCell colSpan={11} className="text-center py-8 text-gray-400">{t('farmer.noRecordsFound')}</TableCell></TableRow>
                    ) : historyRecords.map(r => (
                      <TableRow key={r._id}>
                        <TableCell className="text-sm">{r.date}</TableCell>
                        <TableCell className="text-sm">
                          {r.animalName || <span className="text-gray-400">{t("insem.general")}</span>}
                          {r.previousRecordId && (
                            <Badge variant="outline" className="ml-1.5 bg-amber-50 text-amber-700 border-amber-200 text-[10px]" title={t("insem.followsAFailedAttempt")}>
                              {t("insem.reAttempt")}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {inseminationMethod(r) === "bull" ? (
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200 text-xs">{t("insem.bull")}</Badge>
                              {r.bullName && <span className="text-sm">{r.bullName}</span>}
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {(r.semenTypes || []).map(t => (
                                <Badge key={t} variant="outline" className="bg-green-50 text-green-700 border-green-200 text-xs">{t}</Badge>
                              ))}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">
                          {(() => {
                            const price = inseminationMethod(r) === "bull" ? r.bullPrice : r.semenPrice
                            return price != null ? price : <span className="text-gray-400">—</span>
                          })()}
                        </TableCell>
                        <TableCell className="text-sm">{r.vetPrice != null ? r.vetPrice : <span className="text-gray-400">—</span>}</TableCell>
                        <TableCell className="text-sm">{r.injectionTime || <span className="text-gray-400">—</span>}</TableCell>
                        <TableCell>
                          {r.deliveredBabies === 0
                            ? <Badge variant="outline" className="bg-gray-50 text-gray-600 border-gray-200 text-xs">{t("insem.noLiveCalf")}</Badge>
                            : r.deliveredBabies != null
                            ? r.expectedBirthDate
                              ? <span className="text-xs text-gray-400">{r.expectedBirthDate}</span>
                              : <span className="text-gray-400">—</span>
                            : r.pregnancyFailed
                              ? <Badge variant="outline" className="bg-red-50 text-red-600 border-red-200 text-xs">{t("insem.notPregnant")}</Badge>
                              : r.expectedBirthDate
                                ? <BirthCountdown targetDate={r.expectedBirthDate} />
                                : <span className="text-gray-400">—</span>
                          }
                        </TableCell>
                        <TableCell className="text-center font-semibold text-sky-700">
                          {r.deliveredBabies != null ? r.deliveredBabies : <span className="text-gray-400">—</span>}
                        </TableCell>
                        <TableCell className="text-sm">{r.vetName || <span className="text-gray-400">—</span>}</TableCell>
                        <TableCell className="text-sm">{r.vetOrigin || <span className="text-gray-400">—</span>}</TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            {/* Re-inseminating writes to the previous row, so it needs update. */}
                            {r.deliveredBabies == null && canModify(can, "update", r) && (
                              <Button size="sm" variant="ghost" onClick={() => setReinseminateConfirm(r)} className="h-8 w-8 p-0 hover:bg-amber-50" title={t("insem.reInseminate")}>
                                <Syringe className="h-3.5 w-3.5 text-amber-600" />
                              </Button>
                            )}
                            {canModify(can, "update", r) && (
                              <Button size="sm" variant="ghost" onClick={() => handleEdit(r)} className="h-8 w-8 p-0 hover:bg-green-50">
                                <Pencil className="h-3.5 w-3.5 text-green-600" />
                              </Button>
                            )}
                            {canModify(can, "delete", r) && (
                              <Button size="sm" variant="ghost" onClick={() => setDeleteId(r._id)} className="h-8 w-8 p-0 hover:bg-red-50">
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            )}
                            {!canModify(can, "update", r) && !canModify(can, "delete", r) && (
                              <span className="text-xs text-gray-300">—</span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <PaginationFooter pagination={historyPagination} page={historyPage} setPage={setHistoryPage} loading={historyLoading} className="px-0 pb-0" />
            </CardContent>
          </Card>
        </TabsContent>

        {/* REPORTS TAB */}
        <TabsContent value="reports">
          <div className="space-y-6">
            {/* Export button */}
            <div className="flex justify-end">
              <Button
                onClick={() => setExportOpen(true)}
                className="bg-green-600 hover:bg-green-700 text-white rounded-lg gap-2"
              >
                <Download className="h-4 w-4" />
                {t("farmer.exportReport")}
              </Button>
            </div>

            {/* Per-cow summary table */}
            <Card className="border border-gray-200 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <div className="w-2 h-2 bg-purple-500 rounded-full" />
                  {t("insem.summaryPerAnimal")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('farmer.animal')}</TableHead>
                        <TableHead>{t('farmer.inseminations')}</TableHead>
                        <TableHead>{t('farmer.failedAttempts')}</TableHead>
                        <TableHead>{t('farmer.calvesBorn')}</TableHead>
                        <TableHead>{t('farmer.totalCostRWF')}</TableHead>
                        <TableHead>{t('farmer.lastDate')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {reportsLoading ? (
                        <TableRow><TableCell colSpan={6} className="text-center py-6 text-gray-400">{t('common.loading')}</TableCell></TableRow>
                      ) : reportsSummary.length === 0 ? (
                        <TableRow><TableCell colSpan={6} className="text-center py-6 text-gray-400">{t('farmer.noDataAvailable')}</TableCell></TableRow>
                      ) : reportsSummary.map((c, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-medium">{c.name}</TableCell>
                          <TableCell className="text-green-700 font-semibold">{c.inseminations}</TableCell>
                          <TableCell className="text-red-600 font-semibold">{c.failedAttempts > 0 ? c.failedAttempts : "—"}</TableCell>
                          <TableCell className="text-sky-700 font-semibold">{c.babies > 0 ? c.babies : "—"}</TableCell>
                          <TableCell>{c.totalCost > 0 ? c.totalCost.toLocaleString() : "—"}</TableCell>
                          <TableCell className="text-sm text-gray-500">{c.lastDate}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <PaginationFooter pagination={reportsPagination} page={reportsPage} setPage={setReportsPage} loading={reportsLoading} className="px-0 pb-0" />
              </CardContent>
            </Card>

            {/* Babies per cow bar chart */}
            {cowSummary.some(c => c.babies > 0) && (
              <Card className="border border-gray-200 shadow-sm">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <div className="w-2 h-2 bg-sky-500 rounded-full" />
                    {t("insem.calfSBornPerAnimal")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={cowSummary.filter(c => c.babies > 0)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                      <Tooltip formatter={(v: any) => [v, t("farmer.calvesBorn")]} />
                      <Bar dataKey="babies" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}

            {/* Inseminations per cow bar chart */}
            {cowSummary.length > 0 && (
              <Card className="border border-gray-200 shadow-sm">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <div className="w-2 h-2 bg-green-500 rounded-full" />
                    {t("insem.inseminationsPerAnimal")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={cowSummary}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                      <Tooltip formatter={(v: any) => [v, t("insem.inseminations")]} />
                      <Bar dataKey="inseminations" fill="#16a34a" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Export Dialog */}
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-green-600" />
              {t('farmer.exportInseminationReport')}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-700">{t('farmer.animal')}</label>
              <Combobox
                value={exportAnimalFilter || "all"}
                onValueChange={v => setExportAnimalFilter(v === "all" ? "" : v)}
                options={[
                  { value: "all", label: t('farmer.allAnimals') },
                  ...femaleAnimals.map(a => ({ value: a._id, label: a.name })),
                ]}
                placeholder={t('farmer.allAnimals')}
                searchPlaceholder={t('farmer.searchAnimals') || t("insem.searchAnimals")}
                emptyText={t('farmer.noResultsFound') || t("insem.noAnimalsFound")}
              />
            </div>
            <div className="p-3 bg-green-50 rounded-xl border border-green-100">
              <div className="text-sm space-y-1">
                <p className="font-medium text-green-700">Preview{exportAnimalName ? ` — ${exportAnimalName}` : ""}</p>
                <p className="text-gray-600">
                  {exportFilteredRecords.length} records &bull; {exportTotalBabies} calf(s) born &bull; {exportSummary.length} animal(s)
                </p>
                <p className="text-gray-600">{t("insem.totalCost")} <strong className="text-green-700">RWF {exportTotalCost.toLocaleString()}</strong></p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <Button variant="outline" onClick={() => setExportOpen(false)} className="rounded-lg">{t("common.cancel")}</Button>
              <Button
                onClick={exportToExcel}
                disabled={exporting || exportFilteredRecords.length === 0}
                className="rounded-lg bg-green-600 hover:bg-green-700 text-white gap-2"
              >
                <Download className="h-4 w-4" />
                {exporting ? t('farmer.exporting') : t('farmer.exportExcel')}
              </Button>
              <Button
                onClick={exportToPDF}
                disabled={exporting || exportFilteredRecords.length === 0}
                className="col-span-2 bg-green-600 hover:bg-green-700 text-white rounded-lg gap-2"
              >
                <FileText className="h-4 w-4" />
                {exporting ? t('farmer.exporting') : t('farmer.exportPDF')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Re-inseminate Confirm Dialog */}
      <AlertDialog open={!!reinseminateConfirm} onOpenChange={open => !open && setReinseminateConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('farmer.confirmReinsemination')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("insem.reinseminateConfirm")
                .replace("{date}", reinseminateConfirm?.date ?? "")
                .replace("{animal}", reinseminateConfirm?.animalName || t("insem.thisAnimal"))}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setReinseminateConfirm(null)}>{t('farmer.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (reinseminateConfirm) handleReinseminate(reinseminateConfirm)
                setReinseminateConfirm(null)
              }}
              className="bg-amber-600 hover:bg-amber-700 text-white"
            >
              {t("insem.yesReInseminate")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Gender Alert Dialog */}
      <AlertDialog open={!!genderAlertAnimal} onOpenChange={open => !open && setGenderAlertAnimal(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('farmer.genderNotDefined')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("insem.genderMissing").replace("{animal}", genderAlertAnimal?.name ?? "")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setGenderAlertAnimal(null)}>
              OK
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Dialog */}
      <AlertDialog open={!!deleteId} onOpenChange={open => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('farmer.deleteInseminationRecord')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('farmer.deleteRecordConfirm')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('farmer.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteId && handleDelete(deleteId)} className="bg-red-600 hover:bg-red-700 text-white">
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {locationGateDialog}
    </div>
  )
}
