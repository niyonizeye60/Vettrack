export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server"
import clientPromise from "@/lib/db"
import { ObjectId } from "mongodb"
import { getCurrentUser } from "@/lib/auth"
import { logActivity } from "@/lib/activity-log"
import { changedLivestockIds, cleanLivestockId, findLivestockIdConflict, livestockIdConflictFromError } from "@/lib/livestock-ids"
import { herdLimitResponse, readOnlyResponse } from "@/lib/subscription-guard"

const DB = "ntdm_animal_hospital"

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

export async function GET(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const farmerId = searchParams.get("farmerId")
    const search = searchParams.get("search")
    const pageParam = searchParams.get("page")
    if (!farmerId) return NextResponse.json({ error: "farmerId required" }, { status: 400 })

    const isStaff = ["admin", "superadmin"].includes(currentUser.role)
    if (!isStaff && farmerId !== currentUser._id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const client = await clientPromise
    const db = client.db(DB)

    const query: any = { farmerId }
    if (search) {
      const re = new RegExp(escapeRegex(search.trim()), "i")
      query.$or = [{ name: re }, { earTagId: re }, { insuranceId: re }, { motherName: re }, { breed: re }]
    }

    if (pageParam) {
      const page = Math.max(1, parseInt(pageParam, 10) || 1)
      const pageSize = Math.max(1, parseInt(searchParams.get("limit") || "10", 10) || 10)

      const total = await db.collection("calves").countDocuments(query)
      const calves = await db.collection("calves")
        .find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray()

      return NextResponse.json({
        calves: calves.map(c => ({ ...c, _id: c._id.toString() })),
        pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
      })
    }

    const calves = await db.collection("calves").find(query).sort({ createdAt: -1 }).toArray()
    return NextResponse.json(calves.map(c => ({ ...c, _id: c._id.toString() })))
  } catch {
    return NextResponse.json({ error: "Failed to fetch calves" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const { farmerId, name, motherAnimalId, motherName, gender, breed, earTagId, insuranceId, birthDate, birthWeight, status, notes } = body

    if (!farmerId || !name || !gender || !birthDate)
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })

    const isStaff = ["admin", "superadmin"].includes(currentUser.role)
    if (!isStaff && farmerId !== currentUser._id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }
    // A new calf counts against the plan's animal limit (and is refused on a read-only farm).
    const refused = await herdLimitResponse(farmerId, currentUser)
    if (refused) return refused

    const client = await clientPromise
    const db = client.db(DB)

    const ids = { earTagId: cleanLivestockId(earTagId), insuranceId: cleanLivestockId(insuranceId) }
    const conflict = await findLivestockIdConflict(db, farmerId, ids)
    if (conflict) return NextResponse.json(conflict, { status: 409 })

    const calf = {
      farmerId, name,
      motherAnimalId: motherAnimalId || null,
      motherName: motherName || null,
      gender, breed: breed || null,
      ...ids,
      birthDate,
      birthWeight: birthWeight ? Number(birthWeight) : null,
      status: status || "active",
      notes: notes || null,
      createdAt: new Date(),
    }

    let result
    try {
      result = await db.collection("calves").insertOne(calf)
    } catch (error) {
      const lost = await livestockIdConflictFromError(error, db, farmerId, ids)
      if (lost) return NextResponse.json(lost, { status: 409 })
      throw error
    }
    await logActivity(currentUser._id, "livestock.calf_registered", name)
    return NextResponse.json({ success: true, id: result.insertedId.toString() })
  } catch {
    return NextResponse.json({ error: "Failed to save calf" }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const { id, name, motherAnimalId, motherName, gender, breed, earTagId, insuranceId, birthDate, birthWeight, status, notes } = body
    if (!id) return NextResponse.json({ error: "Calf ID required" }, { status: 400 })

    const client = await clientPromise
    const db = client.db(DB)

    const existing = await db.collection("calves").findOne({ _id: new ObjectId(id) })
    if (!existing) return NextResponse.json({ error: "Calf not found" }, { status: 404 })

    const isStaff = ["admin", "superadmin"].includes(currentUser.role)
    if (!isStaff && existing.farmerId !== currentUser._id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }
    const readOnly = await readOnlyResponse(existing.farmerId, currentUser)
    if (readOnly) return readOnly

    // Once a calf has been moved into the animals herd its status is a fact about
    // what happened, not a field to edit - reverting it would leave the animal row
    // orphaned and let the calf be graduated a second time.
    const nextStatus = existing.graduatedToAnimalId ? "graduated" : status

    const ids = { earTagId: cleanLivestockId(earTagId), insuranceId: cleanLivestockId(insuranceId) }
    const conflict = await findLivestockIdConflict(db, existing.farmerId, changedLivestockIds(ids, existing), { calfId: id })
    if (conflict) return NextResponse.json(conflict, { status: 409 })

    try {
      await db.collection("calves").updateOne(
        { _id: new ObjectId(id) },
        { $set: { name, motherAnimalId: motherAnimalId || null, motherName: motherName || null, gender, breed: breed || null, ...ids, birthDate, birthWeight: birthWeight ? Number(birthWeight) : null, status: nextStatus, notes: notes || null, updatedAt: new Date() } }
      )
    } catch (error) {
      const lost = await livestockIdConflictFromError(error, db, existing.farmerId, ids, { calfId: id })
      if (lost) return NextResponse.json(lost, { status: 409 })
      throw error
    }
    await logActivity(currentUser._id, "livestock.calf_updated", name)
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: "Failed to update calf" }, { status: 500 })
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
    if (!id) return NextResponse.json({ error: "Calf ID required" }, { status: 400 })

    const client = await clientPromise
    const db = client.db(DB)

    const isStaff = ["admin", "superadmin"].includes(currentUser.role)
    if (!isStaff) {
      const existing = await db.collection("calves").findOne({ _id: new ObjectId(id) })
      if (!existing || existing.farmerId !== currentUser._id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
      const readOnly = await readOnlyResponse(currentUser._id, currentUser)
      if (readOnly) return readOnly
    }

    await db.collection("calves").deleteOne({ _id: new ObjectId(id) })
    await db.collection("calf_weights").deleteMany({ calfId: id })
    await db.collection("calf_expenses").deleteMany({ calfId: id })
    // vaccination_records are deliberately NOT cascaded: a growth log or an expense
    // line is only meaningful while the calf is on the books, but a vaccination is a
    // health record, and deleting it would also silently rewrite the farm's P&L for a
    // period already reported. Those rows keep the denormalized subjectName, so the
    // vaccination history still reads correctly once the calf row is gone.
    await logActivity(currentUser._id, "livestock.calf_deleted", id)
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: "Failed to delete calf" }, { status: 500 })
  }
}
