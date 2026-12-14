"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { getCurrentUser } from "@/lib/actions/auth"
import { getAnimals, logPortalExport } from "@/lib/actions"
import { useLanguage } from "@/contexts/LanguageContext"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Combobox } from "@/components/ui/combobox"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Milk, Plus, Pencil, Trash2, BarChart3, History, TrendingUp, DollarSign, Droplets, Download, FileText, Eye, ChevronLeft, ChevronRight } from "lucide-react"
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, Legend, ReferenceLine } from "recharts"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useToast } from "@/hooks/use-toast"
import { useLatestRequest } from "@/hooks/use-latest-request"
import { useActionError } from "@/hooks/use-action-error"
import { useSaveOffline } from "@/hooks/use-save-offline"
import { localizeColumns } from "@/lib/export-columns"
import { addDays, isDateString } from "@/lib/product-rules"

interface Animal { _id: string; name: string; type: string; insuranceId?: string; earTagId?: string | null; gender?: string | null; lactationStatus?: string | null; status?: string | null }
interface MilkRecord {
  _id: string; cowId: string; cowName: string; liters: number
  homeConsumption: number | null; soldLiters: number | null
  pricePerLiter: number | null; totalAmount: number | null
  session: string; date: string; time: string | null; notes: string | null
  waterLiters: number | null; foodType: string | null
  foodKg: number | null; foodCost: number | null
  saltKg: number | null; saltCost: number | null
}
interface RoutineFields {
  liters: string; homeConsumption: string; pricePerLiter: string; waterLiters: string
  foodType: string; foodKg: string; foodCost: string; saltKg: string; saltCost: string
}

const SESSIONS = ["Morning", "Evening"]
const MILK_PRODUCING_TYPES = ["cow", "goat", "sheep"]
const today = new Date().toISOString().split("T")[0]

