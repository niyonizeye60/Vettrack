"use server"

import clientPromise from "../db"
import { revalidatePath } from "next/cache"
import { ObjectId } from "mongodb"
import { hashPassword } from "../password"
import { getCurrentUser } from "./auth"
import { logActivity } from "../activity-log"
import { endUserSessions } from "../sessions"
import { isPresenceOnline, type PresenceDoc } from "../presence"
import { normalizeMarketplaceAccess } from "../marketplace-access"
import { notificationText } from "../notification-messages"
import { insertNotification, insertNotifications } from "../notify"
import { CAPABILITIES, ROLES, isRole, type Role } from "../roles"
import {
  FARM_LOCATION_RESTRICTION_FIELDS,
  getFarmLocationRestrictionStatus,
  type FarmLocationRestrictionDoc,
} from "../farm-location-restriction"
import {
  SUBSCRIPTION_SETTINGS_FIELDS,
  getSubscriptionSettings,
  getSubscriptionSwitchStatus,
  listPlans,
  setSubscriptionsEnabled,
  type SubscriptionSwitchStatus,
} from "../subscriptions"
import { errorMessage } from "../error-messages"
import {
  SEASONAL_SETTINGS_FIELDS,
  getSeasonalSettings as readSeasonalSettings,
  isOccasionId,
  setSeasonSwitchValue,
  type SeasonalSettings,
} from "../seasonal-settings"

// Every exported function in this file is a Next.js server action with its own
// network-invocable endpoint, independent of which page renders it - so each one
// needs its own auth check rather than relying on the (superadmin) layout's redirect.
// A suspended superadmin is refused too, whatever session they still hold.
async function requireSuperAdmin() {
  const user = await getCurrentUser()
  if (!user || user.role !== "superadmin" || user.status === "suspended" || user.status === "inactive") {
    throw new Error("Unauthorized")
  }
  return user
}

interface SystemSettingsDoc {
  _id: string
  siteName: string
  siteEmail: string
  siteDescription: string
  autoApproveUsers: boolean
  requireEmailVerification: boolean
  allowUserDeletion: boolean
  enableTwoFactor: boolean
  sessionTimeout: boolean
  sessionDuration: number
  maxLoginAttempts: number
  maxUsersPerRole: number
  maxConsultationsPerDay: number
  maintenanceMode: boolean
  systemAlerts: boolean
  userRegistrationAlerts: boolean
  suspiciousActivityAlerts: boolean
  backupFrequency: string
  dataRetention: number
  smtpHost: string
  smtpPort: number
  smtpUser: string
  smtpPass: string
  smtpSecure: boolean
  updatedAt: Date
}

// Get all users for super admin management
export async function getAllUsers() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const users = await db.collection("users").find({}).toArray()

    // Online status uses the same heartbeat-based presence collection as the rest of
    // the app (chat, etc.) rather than raw session expiry - a session lasts 7 days, so
    // "has an unexpired session" would call someone online days after they left.
    const presenceDocs = await db.collection("presence").find({}).toArray()
    const onlineUserIds = new Set(
      presenceDocs.filter((doc) => isPresenceOnline(doc as PresenceDoc)).map((doc) => doc._id.toString())
    )

    return users.map(user => ({
      _id: user._id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      status: user.status || "active",
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      lastLoginAt: user.lastLoginAt || null,
      isOnline: onlineUserIds.has(user._id.toString()),
      // Include role-specific fields
      district: user.district || null,
      sector: user.sector || null,
      licenseNumber: user.licenseNumber || null,
      specialization: user.specialization || null,
      isTestAccount: user.isTestAccount || false,
      marketplaceAccess: user.marketplaceAccess || null,
    }))
  } catch (error) {
    console.error("Error fetching users:", error)
    return []
  }
}

// Update user status (suspend/activate)
export async function updateUserStatus(userId: string, status: "active" | "suspended" | "inactive") {
  try {
    const currentUser = await requireSuperAdmin()

    if (status !== "active" && currentUser._id.toString() === userId) {
      return { success: false, message: "You cannot suspend or deactivate your own account" }
    }

    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const targetUser = await db.collection("users").findOne(
      { _id: new ObjectId(userId) },
      { projection: { name: 1 } }
    )

    const result = await db.collection("users").updateOne(
      { _id: new ObjectId(userId) },
      {
        $set: {
          status,
          updatedAt: new Date()
        }
      }
    )

    if (result.modifiedCount > 0) {
      if (status !== "active") await endUserSessions(db, [userId])
      await logAdminAction(
        status === "suspended" ? "admin.user.suspended" : status === "active" ? "admin.user.activated" : "admin.user.deactivated",
        targetUser?.name || userId
      )
      revalidatePath("/superadmin/users")
      return { success: true, message: `User ${status} successfully` }
    }

    return { success: false, message: "User not found" }
  } catch (error) {
    console.error("Error updating user status:", error)
    return { success: false, message: "Failed to update user status" }
  }
}

// Bulk User Operations
export async function bulkUpdateUserStatus(userIds: string[], status: "active" | "suspended" | "inactive") {
  try {
    const currentUser = await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    // As in updateUserStatus: you can't suspend or deactivate yourself, which would now sign you out.
    const targetIds = status === "active" ? userIds : userIds.filter((id) => id !== currentUser._id.toString())
    const objectIds = targetIds.map(id => new ObjectId(id))
    const result = await db.collection("users").updateMany(
      { _id: { $in: objectIds } },
      {
        $set: {
          status,
          updatedAt: new Date()
        }
      }
    )

    if (status !== "active") await endUserSessions(db, targetIds)
    await logAdminAction("admin.user.bulkStatusChanged", `${result.modifiedCount} users set to ${status}`)
    revalidatePath("/superadmin/users")
    return { success: true, message: `${result.modifiedCount} users updated successfully`, count: result.modifiedCount }
  } catch (error) {
    console.error("Error bulk updating user status:", error)
    return { success: false, message: "Failed to update users" }
  }
}

export async function bulkDeleteUsers(userIds: string[]) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const objectIds = userIds.map(id => new ObjectId(id))
    const result = await db.collection("users").deleteMany(
      { _id: { $in: objectIds } }
    )

    await logAdminAction("admin.user.bulkDeleted", `${result.deletedCount} users`)
    revalidatePath("/superadmin/users")
    return { success: true, message: `${result.deletedCount} users deleted successfully`, count: result.deletedCount }
  } catch (error) {
    console.error("Error bulk deleting users:", error)
    return { success: false, message: "Failed to delete users" }
  }
}

export async function exportUsers(filters?: {
  role?: string
  status?: string
  dateRange?: { start: Date, end: Date }
}): Promise<
  | { success: true; data: Record<string, string>[]; count: number }
  | { success: false; message: string }
> {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    let query: any = {}

    if (filters?.role && filters.role !== 'all') {
      query.role = filters.role
    }
    
    if (filters?.status && filters.status !== 'all') {
      query.status = filters.status
    }
    
    if (filters?.dateRange) {
      query.createdAt = {
        $gte: filters.dateRange.start,
        $lte: filters.dateRange.end
      }
    }

    const users = await db.collection("users").find(query).toArray()
    
    // Format for CSV export
    const csvData = users.map(user => ({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      role: user.role,
      status: user.status || 'active',
      district: user.district || '',
      sector: user.sector || '',
      licenseNumber: user.licenseNumber || '',
      specialization: user.specialization || '',
      createdAt: user.createdAt?.toISOString() || '',
      lastLoginAt: user.lastLoginAt?.toISOString() || ''
    }))

    await logAdminAction("export.users", `${csvData.length} records`)
    return { success: true, data: csvData, count: csvData.length }
  } catch (error) {
    console.error("Error exporting users:", error)
    return { success: false, message: "Failed to export users" }
  }
}

export async function importUsers(userData: any[]) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    // Validate and format user data
    const validUsers = userData.filter(user => 
      user.name && user.email && user.role
    ).map(user => ({
      ...user,
      createdAt: new Date(),
      updatedAt: new Date(),
      status: user.status || 'active'
    }))

    if (validUsers.length === 0) {
      return { success: false, message: "No valid users to import" }
    }

    const result = await db.collection("users").insertMany(validUsers)
    revalidatePath("/superadmin/users")
    await logAdminAction("admin.user.imported", `${result.insertedCount} users`)

    return { 
      success: true, 
      message: `${result.insertedCount} users imported successfully`,
      count: result.insertedCount,
      skipped: userData.length - validUsers.length
    }
  } catch (error) {
    console.error("Error importing users:", error)
    return { success: false, message: "Failed to import users" }
  }
}

