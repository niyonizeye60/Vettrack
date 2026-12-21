"use client"

import { useCallback, useEffect, useState } from "react"
import type { SeasonToday } from "@/lib/seasons"

// One request for every banner on the page - the dashboard's greeting and its
// year-in-review card ask at the same time. Kept for a minute across client-side
// navigation, so a switch flipped on the Settings page shows on open tabs soon after;
// a failed request isn't kept, so the next page tries again.
const KEEP_MS = 60_000
let cached: { at: number; request: Promise<SeasonToday | null> } | null = null

// For a minute after a superadmin flips a switch, their browser asks past the CDN's
// shared copy (kept 30 seconds, app/api/system/season/route.ts), so they see the change
// on the next page they open, reloads and new tabs included.
const CHANGED_KEY = "vettrack.seasonChangedAt"
const ASK_FRESH_MS = 60_000

function changedRecently(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(CHANGED_KEY) || 0) < ASK_FRESH_MS
  } catch {
    return false
  }
}

/** Call after changing a seasonal switch: this browser drops its answer and asks afresh. */
export function forgetSeason() {
  cached = null
  try {
    localStorage.setItem(CHANGED_KEY, String(Date.now()))
  } catch {
    // Private mode or full storage: the next page still asks again, through the CDN.
  }
}

function loadSeason(): Promise<SeasonToday | null> {
  if (cached && Date.now() - cached.at < KEEP_MS) return cached.request
  // A query the CDN hasn't seen misses its copy and reaches the server.
  const url = changedRecently() ? `/api/system/season?fresh=${Date.now()}` : "/api/system/season"
  const request = fetch(url)
    .then((res) => (res.ok ? (res.json() as Promise<SeasonToday>) : null))
    .catch(() => null)
  cached = { at: Date.now(), request }
  request.then((value) => {
    if (!value) cached = null
  })
  return request
}

/**
 * Today's season and year-review invitation, or null until known (or if unavailable).
 * Something that stays on screen across pages, like a portal sidebar, passes the
 * pathname as `refreshKey`, so it asks again on each page change (at most once a minute,
 * KEEP_MS). A failed request keeps the answer it had.
 */
export function useSeasonToday(refreshKey?: string | null): SeasonToday | null {
  const [value, setValue] = useState<SeasonToday | null>(null)
  useEffect(() => {
    let alive = true
    loadSeason().then((v) => {
      if (alive && v) setValue(v)
    })
    return () => {
      alive = false
    }
  }, [refreshKey])
  return value
}

/** True while the Christmas greeting is showing (its dates, and switched on). */
export function useChristmas(): boolean {
  return useSeasonToday()?.season?.id === "christmas"
}

const SNOW_KEY = "vettrack.snow"

/**
 * Whether this device wants falling snow: on unless the person stopped it. Starts off
 * until storage is read, so snow doesn't flash for someone who stopped it.
 */
export function useSnowWanted(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false)
  useEffect(() => {
    try {
      setOn(localStorage.getItem(SNOW_KEY) !== "off")
    } catch {
      setOn(true)
    }
  }, [])
  const change = useCallback((value: boolean) => {
    setOn(value)
    try {
      if (value) localStorage.removeItem(SNOW_KEY)
      else localStorage.setItem(SNOW_KEY, "off")
    } catch {
      // Private mode or full storage: for this visit only.
    }
  }, [])
  return [on, change]
}

const HIDDEN_KEY = "vettrack.hiddenSeasonal"

function readHidden(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(HIDDEN_KEY) || "[]")
    return Array.isArray(value) ? value.filter((v) => typeof v === "string") : []
  } catch {
    return []
  }
}

/**
 * Brings back every greeting and card closed on this device. Called when someone signs
 * in (components/auth/login-form.tsx), so each sign-in starts with them showing.
 */
export function forgetClosedSeasonal() {
  try {
    localStorage.removeItem(HIDDEN_KEY)
  } catch {
    // Storage blocked: nothing was kept, so nothing is hidden.
  }
}

/**
 * Whether the person closed the banner with this key, on this device, since the last
 * sign-in here (forgetClosedSeasonal). Keys carry the occurrence (e.g.
 * "christmas:2026-12-18"), so closing Christmas doesn't hide New Year, nor next year's
 * Christmas. Starts hidden until storage is read, so nothing flashes.
 */
export function useDismissed(key: string | null): [boolean, () => void] {
  const [hidden, setHidden] = useState(true)
  useEffect(() => {
    setHidden(key ? readHidden().includes(key) : true)
  }, [key])
  const dismiss = useCallback(() => {
    if (!key) return
    setHidden(true)
    try {
      // The last few only: old occasions don't need remembering.
      localStorage.setItem(HIDDEN_KEY, JSON.stringify([...readHidden().filter((k) => k !== key), key].slice(-12)))
    } catch {
      // Private mode or full storage: hidden for this visit only.
    }
  }, [key])
  return [hidden, dismiss]
}
