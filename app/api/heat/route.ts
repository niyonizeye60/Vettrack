export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server"
import clientPromise from "@/lib/db"
import { ObjectId } from "mongodb"
import { getCurrentUser } from "@/lib/auth"
import { logActivity } from "@/lib/activity-log"
import {
  resolveFarmAccess, logVetAction, diffRecord, provenanceFor, animalBelongsToFarm,
  verifyOnFarmLocation, extractLocationFields,
} from "@/lib/farm-access"
import { heatKindFields } from "@/lib/heat"
import { isActivePregnancy } from "@/lib/pregnancy"
import { isDateString } from "@/lib/product-rules"

// Heat records (lib/heat.ts) - the Insemination page's "On heat" tab. They are part of
// breeding, so a vet's access follows the farmer's insemination grant.
const DB = "ntdm_animal_hospital"
const COLLECTION = "heat_records"
const MODULE = "insemination" as const

const PREGNANT_MESSAGE = "This animal is recorded as pregnant - heat hormones can make her lose the calf"

function timeField(value: unknown) {
  return typeof value === "string" && /^\d{2}:\d{2}$/.test(value) ? value : null
}

function notesField(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 1000) : null
}

// Prostaglandin ends a pregnancy, so hormones are refused for a cow the farm has
// recorded as pregnant. A heat seen naturally is only an observation and is allowed.
async function isRecordedPregnant(db: any, farmerId: string, animalId: string) {
  const records = await db.collection("insemination_records")
    .find({ farmerId, animalId }, { projection: { date: 1, expectedBirthDate: 1, deliveredBabies: 1, pregnancyFailed: 1 } })
    .toArray()
  return records.some((r: any) => isActivePregnancy({ ...r, _id: r._id.toString() }))
}