export async function getUserActivityLogs(userId?: string, limit: number = 100) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    let query: any = {}
    if (userId) {
      query.userId = new ObjectId(userId)
    }

    const logs = await db.collection("user_activity_logs")
      .find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray()

    return logs.map(log => ({
      _id: log._id.toString(),
      userId: log.userId?.toString(),
      action: log.action,
      details: log.details,
      ipAddress: log.ipAddress,
      userAgent: log.userAgent,
      createdAt: log.createdAt
    }))
  } catch (error) {
    console.error("Error fetching user activity logs:", error)
    return []
  }
}

// Shared by getActivityLogs and getActivityLogCategoryCounts: match on category/date,
// then join in the actor's name/email/role so role + free-text search can filter on it.
// chat.* is always excluded - chat moderation already has its own dedicated page for that.
function buildActivityLogPipeline(options?: {
  category?: string
  role?: string
  search?: string
  startDate?: string
  endDate?: string
  userId?: string
}) {
  const match: Record<string, any> = {
    action: options?.category
      ? { $regex: `^${escapeRegex(options.category)}\\.`, $not: /^chat\./ }
      : { $not: /^chat\./ }
  }
  if (options?.startDate || options?.endDate) {
    match.createdAt = {}
    if (options.startDate) match.createdAt.$gte = new Date(options.startDate)
    if (options.endDate) match.createdAt.$lte = new Date(options.endDate)
  }
  if (options?.userId) {
    match.userId = new ObjectId(options.userId)
  }

  const pipeline: any[] = [
    { $match: match },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "users",
        localField: "userId",
        foreignField: "_id",
        as: "user"
      }
    },
    { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
  ]

  if (options?.role) {
    pipeline.push({ $match: { "user.role": options.role } })
  }
  if (options?.search) {
    const re = new RegExp(escapeRegex(options.search), "i")
    pipeline.push({ $match: { $or: [{ "user.name": re }, { "user.email": re }, { action: re }, { details: re }] } })
  }

  return pipeline
}

// Per-category counts for the current role/search/date filters, so the Activity Log
// page can show an at-a-glance breakdown (e.g. category filter chips with counts).
export async function getActivityLogCategoryCounts(options?: {
  role?: string
  search?: string
  startDate?: string
  endDate?: string
}) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const pipeline = buildActivityLogPipeline(options)
    pipeline.push(
      { $addFields: { category: { $arrayElemAt: [{ $split: ["$action", "."] }, 0] } } },
      { $group: { _id: "$category", count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    )

    const rows = await db.collection("user_activity_logs").aggregate(pipeline).toArray()
    return {
      total: rows.reduce((sum, r) => sum + (r.count as number), 0),
      byCategory: rows.map(r => ({ category: r._id as string, count: r.count as number }))
    }
  } catch (error) {
    console.error("Error fetching activity log category counts:", error)
    return { total: 0, byCategory: [] as { category: string; count: number }[] }
  }
}

export async function getActivityLogs(options?: {
  page?: number
  pageSize?: number
  role?: string
  category?: string
  search?: string
  startDate?: string
  endDate?: string
  userId?: string
}) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const page = Math.max(1, options?.page || 1)
    const pageSize = Math.min(100, options?.pageSize || 25)

    const pipeline = buildActivityLogPipeline(options)
    pipeline.push({
      $facet: {
        data: [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }],
        total: [{ $count: "count" }]
      }
    })

    const [result] = await db.collection("user_activity_logs").aggregate(pipeline).toArray()
    const rows = result?.data || []
    const total = result?.total?.[0]?.count || 0

    return {
      logs: rows.map((row: any) => ({
        _id: row._id.toString(),
        action: row.action as string,
        details: (row.details || "") as string,
        createdAt: row.createdAt,
        userId: row.userId ? row.userId.toString() : null,
        userName: row.user?.name || "Unknown user",
        userEmail: row.user?.email || "",
        userRole: row.user?.role || "unknown",
      })),
      total,
      page,
      pageSize
    }
  } catch (error) {
    console.error("Error fetching activity logs:", error)
    return { logs: [], total: 0, page: 1, pageSize: 25 }
  }
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

// Records an admin/superadmin-initiated action against the currently authenticated actor,
// so it can surface in the recent activity feed and system log exports.
async function logAdminAction(action: string, details?: string) {
  try {
    const actor = await getCurrentUser()
    if (!actor) return
    await logActivity(actor._id.toString(), action, details || '')
  } catch (error) {
    console.error("Error logging admin action:", error)
  }
}

// Advanced Data Export Capabilities
export async function exportConsultations(filters?: {
  status?: string
  dateRange?: { start: Date, end: Date }
  doctorId?: string
  farmerId?: string
}) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    let query: any = {}

    if (filters?.status && filters.status !== 'all') {
      query.status = filters.status
    }
    
    if (filters?.dateRange) {
      query.createdAt = {
        $gte: filters.dateRange.start,
        $lte: filters.dateRange.end
      }
    }
    
    if (filters?.doctorId) {
      query.doctor = new ObjectId(filters.doctorId)
    }
    
    if (filters?.farmerId) {
      query.farmerId = new ObjectId(filters.farmerId)
    }

    const consultations = await db.collection("consultations").find(query).toArray()
    
    // Get user details for doctors and farmers
    const doctorIds = [...new Set(consultations.map(c => c.doctor).filter(Boolean))]
    const farmerIds = [...new Set(consultations.map(c => c.farmerId).filter(Boolean))]
    
    const [doctors, farmers] = await Promise.all([
      doctorIds.length > 0 ? db.collection("users").find({ _id: { $in: doctorIds } }).toArray() : [],
      farmerIds.length > 0 ? db.collection("users").find({ _id: { $in: farmerIds } }).toArray() : []
    ])
    
    const doctorMap = new Map(doctors.map(d => [d._id.toString(), d.name]))
    const farmerMap = new Map(farmers.map(f => [f._id.toString(), f.name]))
    
    // Format for CSV export
    const csvData = consultations.map(consultation => ({
      id: consultation._id.toString(),
      patientName: consultation.fullName,
      phoneNumber: consultation.phoneNumber,
      service: consultation.service,
      type: consultation.type,
      status: consultation.status,
      date: consultation.date,
      time: consultation.time,
      doctorName: doctorMap.get(consultation.doctor?.toString()) || 'Unassigned',
      farmerName: farmerMap.get(consultation.farmerId?.toString()) || 'Unknown',
      feedback: consultation.feedback || '',
      createdAt: consultation.createdAt?.toISOString() || '',
      updatedAt: consultation.updatedAt?.toISOString() || ''
    }))

    await logAdminAction("export.consultations", `${csvData.length} records`)

    return { success: true, data: csvData, count: csvData.length }
  } catch (error) {
    console.error("Error exporting consultations:", error)
    return { success: false, message: "Failed to export consultations" }
  }
}

export async function exportSystemLogs(filters?: {
  logType?: string
  dateRange?: { start: Date, end: Date }
  userId?: string
}) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    let query: any = {}

    if (filters?.dateRange) {
      query.createdAt = {
        $gte: filters.dateRange.start,
        $lte: filters.dateRange.end
      }
    }
    
    if (filters?.userId) {
      query.userId = new ObjectId(filters.userId)
    }

    // Get different types of logs
    const [activityLogs, errorLogs, loginAttempts] = await Promise.all([
      db.collection("user_activity_logs").find(query).sort({ createdAt: -1 }).toArray(),
      db.collection("error_logs").find(query).sort({ createdAt: -1 }).toArray(),
      db.collection("login_attempts").find(query).sort({ createdAt: -1 }).toArray()
    ])

    // Combine and format logs
    const allLogs = [
      ...activityLogs.map(log => ({
        id: log._id.toString(),
        type: 'Activity',
        userId: log.userId?.toString() || '',
        action: log.action,
        details: log.details || '',
        ipAddress: log.ipAddress || '',
        userAgent: log.userAgent || '',
        createdAt: log.createdAt?.toISOString() || ''
      })),
      ...errorLogs.map(log => ({
        id: log._id.toString(),
        type: 'Error',
        userId: log.userId?.toString() || '',
        action: 'System Error',
        details: log.message || '',
        ipAddress: '',
        userAgent: '',
        createdAt: log.createdAt?.toISOString() || ''
      })),
      ...loginAttempts.map(log => ({
        id: log._id.toString(),
        type: 'Login',
        userId: log.userId?.toString() || '',
        action: log.success ? 'Login Success' : 'Login Failed',
        details: log.email || '',
        ipAddress: log.ipAddress || '',
        userAgent: log.userAgent || '',
        createdAt: log.createdAt?.toISOString() || ''
      }))
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

    await logAdminAction("export.systemLogs", `${allLogs.length} records`)
    return { success: true, data: allLogs, count: allLogs.length }
  } catch (error) {
    console.error("Error exporting system logs:", error)
    return { success: false, message: "Failed to export system logs" }
  }
}

