"use client"

import { createContext, useContext, type ReactNode } from "react"
import type { SubscriptionStateView } from "@/lib/subscription-rules"

/**
 * The signed-in farmer's subscription state, read once by the farmer layout. Null when
 * subscriptions are switched off (or the state couldn't be read), which every reader
 * treats as "nothing to show, nothing locked".
 *
 * Screens use it to hide buttons the server would refuse. The server enforces the rule
 * on its own (lib/subscriptions.ts), so a stale value here can only ever show a button
 * that then gets a clear refusal.
 */
const FarmSubscriptionContext = createContext<SubscriptionStateView | null>(null)

export function FarmSubscriptionProvider({ value, children }: { value: SubscriptionStateView | null; children: ReactNode }) {
  return <FarmSubscriptionContext.Provider value={value}>{children}</FarmSubscriptionContext.Provider>
}

export function useFarmSubscription(): SubscriptionStateView | null {
  return useContext(FarmSubscriptionContext)
}

/** True when the farm's subscription has ended and its records can only be viewed. */
export function useFarmReadOnly(): boolean {
  return useContext(FarmSubscriptionContext)?.readOnly === true
}