export default function MilkProductionPage() {
  const { t } = useLanguage()
  const { toast } = useToast()
  const [user, setUser] = useState<any>(null)
  const [animals, setAnimals] = useState<Animal[]>([])
  const milkableAnimals = animals.filter(a => {
    if (a.status === "Deceased") return false
    const type = (a.type || "").toLowerCase()
    if (!MILK_PRODUCING_TYPES.includes(type)) return false
    if (a.gender && a.gender !== "female") return false
    if (type === "cow" && a.lactationStatus !== "lactating") return false
    return true
  })
  const [records, setRecords] = useState<MilkRecord[]>([])
  const [homeConsumptionBalance, setHomeConsumptionBalance] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editRecord, setEditRecord] = useState<MilkRecord | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [detailRecord, setDetailRecord] = useState<MilkRecord | null>(null)

  // Form state
  const [cowId, setCowId] = useState("")
  const [liters, setLiters] = useState("")
  const [homeConsumption, setHomeConsumption] = useState("")
  const [pricePerLiter, setPricePerLiter] = useState("")
  const [totalAmount, setTotalAmount] = useState("")
  const [insuranceId, setInsuranceId] = useState("")
  const [earTagId, setEarTagId] = useState("")
  const [session, setSession] = useState("")
  const [date, setDate] = useState(today)
  const [time, setTime] = useState("")
  const [waterLiters, setWaterLiters] = useState("")
  const [foodType, setFoodType] = useState("")
  const [foodKg, setFoodKg] = useState("")
  const [foodCost, setFoodCost] = useState("")
  const [saltKg, setSaltKg] = useState("")
  const [saltCost, setSaltCost] = useState("")
  const [notes, setNotes] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})

  // Routine dialog state — one set of default values per session (Morning/Evening)
  const emptyRoutineFields: RoutineFields = { liters: "", homeConsumption: "", pricePerLiter: "", waterLiters: "", foodType: "", foodKg: "", foodCost: "", saltKg: "", saltCost: "" }
  const [routineOpen, setRoutineOpen] = useState(false)
  const [routineTab, setRoutineTab] = useState<"Morning" | "Evening">("Morning")
  const [routineData, setRoutineData] = useState<Record<"Morning" | "Evening", RoutineFields>>({ Morning: emptyRoutineFields, Evening: emptyRoutineFields })
  const [routineDraft, setRoutineDraft] = useState<Record<"Morning" | "Evening", RoutineFields>>({ Morning: emptyRoutineFields, Evening: emptyRoutineFields })
  const routineDataRef = useRef(routineData)
  useEffect(() => { routineDataRef.current = routineData }, [routineData])

  const routineStorageKey = (farmerId: string) => `vettrack_milk_routine_${farmerId}`

  const openRoutineDialog = () => {
    setRoutineDraft(routineData)
    setRoutineTab(session === "Evening" ? "Evening" : "Morning")
    setRoutineOpen(true)
  }

  const setRoutineDraftField = (field: keyof RoutineFields, value: string) => {
    setRoutineDraft(prev => ({ ...prev, [routineTab]: { ...prev[routineTab], [field]: value } }))
  }

  const isRoutineSessionSet = (sess: "Morning" | "Evening") =>
    Object.values(routineDraft[sess]).some(v => v !== "")

  const clearRoutineTab = () => {
    setRoutineDraft(prev => ({ ...prev, [routineTab]: emptyRoutineFields }))
  }

  const applyRoutineToForm = (sess: "Morning" | "Evening", data: Record<"Morning" | "Evening", RoutineFields>) => {
    const r = data[sess]
    if (!r) return
    setLiters(r.liters)
    setHomeConsumption(r.homeConsumption)
    setPricePerLiter(r.pricePerLiter)
    setWaterLiters(r.waterLiters)
    setFoodType(r.foodType)
    setFoodKg(r.foodKg)
    setFoodCost(r.foodCost)
    setSaltKg(r.saltKg)
    setSaltCost(r.saltCost)
  }

  const saveRoutine = () => {
    setRoutineData(routineDraft)
    if (user?._id) {
      try { localStorage.setItem(routineStorageKey(user._id.toString()), JSON.stringify(routineDraft)) } catch {}
    }
    if (!editRecord && (session === "Morning" || session === "Evening")) {
      applyRoutineToForm(session, routineDraft)
    }
    setRoutineOpen(false)
  }

  // Auto-fill the form with the saved routine values when a session is selected (skip while editing an existing record)
  useEffect(() => {
    if (editRecord) return
    if (session === "Morning" || session === "Evening") {
      const sessionDefaults = routineDataRef.current[session]
      const hasDefaults = Object.values(sessionDefaults).some(v => v !== "")
      applyRoutineToForm(session, routineDataRef.current)
      if (hasDefaults) {
        toast({
          title: t('farmer.sessionDefaultsApplied'),
          description: `${session === "Morning" ? t('farmer.morning') : t('farmer.evening')} — ${t('farmer.sessionDefaultsAppliedDesc')}`,
        })
      }
    }
  }, [session, editRecord])

  // Filter state
  const [filterCow, setFilterCow] = useState("")
  const [filterSession, setFilterSession] = useState("")
  const [filterStart, setFilterStart] = useState("")
  const [filterEnd, setFilterEnd] = useState("")
  const [filterMonth, setFilterMonth] = useState("")

  // History tab pagination (backend-driven)
  const HISTORY_PAGE_SIZE = 10
  const [historyRecords, setHistoryRecords] = useState<MilkRecord[]>([])
  const [historyPage, setHistoryPage] = useState(1)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyPagination, setHistoryPagination] = useState({ page: 1, pageSize: HISTORY_PAGE_SIZE, total: 0, totalPages: 0 })

  // Reports tab: the cow picked for the per-cow trend chart ("" = the latest milked)
  const [trendCowId, setTrendCowId] = useState("")

  useEffect(() => {
    async function init() {
      const userData = await getCurrentUser()
      if (!userData) return
      setUser(userData)
      const animalsData = await getAnimals(userData._id.toString())
      setAnimals(animalsData)
      try {
        const stored = localStorage.getItem(routineStorageKey(userData._id.toString()))
        if (stored) {
          const parsed = JSON.parse(stored)
          if (parsed?.Morning && parsed?.Evening) setRoutineData(parsed)
        }
      } catch {}
      await Promise.all([fetchRecords(userData._id.toString()), fetchHomeConsumptionBalance(userData._id.toString())])
      setLoading(false)
    }
    init()
  }, [])

  const recordsRequest = useLatestRequest()
  const balanceRequest = useLatestRequest()
  const historyRequest = useLatestRequest()
  const reportError = useActionError()
  const saveOffline = useSaveOffline()

  const fetchRecords = async (farmerId: string) => {
    const isLatest = recordsRequest()
    const res = await fetch(`/api/milk?farmerId=${farmerId}`)
    const data = await res.json()
    if (!isLatest()) return
    setRecords(Array.isArray(data) ? data : [])
  }

  const fetchHomeConsumptionBalance = async (farmerId: string) => {
    const isLatest = balanceRequest()
    const res = await fetch(`/api/milk/home-consumption?farmerId=${farmerId}`)
    const data = await res.json()
    if (!isLatest()) return
    setHomeConsumptionBalance(typeof data?.balance === "number" ? data.balance : 0)
  }

  const fetchHistoryRecords = async (farmerId: string, page: number) => {
    const isLatest = historyRequest()
    setHistoryLoading(true)
    try {
      const params = new URLSearchParams({ farmerId, page: String(page), limit: String(HISTORY_PAGE_SIZE) })
      if (filterCow) params.set("cowId", filterCow)
      if (filterSession) params.set("session", filterSession)
      if (filterMonth) params.set("month", filterMonth)
      else {
        if (filterStart) params.set("startDate", filterStart)
        if (filterEnd) params.set("endDate", filterEnd)
      }
      const res = await fetch(`/api/milk?${params.toString()}`)
      const data = await res.json()
      if (!isLatest()) return
      const pagination = data?.pagination || { page: 1, pageSize: HISTORY_PAGE_SIZE, total: 0, totalPages: 1 }
      if (pagination.total > 0 && page > pagination.totalPages) {
        setHistoryPage(pagination.totalPages)
        return
      }
      setHistoryRecords(Array.isArray(data.records) ? data.records : [])
      setHistoryPagination(pagination)
    } finally {
      if (isLatest()) setHistoryLoading(false)
    }
  }

  useEffect(() => {
    if (!user?._id) return
    fetchHistoryRecords(user._id.toString(), historyPage)
  }, [user, historyPage, filterCow, filterSession, filterStart, filterEnd, filterMonth])

  // Client-side filtered records
  const filteredRecords = useMemo(() => {
    let filtered = [...records]
    if (filterCow) filtered = filtered.filter(r => r.cowId === filterCow)
    if (filterSession) filtered = filtered.filter(r => r.session === filterSession)
    if (filterMonth) {
      filtered = filtered.filter(r => r.date.startsWith(filterMonth))
    } else {
      if (filterStart) filtered = filtered.filter(r => r.date >= filterStart)
      if (filterEnd) filtered = filtered.filter(r => r.date <= filterEnd)
    }
    return filtered
  }, [records, filterCow, filterSession, filterStart, filterEnd, filterMonth])

  // Auto-calculate: soldLiters = liters - homeConsumption, totalAmount = soldLiters * pricePerLiter
  useEffect(() => {
    const total = Number(liters) || 0
    const consumed = Number(homeConsumption) || 0
    const sold = Math.max(0, total - consumed)
    if (pricePerLiter) {
      setTotalAmount((sold * Number(pricePerLiter)).toFixed(2))
    }
  }, [liters, homeConsumption, pricePerLiter])

  // Auto-detect insurance ID from selected animal
  useEffect(() => {
    const cow = animals.find(a => a._id === cowId)
    setInsuranceId(cow?.insuranceId || "")
    setEarTagId(cow?.earTagId || "")
  }, [cowId, animals])

  const validate = () => {
    const e: Record<string, string> = {}
    if (!cowId) e.cowId = t("milk.pleaseSelectACow")
    if (!liters || Number(liters) <= 0) e.liters = t("milk.enterValidLiters")
    if (!session) e.session = t("milk.selectASession")
    if (!date) e.date = t("milk.selectADate")
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const resetForm = () => {
    setCowId(""); setLiters(""); setHomeConsumption(""); setPricePerLiter(""); setTotalAmount("")
    setInsuranceId(""); setEarTagId("")
    setSession(""); setDate(today); setTime(""); setWaterLiters(""); setFoodType(""); setFoodKg(""); setFoodCost(""); setSaltKg(""); setSaltCost(""); setNotes("")
    setErrors({}); setEditRecord(null)
  }

  const handleSubmit = async () => {
    if (!validate()) return
    setSaving(true)
    const cow = animals.find(a => a._id === cowId)
    const soldLiters = Math.max(0, Number(liters) - Number(homeConsumption || 0))
    const body = { farmerId: user._id.toString(), cowId, cowName: cow?.name, liters, homeConsumption, soldLiters, pricePerLiter, totalAmount, session, date, time, waterLiters, foodType, foodKg, foodCost, saltKg, saltCost, notes }

    // A dropped connection resolves to null rather than throwing - otherwise the button
    // would stay on "Saving…" for good.
    const res = await (editRecord
      ? fetch("/api/milk", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editRecord._id, liters, homeConsumption, soldLiters, pricePerLiter, totalAmount, session, date, time, waterLiters, foodType, foodKg, foodCost, saltKg, saltCost, notes }) })
      : fetch("/api/milk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    ).catch(() => null)

    if (!res) {
      // A new record is kept on the phone and sent once there's a connection.
      if (!editRecord && (await saveOffline("milk", body))) {
        resetForm()
        setSaving(false)
        return
      }
      setSaving(false)
      reportError(null)
      return
    }

    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: t("milk.failedToSaveMilkRecord") }))
      setErrors({ session: error })
      toast({ title: t('common.error'), description: error || t('farmer.actionFailed'), variant: "destructive" })
      setSaving(false)
      return
    }

    toast(
      editRecord
        ? { title: t('farmer.milkRecordUpdated'), description: t('farmer.milkRecordUpdatedDesc') }
        : { title: t('farmer.milkRecordSaved'), description: t('farmer.milkRecordSavedDesc') }
    )

    // The record is saved - free the form for the next entry now and let the totals and
    // tables catch up in the background, all at once, instead of holding the Save button
    // through three more round trips.
    const farmerId = user._id.toString()
    const wasEditing = !!editRecord
    resetForm()
    setSaving(false)

    const refreshes = [fetchRecords(farmerId), fetchHomeConsumptionBalance(farmerId)]
    if (!wasEditing && historyPage !== 1) {
      setHistoryPage(1) // the history effect fetches page 1
    } else {
      refreshes.push(fetchHistoryRecords(farmerId, historyPage))
    }
    // A failed refresh only leaves a list stale until the next one; the save itself succeeded.
    Promise.all(refreshes).catch(() => {})
  }

  const handleEdit = (r: MilkRecord) => {
    setEditRecord(r); setCowId(r.cowId); setLiters(String(r.liters))
    setHomeConsumption(r.homeConsumption != null ? String(r.homeConsumption) : "")
    setPricePerLiter(r.pricePerLiter ? String(r.pricePerLiter) : "")
    setTotalAmount(r.totalAmount ? String(r.totalAmount) : "")
    const cow = animals.find(a => a._id === r.cowId)
    setInsuranceId(cow?.insuranceId || "")
    setEarTagId(cow?.earTagId || "")
    setSession(r.session); setDate(r.date); setTime(r.time || "")
    setWaterLiters(r.waterLiters ? String(r.waterLiters) : "")
    setFoodType(r.foodType || "")
    setFoodKg(r.foodKg ? String(r.foodKg) : "")
    setFoodCost(r.foodCost ? String(r.foodCost) : "")
    setSaltKg(r.saltKg ? String(r.saltKg) : "")
    setSaltCost(r.saltCost ? String(r.saltCost) : "")
    setNotes(r.notes || "")
  }

  // The row goes straight away; the reload afterwards corrects the totals and paging,
  // and brings the row back if the delete didn't go through.
  const handleDelete = async (id: string) => {
    const farmerId = user._id.toString()
    setDeleteId(null)
    setRecords(prev => prev.filter(r => r._id !== id))
    setHistoryRecords(prev => prev.filter(r => r._id !== id))
    const res = await fetch(`/api/milk?id=${id}`, { method: "DELETE" }).catch(() => null)
    if (!res?.ok) reportError(res)
    Promise.all([
      fetchRecords(farmerId),
      fetchHomeConsumptionBalance(farmerId),
      fetchHistoryRecords(farmerId, historyPage),
    ]).catch(() => {})
  }

  const clearFilters = () => {
    setFilterCow(""); setFilterSession(""); setFilterStart(""); setFilterEnd(""); setFilterMonth("")
    setHistoryPage(1)
  }

  // Export state
  const [exportOpen, setExportOpen] = useState(false)
  const [exportCow, setExportCow] = useState("all")
  const [exportType, setExportType] = useState<"daily" | "monthly" | "total" | "custom">("total")
  const [exportDate, setExportDate] = useState(today)
  const [exportMonth, setExportMonth] = useState(today.slice(0, 7))
  const [exportStart, setExportStart] = useState(today)
  const [exportEnd, setExportEnd] = useState(today)
  const [exporting, setExporting] = useState(false)

  const getExportRecords = () => {
    let data = [...records]
    if (exportCow !== "all") data = data.filter(r => r.cowId === exportCow)
    if (exportType === "daily") data = data.filter(r => r.date === exportDate)
    if (exportType === "monthly") data = data.filter(r => r.date.startsWith(exportMonth))
    if (exportType === "custom") data = data.filter(r => r.date >= exportStart && r.date <= exportEnd)
    return data.sort((a, b) => a.date.localeCompare(b.date))
  }

  const getAnimalInsuranceId = (cowId: string) =>
    animals.find(a => a._id === cowId)?.insuranceId || '—'

  const getAnimalEarTagId = (cowId: string) =>
    animals.find(a => a._id === cowId)?.earTagId || '—'

  const exportToPDF = async () => {
    setExporting(true)
    try {
      const jsPDF = (await import('jspdf')).default
      const doc = new jsPDF('l', 'mm', 'a4')
      const pageWidth0 = doc.internal.pageSize.getWidth()
      const exportRecords = getExportRecords()
      const cowName = exportCow === "all" ? t("milk.allAnimals") : animals.find(a => a._id === exportCow)?.name || t("milk.unknown")
      const totalL = exportRecords.reduce((s, r) => s + r.liters, 0)
      const totalRev = exportRecords.reduce((s, r) => s + (r.totalAmount || 0), 0)
      const reportLabel = exportType === "daily" ? t("milk.reportDaily").replace("{date}", exportDate) : exportType === "monthly" ? t("milk.reportMonthly").replace("{month}", exportMonth) : exportType === "custom" ? t("milk.reportCustom").replace("{start}", exportStart).replace("{end}", exportEnd) : t("milk.totalProductionReport")

      doc.setTextColor(17, 24, 39)
      doc.setFontSize(16)
      doc.setFont('helvetica', 'bold')
      doc.text(t('farmer.milkProductionReportTitle'), 15, 18)
      doc.setTextColor(75, 85, 99)
      doc.setFontSize(10)
      doc.setFont('helvetica', 'normal')

      // Divider under header
      doc.setDrawColor(226, 232, 240)
      doc.line(0, 38, pageWidth0, 38)

      // Meta
      doc.setTextColor(55, 65, 81)
      doc.setFontSize(10)
      doc.text(t("milk.pdfAnimal").replace("{name}", cowName), 15, 50)
      doc.text(t("milk.pdfReportType").replace("{label}", reportLabel), 15, 58)
      doc.text(t("pdf.generated").replace("{date}", new Date().toLocaleString()), 15, 66)
      doc.text(t("pdf.generatedBy").replace("{name}", user?.name || t("milk.unknown")), 15, 74)

      // Summary box
      const tableWidth = pageWidth0 - 30
      doc.setFillColor(248, 250, 252)
      doc.setDrawColor(226, 232, 240)
      doc.rect(15, 82, tableWidth, 28, 'FD')
      doc.setTextColor(22, 163, 74)
      doc.setFontSize(11)
      doc.setFont('helvetica', 'bold')
      doc.text(t("milk.summary"), 20, 93)
      doc.setTextColor(55, 65, 81)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10)
      doc.text(t("milk.pdfTotalLiters").replace("{liters}", totalL.toFixed(1)), 20, 103)
      doc.text(t("milk.pdfTotalRevenue").replace("{amount}", totalRev.toLocaleString()), 120, 103)
      doc.text(t("milk.pdfRecords").replace("{count}", String(exportRecords.length)), 220, 103)

      // Table header
      let y = 122

      const cols = {
        date: { x: 15, width: 18 },
        animal: { x: 33, width: 22 },
        earTag: { x: 55, width: 18 },
        insurance: { x: 73, width: 18 },
        session: { x: 91, width: 16 },
        liters: { x: 107, width: 14 },
        price: { x: 121, width: 16 },
        consumed: { x: 137, width: 16 },
        consumedVal: { x: 153, width: 16 },
        total: { x: 169, width: 16 },
        water: { x: 185, width: 16 },
        foodType: { x: 201, width: 18 },
        foodKg: { x: 219, width: 16 },
        foodCost: { x: 235, width: 17 },
        salt: { x: 252, width: 14 },
        saltCost: { x: 266, width: 16 }
      }
      const colBoundaries = [33, 55, 73, 91, 107, 121, 137, 153, 169, 185, 201, 219, 235, 252, 266]

      const drawTableHeader = () => {
        doc.setFillColor(22, 163, 74)
        doc.rect(15, y - 6, tableWidth, 8, "F")
        doc.setTextColor(255, 255, 255)
        doc.setFontSize(6.5)
        doc.setFont("helvetica", "bold")
        doc.text(t("milk.date"), cols.date.x, y)
        doc.text(t("milk.animal"), cols.animal.x, y)
        doc.text(t("milk.earTag"), cols.earTag.x, y)
        doc.text(t("milk.insurance"), cols.insurance.x, y)
        doc.text(t("milk.session"), cols.session.x, y)
        doc.text(t("milk.liters"), cols.liters.x, y)
        doc.text("Price/L", cols.price.x, y)
        doc.text(t("milk.homeUse"), cols.consumed.x, y)
        doc.text(t("milk.homeVal"), cols.consumedVal.x, y)
        doc.text("Total(RWF)", cols.total.x, y)
        doc.text("Water(L)", cols.water.x, y)
        doc.text(t("milk.feedType"), cols.foodType.x, y)
        doc.text("Feed(KG)", cols.foodKg.x, y)
        doc.text(t("milk.feedCost"), cols.foodCost.x, y)
        doc.text("Salt(KG)", cols.salt.x, y)
        doc.text(t("milk.saltCost"), cols.saltCost.x, y)
        doc.setFont("helvetica", "normal")
      }

      drawTableHeader()

      y += 8

      exportRecords.forEach((r, i) => {
        const animalLines = doc.splitTextToSize(
          r.cowName || "-",
          cols.animal.width
        )

        const earTagLines = doc.splitTextToSize(
          getAnimalEarTagId(r.cowId) || "-",
          cols.earTag.width
        )

        const insuranceLines = doc.splitTextToSize(
          getAnimalInsuranceId(r.cowId) || "-",
          cols.insurance.width
        )

        const rowHeight =
          Math.max(
            animalLines.length,
            earTagLines.length,
            insuranceLines.length,
            1
          ) * 5 + 4

        // Page break
        if (y + rowHeight > 180) {
          doc.addPage()

          y = 20

          drawTableHeader()

          y += 8
        }

        // Alternate row background
        if (i % 2 === 0) {
          doc.setFillColor(248, 250, 252)
          doc.rect(15, y - 4, tableWidth, rowHeight, "F")
        }

        // Border
        doc.setDrawColor(226, 232, 240)
        doc.rect(15, y - 4, tableWidth, rowHeight)

        // Column separators
        colBoundaries.forEach(x => doc.line(x, y - 4, x, y - 4 + rowHeight))

        doc.setTextColor(55, 65, 81)
        doc.text(new Date(r.date).toLocaleDateString(), cols.date.x, y)
        doc.text(animalLines, cols.animal.x, y)
        doc.text(earTagLines, cols.earTag.x, y)
        doc.text(insuranceLines, cols.insurance.x, y)
        doc.text(r.session ? (r.session === "Morning" ? t("farmer.morning") : r.session === "Evening" ? t("farmer.evening") : r.session) : "-", cols.session.x, y)
        doc.setTextColor(22, 163, 74)
        doc.text(`${Number(r.liters || 0).toFixed(1)}L`, cols.liters.x, y)
        doc.text(r.pricePerLiter ? `RWF ${Number(r.pricePerLiter).toFixed(2)}` : "-", cols.price.x, y)
        doc.setTextColor(234, 88, 12)
        doc.text(r.homeConsumption ? `${r.homeConsumption}L` : "-", cols.consumed.x, y)
        doc.text(
          r.homeConsumption && r.pricePerLiter
            ? `RWF ${(r.homeConsumption * r.pricePerLiter).toLocaleString()}`
            : "-",
          cols.consumedVal.x, y
        )
        doc.setTextColor(55, 65, 81)
        doc.text(r.totalAmount ? r.totalAmount.toLocaleString() : "-", cols.total.x, y)
        doc.setTextColor(55, 65, 81)
        doc.text(r.waterLiters ? `${r.waterLiters}L` : "-", cols.water.x, y)
        doc.text(
          r.foodType
            ? doc.splitTextToSize(r.foodType, cols.foodType.width)[0]
            : "-",
          cols.foodType.x, y
        )
        doc.text(r.foodKg ? `${r.foodKg}kg` : "-", cols.foodKg.x, y)
        doc.text(r.foodCost ? `${r.foodCost.toLocaleString()}` : "-", cols.foodCost.x, y)
        doc.text(r.saltKg ? `${r.saltKg}kg` : "-", cols.salt.x, y)
        doc.text(r.saltCost ? `${r.saltCost.toLocaleString()}` : "-", cols.saltCost.x, y)
        y += rowHeight
      })

      // Footer
      const totalPages = doc.getNumberOfPages()

      for (let page = 1; page <= totalPages; page++) {
        doc.setPage(page)

        const pageWidth = doc.internal.pageSize.getWidth()
        const pageHeight = doc.internal.pageSize.getHeight()

        // Footer background
        doc.setFillColor(248, 250, 252)
        doc.rect(0, pageHeight - 18, pageWidth, 18, "F")

        // Top border line
        doc.setDrawColor(226, 232, 240)
        doc.line(
          0,
          pageHeight - 18,
          pageWidth,
          pageHeight - 18
        )

        doc.setFontSize(7)
        doc.setTextColor(107, 114, 128)

        // Left side
        doc.text(
          t("pdf.generatedBy").replace("{name}", user?.name || t("milk.unknown")),
          15,
          pageHeight - 7
        )

        // Center: copyright
        doc.text(
          t("pdf.rights").replace("{year}", String(new Date().getFullYear())),
          pageWidth / 2,
          pageHeight - 7,
          { align: "center" }
        )

        // Right side page number
        doc.text(
          t("pdf.page").replace("{page}", String(page)).replace("{total}", String(totalPages)),
          pageWidth - 15,
          pageHeight - 7,
          { align: "right" }
        )
      }

      doc.save(`milk-report-${cowName.replace(/\s+/g, '-')}-${exportType}-${new Date().toISOString().split('T')[0]}.pdf`)
      logPortalExport("Milk report", "PDF")
      setExportOpen(false)
    } catch (err) {
      console.error('Export failed:', err)
    } finally {
      setExporting(false)
    }
  }

  const exportToExcel = async () => {
    setExporting(true)
    try {
      const XLSX = await import('xlsx')
      const exportRecords = getExportRecords()
      const cowName = exportCow === "all" ? t("milk.allAnimals") : animals.find(a => a._id === exportCow)?.name || t("milk.unknown")

      const data = exportRecords.map(r => ({
        Date: r.date,
        Time: r.time || '-',
        Animal: r.cowName || '-',
        'Ear Tag ID': getAnimalEarTagId(r.cowId),
        'Insurance ID': getAnimalInsuranceId(r.cowId),
        Session: r.session === "Morning" ? t("farmer.morning") : r.session === "Evening" ? t("farmer.evening") : r.session,
        'Total Liters': r.liters,
        'Consumed (L)': r.homeConsumption ?? '-',
        'Consumed Value (RWF)': r.homeConsumption && r.pricePerLiter
          ? Number((r.homeConsumption * r.pricePerLiter).toFixed(2))
          : '-',
        'Sold (L)': r.soldLiters ?? Math.max(0, r.liters - (r.homeConsumption || 0)),
        'Price per Liter (RWF)': r.pricePerLiter ?? '-',
        'Total Amount (RWF)': r.totalAmount ?? '-',
        'Water Intake (L)': r.waterLiters ?? '-',
        'Food Type': r.foodType || '-',
        'Food Eaten (KG)': r.foodKg ?? '-',
        'Food Cost (RWF)': r.foodCost ?? '-',
        'Salt Consumed (KG)': r.saltKg ?? '-',
        'Salt Cost (RWF)': r.saltCost ?? '-',
        Notes: r.notes || '-',
      }))

      const ws = XLSX.utils.json_to_sheet(localizeColumns(data, t))
      ws['!cols'] = [14, 10, 18, 18, 20, 12, 14, 14, 22, 12, 22, 22, 16, 20, 16, 18, 18, 16, 30].map(w => ({ wch: w }))
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, t("milk.milkProduction"))
      XLSX.writeFile(wb, `milk-report-${cowName.replace(/\s+/g, '-')}-${exportType}-${today}.xlsx`)
      logPortalExport("Milk report", "Excel")
      setExportOpen(false)
    } catch (err) {
      console.error('Excel export failed:', err)
    } finally {
      setExporting(false)
    }
  }

  // Reports calculations
  const totalLiters = useMemo(() => filteredRecords.reduce((s, r) => s + r.liters, 0), [filteredRecords])
  const totalConsumed = useMemo(() => filteredRecords.reduce((s, r) => s + (r.homeConsumption || 0), 0), [filteredRecords])
  const totalSold = useMemo(() => filteredRecords.reduce((s, r) => s + (r.soldLiters ?? Math.max(0, r.liters - (r.homeConsumption || 0))), 0), [filteredRecords])
  const totalRevenue = useMemo(() => filteredRecords.reduce((s, r) => s + (r.totalAmount || 0), 0), [filteredRecords])
  const avgPerDay = useMemo(() => {
    const days = new Set(filteredRecords.map(r => r.date)).size
    return days > 0 ? (totalLiters / days).toFixed(1) : "0"
  }, [filteredRecords, totalLiters])

  const dailyData = useMemo(() => {
    const map: Record<string, number> = {}
    filteredRecords.forEach(r => { map[r.date] = (map[r.date] || 0) + r.liters })
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b)).slice(-14).map(([date, liters]) => ({ date: date.slice(5), liters }))
  }, [filteredRecords])

  const cowData = useMemo(() => {
    const map: Record<string, { name: string; liters: number; consumed: number; sold: number; revenue: number; water: number; foodTypes: Set<string>; foodKg: number; foodCost: number; saltKg: number; saltCost: number }> = {}
    filteredRecords.forEach(r => {
      if (!map[r.cowId]) map[r.cowId] = { name: r.cowName, liters: 0, consumed: 0, sold: 0, revenue: 0, water: 0, foodTypes: new Set(), foodKg: 0, foodCost: 0, saltKg: 0, saltCost: 0 }
      map[r.cowId].liters += r.liters
      map[r.cowId].consumed += r.homeConsumption || 0
      map[r.cowId].sold += r.soldLiters ?? Math.max(0, r.liters - (r.homeConsumption || 0))
      map[r.cowId].revenue += r.totalAmount || 0
      map[r.cowId].water += r.waterLiters || 0
      map[r.cowId].foodKg += r.foodKg || 0
      map[r.cowId].foodCost += r.foodCost || 0
      map[r.cowId].saltKg += r.saltKg || 0
      map[r.cowId].saltCost += r.saltCost || 0
      if (r.foodType) r.foodType.split(',').map(f => f.trim()).filter(Boolean).forEach(f => map[r.cowId].foodTypes.add(f))
    })
    return Object.values(map).map(c => ({ ...c, foodTypes: Array.from(c.foodTypes).join(', ') || '—' }))
  }, [filteredRecords])

  const monthlyData = useMemo(() => {
    const map: Record<string, number> = {}
    filteredRecords.forEach(r => {
      const month = r.date.slice(0, 7)
      map[month] = (map[month] || 0) + r.liters
    })
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b)).map(([month, liters]) => ({ month, liters }))
  }, [filteredRecords])

  // Per-cow trend. Built from every record, not the History filters, and lists
  // only the cows that have milk records.
  const trendCowOptions = useMemo(() => {
    const lastDate = new Map<string, { name: string; date: string }>()
    records.forEach(r => {
      if (!r.cowId || !isDateString(r.date)) return
      const seen = lastDate.get(r.cowId)
      if (!seen || r.date > seen.date) lastDate.set(r.cowId, { name: r.cowName || seen?.name || "", date: r.date })
    })
    return Array.from(lastDate.entries()).map(([id, c]) => {
      const animal = animals.find(a => a._id === id)
      const name = animal?.name || c.name || "—"
      const tag = animal?.earTagId || animal?.insuranceId
      return { value: id, label: tag ? `${name} (${tag})` : name, lastDate: c.date }
    }).sort((a, b) => a.label.localeCompare(b.label))
  }, [records, animals])

  // Until the farmer picks one, show the cow milked most recently
  const trendCow = useMemo(() => {
    if (trendCowOptions.some(o => o.value === trendCowId)) return trendCowId
    let latest: (typeof trendCowOptions)[number] | null = null
    for (const o of trendCowOptions) if (!latest || o.lastDate > latest.lastDate) latest = o
    return latest?.value || ""
  }, [trendCowOptions, trendCowId])

  const trendData = useMemo(() => {
    const byDate = new Map<string, { liters: number; sessions: Record<string, number> }>()
    records.forEach(r => {
      if (r.cowId !== trendCow || !isDateString(r.date)) return
      const day = byDate.get(r.date) || { liters: 0, sessions: {} }
      day.liters += r.liters || 0
      if (r.session) day.sessions[r.session] = (day.sessions[r.session] || 0) + (r.liters || 0)
      byDate.set(r.date, day)
    })
    const dates = Array.from(byDate.keys()).sort()
    if (dates.length === 0) return []
    // One point per calendar day, so a gap in recording keeps its real width on the axis
    const points: { date: string; liters: number | null; sessions: Record<string, number> | null }[] = []
    const last = dates[dates.length - 1]
    for (let d = dates[0]; d <= last && points.length < 3700; d = addDays(d, 1)) {
      const day = byDate.get(d)
      points.push({ date: d, liters: day ? Math.round(day.liters * 10) / 10 : null, sessions: day ? day.sessions : null })
    }
    return points
  }, [records, trendCow])

  const trendStats = useMemo(() => {
    const days = trendData.filter((p): p is { date: string; liters: number; sessions: Record<string, number> } => p.liters !== null)
    if (days.length === 0) return null
    const total = days.reduce((s, p) => s + p.liters, 0)
    const best = days.reduce((b, p) => (p.liters > b.liters ? p : b))
    return { days: days.length, avg: total / days.length, best }
  }, [trendData])

  if (loading) return (
    <div className="space-y-6 animate-pulse">
      <div>
        <div className="h-7 bg-gray-200 rounded w-40" />
        <div className="h-4 bg-gray-200 rounded w-64 mt-2" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {[1, 2, 3, 4, 5].map(i => (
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
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t('farmer.milk')}</h1>
        <p className="text-sm text-gray-500 mt-0.5">{t('farmer.milkProductionDesc')}</p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <p className="text-sm text-gray-500 font-medium">{t('farmer.totalProduced')}</p>
              <Droplets className="h-5 w-5 text-gray-400 flex-shrink-0" />
            </div>
            <h3 className="text-3xl font-bold text-gray-900 mt-2">{totalLiters.toFixed(1)}L</h3>
            <p className="text-xs text-gray-400 mt-1">{t('farmer.allTime')}</p>
          </CardContent>
        </Card>
        <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <p className="text-sm text-gray-500 font-medium">{t('farmer.homeConsumed')}</p>
              <Milk className="h-5 w-5 text-gray-400 flex-shrink-0" />
            </div>
            <h3 className="text-3xl font-bold text-orange-600 mt-2">{totalConsumed.toFixed(1)}L</h3>
            <p className="text-xs text-gray-400 mt-1">{t('farmer.notSold')}</p>
          </CardContent>
        </Card>
        <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <p className="text-sm text-gray-500 font-medium">{t('farmer.homeConsumptionMilk')}</p>
              <Milk className="h-5 w-5 text-gray-400 flex-shrink-0" />
            </div>
            <h3 className="text-3xl font-bold text-amber-600 mt-2">{homeConsumptionBalance.toFixed(1)}L</h3>
            <p className="text-xs text-gray-400 mt-1">{t('farmer.availableForCalves')}</p>
          </CardContent>
        </Card>
        <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <p className="text-sm text-gray-500 font-medium">{t('farmer.sold')}</p>
              <DollarSign className="h-5 w-5 text-gray-400 flex-shrink-0" />
            </div>
            <h3 className="text-3xl font-bold text-green-600 mt-2">{totalSold.toFixed(1)}L</h3>
            <p className="text-xs text-gray-400 mt-1">RWF {totalRevenue.toLocaleString()}</p>
          </CardContent>
        </Card>
        <Card className="border border-gray-200 shadow-sm bg-white hover:shadow-md transition-shadow duration-200">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-start justify-between">
              <p className="text-sm text-gray-500 font-medium">{t('farmer.avgPerDay')}</p>
              <TrendingUp className="h-5 w-5 text-gray-400 flex-shrink-0" />
            </div>
            <h3 className="text-3xl font-bold text-blue-600 mt-2">{avgPerDay}L</h3>
            <p className="text-xs text-gray-400 mt-1">{t('farmer.dailyAverage')}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="record">
        <TabsList className="grid grid-cols-3 w-full max-w-md">
          <TabsTrigger value="record" className="flex items-center gap-1"><Plus className="h-4 w-4" /> {t('farmer.tabRecord')}</TabsTrigger>
          <TabsTrigger value="history" className="flex items-center gap-1"><History className="h-4 w-4" /> {t('farmer.tabHistory')}</TabsTrigger>
          <TabsTrigger value="reports" className="flex items-center gap-1"><BarChart3 className="h-4 w-4" /> {t('farmer.tabReports')}</TabsTrigger>
        </TabsList>

        {/* RECORD TAB */}
        <TabsContent value="record">
          <Card className="border border-gray-200 shadow-sm">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <div className="w-2 h-2 bg-green-500 rounded-full" />
                  {editRecord ? t('farmer.editMilkRecord') : t('farmer.newMilkRecord')}
                </CardTitle>
                <Button type="button" size="sm" onClick={openRoutineDialog} className="rounded-lg gap-1.5 bg-orange-500 hover:bg-orange-600 text-white">
                  <Milk className="h-3.5 w-3.5" />
                  {t('farmer.routine')}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Cow */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.cow')} *</label>
                  <Combobox
                    value={cowId}
                    onValueChange={setCowId}
                    options={milkableAnimals.map(a => ({ value: a._id, label: `${a.name} (${a.type})` }))}
                    placeholder={t('farmer.cow')}
                    searchPlaceholder={t('farmer.searchAnimals') || "Search animals…"}
                    emptyText={t('farmer.noResultsFound') || "No animals found."}
                    className={errors.cowId ? "border-red-500" : ""}
                  />
                  {errors.cowId && <p className="text-xs text-red-500">{errors.cowId}</p>}
                </div>

                {/* Session */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.session')} *</label>
                  <Select value={session} onValueChange={setSession}>
                    <SelectTrigger className={errors.session ? "border-red-500" : ""}>
                      <SelectValue placeholder={t('farmer.session')} />
                    </SelectTrigger>
                    <SelectContent>
                      {SESSIONS.map(s => <SelectItem key={s} value={s}>{s === 'Morning' ? t('farmer.morning') : t('farmer.evening')}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {errors.session && <p className="text-xs text-red-500">{errors.session}</p>}
                  {!errors.session && !editRecord && <p className="text-xs text-gray-400">{t('farmer.routineHint')}</p>}
                </div>

                {/* Liters */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.milkQuantityLiters')} *</label>
                  <Input type="number" min="0" step="0.1" placeholder="e.g. 12.5" value={liters} onChange={e => setLiters(e.target.value)} className={errors.liters ? "border-red-500" : ""} />
                  {errors.liters && <p className="text-xs text-red-500">{errors.liters}</p>}
                </div>

                {/* Home Consumption */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.homeConsumptionLiters')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input type="number" min="0" step="0.1" placeholder="e.g. 2" value={homeConsumption} onChange={e => setHomeConsumption(e.target.value)} />
                  {liters && homeConsumption && (
                    <p className="text-xs text-green-600">Sold: {Math.max(0, Number(liters) - Number(homeConsumption)).toFixed(1)}L</p>
                  )}
                </div>

                {/* Price per liter */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.pricePerLiter')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input type="number" min="0" placeholder="e.g. 500" value={pricePerLiter} onChange={e => setPricePerLiter(e.target.value)} />
                </div>

                {/* Total amount */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.totalAmount')} <span className="text-gray-400 text-xs">{t('farmer.autoCalculated')}</span></label>
                  <Input type="number" min="0" placeholder={t("milk.autoCalculated")} value={totalAmount} onChange={e => setTotalAmount(e.target.value)} className="bg-green-50" />
                </div>

                {/* Insurance ID */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.insuranceId')} <span className="text-gray-400 text-xs">{t('farmer.autoDetected')}</span></label>
                  <Input
                    readOnly
                    value={insuranceId || (cowId ? t("milk.noInsuranceRegistered") : t("milk.selectACowFirst"))}
                    className={`${insuranceId ? "bg-blue-50 text-blue-700 font-medium" : "bg-gray-50 text-gray-400 italic"}`}
                  />
                </div>

                {/* Ear Tag ID */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.earTagId')} <span className="text-gray-400 text-xs">{t('farmer.autoDetected')}</span></label>
                  <Input
                    readOnly
                    value={earTagId || (cowId ? t("milk.noEarTagRegistered") : t("milk.selectACowFirst"))}
                    className={`${earTagId ? "bg-amber-50 text-amber-700 font-medium" : "bg-gray-50 text-gray-400 italic"}`}
                  />
                </div>

                {/* Date */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.date')} *</label>
                  <Input type="date" value={date} onChange={e => setDate(e.target.value)} className={errors.date ? "border-red-500" : ""} />
                  {errors.date && <p className="text-xs text-red-500">{errors.date}</p>}
                </div>

                {/* Time */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.time')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input type="time" value={time} onChange={e => setTime(e.target.value)} />
                </div>

                {/* Water Intake */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.waterIntake')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input type="number" min="0" step="0.5" placeholder="e.g. 40" value={waterLiters} onChange={e => setWaterLiters(e.target.value)} />
                </div>

                {/* Food Type */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.foodType')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input placeholder={t("milk.eGHaySilageGrassConcentrate")} value={foodType} onChange={e => setFoodType(e.target.value)} />
                </div>

                {/* Food Eaten (KGs) */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.foodEaten')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input type="number" min="0" step="0.1" placeholder="e.g. 15" value={foodKg} onChange={e => setFoodKg(e.target.value)} />
                </div>

                {/* Food Cost */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.foodCost')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input type="number" min="0" step="0.01" placeholder="e.g. 3000" value={foodCost} onChange={e => setFoodCost(e.target.value)} />
                </div>

                {/* Salt Consumed */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.saltConsumed')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input type="number" min="0" step="0.1" placeholder="e.g. 0.5" value={saltKg} onChange={e => setSaltKg(e.target.value)} />
                </div>

                {/* Salt Cost */}
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.saltCost')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input type="number" min="0" step="0.01" placeholder="e.g. 500" value={saltCost} onChange={e => setSaltCost(e.target.value)} />
                </div>

                {/* Notes */}
                <div className="space-y-1 md:col-span-2">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.notes')} <span className="text-gray-400 text-xs">({t('common.optional')})</span></label>
                  <Input placeholder={t('farmer.anyObservations')} value={notes} onChange={e => setNotes(e.target.value)} />
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <Button onClick={handleSubmit} disabled={saving} className="bg-green-600 hover:bg-green-700 text-white rounded-lg px-6">
                  {saving ? t('farmer.savingRecord') : editRecord ? t('farmer.updateRecord') : t('farmer.saveRecord')}
                </Button>
                {editRecord && (
                  <Button variant="outline" onClick={() => resetForm()} className="rounded-lg">{t("common.cancel")}</Button>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* HISTORY TAB */}
        <TabsContent value="history">
          <Card className="border border-gray-200 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <div className="w-2 h-2 bg-sky-500 rounded-full" />
                {t('farmer.milkHistory')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Filters */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 p-4 bg-gray-50 rounded-xl">
                <Combobox
                  value={filterCow || "all"}
                  onValueChange={v => { setFilterCow(v === "all" ? "" : v); setHistoryPage(1) }}
                  options={[
                    { value: "all", label: t('farmer.allCows') },
                    ...milkableAnimals.map(a => ({ value: a._id, label: a.name })),
                  ]}
                  placeholder={t('farmer.allCows')}
                  searchPlaceholder={t('farmer.searchAnimals') || "Search animals…"}
                  emptyText={t('farmer.noResultsFound') || "No animals found."}
                />
                <Select value={filterSession || "all"} onValueChange={v => { setFilterSession(v === "all" ? "" : v); setHistoryPage(1) }}>
                  <SelectTrigger><SelectValue placeholder={t('farmer.allSessions')} /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('farmer.allSessions')}</SelectItem>
                    {SESSIONS.map(s => <SelectItem key={s} value={s}>{s === 'Morning' ? t('farmer.morning') : t('farmer.evening')}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Input type="month" value={filterMonth} onChange={e => { setFilterMonth(e.target.value); setFilterStart(""); setFilterEnd(""); setHistoryPage(1) }} />
                <Input type="date" value={filterStart} onChange={e => { setFilterStart(e.target.value); setFilterMonth(""); setHistoryPage(1) }} placeholder={t("milk.startDate")} />
                <Input type="date" value={filterEnd} onChange={e => { setFilterEnd(e.target.value); setFilterMonth(""); setHistoryPage(1) }} placeholder={t("milk.endDate")} />
                <div className="flex items-center gap-3 col-span-2 md:col-span-3 lg:col-span-5">
                  <p className="text-sm text-gray-500">{historyPagination.total} record{historyPagination.total !== 1 ? "s" : ""} found</p>
                  <Button variant="outline" onClick={clearFilters} className="rounded-lg ml-auto">{t('farmer.clearFilters')}</Button>
                </div>
              </div>

              {/* Table */}
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('farmer.date')}</TableHead>
                      <TableHead>{t('farmer.cow')}</TableHead>
                      <TableHead>{t('farmer.session')}</TableHead>
                      <TableHead>{t('farmer.total')}</TableHead>
                      <TableHead>{t('farmer.homeUse')}</TableHead>
                      <TableHead>{t('farmer.homeUseValue')}</TableHead>
                      <TableHead>{t('farmer.sold')}</TableHead>
                      <TableHead>{t('farmer.pricePerL')}</TableHead>
                      <TableHead>{t('farmer.revenue')}</TableHead>
                      <TableHead>{t('farmer.foodEaten')}</TableHead>
                      <TableHead>{t('farmer.foodCost')}</TableHead>
                      <TableHead>{t('farmer.saltConsumed')}</TableHead>
                      <TableHead>{t('farmer.saltCost')}</TableHead>
                      <TableHead>{t('farmer.notes')}</TableHead>
                      <TableHead>{t('farmer.actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {historyLoading ? (
                      <TableRow><TableCell colSpan={15} className="text-center py-8 text-gray-400">{t('common.loading') || "Loading…"}</TableCell></TableRow>
                    ) : historyRecords.length === 0 ? (
                      <TableRow><TableCell colSpan={15} className="text-center py-8 text-gray-400">{t('farmer.noRecordsFound')}</TableCell></TableRow>
                    ) : historyRecords.map(r => {
                      const sold = r.soldLiters ?? Math.max(0, r.liters - (r.homeConsumption || 0))
                      return (
                        <TableRow key={r._id}>
                          <TableCell className="text-sm">{r.date}{r.time ? ` ${r.time}` : ""}</TableCell>
                          <TableCell className="font-medium">{r.cowName}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={r.session === "Morning" ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-indigo-50 text-indigo-700 border-indigo-200"}>
                              {r.session === 'Morning' ? t('farmer.morning') : t('farmer.evening')}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-semibold text-green-700">{r.liters}L</TableCell>
                          <TableCell className="text-orange-600">{r.homeConsumption ? `${r.homeConsumption}L` : "—"}</TableCell>
                          <TableCell className="text-orange-700 font-medium">
                            {r.homeConsumption && r.pricePerLiter
                              ? `RWF ${(r.homeConsumption * r.pricePerLiter).toLocaleString()}`
                              : "—"}
                          </TableCell>
                          <TableCell className="text-sky-700 font-medium">{sold > 0 ? `${sold.toFixed(1)}L` : "—"}</TableCell>
                          <TableCell>{r.pricePerLiter ? `${r.pricePerLiter}` : "—"}</TableCell>
                          <TableCell>{r.totalAmount ? r.totalAmount.toLocaleString() : "—"}</TableCell>
                          <TableCell className="text-gray-700">{r.foodKg ? `${r.foodKg} kg` : "—"}</TableCell>
                          <TableCell className="text-orange-700 font-medium">{r.foodCost ? `RWF ${r.foodCost.toLocaleString()}` : "—"}</TableCell>
                          <TableCell className="text-gray-700">{r.saltKg ? `${r.saltKg} kg` : "—"}</TableCell>
                          <TableCell className="text-orange-700 font-medium">{r.saltCost ? `RWF ${r.saltCost.toLocaleString()}` : "—"}</TableCell>
                          <TableCell className="text-sm text-gray-500 max-w-[120px] truncate">{r.notes || "—"}</TableCell>
                          <TableCell>
                            <div className="flex gap-1">
                              <Button size="sm" variant="ghost" onClick={() => setDetailRecord(r)} className="h-8 w-8 p-0 hover:bg-green-50">
                                <Eye className="h-3.5 w-3.5 text-green-600" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => handleEdit(r)} className="h-8 w-8 p-0 hover:bg-green-50">
                                <Pencil className="h-3.5 w-3.5 text-green-600" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setDeleteId(r._id)} className="h-8 w-8 p-0 hover:bg-red-50">
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination */}
              {historyPagination.totalPages > 1 && (
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <p className="text-sm text-gray-500">
                    {t("pagination.showing")}{" "}
                    <span className="font-medium">{(historyPagination.page - 1) * historyPagination.pageSize + 1}</span>
                    {" - "}
                    <span className="font-medium">{Math.min(historyPagination.page * historyPagination.pageSize, historyPagination.total)}</span>
                    {" "}{t("pagination.of")}{" "}
                    <span className="font-medium">{historyPagination.total}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setHistoryPage(p => Math.max(1, p - 1))}
                      disabled={historyPage <= 1}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    {Array.from({ length: Math.min(historyPagination.totalPages, 5) }, (_, i) => {
                      const startPage = Math.max(1, historyPage - 2)
                      const p = startPage + i
                      if (p > historyPagination.totalPages) return null
                      return (
                        <Button
                          key={p}
                          variant={p === historyPage ? "default" : "outline"}
                          size="sm"
                          onClick={() => setHistoryPage(p)}
                          className="min-w-[36px]"
                        >
                          {p}
                        </Button>
                      )
                    })}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setHistoryPage(p => Math.min(historyPagination.totalPages, p + 1))}
                      disabled={historyPage >= historyPagination.totalPages}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* REPORTS TAB */}
        <TabsContent value="reports">
          <div className="space-y-6">
            {/* Export Button */}
            <div className="flex justify-end">
              <Button
                onClick={() => setExportOpen(true)}
                className="bg-green-600 hover:bg-green-700 text-white rounded-lg gap-2"
              >
                <Download className="h-4 w-4" />
                {t('farmer.exportReport')}
              </Button>
            </div>
            {/* Per Cow Summary */}
            <Card className="border border-gray-200 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <div className="w-2 h-2 bg-purple-500 rounded-full" />
                  {t('farmer.productionPerCow')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('farmer.cow')}</TableHead>
                        <TableHead>{t('farmer.total')} (L)</TableHead>
                        <TableHead>{t('farmer.consumed')} (L)</TableHead>
                        <TableHead>{t('farmer.sold')} (L)</TableHead>
                        <TableHead>{t('farmer.revenue')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {cowData.length === 0 ? (
                        <TableRow><TableCell colSpan={3} className="text-center py-6 text-gray-400">{t('farmer.noDataAvailable')}</TableCell></TableRow>
                      ) : cowData.map((c, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-medium">{c.name}</TableCell>
                          <TableCell className="text-green-700 font-semibold">{c.liters.toFixed(1)}</TableCell>
                          <TableCell className="text-orange-600">{c.consumed > 0 ? c.consumed.toFixed(1) : "—"}</TableCell>
                          <TableCell className="text-sky-700 font-semibold">{c.sold > 0 ? c.sold.toFixed(1) : "—"}</TableCell>
                          <TableCell>{c.revenue > 0 ? c.revenue.toLocaleString() : "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {/* Water Intake & Food Type per Cow */}
            <Card className="border border-gray-200 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <div className="w-2 h-2 bg-sky-500 rounded-full" />
                  {t('farmer.nutritionPerCow')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('farmer.cow')}</TableHead>
                        <TableHead>{t('farmer.totalWaterIntake')}</TableHead>
                        <TableHead>{t('farmer.foodTypesUsed')}</TableHead>
                        <TableHead>{t('farmer.foodEaten')}</TableHead>
                        <TableHead>{t('farmer.foodCost')}</TableHead>
                        <TableHead>{t('farmer.totalSaltConsumed')}</TableHead>
                        <TableHead>{t('farmer.totalSaltCost')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {cowData.length === 0 ? (
                        <TableRow><TableCell colSpan={7} className="text-center py-6 text-gray-400">{t('farmer.noDataAvailable')}</TableCell></TableRow>
                      ) : cowData.map((c, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-medium">{c.name}</TableCell>
                          <TableCell className="text-sky-700 font-semibold">{c.water > 0 ? `${c.water.toFixed(1)} L` : <span className="text-gray-400">{t("milk.notRecorded")}</span>}</TableCell>
                          <TableCell className="text-gray-700">{c.foodTypes !== '—' ? c.foodTypes : <span className="text-gray-400">{t("milk.notRecorded")}</span>}</TableCell>
                          <TableCell className="text-gray-700">{c.foodKg > 0 ? `${c.foodKg.toFixed(1)} kg` : <span className="text-gray-400">{t("milk.notRecorded")}</span>}</TableCell>
                          <TableCell className="text-orange-700 font-medium">{c.foodCost > 0 ? `RWF ${c.foodCost.toLocaleString()}` : <span className="text-gray-400">{t("milk.notRecorded")}</span>}</TableCell>
                          <TableCell className="text-gray-700">{c.saltKg > 0 ? `${c.saltKg.toFixed(1)} kg` : <span className="text-gray-400">{t("milk.notRecorded")}</span>}</TableCell>
                          <TableCell className="text-orange-700 font-medium">{c.saltCost > 0 ? `RWF ${c.saltCost.toLocaleString()}` : <span className="text-gray-400">{t("milk.notRecorded")}</span>}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {/* Daily Trend Chart */}
            <Card className="border border-gray-200 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <div className="w-2 h-2 bg-green-500 rounded-full" />
                  {t('farmer.dailyProductionTrend')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {dailyData.length === 0 ? (
                  <div className="text-center py-8 text-gray-400">{t('farmer.noDataAvailable')}</div>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={dailyData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(v: any) => [`${v}L`, t("milk.liters")]} />
                      <Bar dataKey="liters" fill="#16a34a" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            {/* Monthly Trend Chart */}
            <Card className="border border-gray-200 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <div className="w-2 h-2 bg-sky-500 rounded-full" />
                  {t('farmer.monthlyProductionTrend')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {monthlyData.length === 0 ? (
                  <div className="text-center py-8 text-gray-400">{t('farmer.noDataAvailable')}</div>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={monthlyData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(v: any) => [`${v}L`, t("milk.liters")]} />
                      <Legend />
                      <Line type="monotone" dataKey="liters" stroke="#0ea5e9" strokeWidth={2} dot={{ fill: "#0ea5e9" }} name={t("milk.liters")} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            {/* Milk Trend per Cow */}
            <Card className="border border-gray-200 shadow-sm">
              <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <div className="w-2 h-2 bg-green-500 rounded-full" />
                    {t('farmer.cowMilkTrend')}
                  </CardTitle>
                  <p className="text-sm text-gray-500">{t('farmer.cowMilkTrendDesc')}</p>
                </div>
                {trendCowOptions.length > 0 && (
                  <Combobox
                    className="sm:w-64"
                    value={trendCow}
                    onValueChange={setTrendCowId}
                    options={trendCowOptions.map(o => ({ value: o.value, label: o.label }))}
                    placeholder={t('farmer.selectAnimal')}
                    searchPlaceholder={t('farmer.searchAnimals')}
                    emptyText={t('farmer.noResultsFound')}
                  />
                )}
              </CardHeader>
              <CardContent>
                {trendData.length === 0 ? (
                  <div className="text-center py-8 text-gray-400">{t('farmer.noDataAvailable')}</div>
                ) : (
                  <>
                    <ResponsiveContainer width="100%" height={280}>
                      <LineChart data={trendData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                        <XAxis
                          dataKey="date"
                          tick={{ fontSize: 12 }}
                          minTickGap={24}
                          tickFormatter={(d: string) => trendData[0].date.slice(0, 4) === trendData[trendData.length - 1].date.slice(0, 4) ? d.slice(5) : d}
                        />
                        <YAxis tick={{ fontSize: 12 }} unit=" L" width={56} />
                        <Tooltip
                          content={({ active, payload }) => {
                            const p = active && payload?.length ? payload[0].payload as (typeof trendData)[number] : null
                            if (!p || p.liters === null) return null
                            const sessions = Object.entries(p.sessions || {}).sort(([a], [b]) => (SESSIONS.indexOf(a) + 1 || 99) - (SESSIONS.indexOf(b) + 1 || 99))
                            return (
                              <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-md">
                                <p className="font-medium text-gray-900">{p.date}</p>
                                <p className="text-gray-700 mt-1">{t('farmer.total')}: <span className="font-semibold">{p.liters.toFixed(1)} L</span></p>
                                {sessions.length > 1 && sessions.map(([s, l]) => (
                                  <p key={s} className="text-gray-500">{s === "Morning" ? t('farmer.morning') : s === "Evening" ? t('farmer.evening') : s}: {l.toFixed(1)} L</p>
                                ))}
                              </div>
                            )
                          }}
                        />
                        {trendStats && <ReferenceLine y={Math.round(trendStats.avg * 10) / 10} stroke="#9ca3af" strokeDasharray="4 4" />}
                        <Line
                          type="monotone"
                          dataKey="liters"
                          stroke="#16a34a"
                          strokeWidth={2}
                          connectNulls
                          dot={trendData.length <= 60 ? { r: 4, fill: "#16a34a", stroke: "#fff", strokeWidth: 2 } : false}
                          activeDot={{ r: 5, fill: "#16a34a", stroke: "#fff", strokeWidth: 2 }}
                          name={t("milk.liters")}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                    {trendStats && (
                      <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                        <div className="rounded-lg bg-gray-50 p-3">
                          <p className="text-xs text-gray-500">{t('farmer.cowTrendDays')}</p>
                          <p className="text-lg font-semibold text-gray-900">{trendStats.days}</p>
                        </div>
                        <div className="rounded-lg bg-gray-50 p-3">
                          <p className="flex items-center justify-center gap-1.5 text-xs text-gray-500">
                            <span className="inline-block w-4 border-t-2 border-dashed border-gray-400" aria-hidden="true" />
                            {t('farmer.cowTrendAvg')}
                          </p>
                          <p className="text-lg font-semibold text-gray-900">{trendStats.avg.toFixed(1)} L</p>
                        </div>
                        <div className="rounded-lg bg-gray-50 p-3">
                          <p className="text-xs text-gray-500">{t('farmer.cowTrendBest')}</p>
                          <p className="text-lg font-semibold text-gray-900">{trendStats.best.liters.toFixed(1)} L</p>
                          <p className="text-xs text-gray-400">{trendStats.best.date}</p>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>

            {/* Per Cow Bar Chart */}
            {cowData.length > 0 && (
              <Card className="border border-gray-200 shadow-sm">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <div className="w-2 h-2 bg-amber-500 rounded-full" />
                    {t('farmer.productionByCow')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={cowData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(v: any) => [`${v}L`, t("milk.liters")]} />
                      <Bar dataKey="liters" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Export Report Dialog */}
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-green-600" />
              {t('farmer.exportMilkReport')}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-700">{t('farmer.animal')}</label>
              <Combobox
                value={exportCow}
                onValueChange={setExportCow}
                options={[
                  { value: "all", label: t('farmer.allAnimals') },
                  ...milkableAnimals.map(a => ({ value: a._id, label: `${a.name} (${a.type})` })),
                ]}
                searchPlaceholder={t('farmer.searchAnimals') || "Search animals…"}
                emptyText={t('farmer.noResultsFound') || "No animals found."}
              />
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-700">{t('farmer.reportType')}</label>
              <Select value={exportType} onValueChange={v => setExportType(v as "daily" | "monthly" | "total" | "custom")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">{t('farmer.dailyReport')}</SelectItem>
                  <SelectItem value="monthly">{t('farmer.monthlyReport')}</SelectItem>
                  <SelectItem value="total">{t('farmer.totalProduction')}</SelectItem>
                  <SelectItem value="custom">{t('farmer.customReport')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {exportType === "daily" && (
              <div className="space-y-1">
                <label className="text-sm font-medium text-gray-700">{t('farmer.selectDate')}</label>
                <Input type="date" value={exportDate} onChange={e => setExportDate(e.target.value)} />
              </div>
            )}

            {exportType === "monthly" && (
              <div className="space-y-1">
                <label className="text-sm font-medium text-gray-700">{t('farmer.selectMonth')}</label>
                <Input type="month" value={exportMonth} onChange={e => setExportMonth(e.target.value)} />
              </div>
            )}

            {exportType === "custom" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.startDate')}</label>
                  <Input type="date" value={exportStart} max={exportEnd} onChange={e => setExportStart(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium text-gray-700">{t('farmer.endDate')}</label>
                  <Input type="date" value={exportEnd} min={exportStart} onChange={e => setExportEnd(e.target.value)} />
                </div>
              </div>
            )}

            {/* Preview summary */}
            <div className="p-3 bg-green-50 rounded-xl border border-green-100">
              {(() => {
                const preview = getExportRecords()
                const previewLiters = preview.reduce((s, r) => s + r.liters, 0)
                const previewRev = preview.reduce((s, r) => s + (r.totalAmount || 0), 0)
                return (
                  <div className="text-sm space-y-1">
                    <p className="font-medium text-green-700">{t('farmer.preview')}</p>
                    <p className="text-gray-600">{preview.length} records &bull; {previewLiters.toFixed(1)}L &bull; RWF {previewRev.toLocaleString()}</p>
                  </div>
                )
              })()}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <Button variant="outline" onClick={() => setExportOpen(false)} className="rounded-lg">{t('farmer.cancel')}</Button>
              <Button
                onClick={exportToExcel}
                disabled={exporting || getExportRecords().length === 0}
                className="rounded-lg bg-green-600 hover:bg-green-700 text-white gap-2"
              >
                <Download className="h-4 w-4" />
                {exporting ? t('farmer.exporting') : t('farmer.exportExcel')}
              </Button>
              <Button
                onClick={exportToPDF}
                disabled={exporting || getExportRecords().length === 0}
                className="col-span-2 bg-green-600 hover:bg-green-700 text-white rounded-lg gap-2"
              >
                <FileText className="h-4 w-4" />
                {exporting ? t('farmer.exporting') : t('farmer.exportPDF')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Details Dialog */}
      <Dialog open={!!detailRecord} onOpenChange={open => !open && setDetailRecord(null)}>
        <DialogContent className="max-w-2xl p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="h-5 w-5 text-green-600" />
              {t('farmer.milkRecordDetails')}
            </DialogTitle>
          </DialogHeader>

          {detailRecord && (() => {
            const sold =
              detailRecord.soldLiters ??
              Math.max(0, detailRecord.liters - (detailRecord.homeConsumption || 0))

            const consumedValue =
              detailRecord.homeConsumption && detailRecord.pricePerLiter
                ? (detailRecord.homeConsumption * detailRecord.pricePerLiter).toLocaleString()
                : null

            const animal = animals.find(a => a._id === detailRecord.cowId)

            const Row = ({
              label,
              value,
              color
            }: {
              label: string
              value: React.ReactNode
              color?: string
            }) => (
              <div className="flex items-start justify-between py-2 border-b border-gray-50 last:border-0">
                <span className="text-sm text-gray-500 w-44 shrink-0">{label}</span>
                <span className={`text-sm text-right ${color || 'text-gray-800'}`}>
                  {value}
                </span>
              </div>
            )

            const Section = ({
              title,
              children
            }: {
              title: string
              children: React.ReactNode
            }) => (
              <div className="border rounded-lg p-4 space-y-1 bg-white">
                <h3 className="text-xs uppercase tracking-wider text-gray-400 mb-2">
                  {title}
                </h3>
                {children}
              </div>
            )

            return (
              <div className="space-y-4 pt-2 max-h-[70vh] overflow-y-auto pr-2">

                {/* ANIMAL */}
                <Section title={t('farmer.animalInformation')}>
                  <Row label={t('farmer.animal')} value={detailRecord.cowName} />
                  <Row
                    label={t('farmer.earTagId')}
                    value={
                      animal?.earTagId || (
                        <span className="text-gray-400 italic">{t("milk.notRegistered")}</span>
                      )
                    }
                  />
                  <Row
                    label={t('farmer.insuranceId')}
                    value={
                      animal?.insuranceId || (
                        <span className="text-gray-400 italic">{t("milk.notRegistered")}</span>
                      )
                    }
                  />
                </Section>

                {/* PRODUCTION */}
                <Section title={t('farmer.milkProduction')}>
                  <Row label={t('farmer.date')} value={detailRecord.date} />
                  <Row
                    label={t('farmer.time')}
                    value={detailRecord.time || <span className="text-gray-400">—</span>}
                  />
                  <Row
                    label={t('farmer.session')}
                    value={
                      <Badge
                        variant="outline"
                        className={
                          detailRecord.session === 'Morning'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        }
                      >
                        {detailRecord.session === 'Morning' ? t('farmer.morning') : t('farmer.evening')}
                      </Badge>
                    }
                  />
                  <Row
                    label={t('farmer.totalMilk')}
                    value={`${detailRecord.liters} L`}
                    color="text-green-700 font-semibold"
                  />
                  <Row
                    label={t('farmer.homeConsumedL')}
                    value={
                      detailRecord.homeConsumption
                        ? `${detailRecord.homeConsumption} L`
                        : <span className="text-gray-400">—</span>
                    }
                    color="text-orange-600"
                  />
                  <Row
                    label={t('farmer.soldL')}
                    value={
                      sold > 0 ? `${sold.toFixed(1)} L` : <span className="text-gray-400">—</span>
                    }
                    color="text-sky-700 font-semibold"
                  />
                </Section>

                {/* FINANCE */}
                <Section title={t('farmer.financialSummary')}>
                  <Row
                    label={t('farmer.pricePerLiterRWF')}
                    value={
                      detailRecord.pricePerLiter
                        ? `RWF ${detailRecord.pricePerLiter}`
                        : <span className="text-gray-400">—</span>
                    }
                  />
                  <Row
                    label={t('farmer.consumedValue')}
                    value={
                      consumedValue ? `RWF ${consumedValue}` : <span className="text-gray-400">—</span>
                    }
                    color="text-orange-700"
                  />
                  <Row
                    label={t('farmer.totalRevenue')}
                    value={
                      detailRecord.totalAmount
                        ? `RWF ${detailRecord.totalAmount.toLocaleString()}`
                        : <span className="text-gray-400">—</span>
                    }
                    color="text-green-700 font-semibold"
                  />
                </Section>

                {/* FEED */}
                <Section title={t('farmer.feedAndNotes')}>
                  <Row
                    label={t('farmer.waterIntakeL')}
                    value={
                      detailRecord.waterLiters
                        ? `${detailRecord.waterLiters} L`
                        : <span className="text-gray-400">—</span>
                    }
                    color="text-sky-600"
                  />
                  <Row
                    label={t('farmer.foodType')}
                    value={detailRecord.foodType || <span className="text-gray-400">—</span>}
                  />
                  <Row
                    label={t('farmer.foodEatenKg')}
                    value={
                      detailRecord.foodKg
                        ? `${detailRecord.foodKg} kg`
                        : <span className="text-gray-400">—</span>
                    }
                  />
                  <Row
                    label={t('farmer.foodCost')}
                    value={
                      detailRecord.foodCost
                        ? `RWF ${detailRecord.foodCost.toLocaleString()}`
                        : <span className="text-gray-400">—</span>
                    }
                    color="text-orange-700"
                  />
                  <Row
                    label={t('farmer.saltConsumed')}
                    value={
                      detailRecord.saltKg
                        ? `${detailRecord.saltKg} kg`
                        : <span className="text-gray-400">—</span>
                    }
                  />
                  <Row
                    label={t('farmer.saltCost')}
                    value={
                      detailRecord.saltCost
                        ? `RWF ${detailRecord.saltCost.toLocaleString()}`
                        : <span className="text-gray-400">—</span>
                    }
                    color="text-orange-700"
                  />
                  <Row
                    label={t('farmer.notes')}
                    value={detailRecord.notes || <span className="text-gray-400">—</span>}
                  />
                </Section>

              </div>
            )
          })()}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deleteId} onOpenChange={open => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('farmer.deleteMilkRecord')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("milk.areYouSureYouWantTo")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('farmer.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteId && handleDelete(deleteId)}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Routine Entry Dialog */}
      <Dialog open={routineOpen} onOpenChange={setRoutineOpen}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Milk className="h-5 w-5 text-green-600" />
              {t('farmer.routineDialogTitle')}
            </DialogTitle>
            <p className="text-sm text-gray-500">{t('farmer.routineDialogDesc')}</p>
          </DialogHeader>

          <Tabs value={routineTab} onValueChange={v => setRoutineTab(v as "Morning" | "Evening")}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <TabsList className="grid grid-cols-2 w-full max-w-xs">
                <TabsTrigger value="Morning" className="gap-1.5">
                  {t('farmer.morning')}
                  {isRoutineSessionSet("Morning") && <span className="h-1.5 w-1.5 rounded-full bg-green-500" />}
                </TabsTrigger>
                <TabsTrigger value="Evening" className="gap-1.5">
                  {t('farmer.evening')}
                  {isRoutineSessionSet("Evening") && <span className="h-1.5 w-1.5 rounded-full bg-green-500" />}
                </TabsTrigger>
              </TabsList>
              <Button type="button" variant="ghost" size="sm" onClick={clearRoutineTab} className="text-gray-500 hover:text-red-600 h-8 px-2">
                {t('common.clear')}
              </Button>
            </div>

            {(["Morning", "Evening"] as const).map(sess => (
              <TabsContent key={sess} value={sess} className="space-y-5 pt-3">
                {/* Milk & Sales */}
                <div className="space-y-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                    <span className="w-2 h-2 bg-green-500 rounded-full" />
                    {t('farmer.routineMilkSales')}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-gray-700">{t('farmer.milkQuantityLiters')}</label>
                      <Input type="number" min="0" step="0.1" placeholder="e.g. 12.5" value={routineDraft[sess].liters} onChange={e => setRoutineDraftField("liters", e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-gray-700">{t('farmer.homeConsumptionLiters')}</label>
                      <Input type="number" min="0" step="0.1" placeholder="e.g. 2" value={routineDraft[sess].homeConsumption} onChange={e => setRoutineDraftField("homeConsumption", e.target.value)} />
                      {routineDraft[sess].liters && routineDraft[sess].homeConsumption && (
                        <p className="text-xs text-green-600">
                          Sold: {Math.max(0, Number(routineDraft[sess].liters) - Number(routineDraft[sess].homeConsumption)).toFixed(1)}L
                        </p>
                      )}
                    </div>
                    <div className="space-y-1 md:col-span-2">
                      <label className="text-sm font-medium text-gray-700">{t('farmer.pricePerLiter')}</label>
                      <Input type="number" min="0" placeholder="e.g. 500" value={routineDraft[sess].pricePerLiter} onChange={e => setRoutineDraftField("pricePerLiter", e.target.value)} />
                    </div>
                  </div>
                </div>

                {/* Feeding & Water */}
                <div className="space-y-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                    <span className="w-2 h-2 bg-sky-500 rounded-full" />
                    {t('farmer.routineFeeding')}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1 md:col-span-2">
                      <label className="text-sm font-medium text-gray-700">{t('farmer.waterIntake')}</label>
                      <Input type="number" min="0" step="0.5" placeholder="e.g. 40" value={routineDraft[sess].waterLiters} onChange={e => setRoutineDraftField("waterLiters", e.target.value)} />
                    </div>
                    <div className="space-y-1 md:col-span-2">
                      <label className="text-sm font-medium text-gray-700">{t('farmer.foodType')}</label>
                      <Input placeholder={t("milk.eGHaySilageGrassConcentrate")} value={routineDraft[sess].foodType} onChange={e => setRoutineDraftField("foodType", e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-gray-700">{t('farmer.foodEaten')}</label>
                      <Input type="number" min="0" step="0.1" placeholder="e.g. 15" value={routineDraft[sess].foodKg} onChange={e => setRoutineDraftField("foodKg", e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-gray-700">{t('farmer.foodCost')}</label>
                      <Input type="number" min="0" step="0.01" placeholder="e.g. 3000" value={routineDraft[sess].foodCost} onChange={e => setRoutineDraftField("foodCost", e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-gray-700">{t('farmer.saltConsumed')}</label>
                      <Input type="number" min="0" step="0.1" placeholder="e.g. 0.5" value={routineDraft[sess].saltKg} onChange={e => setRoutineDraftField("saltKg", e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-gray-700">{t('farmer.saltCost')}</label>
                      <Input type="number" min="0" step="0.01" placeholder="e.g. 500" value={routineDraft[sess].saltCost} onChange={e => setRoutineDraftField("saltCost", e.target.value)} />
                    </div>
                  </div>
                </div>
              </TabsContent>
            ))}
          </Tabs>

          <div className="flex gap-3 pt-2">
            <Button onClick={saveRoutine} className="bg-green-600 hover:bg-green-700 text-white rounded-lg px-6">
              {t('farmer.applyRoutine')}
            </Button>
            <Button variant="outline" onClick={() => setRoutineOpen(false)} className="rounded-lg">{t('farmer.cancel')}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