export async function exportSystemReport() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const now = new Date()
    const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
    const last7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

    // Get comprehensive system statistics
    const [userStats, consultationStats, systemHealth, recentActivity] = await Promise.all([
      getSystemStats(),
      getAllConsultations(),
      getSystemHealth(),
      getRecentActivities()
    ])

    // Generate report data
    const reportData = {
      generatedAt: now.toISOString(),
      reportPeriod: '30 days',
      summary: {
        totalUsers: userStats.totalUsers,
        totalConsultations: userStats.totalConsultations,
        systemStatus: systemHealth.overall.status,
        activeUsers: userStats.userStats
      },
      userMetrics: {
        newUsersLast30Days: await db.collection("users").countDocuments({ createdAt: { $gte: last30Days } }),
        newUsersLast7Days: await db.collection("users").countDocuments({ createdAt: { $gte: last7Days } }),
        activeUsers: await db.collection("sessions").countDocuments({ expiresAt: { $gt: now } }),
        usersByRole: userStats.userStats
      },
      consultationMetrics: {
        totalConsultations: consultationStats.length,
        consultationsLast30Days: consultationStats.filter(c => new Date(c.createdAt) >= last30Days).length,
        consultationsLast7Days: consultationStats.filter(c => new Date(c.createdAt) >= last7Days).length,
        consultationsByStatus: consultationStats.reduce((acc, c) => {
          acc[c.status] = (acc[c.status] || 0) + 1
          return acc
        }, {} as Record<string, number>)
      },
      systemHealth: {
        database: systemHealth.database,
        security: systemHealth.security,
        performance: systemHealth.performance
      },
      recentActivity: recentActivity.slice(0, 10)
    }

    await logAdminAction("export.systemReport")
    return { success: true, data: reportData }
  } catch (error) {
    console.error("Error generating system report:", error)
    return { success: false, message: "Failed to generate system report" }
  }
}

export async function scheduleDataExport(data: {
  exportType: 'users' | 'consultations' | 'logs' | 'system_report'
  frequency: 'daily' | 'weekly' | 'monthly'
  filters?: any
  email?: string
}) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const scheduledExport = {
      ...data,
      status: 'active',
      nextRun: getNextRunDate(data.frequency),
      createdAt: new Date()
    }

    const result = await db.collection("scheduled_exports").insertOne(scheduledExport)
    await logAdminAction("export.scheduled", `${data.exportType} (${data.frequency})`)
    return { success: true, id: result.insertedId.toString() }
  } catch (error) {
    console.error("Error scheduling data export:", error)
    return { success: false, message: "Failed to schedule export" }
  }
}

function getNextRunDate(frequency: string): Date {
  const now = new Date()
  switch (frequency) {
    case 'daily':
      return new Date(now.getTime() + 24 * 60 * 60 * 1000)
    case 'weekly':
      return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    case 'monthly':
      const nextMonth = new Date(now)
      nextMonth.setMonth(nextMonth.getMonth() + 1)
      return nextMonth
    default:
      return new Date(now.getTime() + 24 * 60 * 60 * 1000)
  }
}

// Update user information
export async function updateUser(userId: string, formData: FormData) {
  try {
    const currentUser = await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const submittedRole = formData.get("role")

    if (currentUser._id.toString() === userId) {
      const existingUser = await db.collection("users").findOne(
        { _id: new ObjectId(userId) },
        { projection: { role: 1 } }
      )
      if (existingUser && submittedRole !== existingUser.role) {
        return { success: false, message: "You cannot change your own role - ask another superadmin to do it" }
      }
    }

    const updateData = {
      name: formData.get("name"),
      email: formData.get("email"),
      phone: formData.get("phone"),
      role: submittedRole,
      isTestAccount: formData.get("isTestAccount") === "on",
      updatedAt: new Date()
    }

    // Add password if provided
    // const newPassword = formData.get("password")
    // if (newPassword && newPassword.toString().trim() !== "") {
    //   updateData.password = newPassword.toString()
    // }

    // Add role-specific fields
    if (["farmer", "doctor", "pharmacy", "feed_supplier"].includes(updateData.role as string)) {
      Object.assign(updateData, {
        district: formData.get("district"),
        sector: formData.get("sector"),
      })
    }
    if (updateData.role === "doctor") {
      Object.assign(updateData, {
        licenseNumber: formData.get("licenseNumber"),
        specialization: formData.get("specialization"),
      })
    }
    if (updateData.role === "marketplace_admin") {
      const marketplaceAccess = normalizeMarketplaceAccess(formData.getAll("marketplaceAccess"))
      if (marketplaceAccess.length === 0) {
        return { success: false, message: "Select at least one marketplace this account can access" }
      }
      Object.assign(updateData, { marketplaceAccess })
    }

    const result = await db.collection("users").updateOne(
      { _id: new ObjectId(userId) },
      { $set: updateData }
    )

    if (result.modifiedCount > 0) {
      revalidatePath("/superadmin/users")
      await logAdminAction("admin.user.updated", (updateData.name as string) || userId)
      return { success: true, message: "User updated successfully" }
    }

    return { success: false, message: "User not found" }
  } catch (error) {
    console.error("Error updating user:", error)
    return { success: false, message: "Failed to update user" }
  }
}

// Update user password
export async function updateUserPassword(userId: string, newPassword: string) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const targetUser = await db.collection("users").findOne(
      { _id: new ObjectId(userId) },
      { projection: { name: 1 } }
    )

    const result = await db.collection("users").updateOne(
      { _id: new ObjectId(userId) },
      {
        $set: {
          password: await hashPassword(newPassword),
          updatedAt: new Date()
        }
      }
    )

    if (result.modifiedCount > 0) {
      revalidatePath("/superadmin/users")
      await logAdminAction("admin.user.passwordReset", targetUser?.name || userId)
      return { success: true, message: "Password updated successfully" }
    }

    return { success: false, message: "User not found" }
  } catch (error) {
    console.error("Error updating password:", error)
    return { success: false, message: "Failed to update password" }
  }
}