export async function GET(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const farmerId = new URL(req.url).searchParams.get("farmerId")
    if (!farmerId) return NextResponse.json({ error: "farmerId required" }, { status: 400 })

    const access = await resolveFarmAccess(currentUser, farmerId, MODULE, "view")
    if (!access.allowed) {
      return NextResponse.json({ error: access.reason }, { status: access.status })
    }

    const client = await clientPromise
    const records = await client.db(DB).collection(COLLECTION)
      .find({ farmerId })
      .sort({ date: -1, createdAt: -1 })
      .toArray()

    return NextResponse.json(records.map(r => ({ ...r, _id: r._id.toString() })))
  } catch {
    return NextResponse.json({ error: "Failed to fetch records" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const { farmerId, animalId, animalName, date } = body
    if (!farmerId || !animalId || !isDateString(date)) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }

    const access = await resolveFarmAccess(currentUser, farmerId, MODULE, "create")
    if (!access.allowed) {
      return NextResponse.json({ error: access.reason }, { status: access.status })
    }

    if (!(await animalBelongsToFarm(animalId, farmerId))) {
      return NextResponse.json({ error: "That animal is not on this farm" }, { status: 403 })
    }

    const { actor } = extractLocationFields(body)
    const location = await verifyOnFarmLocation(farmerId, actor, currentUser.isTestAccount)
    if (!location.allowed) {
      return NextResponse.json({ error: location.reason, code: location.code }, { status: location.status })
    }

    const client = await clientPromise
    const db = client.db(DB)

    const kindFields = heatKindFields(body)
    if (kindFields.kind === "induced" && (await isRecordedPregnant(db, farmerId, animalId))) {
      return NextResponse.json({ error: PREGNANT_MESSAGE }, { status: 409 })
    }

    const record = {
      farmerId, animalId, animalName: animalName || null,
      ...kindFields,
      // A delegated vet giving the hormones is the vet on the record - their own
      // identity, not a client-supplied name.
      ...(kindFields.kind === "induced" && access.via === "grant" ? { vetName: currentUser.name } : {}),
      date,
      time: timeField(body.time),
      notes: notesField(body.notes),
      createdAt: new Date(),
      ...provenanceFor(currentUser, "create"),
    }

    const result = await db.collection(COLLECTION).insertOne(record)

    if (access.via === "grant") {
      await logVetAction({
        farmerId,
        vetId: currentUser._id,
        vetName: currentUser.name,
        module: MODULE,
        action: "heat.create",
        recordId: result.insertedId.toString(),
        animalId,
        animalName: animalName || null,
        summary: `${currentUser.name} created a heat record${animalName ? ` for ${animalName}` : ""}`,
      })
    }

    await logActivity(currentUser._id, "livestock.insemination_heat_logged", animalName || "animal")
    return NextResponse.json({ success: true, id: result.insertedId.toString() })
  } catch {
    return NextResponse.json({ error: "Failed to save record" }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const { id, animalId, animalName, date } = body
    if (!id || !ObjectId.isValid(id)) return NextResponse.json({ error: "Record ID required" }, { status: 400 })
    if (!animalId || !isDateString(date)) return NextResponse.json({ error: "Missing required fields" }, { status: 400 })

    const client = await clientPromise
    const db = client.db(DB)

    const existing = await db.collection(COLLECTION).findOne({ _id: new ObjectId(id) })
    if (!existing) return NextResponse.json({ error: "Record not found" }, { status: 404 })

    // The record's own farmerId decides which farm this belongs to - never a
    // farmerId supplied by the caller.
    const access = await resolveFarmAccess(currentUser, existing.farmerId, MODULE, "update", {
      record: existing as { createdById?: string | null },
    })
    if (!access.allowed) {
      return NextResponse.json({ error: access.reason }, { status: access.status })
    }

    if (!(await animalBelongsToFarm(animalId, existing.farmerId))) {
      return NextResponse.json({ error: "That animal is not on this farm" }, { status: 403 })
    }

    const { actor } = extractLocationFields(body)
    const location = await verifyOnFarmLocation(existing.farmerId, actor, currentUser.isTestAccount)
    if (!location.allowed) {
      return NextResponse.json({ error: location.reason, code: location.code }, { status: location.status })
    }

    const kindFields = heatKindFields(body)
    // Only a change that would newly put hormones on a pregnant cow is refused - an
    // induced record she became pregnant after stays editable.
    const newlyInduced = kindFields.kind === "induced" && (existing.kind !== "induced" || existing.animalId !== animalId)
    if (newlyInduced && (await isRecordedPregnant(db, existing.farmerId, animalId))) {
      return NextResponse.json({ error: PREGNANT_MESSAGE }, { status: 409 })
    }

    const updated = {
      animalId,
      animalName: animalName || null,
      ...kindFields,
      // Who gave the hormones is attribution, not editable content: a delegated vet
      // cannot rewrite it.
      ...(kindFields.kind === "induced" && access.via === "grant" ? { vetName: existing.vetName ?? null } : {}),
      date,
      time: timeField(body.time),
      notes: notesField(body.notes),
      ...provenanceFor(currentUser, "update"),
    }

    await db.collection(COLLECTION).updateOne({ _id: new ObjectId(id) }, { $set: updated })

    if (access.via === "grant") {
      await logVetAction({
        farmerId: existing.farmerId,
        vetId: currentUser._id,
        vetName: currentUser.name,
        module: MODULE,
        action: "heat.update",
        recordId: id,
        animalId,
        animalName: animalName || null,
        summary: `${currentUser.name} updated a heat record${animalName ? ` for ${animalName}` : ""}`,
        changes: diffRecord(existing, updated),
      })
    }

    await logActivity(currentUser._id, "livestock.insemination_heat_updated", animalName || id)
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: "Failed to update record" }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const id = searchParams.get("id")
    if (!id || !ObjectId.isValid(id)) return NextResponse.json({ error: "Record ID required" }, { status: 400 })

    const client = await clientPromise
    const db = client.db(DB)

    const existing = await db.collection(COLLECTION).findOne({ _id: new ObjectId(id) })
    if (!existing) return NextResponse.json({ error: "Record not found" }, { status: 404 })

    const access = await resolveFarmAccess(currentUser, existing.farmerId, MODULE, "delete", {
      record: existing as { createdById?: string | null },
    })
    if (!access.allowed) {
      return NextResponse.json({ error: access.reason }, { status: access.status })
    }

    const { actor } = extractLocationFields(Object.fromEntries(searchParams))
    const location = await verifyOnFarmLocation(existing.farmerId, actor, currentUser.isTestAccount)
    if (!location.allowed) {
      return NextResponse.json({ error: location.reason, code: location.code }, { status: location.status })
    }

    await db.collection(COLLECTION).deleteOne({ _id: new ObjectId(id) })

    if (access.via === "grant") {
      await logVetAction({
        farmerId: existing.farmerId,
        vetId: currentUser._id,
        vetName: currentUser.name,
        module: MODULE,
        action: "heat.delete",
        recordId: id,
        animalId: existing.animalId || null,
        animalName: existing.animalName || null,
        summary: `${currentUser.name} deleted a heat record${existing.animalName ? ` for ${existing.animalName}` : ""}`,
      })
    }

    await logActivity(currentUser._id, "livestock.insemination_heat_deleted", id)
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: "Failed to delete record" }, { status: 500 })
  }
}
