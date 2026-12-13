"use client"

import { useMemo, useRef, useState } from "react"
import type { RecordCapabilities } from "@/components/livestock/capabilities"
import { canModify } from "@/components/livestock/capabilities"
import { toQueryFields } from "@/components/livestock/location-gate"
import { cn } from "@/lib/utils"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Combobox } from "@/components/ui/combobox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Flame, Pencil, Trash2, Syringe, ChevronLeft, ChevronRight } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { useActionError } from "@/hooks/use-action-error"
import {
  HEAT_PROTOCOLS, HEAT_SIGNS, HEAT_CYCLE_DAYS, daysBetween, expectedHeatFor, heatCost, heatDay, heatKind, heatStatus,
  inseminationWindow, type HeatKind, type HeatProtocol, type HeatSign, type HeatStatus,
} from "@/lib/heat"
import { addDays, kigaliToday } from "@/lib/product-rules"

export interface HeatRecord {
  _id: string
  animalId: string | null
  animalName: string | null
  kind?: HeatKind | null
  date: string
  time?: string | null
  protocol?: HeatProtocol | null
  product?: string | null
  expectedHeatDate?: string | null
  hormonePrice?: number | null
  vetPrice?: number | null
  vetName?: string | null
  signs?: HeatSign[] | null
  notes?: string | null
  createdById?: string | null
}

interface Animal { _id: string; name: string; type: string }
interface Vet { _id: string; name: string; specialization: string }
type LocationFields = { lat?: number; lng?: number; accuracy?: number | null }

interface HeatPanelProps {
  farmerId: string
  can: RecordCapabilities
  /** The farm's living females - the animals a heat can be recorded for. */
  femaleAnimals: Animal[]
  pregnantAnimalIds: Set<string>
  /** The farm's insemination records, which tell whether a heat was served. */
  inseminations: { animalId: string | null; date: string }[]
  vets: Vet[]
  records: HeatRecord[]
  refresh: () => Promise<void>
  removeLocally: (id: string) => void
  /** From the page's useLocationGatedRequest, so one location dialog serves every tab. */
  submitWithLocationGate: (attempt: (fields: LocationFields) => Promise<Response>) => Promise<Response>
  /** Opens the insemination form for this animal; absent when the user can't record one. */
  onInseminate?: (r: HeatRecord) => void
}

const PAGE_SIZE = 10