// Delete user
export async function deleteUser(userId: string) {
  try {
    const currentUser = await requireSuperAdmin()

    if (currentUser._id.toString() === userId) {
      return { success: false, message: "You cannot delete your own account" }
    }

    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const settings = await db.collection<SystemSettingsDoc>("system_settings").findOne({ _id: "global" })
    if (settings?.allowUserDeletion === false) {
      return { success: false, message: "User deletion is currently disabled in system settings" }
    }

    const targetUser = await db.collection("users").findOne(
      { _id: new ObjectId(userId) },
      { projection: { name: 1 } }
    )

    const result = await db.collection("users").deleteOne(
      { _id: new ObjectId(userId) }
    )

    if (result.deletedCount > 0) {
      await logAdminAction("admin.user.deleted", targetUser?.name || userId)
      revalidatePath("/superadmin/users")
      return { success: true, message: "User deleted successfully" }
    }

    return { success: false, message: "User not found" }
  } catch (error) {
    console.error("Error deleting user:", error)
    return { success: false, message: "Failed to delete user" }
  }
}
function safeObjectId(id: any): ObjectId | null {
  if (!id || typeof id !== 'string' || !ObjectId.isValid(id)) {
    return null
  }
  return new ObjectId(id)
}
// Get all consultations for super admin review
export async function getAllConsultations() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const consultations = await db.collection("consultations").find({}).sort({ createdAt: -1 }).toArray()

    // Get all unique doctor IDs and farmer IDs from consultations - with validation
    const doctorIds = [...new Set(consultations.map((c) => c.doctor).filter(id => id && ObjectId.isValid(id)))]
    const farmerIds = [...new Set(consultations.map((c) => c.farmerId).filter(id => id && ObjectId.isValid(id)))]

    // Fetch doctor and farmer information - now safe to convert
    const [doctors, farmers] = await Promise.all([
      doctorIds.length > 0 ? db.collection("users").find({
        _id: { $in: doctorIds.map((id) => new ObjectId(id)) },
        role: "doctor",
      }).toArray() : [],
      farmerIds.length > 0 ? db.collection("users").find({
        _id: { $in: farmerIds.map((id) => new ObjectId(id)) },
        role: "farmer",
      }).toArray() : []
    ])

    // Create maps for quick lookup
    const doctorMap = new Map()
    doctors.forEach((doctor) => {
      doctorMap.set(doctor._id.toString(), doctor.name)
    })

    const farmerMap = new Map()
    farmers.forEach((farmer) => {
      farmerMap.set(farmer._id.toString(), farmer.name)
    })

    return consultations.map((c) => ({
      _id: c._id.toString(),
      fullName: c.fullName,
      phoneNumber: c.phoneNumber,
      service: c.service,
      date: c.date,
      time: c.time,
      type: c.type,
      status: c.status.toLowerCase(),
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt?.toISOString() || null,
      doctor: doctorMap.get(c.doctor) || c.doctor || "Unassigned",
      farmer: farmerMap.get(c.farmerId) || "Unknown Farmer",
      farmerId: c.farmerId || null,
      feedback: c.feedback || null,
    }))
  } catch (error) {
    console.error("Error fetching consultations:", error)
    return []
  }
}

// The seller actions that reach the dashboard's recent activity. Each one's logged details
// already reads as a sentence ("Set stock of Maize bran to 20", "Asked to remove ..."), so
// the feed only puts the seller's name in front. Tidying a rejected post off their own
// list (marketplace.request.deleted) is left out as noise.
const SELLER_FEED_ACTIONS = [
  "marketplace.request.created",
  "marketplace.request.resubmitted",
  "marketplace.request.withdrawn",
  "marketplace.listing.edited",
  "marketplace.listing.stock",
  "marketplace.removal.requested",
  "refund.requested",
]

// Get recent activities for dashboard
export async function getRecentActivities() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

    const [recentUsers, recentConsultations, recentReports, recentSubscribers, loginBuckets, adminActionLogs, sellerActionLogs] = await Promise.all([
      db.collection("users")
        .find({ createdAt: { $gte: since } })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      db.collection("consultations")
        .find({ createdAt: { $gte: since } })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      db.collection("chat_reports")
        .find({ createdAt: { $gte: since } })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      db.collection("newsletter_subscribers")
        .find({ subscribedAt: { $gte: since } })
        .sort({ subscribedAt: -1 })
        .limit(5)
        .toArray(),
      db.collection("login_events").aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d-%H", date: "$createdAt" } },
            users: { $addToSet: "$userId" },
            latest: { $max: "$createdAt" }
          }
        },
        { $sort: { latest: -1 } },
        { $limit: 5 }
      ]).toArray(),
      db.collection("user_activity_logs")
        .find({ createdAt: { $gte: since }, action: { $regex: /^(admin|chat)\./ } })
        .sort({ createdAt: -1 })
        .limit(6)
        .toArray(),
      // What pharmacies and feed suppliers did in their portals. Filtered on the actor's
      // role, because farmers log the same marketplace.request.* actions for their animals.
      db.collection("user_activity_logs").aggregate([
        { $match: { createdAt: { $gte: since }, action: { $in: SELLER_FEED_ACTIONS } } },
        { $sort: { createdAt: -1 } },
        { $lookup: { from: "users", localField: "userId", foreignField: "_id", as: "actor" } },
        { $unwind: "$actor" },
        { $match: { "actor.role": { $in: [...CAPABILITIES["marketplace.sales.own"]] } } },
        { $limit: 5 },
        { $project: { action: 1, details: 1, createdAt: 1, "actor.name": 1, "actor.role": 1 } }
      ]).toArray()
    ])

    const actorIds = [...new Set(adminActionLogs.map(log => log.userId?.toString()).filter(Boolean))]
    const actors = actorIds.length > 0
      ? await db.collection("users").find(
          { _id: { $in: actorIds.map(id => new ObjectId(id)) } },
          { projection: { name: 1 } }
        ).toArray()
      : []
    const actorNameById = new Map(actors.map(actor => [actor._id.toString(), actor.name]))

    const activities: { id: string; type: string; message: string; time: string; createdAt: Date }[] = []

    recentUsers.forEach(user => {
      activities.push({
        id: `user-${user._id}`,
        type: 'user',
        // "feed_supplier" -> "feed supplier", so every role reads like "New farmer registered".
        message: `New ${String(user.role ?? "user").replace(/_/g, " ")} registered: ${user.name}`,
        time: getTimeAgo(user.createdAt),
        createdAt: user.createdAt
      })
    })

    recentConsultations.forEach(consultation => {
      activities.push({
        id: `consultation-${consultation._id}`,
        type: 'consultation',
        message: `New consultation request: ${consultation.service}`,
        time: getTimeAgo(consultation.createdAt),
        createdAt: consultation.createdAt
      })
    })

    recentReports.forEach(report => {
      activities.push({
        id: `report-${report._id}`,
        type: 'report',
        message: `New chat report filed: ${report.reason}`,
        time: getTimeAgo(report.createdAt),
        createdAt: report.createdAt
      })
    })

    recentSubscribers.forEach(subscriber => {
      activities.push({
        id: `subscriber-${subscriber._id}`,
        type: 'subscriber',
        message: `New newsletter subscriber: ${subscriber.email}`,
        time: getTimeAgo(subscriber.subscribedAt),
        createdAt: subscriber.subscribedAt
      })
    })

    loginBuckets.forEach(bucket => {
      const count = bucket.users.length
      activities.push({
        id: `login-${bucket._id}`,
        type: 'login',
        message: count === 1 ? '1 user logged in' : `${count} users logged in`,
        time: getTimeAgo(bucket.latest),
        createdAt: bucket.latest
      })
    })

    adminActionLogs.forEach(log => {
      const actorName = actorNameById.get(log.userId?.toString()) || 'An admin'
      const description = describeAdminAction(log.action, log.details)
      if (!description) return
      activities.push({
        id: `admin-${log._id}`,
        type: 'admin',
        message: `${actorName} ${description}`,
        time: getTimeAgo(log.createdAt),
        createdAt: log.createdAt
      })
    })

    sellerActionLogs.forEach(log => {
      if (!log.details) return
      const role = String(log.actor.role).replace(/_/g, " ")
      activities.push({
        id: `seller-${log._id}`,
        type: 'seller',
        // e.g. "Korra (feed supplier) set stock of Maize bran to 20"
        message: `${log.actor.name} (${role}) ${log.details.charAt(0).toLowerCase()}${log.details.slice(1)}`,
        time: getTimeAgo(log.createdAt),
        createdAt: log.createdAt
      })
    })

    // Sort by creation time and return the most recent 8 across all sources
    return activities
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 8)

  } catch (error) {
    console.error("Error fetching recent activities:", error)
    return []
  }
}

// Helper function to calculate time ago
function getTimeAgo(date: Date): string {
  const now = new Date()
  const diffInMinutes = Math.floor((now.getTime() - date.getTime()) / (1000 * 60))
  
  if (diffInMinutes < 1) return 'Just now'
  if (diffInMinutes < 60) return `${diffInMinutes} minute${diffInMinutes > 1 ? 's' : ''} ago`
  
  const diffInHours = Math.floor(diffInMinutes / 60)
  if (diffInHours < 24) return `${diffInHours} hour${diffInHours > 1 ? 's' : ''} ago`
  
  const diffInDays = Math.floor(diffInHours / 24)
  return `${diffInDays} day${diffInDays > 1 ? 's' : ''} ago`
}

