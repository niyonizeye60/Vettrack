"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { DeveloperCredit } from "@/components/layout/developer-credit";
import {
  Home,
  Stethoscope,
  Calendar,
  CalendarDays,
  Users,
  Activity,
  MessageSquare,
  Bell,
  Menu,
  PawPrint,
  LifeBuoy,
  MapPin,
  Warehouse,
} from "lucide-react";
import { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMobileSidebar } from "./mobile-sidebar-context";
import { useSeasonToday } from "@/components/seasonal/use-season";
import { SeasonCountdown, SidebarLights, SidebarLogoHat } from "@/components/seasonal/sidebar-season";

export default function VetSidebar() {
  const { t } = useLanguage();
  const pathname = usePathname();
  const { mobileOpen, setMobileOpen } = useMobileSidebar();
  const [collapsed, setCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mounted, setMounted] = useState(false);
  // Christmas touches and the Christmas / New Year countdown (lib/seasons.ts).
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

  const navItems = [
    { href: "/veterinary", label: t("vet.dashboard"), icon: <Home className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/veterinary/consultations", label: t("vet.consultations"), icon: <Stethoscope className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/veterinary/appointments", label: t("vet.appointments"), icon: <Calendar className="h-4 w-4 sm:h-5 sm:w-5" /> },
    ...(process.env.NODE_ENV !== "production"
      ? [{ href: "/veterinary/calendar", label: t("vet.calendar"), icon: <CalendarDays className="h-4 w-4 sm:h-5 sm:w-5" /> }]
      : []),
    { href: "/veterinary/patients", label: t("vet.patients"), icon: <Users className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/veterinary/farms", label: t("vet.farms"), icon: <Warehouse className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/veterinary/tracking", label: t("vet.tracking"), icon: <Activity className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/veterinary/epidemics", label: t("vet.epidemics"), icon: <MapPin className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/veterinary/messages", label: t("vet.messages"), icon: <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/veterinary/support", label: t("vet.support"), icon: <LifeBuoy className="h-4 w-4 sm:h-5 sm:w-5" /> },
    { href: "/veterinary/notifications", label: t("vet.notifications"), icon: <Bell className="h-4 w-4 sm:h-5 sm:w-5" /> },
  ];

  const showSidebar = (isMobile && mobileOpen) || !isMobile;

  if (!mounted) return null;

  return (
    <>
      {showSidebar && (
        <div className={`${isMobile ? "fixed inset-0 z-[60]" : "sticky top-0 h-screen z-30"} flex`}>
          {isMobile && (
            <div className="absolute inset-0 bg-black/30" onClick={() => setMobileOpen(false)} />
          )}

          <nav className={`
            ${collapsed ? "w-16" : "w-64"}
            ${isMobile ? "w-64 ml-0" : ""}
            bg-white shadow-lg z-10 transition-all duration-300
            flex flex-col h-full border-r border-gray-200 relative
          `}>
            <div className="relative h-16 px-3 sm:px-4 border-b border-gray-100 flex items-center justify-between gap-2">
              {christmas && <SidebarLights count={collapsed && !isMobile ? 3 : 12} />}
              {(!collapsed || isMobile) && (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="relative flex-shrink-0">
                    <PawPrint className="h-5 w-5 sm:h-6 sm:w-6 text-green-600" />
                    {christmas && <SidebarLogoHat />}
                  </span>
                  <span className="font-bold text-gray-900 text-base sm:text-lg leading-tight tracking-tight min-w-0">
                    {t("vet.portal")}
                  </span>
                </div>
              )}
              {!isMobile && (
                <button
                  onClick={() => setCollapsed((c) => !c)}
                  className="p-1 rounded hover:bg-gray-100 transition-colors flex-shrink-0"
                  aria-label={collapsed ? t("vet.expandSidebar") : t("vet.collapseSidebar")}
                >
                  <Menu className={`h-4 w-4 sm:h-5 sm:w-5 text-gray-500 transform transition-transform duration-300 ${collapsed ? "rotate-180" : ""}`} />
                </button>
              )}
            </div>

            <ul className={`space-y-2 ${christmas ? "pt-5" : "pt-3"} flex-1 overflow-y-auto px-2`}>
              {navItems.map((item) => {
                const isActive =
                  item.href === "/veterinary"
                    ? pathname === "/veterinary"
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
                      <span className="flex-shrink-0">{item.icon}</span>
                      {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="p-3 sm:p-4 border-t border-gray-200 text-xs text-gray-500">
              <SeasonCountdown info={season} compact={collapsed && !isMobile} />
              {(!collapsed || isMobile) && (
                <>
                  <p className="text-center sm:text-left">© {new Date().getFullYear()} {t("vet.portal")}</p>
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
