"use client"

import { useCallback, useEffect, useState } from "react"
import type { SeasonToday } from "@/lib/seasons"

// One request per half hour for every banner on the page - the dashboard's greeting and
// its year-in-review card ask at the same time. Kept across client-side navigation; a
// failed request isn't kept, so the next page tries again.
const KEEP_MS = 30 * 60_000
let cached: { at: number; request: Promise<SeasonToday | null> } | null = null

function loadSeason(): Promise<SeasonToday | null> {
  if (cached && Date.now() - cached.at < KEEP_MS) return cached.request
  const request = fetch("/api/system/season")
    .then((res) => (res.ok ? (res.json() as Promise<SeasonToday>) : null))
    .catch(() => null)
  cached = { at: Date.now(), request }
  request.then((value) => {
    if (!value) cached = null
  })
  return request
}

/** Today's season and year-review invitation, or null until known (or if unavailable). */
export function useSeasonToday(): SeasonToday | null {
  const [value, setValue] = useState<SeasonToday | null>(null)
  useEffect(() => {
    let alive = true
    loadSeason().then((v) => {
      if (alive) setValue(v)
    })
    return () => {
      alive = false
    }
  }, [])
  return value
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
 * Whether the person closed the banner with this key, on this device. Keys carry the
 * occurrence (e.g. "christmas:2026-12-18"), so closing Christmas doesn't hide New Year,
 * nor next year's Christmas. Starts hidden until storage is read, so nothing flashes.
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