// Turns a user_activity_logs entry into a human-readable second-person-omitted
// activity description, e.g. "suspended user: Jane Doe". Returns null for
// actions not meant to appear in the recent activity feed.
function describeAdminAction(action: string, details?: string): string | null {
  switch (action) {
    case 'admin.user.suspended': return `suspended user: ${details}`
    case 'admin.user.activated': return `reactivated user: ${details}`
    case 'admin.user.deactivated': return `deactivated user: ${details}`
    case 'admin.user.bulkStatusChanged': return details || 'updated multiple user accounts'
    case 'admin.user.bulkDeleted': return `deleted ${details}`
    case 'admin.user.deleted': return `deleted user: ${details}`
    case 'admin.user.passwordReset': return `reset password for user: ${details}`
    case 'admin.vet.approved': return `approved veterinarian: ${details}`
    case 'admin.vet.rejected': return `rejected veterinarian application: ${details}`
    case 'admin.farmer.approved': return `approved farmer: ${details}`
    case 'admin.farmer.rejected': return `rejected farmer application: ${details}`
    case 'admin.export.users': return `exported user data (${details})`
    case 'admin.export.consultations': return `exported consultation data (${details})`
    case 'admin.export.systemLogs': return `exported system logs (${details})`
    case 'admin.export.systemReport': return 'generated a system report'
    case 'admin.farm_location_restriction.enabled': return 'enabled the farm location restriction'
    case 'admin.farm_location_restriction.disabled': return 'disabled the farm location restriction'
    case 'chat.report.resolved': return 'resolved a chat report'
    case 'chat.report.dismissed': return 'dismissed a chat report'
    case 'chat.user.suspended': return 'suspended a reported user'
    case 'chat.message.permanentlyDeleted': return 'permanently deleted a chat message'
    case 'chat.message.permanentlyDeletedAll': return 'permanently deleted all flagged messages in a conversation'
    case 'chat.message.restored': return 'restored a deleted chat message'
    case 'chat.message.restoredAll': return 'restored all deleted messages in a conversation'
    default: return null
  }
}

// Get analytics data for the analytics page. System health, user role distribution,
// online-user counts, and registration trends already live on the main dashboard -
// this focuses on data the dashboard doesn't cover: growth rates, consultation
// volume/status, and service popularity.
// Get system health metrics
export async function getSystemHealth() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const now = new Date()
    const last24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000)

    // Database health
    const dbStats = await db.stats()
    
    // Error monitoring (last 24 hours)
    const errorCount = await db.collection("error_logs").countDocuments({
      createdAt: { $gte: last24Hours }
    })

    // Failed login attempts (last 24 hours)
    const failedLogins = await db.collection("login_attempts").countDocuments({
      success: false,
      createdAt: { $gte: last24Hours }
    })

    // Active sessions
    const activeSessions = await db.collection("sessions").countDocuments({
      expiresAt: { $gt: now }
    })

    // System uptime (mock - in real system would be actual uptime)
    const uptime = process.uptime()
    const uptimeHours = Math.floor(uptime / 3600)
    const uptimeMinutes = Math.floor((uptime % 3600) / 60)

    return {
      database: {
        status: "healthy",
        size: Math.round(dbStats.dataSize / (1024 * 1024)), // MB
        collections: dbStats.collections,
        indexes: dbStats.indexes
      },
      security: {
        failedLogins,
        activeSessions,
        status: failedLogins > 50 ? "warning" : "healthy"
      },
      performance: {
        uptime: `${uptimeHours}h ${uptimeMinutes}m`,
        errors24h: errorCount,
        status: errorCount > 10 ? "warning" : "healthy"
      },
      overall: {
        status: (failedLogins > 50 || errorCount > 10) ? "warning" : "healthy"
      }
    }
  } catch (error) {
    console.error("Error fetching system health:", error)
    return {
      database: { status: "error" },
      security: { status: "error" },
      performance: { status: "error" },
      overall: { status: "error" }
    }
  }
}

// Log system errors
// Announcement CRUD (create/update/delete/list + audience targeting) lives in
// lib/actions/announcements.ts, shared with the admin content page.

// Generate automatic notifications based on system events
export async function generateSystemNotifications() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const now = new Date()
    const last24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000)

    // Check for new user registrations
    const newUsers = await db.collection("users")
      .countDocuments({ createdAt: { $gte: last24Hours } })

    // Check for pending consultations
    const pendingConsultations = await db.collection("consultations")
      .countDocuments({ status: "pending" })

    // Check for system issues (failed logins, etc.)
    const failedLogins = await db.collection("login_attempts")
      .countDocuments({
        success: false,
        createdAt: { $gte: last24Hours }
      })

    // Check for pending marketplace listing requests
    const pendingListingRequests = await db.collection("listing_requests")
      .countDocuments({ status: "pending" })

    // Check for a spike in failed marketplace/order payments
    const failedPayments = await db.collection("orders")
      .countDocuments({ paymentStatus: "failed", updatedAt: { $gte: last24Hours } })

    const notifications = []

    if (newUsers > 5) {
      notifications.push({
        ...notificationText("highRegistrations", { count: newUsers }),
        type: "system",
        priority: "normal",
        role: "superadmin"
      })
    }

    if (pendingConsultations > 10) {
      notifications.push({
        ...notificationText("highPendingConsultations", { count: pendingConsultations }),
        type: "system",
        priority: "high",
        role: "superadmin",
        actionUrl: "/superadmin/consultations"
      })
    }

    if (failedLogins > 20) {
      notifications.push({
        ...notificationText("failedLoginSpike", { count: failedLogins }),
        type: "security",
        priority: "critical",
        role: "superadmin"
      })
    }

    if (pendingListingRequests > 5) {
      notifications.push({
        ...notificationText("highPendingListings", { count: pendingListingRequests }),
        type: "system",
        priority: "high",
        role: "superadmin",
        actionUrl: "/marketplace/requests"
      })
    }

    if (failedPayments > 5) {
      notifications.push({
        ...notificationText("paymentFailureSpike", { count: failedPayments }),
        type: "system",
        priority: "high",
        role: "superadmin",
        actionUrl: "/superadmin/analytics"
      })
    }

    // Insert notifications — only if not already created today
    if (notifications.length > 0) {
      const startOfDay = new Date(now)
      startOfDay.setHours(0, 0, 0, 0)

      const notificationsWithTimestamp = await Promise.all(
        notifications.map(async n => {
          const existing = await db.collection("notifications").findOne({
            title: n.title,
            createdAt: { $gte: startOfDay }
          })
          return existing ? null : { ...n, read: false, deletedBy: [], expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000), createdAt: new Date() }
        })
      )

      const toInsert = notificationsWithTimestamp.filter(
        (n): n is NonNullable<typeof n> => n !== null
      )
      if (toInsert.length > 0) {
        await insertNotifications(db, toInsert)
      }
    }

    return { success: true, count: notifications.length }
  } catch (error) {
    console.error("Error generating system notifications:", error)
    return { success: false, count: 0 }
  }
}

/**
 * Called from a cron route's catch block, not a superadmin session - so this
 * can't gate on requireSuperAdmin the way the rest of this file does.
 */
// Get system settings
export async function getSystemSettings() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const settings = await db.collection<SystemSettingsDoc>("system_settings").findOne({ _id: "global" })
    
    // Return default settings if none exist
    if (!settings) {
      const defaultSettings = {
        _id: "global",
        siteName: "NTDM Vettrack",
        siteEmail: "admin@ntdm.com",
        siteDescription: "Professional veterinary services for animal health and care",
        autoApproveUsers: true,
        requireEmailVerification: true,
        allowUserDeletion: true,
        enableTwoFactor: false,
        sessionTimeout: true,
        sessionDuration: 8,
        maxLoginAttempts: 5,
        maxUsersPerRole: 1000,
        maxConsultationsPerDay: 500,
        maintenanceMode: false,
        systemAlerts: true,
        userRegistrationAlerts: true,
        suspiciousActivityAlerts: true,
        backupFrequency: "daily",
        dataRetention: 365,
        smtpHost: "smtp.gmail.com",
        smtpPort: 587,
        smtpUser: "",
        smtpPass: "",
        smtpSecure: true,
        updatedAt: new Date()
      }
      
      await db.collection<SystemSettingsDoc>("system_settings").insertOne(defaultSettings)
      return defaultSettings
    }
    
    return settings
  } catch (error) {
    console.error("Error fetching system settings:", error)
    return null
  }
}