const pad = (n: number) => String(n).padStart(2, "0")
const formatDateTime = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`

function StatusBadge({ status }: { status: HeatStatus }) {
  const { t } = useLanguage()
  switch (status.state) {
    case "served":
      return <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200 text-xs whitespace-nowrap">{t("heat.statusServed").replace("{date}", status.date)}</Badge>
    case "upcoming":
      return <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-200 text-xs whitespace-nowrap">{t("heat.statusUpcoming").replace("{days}", String(status.days))}</Badge>
    case "onHeat":
      return <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200 text-xs font-semibold whitespace-nowrap">{t("heat.statusOnHeat")}</Badge>
    case "missed":
      return <Badge variant="outline" className="bg-gray-50 text-gray-600 border-gray-200 text-xs whitespace-nowrap">{t("heat.statusMissed").replace("{date}", status.nextHeat)}</Badge>
  }
}

/**
 * The Insemination page's "On heat" tab: cows brought on heat with hormones, or seen
 * on heat by the farmer, and when to inseminate them (rules in lib/heat.ts). Rendered
 * inside InseminationManager, so it serves the farmer and a vet with an insemination
 * grant alike, with the same capabilities.
 */
export default function HeatPanel({
  farmerId, can, femaleAnimals, pregnantAnimalIds, inseminations, vets, records,
  refresh, removeLocally, submitWithLocationGate, onInseminate,
}: HeatPanelProps) {
  const { t } = useLanguage()
  const reportError = useActionError()
  const today = kigaliToday()
  const formRef = useRef<HTMLDivElement>(null)

  const showForm = can.create || can.update
  const [editRecord, setEditRecord] = useState<HeatRecord | null>(null)
  const canSubmitForm = editRecord ? canModify(can, "update", editRecord) : can.create
  const [saving, setSaving] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [page, setPage] = useState(1)

  // Form fields
  const [kind, setKind] = useState<HeatKind>("induced")
  const [animalId, setAnimalId] = useState("")
  const [date, setDate] = useState(today)
  const [time, setTime] = useState("")
  const [protocol, setProtocol] = useState<HeatProtocol | "">("")
  const [product, setProduct] = useState("")
  const [expectedHeatDate, setExpectedHeatDate] = useState("")
  const [hormonePrice, setHormonePrice] = useState("")
  const [vetPrice, setVetPrice] = useState("")
  // A delegated vet is the vet giving the hormones, as on the insemination form.
  const [vetName, setVetName] = useState(can.isDelegate ? can.currentUserName : "")
  const [signs, setSigns] = useState<HeatSign[]>([])
  const [notes, setNotes] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})

  // A pregnant cow doesn't come on heat, and prostaglandin would make her lose the
  // calf, so she is left out - as on the insemination form.
  const availableAnimals = useMemo(
    () => femaleAnimals.filter(a => !pregnantAnimalIds.has(a._id) || a._id === animalId),
    [femaleAnimals, pregnantAnimalIds, animalId]
  )
  const hiddenPregnant = femaleAnimals.length - femaleAnimals.filter(a => !pregnantAnimalIds.has(a._id)).length

  const statuses = useMemo(
    () => new Map(records.map(r => [r._id, heatStatus(r, inseminations, today)])),
    [records, inseminations, today]
  )

  // Each animal's latest heat, when it is still to come or happening now, soonest first.
  const active = useMemo(() => {
    const latest = new Map<string, HeatRecord>()
    for (const r of records) {
      const key = r.animalId || r._id
      const current = latest.get(key)
      if (!current || heatDay(r) > heatDay(current)) latest.set(key, r)
    }
    return [...latest.values()]
      .filter(r => {
        const s = statuses.get(r._id)
        return s?.state === "onHeat" || s?.state === "upcoming"
      })
      .sort((a, b) => heatDay(a).localeCompare(heatDay(b)))
  }, [records, statuses])

  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageRecords = records.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  const windowPreview = kind === "natural" ? inseminationWindow(date, time) : null
  const expectedInDays = expectedHeatDate ? daysBetween(today, expectedHeatDate) : null

  const resetForm = () => {
    setEditRecord(null); setKind("induced"); setAnimalId(""); setDate(kigaliToday()); setTime("")
    setProtocol(""); setProduct(""); setExpectedHeatDate(""); setHormonePrice(""); setVetPrice("")
    setVetName(can.isDelegate ? can.currentUserName : ""); setSigns([]); setNotes(""); setErrors({})
  }

  const handleDateChange = (value: string) => {
    setDate(value)
    if (kind === "induced" && protocol) {
      const expected = expectedHeatFor(protocol, value)
      if (expected) setExpectedHeatDate(expected)
    }
  }

  const handleProtocolChange = (value: HeatProtocol) => {
    setProtocol(value)
    setErrors(e => ({ ...e, protocol: "" }))
    const expected = expectedHeatFor(value, date)
    if (expected) setExpectedHeatDate(expected)
  }

  const validate = () => {
    const e: Record<string, string> = {}
    if (!animalId) e.animalId = t("insem.selectAnAnimal")
    if (!date) e.date = t("insem.selectADate")
    if (kind === "induced" && !protocol) e.protocol = t("heat.selectProtocolError")
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleSubmit = async () => {
    if (!validate()) return
    setSaving(true)
    const animal = femaleAnimals.find(a => a._id === animalId)
    const body = {
      farmerId, animalId, animalName: animal?.name || null, kind, date, time, notes,
      ...(kind === "induced"
        ? { protocol, product, expectedHeatDate, hormonePrice, vetPrice, vetName }
        : { signs }),
    }
    const res = await submitWithLocationGate(loc =>
      fetch("/api/heat", {
        method: editRecord ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editRecord ? { id: editRecord._id, ...body, ...loc } : { ...body, ...loc }),
      })
    ).catch(() => null)
    // Keep the form on a failure (wrong location included) so nothing has to be retyped.
    if (!res?.ok) {
      setSaving(false)
      reportError(res)
      return
    }
    resetForm()
    setSaving(false)
    refresh().catch(() => {})
  }

  const handleEdit = (r: HeatRecord) => {
    setEditRecord(r)
    setKind(heatKind(r))
    setAnimalId(r.animalId || "")
    setDate(r.date)
    setTime(r.time || "")
    setProtocol(r.protocol || "")
    setProduct(r.product || "")
    setExpectedHeatDate(r.expectedHeatDate || "")
    setHormonePrice(r.hormonePrice != null ? String(r.hormonePrice) : "")
    setVetPrice(r.vetPrice != null ? String(r.vetPrice) : "")
    setVetName(r.vetName || "")
    setSigns(r.signs || [])
    setNotes(r.notes || "")
    setErrors({})
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  // The row goes at once; the reload afterwards brings it back if the delete failed.
  const handleDelete = async (id: string) => {
    setDeleteId(null)
    removeLocally(id)
    if (editRecord?._id === id) resetForm()
    const res = await submitWithLocationGate(loc => {
      const params = new URLSearchParams({ id, ...toQueryFields(loc) })
      return fetch(`/api/heat?${params.toString()}`, { method: "DELETE" })
    }).catch(() => null)
    if (!res?.ok) reportError(res)
    refresh().catch(() => {})
  }

  const detailsFor = (r: HeatRecord) => {
    if (heatKind(r) === "natural") {
      const seen = (r.signs || []).map(s => t(`heat.sign.${s}`)).join(", ")
      return seen || <span className="text-gray-400">—</span>
    }
    return (
      <div>
        <p>{r.protocol ? t(`heat.protocol.${r.protocol}`) : "—"}</p>
        {r.product && <p className="text-xs text-gray-500">{r.product}</p>}
      </div>
    )
  }

  const inseminateButton = (r: HeatRecord) =>
    onInseminate && statuses.get(r._id)?.state === "onHeat" && !(r.animalId && pregnantAnimalIds.has(r.animalId)) ? (
      <Button size="sm" onClick={() => onInseminate(r)} className="bg-green-600 hover:bg-green-700 text-white gap-1.5">
        <Syringe className="h-3.5 w-3.5" /> {t("heat.inseminate")}
      </Button>
    ) : null

  return (
    <div className="space-y-6">
      {/* Cows on heat now or due - what the farmer has to act on. */}
      <Card className="border border-gray-200 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Flame className="h-5 w-5 text-rose-500" />
            {t("heat.activeTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {active.length === 0 ? (
            <p className="text-sm text-gray-400">{t("heat.noneActive")}</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {active.map(r => {
                const status = statuses.get(r._id)!
                const aiWindow = heatKind(r) === "natural" && r.time ? inseminationWindow(r.date, r.time) : null
                return (
                  <li key={r._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-gray-900">
                        {r.animalName || "—"}
                        <Badge variant="outline" className="ml-2 text-[10px] bg-white">
                          {heatKind(r) === "natural" ? t("heat.badgeNatural") : t("heat.badgeInduced")}
                        </Badge>
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {t("heat.heatDay")}: {heatDay(r)}
                        {aiWindow && (
                          <> · {t("heat.aiWindow").replace("{start}", formatDateTime(aiWindow.start)).replace("{end}", formatDateTime(aiWindow.end))}</>
                        )}
                      </p>
                    </div>
                    <StatusBadge status={status} />
                    {inseminateButton(r)}
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Entry form - doubles as the edit form, like the Record tab. */}
      {showForm && (
        <div ref={formRef} className="scroll-mt-4">
          <Card className="border border-gray-200 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <div className="w-2 h-2 bg-rose-500 rounded-full" />
                {editRecord ? t("heat.editRecord") : t("heat.newRecord")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Induced or seen - decides which of the fields below are asked for. */}
                <div className="space-y-1 md:col-span-2">
                  <p className="text-sm font-medium text-gray-700" id="heat-kind-label">{t("heat.kind")} *</p>
                  <div role="group" aria-labelledby="heat-kind-label" className="grid grid-cols-2 gap-2">
                    {(["induced", "natural"] as const).map(k => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={kind === k}
                        onClick={() => { setKind(k); setErrors(e => ({ ...e, protocol: "" })) }}
                        className={cn(
                          "rounded-md border px-3 py-2 text-sm font-medium transition-colors",
                          kind === k ? "border-rose-500 bg-rose-50 text-rose-700" : "border-input bg-white text-gray-600 hover:bg-gray-50"
                        )}
                      >
                        {k === "induced" ? t("heat.kindInduced") : t("heat.kindNatural")}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Animal - only females that are not pregnant */}
                <div className="space-y-1 md:col-span-2">
                  <label className="text-sm font-medium text-gray-700">{t("farmer.animal")} *</label>
                  <Combobox
                    value={animalId}
                    onValueChange={v => { setAnimalId(v); setErrors(e => ({ ...e, animalId: "" })) }}
                    disabled={availableAnimals.length === 0}
                    options={availableAnimals.map(a => ({ value: a._id, label: `${a.name} (${a.type})` }))}
                    placeholder={
                      availableAnimals.length === 0
                        ? (femaleAnimals.length === 0 ? t("insem.noAnimalsRegistered") : t("insem.allAnimalsArePregnant"))
                        : t("insem.selectAnimal")
                    }
                    searchPlaceholder={t("insem.searchAnimals")}
                    emptyText={t("insem.noAnimalsFound")}
                    className={errors.animalId ? "border-red-500" : ""}
                  />
                  {hiddenPregnant > 0 && (
                    <p className="text-xs text-amber-600">{t("heat.pregnantHidden").replace("{count}", String(hiddenPregnant))}</p>
                  )}
                  {errors.animalId && <p className="text-xs text-red-500">{errors.animalId}</p>}
                </div>

                <div className="space-y-1">
                  <label htmlFor="heat-date" className="text-sm font-medium text-gray-700">
                    {kind === "induced" ? t("heat.dateGiven") : t("heat.dateSeen")} *
                  </label>
                  <Input id="heat-date" type="date" max={kind === "natural" ? today : undefined} value={date} onChange={e => handleDateChange(e.target.value)} className={errors.date ? "border-red-500" : ""} />
                  {errors.date && <p className="text-xs text-red-500">{errors.date}</p>}
                </div>

                <div className="space-y-1">
                  <label htmlFor="heat-time" className="text-sm font-medium text-gray-700">
                    {kind === "induced" ? t("heat.timeGiven") : t("heat.timeSeen")} <span className="text-gray-400 text-xs">({t("common.optional")})</span>
                  </label>
                  <Input id="heat-time" type="time" value={time} onChange={e => setTime(e.target.value)} />
                </div>

                {kind === "induced" ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-gray-700">{t("heat.protocol")} *</label>
                      <Select value={protocol} onValueChange={v => handleProtocolChange(v as HeatProtocol)}>
                        <SelectTrigger className={errors.protocol ? "border-red-500" : ""}><SelectValue placeholder={t("heat.selectProtocol")} /></SelectTrigger>
                        <SelectContent>
                          {HEAT_PROTOCOLS.map(p => <SelectItem key={p} value={p}>{t(`heat.protocol.${p}`)}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {errors.protocol && <p className="text-xs text-red-500">{errors.protocol}</p>}
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="heat-product" className="text-sm font-medium text-gray-700">{t("heat.product")} <span className="text-gray-400 text-xs">({t("common.optional")})</span></label>
                      <Input id="heat-product" placeholder={t("heat.productPlaceholder")} value={product} onChange={e => setProduct(e.target.value)} />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label htmlFor="heat-expected" className="text-sm font-medium text-gray-700">{t("heat.expectedHeat")} <span className="text-gray-400 text-xs">({t("common.optional")})</span></label>
                        {expectedInDays !== null && expectedInDays > 0 && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700">
                            {t("heat.statusUpcoming").replace("{days}", String(expectedInDays))}
                          </span>
                        )}
                      </div>
                      <Input id="heat-expected" type="date" min={date || undefined} value={expectedHeatDate} onChange={e => setExpectedHeatDate(e.target.value)} />
                      {protocol && protocol !== "other" && <p className="text-xs text-gray-500">{t("heat.expectedHeatHint")}</p>}
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="heat-hormone-price" className="text-sm font-medium text-gray-700">{t("heat.hormonePrice")} <span className="text-gray-400 text-xs">({t("common.optional")})</span></label>
                      <Input id="heat-hormone-price" type="number" min="0" step="0.01" placeholder="e.g. 4000" value={hormonePrice} onChange={e => setHormonePrice(e.target.value)} />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="heat-vet-price" className="text-sm font-medium text-gray-700">{t("farmer.vetPrice")} <span className="text-gray-400 text-xs">({t("common.optional")})</span></label>
                      <Input id="heat-vet-price" type="number" min="0" step="0.01" placeholder="e.g. 3000" value={vetPrice} onChange={e => setVetPrice(e.target.value)} />
                    </div>

                    {/* Vet - a roster pick for the farmer; a delegated vet is the vet. */}
                    <div className="space-y-1">
                      <label className="text-sm font-medium text-gray-700">
                        {t("farmer.nameOfVet")}{" "}
                        {!can.isDelegate && <span className="text-gray-400 text-xs">({t("common.optional")})</span>}
                      </label>
                      {can.isDelegate ? (
                        <>
                          <div className="flex h-10 items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900">
                            <span className="font-medium">
                              {(editRecord && heatKind(editRecord) === "induced" ? vetName : can.currentUserName) || <span className="font-normal text-gray-400">—</span>}
                            </span>
                            {(editRecord && heatKind(editRecord) === "induced" ? vetName : can.currentUserName) === can.currentUserName && (
                              <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{t("vet.you")}</Badge>
                            )}
                          </div>
                          <p className="text-xs text-gray-500">{editRecord ? t("vet.attributionPreserved") : t("vet.attributionLocked")}</p>
                        </>
                      ) : (
                        <Select value={vetName || "none"} onValueChange={v => setVetName(v === "none" ? "" : v)}>
                          <SelectTrigger><SelectValue placeholder={t("farmer.veterinarian")} /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">{t("farmer.selectVet")}</SelectItem>
                            {/* Keep a name typed on an older record selectable. */}
                            {vetName && !vets.some(d => d.name === vetName) && <SelectItem value={vetName}>{vetName}</SelectItem>}
                            {vets.map(d => (
                              <SelectItem key={d._id} value={d.name}>
                                {d.name}{d.specialization ? ` — ${d.specialization}` : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1 md:col-span-2">
                      <p className="text-sm font-medium text-gray-700" id="heat-signs-label">{t("heat.signs")} <span className="text-gray-400 text-xs">({t("common.optional")})</span></p>
                      <div role="group" aria-labelledby="heat-signs-label" className="grid grid-cols-1 sm:grid-cols-2 gap-1 rounded-md border border-input p-2">
                        {HEAT_SIGNS.map(s => (
                          <label key={s} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 rounded px-2 py-1">
                            <input
                              type="checkbox"
                              checked={signs.includes(s)}
                              onChange={() => setSigns(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])}
                              className="accent-rose-600 h-4 w-4"
                            />
                            <span className="text-sm">{t(`heat.sign.${s}`)}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="md:col-span-2 rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-800 space-y-1">
                      <p className="font-medium">
                        {windowPreview
                          ? t("heat.aiWindow").replace("{start}", formatDateTime(windowPreview.start)).replace("{end}", formatDateTime(windowPreview.end))
                          : t("heat.aiWindowNeedsTime")}
                      </p>
                      {date && <p className="text-rose-700">{t("heat.nextHeat").replace("{date}", addDays(date, HEAT_CYCLE_DAYS))}</p>}
                    </div>
                  </>
                )}

                <div className="space-y-1 md:col-span-2">
                  <label htmlFor="heat-notes" className="text-sm font-medium text-gray-700">{t("farmer.notes")} <span className="text-gray-400 text-xs">({t("common.optional")})</span></label>
                  <Input id="heat-notes" placeholder={t("farmer.anyObservations")} value={notes} onChange={e => setNotes(e.target.value)} />
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <Button onClick={handleSubmit} disabled={saving || !canSubmitForm} className="bg-green-600 hover:bg-green-700 text-white rounded-lg px-6">
                  {saving ? t("farmer.savingRecord") : editRecord ? t("farmer.updateRecord") : t("farmer.saveRecord")}
                </Button>
                {!canSubmitForm && <p className="text-xs text-gray-500 self-center">{t("vet.selectRecordToEdit")}</p>}
                {editRecord && <Button variant="outline" onClick={resetForm} className="rounded-lg">{t("common.cancel")}</Button>}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Every heat record */}
      <Card className="border border-gray-200 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <div className="w-2 h-2 bg-sky-500 rounded-full" />
            {t("heat.recordsTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("farmer.date")}</TableHead>
                  <TableHead>{t("farmer.animal")}</TableHead>
                  <TableHead>{t("heat.type")}</TableHead>
                  <TableHead>{t("heat.details")}</TableHead>
                  <TableHead>{t("heat.heatDay")}</TableHead>
                  <TableHead>{t("heat.status")}</TableHead>
                  <TableHead>{t("insem.cost")}</TableHead>
                  <TableHead>{t("farmer.veterinarian")}</TableHead>
                  <TableHead>{t("farmer.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRecords.length === 0 ? (
                  <TableRow><TableCell colSpan={9} className="text-center py-8 text-gray-400">{t("farmer.noRecordsFound")}</TableCell></TableRow>
                ) : pageRecords.map(r => {
                  const cost = heatCost(r)
                  return (
                    <TableRow key={r._id}>
                      <TableCell className="text-sm whitespace-nowrap">
                        {r.date}
                        {r.time && <span className="block text-xs text-gray-400">{r.time}</span>}
                      </TableCell>
                      <TableCell className="text-sm">{r.animalName || <span className="text-gray-400">—</span>}</TableCell>
                      <TableCell>
                        {heatKind(r) === "natural"
                          ? <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200 text-xs">{t("heat.badgeNatural")}</Badge>
                          : <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200 text-xs">{t("heat.badgeInduced")}</Badge>}
                      </TableCell>
                      <TableCell className="text-sm max-w-[16rem]">{detailsFor(r)}</TableCell>
                      <TableCell className="text-sm whitespace-nowrap">{heatDay(r)}</TableCell>
                      <TableCell><StatusBadge status={statuses.get(r._id)!} /></TableCell>
                      <TableCell className="text-sm">{cost > 0 ? cost.toLocaleString() : <span className="text-gray-400">—</span>}</TableCell>
                      <TableCell className="text-sm">{r.vetName || <span className="text-gray-400">—</span>}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {inseminateButton(r)}
                          {canModify(can, "update", r) && (
                            <Button size="sm" variant="ghost" onClick={() => handleEdit(r)} className="h-8 w-8 p-0 hover:bg-green-50" aria-label={t("heat.editRecord")}>
                              <Pencil className="h-3.5 w-3.5 text-green-600" />
                            </Button>
                          )}
                          {canModify(can, "delete", r) && (
                            <Button size="sm" variant="ghost" onClick={() => setDeleteId(r._id)} className="h-8 w-8 p-0 hover:bg-red-50" aria-label={t("common.delete")}>
                              <Trash2 className="h-3.5 w-3.5 text-red-500" />
                            </Button>
                          )}
                          {!canModify(can, "update", r) && !canModify(can, "delete", r) && !inseminateButton(r) && (
                            <span className="text-xs text-gray-300">—</span>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between flex-wrap gap-3 pt-4 border-t border-gray-100">
              <p className="text-sm text-gray-500">
                {t("pagination.showing")}{" "}
                <span className="font-medium">{(currentPage - 1) * PAGE_SIZE + 1}</span>
                {" - "}
                <span className="font-medium">{Math.min(currentPage * PAGE_SIZE, records.length)}</span>
                {" "}{t("pagination.of")}{" "}
                <span className="font-medium">{records.length}</span>
              </p>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setPage(Math.max(1, currentPage - 1))} disabled={currentPage <= 1}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="text-sm text-gray-600">{currentPage} / {totalPages}</span>
                <Button variant="outline" size="sm" onClick={() => setPage(Math.min(totalPages, currentPage + 1))} disabled={currentPage >= totalPages}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!deleteId} onOpenChange={open => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("heat.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("farmer.deleteRecordConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("farmer.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteId && handleDelete(deleteId)} className="bg-red-600 hover:bg-red-700 text-white">
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
