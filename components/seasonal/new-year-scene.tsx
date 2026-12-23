"use client"

import { useId, type CSSProperties } from "react"
import Fireworks, { type FireworksArea } from "./fireworks"
import { useDecorationWanted, useNewYear } from "./use-season"

// The site's own colours (app/globals.css), as in christmas-scene.tsx: primary green,
// secondary blue, and the yellow of the home page's rating stars.
const GREEN = "#16a34a"
const GREEN_DEEP = "#166534"
const BLUE = "#0080ff"
const BLUE_DARK = "#0062c4"
const GOLD = "#facc15"
const GOLD_DARK = "#ca8a04"

/** A party hat in green and blue stripes with a gold pompom. */
export function PartyHat({ className = "" }: { className?: string }) {
  const clip = `party-hat-${useId().replace(/[^a-zA-Z0-9]/g, "")}`
  const cone = "M16 5 L28 35 Q16 39.5 4 35 Z"
  return (
    <svg viewBox="0 0 32 42" className={className} aria-hidden>
      <defs>
        <clipPath id={clip}>
          <path d={cone} />
        </clipPath>
      </defs>
      <path d={cone} fill={GREEN} />
      <g clipPath={`url(#${clip})`}>
        <path d="M0 17 L32 7 L32 12 L0 22 Z M0 29 L32 19 L32 24 L0 34 Z" fill={BLUE} />
        <circle cx="16.5" cy="13" r="1" fill={GOLD} />
        <circle cx="12.5" cy="25" r="1.2" fill={GOLD} />
        <circle cx="20" cy="27.5" r="1.2" fill={GOLD} />
        <circle cx="17" cy="20" r="1.1" fill="#fff" />
        <path d="M16 5 L28 35 Q22 37.6 16 38 Z" fill="#000" opacity="0.14" />
      </g>
      <path d="M3 34 Q16 39 29 34 L29.6 37.2 Q16 42.6 2.4 37.2 Z" fill={GOLD} />
      <circle cx="16" cy="4.5" r="3.8" fill={GOLD} />
      <circle cx="14.7" cy="3.2" r="1.2" fill="#fff" opacity="0.7" />
    </svg>
  )
}

/** A party hat while the New Year greeting is on, e.g. on the corner of a card. */
export function NewYearHat({ className }: { className: string }) {
  const year = useNewYear()
  if (!year) return null
  return <PartyHat className={`pointer-events-none print:hidden ${className}`} />
}

/**
 * A party hat on the cow in the site header's logo, while the New Year greeting is on.
 * Place it inside the logo link, made `relative`; it's sized for the 130 px logo.
 */
export function LogoPartyHat() {
  const year = useNewYear()
  if (!year) return null
  return <PartyHat className="pointer-events-none absolute left-[4px] top-[1px] !ml-0 w-[17px] -rotate-[14deg] print:hidden" />
}

// Four balloons, one digit each, tied together at TIE. Gold takes dark green writing:
// white on yellow can't be read.
const TIE = { x: 103, y: 160 }
const BALLOONS = [
  { cx: 32, cy: 64, fill: GREEN, knot: GREEN_DEEP, ink: "#fff", delay: "0s", time: "3.4s" },
  { cx: 79, cy: 38, fill: BLUE, knot: BLUE_DARK, ink: "#fff", delay: "-1.2s", time: "3.9s" },
  { cx: 127, cy: 56, fill: GOLD, knot: GOLD_DARK, ink: GREEN_DEEP, delay: "-2.1s", time: "3.6s" },
  { cx: 174, cy: 32, fill: GREEN, knot: GREEN_DEEP, ink: "#fff", delay: "-0.7s", time: "4.2s" },
]

function balloonPath(cx: number, cy: number) {
  return `M${cx} ${cy - 27} C${cx + 15} ${cy - 27} ${cx + 22} ${cy - 14} ${cx + 22} ${cy - 2} C${cx + 22} ${cy + 14} ${cx + 10} ${cy + 25} ${cx} ${cy + 27} C${cx - 10} ${cy + 25} ${cx - 22} ${cy + 14} ${cx - 22} ${cy - 2} C${cx - 22} ${cy - 14} ${cx - 15} ${cy - 27} ${cx} ${cy - 27} Z`
}