// Update system settings
export async function updateSystemSettings(settings: any) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    // The Settings form round-trips every field it loaded, including the farm location
    // restriction - which has its own audited action below. Drop it so a stale form
    // save can't silently revert a toggle made since the page was opened.
    const safeSettings = { ...settings }
    for (const field of FARM_LOCATION_RESTRICTION_FIELDS) delete safeSettings[field]
    // Same for the subscription switch and trial length, which have their own actions.
    for (const field of SUBSCRIPTION_SETTINGS_FIELDS) delete safeSettings[field]
    // And the seasonal greeting switches.
    for (const field of SEASONAL_SETTINGS_FIELDS) delete safeSettings[field]

    const result = await db.collection<SystemSettingsDoc>("system_settings").updateOne(
      { _id: "global" },
      {
        $set: {
          ...safeSettings,
          updatedAt: new Date()
        }
      },
      { upsert: true }
    )

    await logAdminAction("admin.settings.updated")
    return { success: true, message: "Settings updated successfully" }
  } catch (error) {
    console.error("Error updating system settings:", error)
    return { success: false, message: "Failed to update settings" }
  }
}

// Farm Location Restriction (see lib/farm-location-restriction.ts)
export async function getFarmLocationRestriction() {
  try {
    await requireSuperAdmin()
    return await getFarmLocationRestrictionStatus()
  } catch (error) {
    console.error("Error fetching farm location restriction:", error)
    return null
  }
}

// Separate from updateSystemSettings so the toggle applies immediately and every change
// is audit-logged with its before/after value. The last change is also stamped on the
// settings document itself, because logActivity skips accounts flagged isTestAccount.
export async function setFarmLocationRestriction(enabled: boolean) {
  try {
    const currentUser = await requireSuperAdmin()
    if (typeof enabled !== "boolean") {
      return { success: false, message: "Invalid value" }
    }

    const previous = await getFarmLocationRestrictionStatus()
    if (previous.enabled === enabled) {
      return { success: true, message: `Farm location restriction is already ${enabled ? "enabled" : "disabled"}`, status: previous }
    }

    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    await db.collection<FarmLocationRestrictionDoc>("system_settings").updateOne(
      { _id: "global" },
      {
        $set: {
          farmLocationRestrictionEnabled: enabled,
          farmLocationRestrictionUpdatedAt: new Date(),
          farmLocationRestrictionUpdatedBy: { id: currentUser._id.toString(), name: currentUser.name || "" },
        }
      },
      { upsert: true }
    )

    await logAdminAction(
      enabled ? "admin.farm_location_restriction.enabled" : "admin.farm_location_restriction.disabled",
      `Previous: ${previous.enabled ? "ON" : "OFF"} · New: ${enabled ? "ON" : "OFF"}`
    )
    revalidatePath("/superadmin/settings")

    return {
      success: true,
      message: `Farm location restriction ${enabled ? "enabled" : "disabled"}`,
      status: await getFarmLocationRestrictionStatus(),
    }
  } catch (error) {
    console.error("Error updating farm location restriction:", error)
    return { success: false, message: "Failed to update farm location restriction" }
  }
}

export async function getSubscriptionSwitch(): Promise<SubscriptionSwitchStatus | null> {
  try {
    await requireSuperAdmin()
    return await getSubscriptionSwitchStatus()
  } catch (error) {
    console.error("Error reading subscription switch:", error)
    return null
  }
}

// Farmer subscriptions on or off for everyone (lib/subscriptions.ts). Its own audited
// action, like the farm location restriction above: switching it on starts every
// farmer's trial clock and, once trials run out, makes unpaid farms read-only.
export async function setSubscriptionsSwitch(enabled: boolean) {
  try {
    const currentUser = await requireSuperAdmin()
    if (typeof enabled !== "boolean") {
      return { success: false, message: "Invalid value" }
    }

    const previous = await getSubscriptionSettings()
    if (previous.enabled === enabled) {
      return { success: true, message: errorMessage(enabled ? "subscriptionsEnabled" : "subscriptionsDisabled"), status: await getSubscriptionSwitchStatus() }
    }
    // Never leave farmers able to become read-only with nothing they can pay for.
    if (enabled && (await listPlans()).length === 0) {
      return { success: false, message: errorMessage("subscriptionNeedsPlan") }
    }

    await setSubscriptionsEnabled(enabled, { _id: currentUser._id.toString(), name: currentUser.name || "" })
    await logAdminAction(
      enabled ? "admin.subscriptions.enabled" : "admin.subscriptions.disabled",
      `Previous: ${previous.enabled ? "ON" : "OFF"} · New: ${enabled ? "ON" : "OFF"}`
    )
    revalidatePath("/superadmin/settings")

    return {
      success: true,
      message: errorMessage(enabled ? "subscriptionsEnabled" : "subscriptionsDisabled"),
      status: await getSubscriptionSwitchStatus(),
    }
  } catch (error) {
    console.error("Error updating subscriptions switch:", error)
    return { success: false, message: errorMessage("subscriptionSwitchFailed") }
  }
}

// Seasonal greetings and the farm year in review (lib/seasons.ts). Each switch applies
// at once and is audited, like the switches above; low stakes, so no confirmation.
export async function getSeasonalSettings(): Promise<SeasonalSettings | null> {
  try {
    await requireSuperAdmin()
    return await readSeasonalSettings()
  } catch (error) {
    console.error("Error reading seasonal settings:", error)
    return null
  }
}

export async function setSeasonSwitch(id: string, enabled: boolean) {
  try {
    const currentUser = await requireSuperAdmin()
    if (!isOccasionId(id) || typeof enabled !== "boolean") {
      return { success: false, message: "Invalid value" }
    }
    const settings = await setSeasonSwitchValue(id, enabled, { _id: currentUser._id.toString(), name: currentUser.name || "" })
    await logAdminAction(enabled ? "admin.season.enabled" : "admin.season.disabled", `Occasion: ${id}`)
    revalidatePath("/superadmin/settings")
    return { success: true, settings }
  } catch (error) {
    console.error("Error updating seasonal switch:", error)
    return { success: false, message: errorMessage("seasonSwitchFailed") }
  }
}

// Database maintenance actions
export async function performDatabaseAction(action: string) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    switch (action) {
      case "backup":
        // In a real implementation, this would trigger a backup process
        console.log("Database backup initiated")
        await logAdminAction("admin.database.backup")
        return { success: true, message: "Backup initiated successfully" }

      case "optimize":
        // Optimize collections
        const collections = await db.listCollections().toArray()
        for (const collection of collections) {
          await db.collection(collection.name).createIndex({ createdAt: 1 })
        }
        await logAdminAction("admin.database.optimized")
        return { success: true, message: "Database optimized successfully" }

      case "clearCache":
        // Clear any cached data
        await db.collection("cache").deleteMany({})
        await logAdminAction("admin.database.cacheCleared")
        return { success: true, message: "Cache cleared successfully" }

      default:
        return { success: false, message: "Unknown action" }
    }
  } catch (error) {
    console.error(`Error performing database action ${action}:`, error)
    return { success: false, message: `Failed to perform ${action}` }
  }
}

// Get system statistics
export async function getSystemStats() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const [userStats, consultationStats] = await Promise.all([
      db.collection("users").aggregate([
        {
          $group: {
            _id: "$role",
            count: { $sum: 1 }
          }
        }
      ]).toArray(),
      db.collection("consultations").aggregate([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 }
          }
        }
      ]).toArray()
    ])

    const totalUsers = userStats.reduce((sum, stat) => sum + stat.count, 0)
    const totalConsultations = consultationStats.reduce((sum, stat) => sum + stat.count, 0)

    return {
      totalUsers,
      totalConsultations,
      userStats: userStats.reduce((acc, stat) => {
        acc[stat._id] = stat.count
        return acc
      }, {} as Record<string, number>),
      consultationStats: consultationStats.reduce((acc, stat) => {
        acc[stat._id] = stat.count
        return acc
      }, {} as Record<string, number>)
    }
  } catch (error) {
    console.error("Error fetching system stats:", error)
    return {
      totalUsers: 0,
      totalConsultations: 0,
      userStats: {},
      consultationStats: {}
    }
  }
}

