"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home, Stethoscope, Settings, MessageSquare, Bell, Menu,
  Activity, Trash2, ShieldAlert, ShieldCheck, ShieldPlus, Syringe, Milk, PawPrint, Users, Wallet, Tag, FileBarChart, Baby, LifeBuoy, MapPin, Receipt, Store, CreditCard, Sparkles
} from "lucide-react";
import { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMobileSidebar } from "./mobile-sidebar-context";
import { DeveloperCredit } from "@/components/layout/developer-credit";
import { useFarmSubscription } from "@/components/subscription/farm-subscription-context";
import { useSeasonToday } from "@/components/seasonal/use-season";
import { SeasonCountdown, SidebarLights, SidebarLogoHat } from "@/components/seasonal/sidebar-season";

export default function FarmerSidebar() {
  const { t } = useLanguage();
  const pathname = usePathname();
  // Null while subscriptions are switched off: there is no page to show then.
  const subscription = useFarmSubscription();
  const { mobileOpen, setMobileOpen } = useMobileSidebar();
  const [collapsed, setCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mounted, setMounted] = useState(false);
  // Christmas touches, the New Year countdown and the year-review link (lib/seasons.ts).
  const season = useSeasonToday(pathname);
  const christmas = season?.season?.id === "christmas";

  useEffect(() => {
    setMounted(true);
    const check = () => {
      setIsMobile(window.innerWidth < 768);
      setCollapsed(window.innerWidth < 1024);
    };
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const navItems: { href: string; label: string; icon: React.ReactNode; isNew?: boolean }[] = [
    { href: "/farmer",               label: t("farmer.dashboard"),    icon: <Home         className="h-4 w-4 sm:h-5 sm:w-5" /> },
    // While farmers are invited to look back on their year (15 Dec - 31 Jan, if switched on).
    ...(season?.yearReview
      ? [{ href: "/farmer/year-review", label: t("yearReview.nav"), icon: <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" />, isNew: true }]
      : []),
    { href: "/farmer/animals",       label: t("farmer.animals"),      icon: <Users        className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/calves",        label: t("farmer.calves"),       icon: <Baby         className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/milk",          label: t("farmer.milk"),         icon: <Milk         className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/consultations", label: t("farmer.consultations"),icon: <Stethoscope  className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/veterinarians", label: t("farmer.veterinarians"),icon: <ShieldCheck  className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/tracking",      label: t("farmer.tracking"),     icon: <Activity     className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/waste",         label: t("farmer.waste"),        icon: <Trash2       className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/insemination",  label: t("farmer.insemination"), icon: <Syringe      className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/diseases",      label: t("farmer.diseases"),     icon: <ShieldAlert  className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/epidemics",     label: t("farmer.epidemics"),    icon: <MapPin        className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/vaccination",   label: t("farmer.vaccination"),  icon: <ShieldPlus   className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/animal-sales",  label: t("farmer.animalSales"),  icon: <Tag          className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/listings",      label: t("listing.myListings"),  icon: <Store        className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/employees",     label: t("farmer.employees"),    icon: <Wallet       className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/expenses",      label: t("farmer.expenses"),     icon: <Receipt      className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/reports",       label: t("farmer.generalReport"),icon: <FileBarChart className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/messages",      label: t("farmer.messages"),     icon: <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/farmer/support",       label: t("farmer.support"),      icon: <LifeBuoy      className="h-4 w-4 sm:h-5 sm:w-5" /> },
    ...(subscription
      ? [{ href: "/farmer/subscription", label: t("subscription.title"), icon: <CreditCard className="h-4 w-4 sm:h-5 sm:w-5" /> }]
      : []),
  ];

  const showSidebar = (isMobile && mobileOpen) || !isMobile;

  if (!mounted) return null;

  return (
    <>
      {showSidebar && (
        <div className={`${isMobile ? "fixed inset-0 z-[60]" : "sticky top-0 h-screen z-30"} flex print:hidden`}>
          {isMobile && (
            <div className="absolute inset-0 bg-black/30" onClick={() => setMobileOpen(false)} />
          )}

          <nav className={`
            ${collapsed ? "w-16" : "w-64"}
            ${isMobile ? "w-64 ml-0" : ""}
            bg-white shadow-lg z-10 transition-all duration-300
            flex flex-col h-full border-r border-gray-200 relative
          `}>
            {/* Brand header */}
            <div className="relative h-16 px-3 sm:px-4 border-b border-gray-100 flex items-center justify-between gap-2">
              {christmas && <SidebarLights count={collapsed && !isMobile ? 3 : 12} />}
              {(!collapsed || isMobile) && (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="relative flex-shrink-0">
                    <PawPrint className="h-5 w-5 sm:h-6 sm:w-6 text-green-600" />
                    {christmas && <SidebarLogoHat />}
                  </span>
                  <span className="font-bold text-gray-900 text-base sm:text-lg leading-tight tracking-tight min-w-0">
                    {t("farmer.portal")}
                  </span>
                </div>
              )}
              {!isMobile && (
                <button
                  onClick={() => setCollapsed(c => !c)}
                  className="p-1 rounded hover:bg-gray-100 transition-colors flex-shrink-0"
                  aria-label={t("farmerSidebar.toggleSidebar")}
                >
                  <Menu className={`h-4 w-4 sm:h-5 sm:w-5 text-gray-500 transform transition-transform duration-300 ${collapsed ? "rotate-180" : ""}`} />
                </button>
              )}
            </div>

            {/* Nav items */}
            <ul className={`space-y-2 ${christmas ? "pt-5" : "pt-3"} flex-1 overflow-y-auto px-2`}>
              {navItems.map((item) => {
                const isActive =
                  item.href === "/farmer"
                    ? pathname === "/farmer"
                    : pathname === item.href || pathname?.startsWith(`${item.href}/`);

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => isMobile && setMobileOpen(false)}
                      className={`
                        flex items-center py-2.5 px-3 rounded-lg text-sm font-medium
                        ${collapsed && !isMobile ? "justify-center" : "gap-3"}
                        ${isActive
                          ? "bg-green-600 text-white"
                          : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                        }
                        transition-colors duration-150
                      `}
                    >
                      <span className="relative flex-shrink-0">
                        {item.icon}
                        {item.isNew && collapsed && !isMobile && (
                          <span aria-hidden className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-yellow-400 ring-2 ring-white" />
                        )}
                      </span>
                      {/* Next to the badge, a long label (Kinyarwanda) wraps rather than being cut off. */}
                      {(!collapsed || isMobile) && <span className={item.isNew ? "min-w-0 leading-tight" : "truncate"}>{item.label}</span>}
                      {item.isNew && (!collapsed || isMobile) && (
                        <span className="ml-auto shrink-0 rounded-full bg-yellow-300 px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none tracking-wide text-yellow-900">
                          {t("season.new")}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>

            {/* Footer */}
            <div className="p-3 sm:p-4 border-t border-gray-200 text-xs text-gray-500">
              <SeasonCountdown info={season} compact={collapsed && !isMobile} />
              {(!collapsed || isMobile) && (
                <>
                  <p className="text-center sm:text-left">© {new Date().getFullYear()} {t("farmer.portal")}</p>
                  {/* <DeveloperCredit label="Built by" className="text-center sm:text-left mt-1" /> */}
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
