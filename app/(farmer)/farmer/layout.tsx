// @ts-ignore
import FarmerSidebar from "./components/farmer-sidebar";
import React from "react";
import FarmerHeader from "./components/farmer-header";
import { getCurrentUser } from "@/lib/auth";
import UserStatusChecker from "./components/user-status-checker";
import { MobileSidebarProvider } from "./components/mobile-sidebar-context";
import OfflineStatus from "@/components/pwa/offline-status";
import { FarmSubscriptionProvider } from "@/components/subscription/farm-subscription-context";
import SubscriptionBanner from "@/components/subscription/subscription-banner";
import { getFarmSubscriptionState, stateView, type SubscriptionStateView } from "@/lib/subscriptions";

/**
 * The farmer's subscription state for the banner and for hiding buttons the server
 * would refuse. Null when switched off or unreadable - the server still enforces the
 * rule either way, so a failed read here only means the farmer isn't warned.
 */
async function readSubscription(): Promise<SubscriptionStateView | null> {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "farmer") return null;
    const state = await getFarmSubscriptionState(user._id);
    return state.status === "off" ? null : stateView(state);
  } catch (error) {
    console.error("Error reading subscription for the farmer layout:", error);
    return null;
  }
}

export default async function FarmerLayout({ children }: { children: React.ReactNode }) {
  const subscription = await readSubscription();
  return (
    <MobileSidebarProvider>
      <FarmSubscriptionProvider value={subscription}>
        <div className="flex h-screen overflow-hidden bg-gray-50 print:h-auto print:overflow-visible print:bg-white">
          <UserStatusChecker />
          <FarmerSidebar />
          <div className="flex-1 flex flex-col min-w-0 print:block">
            <FarmerHeader />
            <OfflineStatus />
            <SubscriptionBanner />
            <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 print:p-0 print:overflow-visible">{children}</main>
          </div>
        </div>
      </FarmSubscriptionProvider>
    </MobileSidebarProvider>
  );
}

export const dynamic = "force-dynamic";

export const metadata = {
  metadataBase: new URL('https://vettrack.rw'),
  // ...other metadata
}