// Get newsletter subscriber counts
export async function getNewsletterSubscriberStats() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const [total, active] = await Promise.all([
      db.collection("newsletter_subscribers").countDocuments({}),
      db.collection("newsletter_subscribers").countDocuments({ status: "active" })
    ])

    return { total, active }
  } catch (error) {
    console.error("Error fetching newsletter subscriber stats:", error)
    return { total: 0, active: 0 }
  }
}

// Get currently logged-in (active session) users, broken down by role
export async function getOnlineUsersByRole() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    // Same heartbeat-based presence definition as getAllUsers - see comment there.
    const presenceDocs = await db.collection("presence").find({}).toArray()
    const onlineIds = presenceDocs
      .filter((doc) => isPresenceOnline(doc as PresenceDoc))
      .map((doc) => doc._id)

    if (onlineIds.length === 0) {
      return { total: 0, byRole: {} }
    }

    const roleStats = await db.collection("users").aggregate([
      { $match: { _id: { $in: onlineIds } } },
      { $group: { _id: "$role", count: { $sum: 1 } } }
    ]).toArray()

    return {
      total: onlineIds.length,
      byRole: roleStats.reduce((acc, stat) => {
        acc[stat._id] = stat.count
        return acc
      }, {} as Record<string, number>)
    }
  } catch (error) {
    console.error("Error fetching online users by role:", error)
    return { total: 0, byRole: {} }
  }
}

// Get daily new-user registration counts for the last N days, broken down by role
export async function getUserRegistrationTrend(days = 30) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const start = new Date()
    start.setUTCDate(start.getUTCDate() - (days - 1))
    start.setUTCHours(0, 0, 0, 0)

    const rows = await db.collection("users").aggregate([
      { $match: { createdAt: { $gte: start } } },
      {
        $group: {
          _id: {
            date: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            role: "$role"
          },
          count: { $sum: 1 }
        }
      }
    ]).toArray()

    // Build a zero-filled day-by-day series so the chart doesn't skip empty days. One
    // column per role in ROLES, so a new role is counted without touching this.
    const byDate: Record<string, { date: string; total: number } & Record<Role, number>> = {}
    for (let i = 0; i < days; i++) {
      const d = new Date(start)
      d.setUTCDate(d.getUTCDate() + i)
      const key = d.toISOString().slice(0, 10)
      byDate[key] = { date: key, total: 0, ...(Object.fromEntries(ROLES.map((role) => [role, 0])) as Record<Role, number>) }
    }

    for (const row of rows) {
      const day = byDate[row._id.date]
      const role = row._id.role
      if (day && isRole(role)) {
        day[role] += row.count
        day.total += row.count
      }
    }

    return Object.values(byDate)
  } catch (error) {
    console.error("Error fetching user registration trend:", error)
    return []
  }
}

// Snapshot of how recently users last logged in
export async function getUserActivitySnapshot() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const now = new Date()
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const last7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

    const [activeToday, activeThisWeek, activeThisMonth, totalUsers] = await Promise.all([
      db.collection("users").countDocuments({ lastLoginAt: { $gte: startOfToday } }),
      db.collection("users").countDocuments({ lastLoginAt: { $gte: last7Days } }),
      db.collection("users").countDocuments({ lastLoginAt: { $gte: last30Days } }),
      db.collection("users").countDocuments({})
    ])

    return {
      activeToday,
      // "this week" bucket excludes anyone already counted in "today", so the buckets are non-overlapping
      activeThisWeek: activeThisWeek - activeToday,
      activeThisMonth: activeThisMonth - activeThisWeek,
      dormant: totalUsers - activeThisMonth,
      totalUsers
    }
  } catch (error) {
    console.error("Error fetching user activity snapshot:", error)
    return { activeToday: 0, activeThisWeek: 0, activeThisMonth: 0, dormant: 0, totalUsers: 0 }
  }
}

// Get daily active-user counts for the last N days, from the login_events log.
// login_events only started being recorded recently, so early days in the range will read as 0.
export async function getLoginActivityTrend(days = 30) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const start = new Date()
    start.setUTCDate(start.getUTCDate() - (days - 1))
    start.setUTCHours(0, 0, 0, 0)

    const rows = await db.collection("login_events").aggregate([
      { $match: { createdAt: { $gte: start } } },
      {
        $group: {
          _id: {
            date: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            userId: "$userId"
          }
        }
      },
      {
        $group: {
          _id: "$_id.date",
          activeUsers: { $sum: 1 }
        }
      }
    ]).toArray()

    const byDate: Record<string, number> = {}
    for (let i = 0; i < days; i++) {
      const d = new Date(start)
      d.setUTCDate(d.getUTCDate() + i)
      byDate[d.toISOString().slice(0, 10)] = 0
    }
    for (const row of rows) {
      if (row._id in byDate) byDate[row._id] = row.activeUsers
    }

    const earliestTrackedAt = await db.collection("login_events").find({}).sort({ createdAt: 1 }).limit(1).toArray()

    return {
      series: Object.entries(byDate).map(([date, activeUsers]) => ({ date, activeUsers })),
      trackingSince: earliestTrackedAt[0]?.createdAt ?? null
    }
  } catch (error) {
    console.error("Error fetching login activity trend:", error)
    return { series: [], trackingSince: null }
  }
}

// Daily successful vs. failed login attempts for the last N days
export async function getLoginAttemptsTrend(days = 30) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const start = new Date()
    start.setUTCDate(start.getUTCDate() - (days - 1))
    start.setUTCHours(0, 0, 0, 0)

    const [successRows, failedRows, earliestFailedAttempt] = await Promise.all([
      db.collection("login_events").aggregate([
        { $match: { createdAt: { $gte: start } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } }
      ]).toArray(),
      db.collection("login_attempts").aggregate([
        { $match: { createdAt: { $gte: start }, success: false } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } }
      ]).toArray(),
      db.collection("login_attempts").find({ success: false }).sort({ createdAt: 1 }).limit(1).toArray()
    ])

    const byDate: Record<string, { date: string; successful: number; failed: number }> = {}
    for (let i = 0; i < days; i++) {
      const d = new Date(start)
      d.setUTCDate(d.getUTCDate() + i)
      const key = d.toISOString().slice(0, 10)
      byDate[key] = { date: key, successful: 0, failed: 0 }
    }
    for (const row of successRows) {
      if (byDate[row._id]) byDate[row._id].successful = row.count
    }
    for (const row of failedRows) {
      if (byDate[row._id]) byDate[row._id].failed = row.count
    }

    return {
      series: Object.values(byDate),
      trackingSince: earliestFailedAttempt[0]?.createdAt ?? null
    }
  } catch (error) {
    console.error("Error fetching login attempts trend:", error)
    return { series: [], trackingSince: null }
  }
}

// Cumulative newsletter subscriber count for the last N days
export async function getNewsletterGrowthTrend(days = 30) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const start = new Date()
    start.setUTCDate(start.getUTCDate() - (days - 1))
    start.setUTCHours(0, 0, 0, 0)

    const [baseline, rows] = await Promise.all([
      db.collection("newsletter_subscribers").countDocuments({ subscribedAt: { $lt: start } }),
      db.collection("newsletter_subscribers").aggregate([
        { $match: { subscribedAt: { $gte: start } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$subscribedAt" } }, count: { $sum: 1 } } }
      ]).toArray()
    ])

    const newByDate = new Map(rows.map(row => [row._id as string, row.count as number]))
    const series: { date: string; total: number }[] = []
    let running = baseline
    for (let i = 0; i < days; i++) {
      const d = new Date(start)
      d.setUTCDate(d.getUTCDate() + i)
      const key = d.toISOString().slice(0, 10)
      running += newByDate.get(key) || 0
      series.push({ date: key, total: running })
    }

    return series
  } catch (error) {
    console.error("Error fetching newsletter growth trend:", error)
    return []
  }
}

// Daily count of new chat reports opened for the last N days
export async function getChatReportsTrend(days = 30) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const start = new Date()
    start.setUTCDate(start.getUTCDate() - (days - 1))
    start.setUTCHours(0, 0, 0, 0)

    const rows = await db.collection("chat_reports").aggregate([
      { $match: { createdAt: { $gte: start } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } }
    ]).toArray()

    const byDate = new Map(rows.map(row => [row._id as string, row.count as number]))
    const series: { date: string; count: number }[] = []
    for (let i = 0; i < days; i++) {
      const d = new Date(start)
      d.setUTCDate(d.getUTCDate() + i)
      const key = d.toISOString().slice(0, 10)
      series.push({ date: key, count: byDate.get(key) || 0 })
    }
    return series
  } catch (error) {
    console.error("Error fetching chat reports trend:", error)
    return []
  }
}