/** A bunch of balloons spelling out the new year, swaying on their strings. */
function YearBalloons({ year, className = "" }: { year: number; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  const digits = String(year).slice(-4).split("")
  return (
    <svg viewBox="0 0 206 168" className={className} aria-hidden>
      <defs>
        <radialGradient id={`${id}-shine`} cx="0.36" cy="0.3" r="0.7">
          <stop offset="0" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.85" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </radialGradient>
      </defs>
      {BALLOONS.map((b, i) => (
        <g
          key={i}
          className="balloon-sway"
          style={{ animationDelay: b.delay, animationDuration: b.time, transformOrigin: `${TIE.x}px ${TIE.y}px` } as CSSProperties}
        >
          <path
            d={`M${b.cx} ${b.cy + 31} C${b.cx + 6} ${b.cy + 31 + (TIE.y - b.cy - 31) * 0.45} ${TIE.x + (b.cx - TIE.x) * 0.35} ${TIE.y - (TIE.y - b.cy - 31) * 0.3} ${TIE.x} ${TIE.y}`}
            stroke="#9ca3af"
            strokeWidth="1.2"
            fill="none"
          />
          <path d={`M${b.cx - 3.5} ${b.cy + 31} L${b.cx + 3.5} ${b.cy + 31} L${b.cx} ${b.cy + 26} Z`} fill={b.knot} />
          <path d={balloonPath(b.cx, b.cy)} fill={b.fill} />
          <path d={balloonPath(b.cx, b.cy)} fill={`url(#${id}-shine)`} />
          <ellipse cx={b.cx - 9} cy={b.cy - 13} rx="4" ry="7" transform={`rotate(28 ${b.cx - 9} ${b.cy - 13})`} fill="#fff" opacity="0.4" />
          <text x={b.cx} y={b.cy + 9} textAnchor="middle" fontSize="27" fontWeight="800" fill={b.ink}>
            {digits[i] ?? ""}
          </text>
        </g>
      ))}
      <path d={`M${TIE.x} ${TIE.y - 2} L${TIE.x - 9} ${TIE.y - 7} L${TIE.x - 9} ${TIE.y + 4} Z M${TIE.x} ${TIE.y - 2} L${TIE.x + 9} ${TIE.y - 7} L${TIE.x + 9} ${TIE.y + 4} Z`} fill={GOLD} />
      <circle cx={TIE.x} cy={TIE.y - 1.5} r="2.6" fill={GOLD_DARK} />
    </svg>
  )
}

/**
 * Fireworks over a photo header while the New Year greeting is on, with the sky
 * darkened towards the top so they show. Place it inside the photo's box, after the
 * photo and its shading and before the words, so it sits between the two. The button
 * that stops the page's confetti (public-snow.tsx) stops these too. Nothing for anyone
 * whose device asks for less motion.
 */
export function NewYearSky({ area }: { area: FireworksArea }) {
  const year = useNewYear()
  const [moving] = useDecorationWanted("newYear")
  if (!year || !moving) return null
  return (
    <>
      {/* The other pages' headers are dark enough already. */}
      {area !== "banner" && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-3/5 bg-gradient-to-b from-slate-950/80 via-slate-950/40 to-transparent motion-reduce:hidden print:hidden"
        />
      )}
      <Fireworks area={area} />
    </>
  )
}

/**
 * New Year on a page's photo header: balloons spelling out the new year, tied at the
 * bottom edge. Sizes as for ChristmasScenery: "hero" for the home page, "banner" for
 * the other pages, "panel" for the sign-in photo and "form" for under those forms on
 * phones, where the photo is hidden. Shows only while the New Year greeting is switched
 * on (lib/seasons.ts). Place it inside the photo's `relative` box, after the words: it
 * sits above the photo. The fireworks are NewYearSky.
 */
export default function NewYearScenery({ size }: { size: "hero" | "banner" | "panel" | "form" }) {
  const year = useNewYear()
  if (!year) return null

  if (size === "form") {
    return (
      // Centred: clear of the confetti button (left) and the WhatsApp button (right).
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] flex justify-center lg:hidden print:hidden">
        <YearBalloons year={year} className="block h-28" />
      </div>
    )
  }

  const [place, height] = {
    // Clear of the confetti button in the bottom-left corner.
    panel: ["right-[8%]", "h-40"],
    banner: ["right-[5%] hidden sm:block", "h-28"],
    hero: ["right-[12%] sm:right-[10%]", "h-32 sm:h-56"],
  }[size]
  return (
    <div aria-hidden className={`pointer-events-none absolute bottom-0 z-[5] print:hidden ${place}`}>
      <YearBalloons year={year} className={`block ${height}`} />
    </div>
  )
}