// Daily count of logged system errors for the last N days
export async function getErrorLogsTrend(days = 30) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const start = new Date()
    start.setUTCDate(start.getUTCDate() - (days - 1))
    start.setUTCHours(0, 0, 0, 0)

    const rows = await db.collection("error_logs").aggregate([
      { $match: { createdAt: { $gte: start } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } }
    ]).toArray()

    const byDate = new Map(rows.map(row => [row._id as string, row.count as number]))
    const series: { date: string; count: number }[] = []
    for (let i = 0; i < days; i++) {
      const d = new Date(start)
      d.setUTCDate(d.getUTCDate() + i)
      const key = d.toISOString().slice(0, 10)
      series.push({ date: key, count: byDate.get(key) || 0 })
    }
    return series
  } catch (error) {
    console.error("Error fetching error logs trend:", error)
    return []
  }
}

// Get user profile by ID
export async function getUserProfile(userId: string) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const user = await db.collection("users").findOne({ _id: new ObjectId(userId) })
    
    if (!user) {
      return null
    }

    return {
      _id: user._id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      role: user.role,
      bio: user.bio || "",
      location: user.location || "",
      createdAt: user.createdAt,
      updatedAt: user.updatedAt
    }
  } catch (error) {
    console.error("Error fetching user profile:", error)
    return null
  }
}

// Update user profile
export async function updateUserProfile(userId: string, profileData: {
  name: string
  email: string
  phone: string
  bio: string
  location: string
}) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const result = await db.collection("users").updateOne(
      { _id: new ObjectId(userId) },
      { 
        $set: {
          ...profileData,
          updatedAt: new Date()
        }
      }
    )

    if (result.modifiedCount > 0) {
      revalidatePath("/superadmin/profile")
      await logAdminAction("admin.profile.updated")
      return { success: true, message: "Profile updated successfully" }
    }

    return { success: false, message: "No changes made" }
  } catch (error) {
    console.error("Error updating profile:", error)
    return { success: false, message: "Failed to update profile" }
  }
}

// Get notifications for super admin
export async function getNotifications(userId: string) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    // Get notifications addressed to this user or explicitly tagged for superadmin.
    // NOTE: deliberately does NOT match on `type: "system"` alone - sendBulkNotification
    // sends per-user broadcasts (to farmers/vets) whose `type` can be "system" too, and
    // matching on type would leak those into every superadmin's inbox.
    const notifications = await db.collection("notifications")
      .find({
        $or: [
          { userId: new ObjectId(userId) },
          { role: "superadmin" }
        ]
      })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray()

    return notifications.map(n => ({
      _id: n._id.toString(),
      title: n.title,
      message: n.message,
      type: n.type,
      priority: n.priority || "normal",
      read: n.read || false,
      createdAt: n.createdAt,
      actionUrl: n.actionUrl || null,
      i18n: n.i18n || null
    }))
  } catch (error) {
    console.error("Error fetching notifications:", error)
    return []
  }
}

// Mark notification as read
export async function markNotificationRead(notificationId: string) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    await db.collection("notifications").updateOne(
      { _id: new ObjectId(notificationId) },
      { $set: { read: true, readAt: new Date() } }
    )

    return { success: true }
  } catch (error) {
    console.error("Error marking notification as read:", error)
    return { success: false }
  }
}

// Mark all notifications as read for a user
export async function markAllNotificationsRead(userId: string) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    await db.collection("notifications").updateMany(
      {
        $or: [
          { userId: new ObjectId(userId) },
          { role: "superadmin" }
        ],
        read: false
      },
      { $set: { read: true, readAt: new Date() } }
    )

    return { success: true }
  } catch (error) {
    console.error("Error marking all notifications as read:", error)
    return { success: false }
  }
}

// Create system notification
export async function createSystemNotification(data: {
  title: string
  message: string
  type: "system" | "user" | "security" | "maintenance"
  priority?: "low" | "normal" | "high" | "critical"
  role?: string
  actionUrl?: string
}) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const notification = {
      ...data,
      priority: data.priority || "normal",
      read: false,
      deletedBy: [],
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
      createdAt: new Date()
    }

    await insertNotification(db, notification)
    await logAdminAction("admin.notification.created", data.title)
    return { success: true }
  } catch (error) {
    console.error("Error creating notification:", error)
    return { success: false }
  }
}

// Advanced Notification System
export async function getNotificationTemplates() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const templates = await db.collection("notification_templates")
      .find({})
      .sort({ createdAt: -1 })
      .toArray()

    return templates.map(t => ({
      _id: t._id.toString(),
      name: t.name,
      title: t.title,
      message: t.message,
      type: t.type,
      priority: t.priority,
      targetRole: t.targetRole,
      active: t.active,
      createdAt: t.createdAt
    }))
  } catch (error) {
    console.error("Error fetching notification templates:", error)
    return []
  }
}

export async function createNotificationTemplate(data: {
  name: string
  title: string
  message: string
  type: string
  priority: string
  targetRole: string
  active: boolean
}) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const template = {
      ...data,
      createdAt: new Date(),
      updatedAt: new Date()
    }

    const result = await db.collection("notification_templates").insertOne(template)
    await logAdminAction("admin.notificationTemplate.created", data.name)
    return { success: true, id: result.insertedId.toString() }
  } catch (error) {
    console.error("Error creating notification template:", error)
    return { success: false, message: "Failed to create template" }
  }
}

export async function sendBulkNotification(templateId: string, targetUsers: string[]) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    // Get template
    const template = await db.collection("notification_templates")
      .findOne({ _id: new ObjectId(templateId) })

    if (!template) {
      return { success: false, message: "Template not found" }
    }

    // Create notifications for each target user (don't include targetRole to avoid role-based broadcasting)
    const notifications = targetUsers.map(userId => ({
      userId: new ObjectId(userId),
      title: template.title,
      message: template.message,
      type: template.type,
      priority: template.priority,
      read: false,
      deletedBy: [],
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
      createdAt: new Date()
    }))

    await insertNotifications(db, notifications)
    await logAdminAction("admin.notification.bulkSent", `${notifications.length} recipients: ${template.title}`)
    return { success: true, count: notifications.length }
  } catch (error) {
    console.error("Error sending bulk notification:", error)
    return { success: false, message: "Failed to send notifications" }
  }
}

export async function scheduleNotification(data: {
  templateId: string
  targetUsers: string[]
  scheduledFor: Date
  recurring?: "daily" | "weekly" | "monthly"
}) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const scheduledNotification = {
      ...data,
      status: "pending",
      createdAt: new Date()
    }

    const result = await db.collection("scheduled_notifications").insertOne(scheduledNotification)
    await logAdminAction("admin.notification.scheduled", data.scheduledFor ? new Date(data.scheduledFor).toLocaleString() : undefined)
    return { success: true, id: result.insertedId.toString() }
  } catch (error) {
    console.error("Error scheduling notification:", error)
    return { success: false, message: "Failed to schedule notification" }
  }
}

export async function getScheduledNotifications() {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const scheduled = await db.collection("scheduled_notifications")
      .find({ status: "pending" })
      .sort({ scheduledFor: 1 })
      .toArray()

    return scheduled.map(s => ({
      _id: s._id.toString(),
      templateId: s.templateId,
      targetUsers: s.targetUsers,
      scheduledFor: s.scheduledFor,
      recurring: s.recurring,
      status: s.status,
      createdAt: s.createdAt
    }))
  } catch (error) {
    console.error("Error fetching scheduled notifications:", error)
    return []
  }
}

export async function deleteNotificationTemplate(templateId: string) {
  try {
    await requireSuperAdmin()
    const client = await clientPromise
    const db = client.db("ntdm_animal_hospital")

    const result = await db.collection("notification_templates")
      .deleteOne({ _id: new ObjectId(templateId) })

    if (result.deletedCount > 0) {
      await logAdminAction("admin.notificationTemplate.deleted", templateId)
      return { success: true, message: "Template deleted successfully" }
    }

    return { success: false, message: "Template not found" }
  } catch (error) {
    console.error("Error deleting notification template:", error)
    return { success: false, message: "Failed to delete template" }
  }
}
