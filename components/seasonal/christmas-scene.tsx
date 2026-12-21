"use client"

import { useId, type CSSProperties } from "react"
import { useChristmas } from "./use-season"

// The site's own colours (app/globals.css): primary green, secondary blue, and the
// yellow of the home page's rating stars. Santa's red is the one colour added.
const GREEN = "#16a34a"
const GREEN_DARK = "#15803d"
const GREEN_DEEP = "#166534"
const BLUE = "#0080ff"
const GOLD = "#facc15"
const RED = "#dc2626"
const RED_DARK = "#b91c1c"
const DEER = "#8b5a2b"
const DEER_DARK = "#5e3b1c"
const DEER_LIGHT = "#ecdcc2"
const ANTLER = "#d9bd8f"
const SKIN = "#f3c9a4"

function starPoints(cx: number, cy: number, outer: number, inner: number) {
  const points: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    points.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`)
  }
  return points.join(" ")
}

const TREE_STAR = starPoints(30, 7, 6.5, 2.8)

/** A snowy fir with baubles in the site's colours and a few twinkling lights. */
function ChristmasTree({ className = "", delay = 0 }: { className?: string; delay?: number }) {
  const lights: [number, number][] = [
    [26, 27],
    [35, 36],
    [21, 50],
    [40, 59],
    [27, 66],
    [14, 79],
    [46, 82],
  ]
  return (
    <svg viewBox="0 0 60 100" className={className} aria-hidden>
      <rect x="26" y="84" width="8" height="14" rx="1.5" fill="#7c4a2d" />
      <path d="M30 38 L57 85 Q30 93 3 85 Z" fill={GREEN_DEEP} />
      <path d="M30 38 L57 85 Q44 89 30 90 Z" fill="#052e16" opacity="0.25" />
      <path d="M3 85 Q9 80 15 85 Q22 80 30 86 Q38 80 45 85 Q51 80 57 85 Q30 93 3 85 Z" fill="#fff" />
      <path d="M30 20 L51 64 Q30 71 9 64 Z" fill={GREEN_DARK} />
      <path d="M30 20 L51 64 Q41 68 30 69 Z" fill="#052e16" opacity="0.2" />
      <path d="M9 64 Q15 59 21 64 Q26 59 30 64.5 Q35 59 40 64 Q46 59 51 64 Q30 71 9 64 Z" fill="#fff" />
      <path d="M30 5 L45 42 Q30 48 15 42 Z" fill={GREEN} />
      <path d="M30 5 L45 42 Q38 45 30 46 Z" fill="#052e16" opacity="0.15" />
      <path d="M15 42 Q20 38 25 42 Q30 38 35 42 Q40 38 45 42 Q30 48 15 42 Z" fill="#fff" />
      <circle cx="31" cy="31" r="2.3" fill={BLUE} />
      <circle cx="19" cy="56" r="2.6" fill={GOLD} />
      <circle cx="34" cy="53" r="2.6" fill={BLUE} />
      <circle cx="44" cy="58" r="2.2" fill="#fff" />
      <circle cx="22" cy="74" r="2.8" fill={BLUE} />
      <circle cx="37" cy="77" r="2.8" fill={GOLD} />
      {lights.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r="1.3"
          fill={i % 2 ? "#fef9c3" : "#fff"}
          className="season-blink"
          style={{ animationDelay: `${-((i * 0.37 + delay) % 1.8)}s` }}
        />
      ))}
      <polygon points={TREE_STAR} fill={GOLD} stroke="#fde68a" strokeWidth="0.6" strokeLinejoin="round" />
    </svg>
  )
}

/** A wrapped present to sit under the trees. */
function Gift({ box, ribbon, className = "" }: { box: string; ribbon: string; className?: string }) {
  return (
    <svg viewBox="0 0 28 26" className={className} aria-hidden>
      <rect x="2" y="9" width="24" height="16" rx="2" fill={box} />
      <rect x="1" y="6" width="26" height="5" rx="1.5" fill={box} />
      <rect x="1" y="9" width="26" height="2" fill="#000" opacity="0.12" />
      <rect x="12" y="6" width="4" height="19" fill={ribbon} />
      <path d="M14 6 C8 -1 3 4 9 6 Z M14 6 C20 -1 25 4 19 6 Z" fill={ribbon} />
    </svg>
  )
}

/**
 * Drifts of snow along the bottom edge, merging into the page below. The far drift goes
 * behind the trees and the near one in front, so only their trunks are buried.
 */
function SnowGround({ layer, className = "" }: { layer: "far" | "near"; className?: string }) {
  return (
    <svg viewBox="0 0 1200 80" preserveAspectRatio="none" className={className} aria-hidden>
      {layer === "far" ? (
        <path
          d="M0 44 C100 20 190 38 290 30 S470 10 580 28 S760 42 870 24 S1060 12 1200 32 L1200 80 L0 80 Z"
          fill="#e8f1fa"
        />
      ) : (
        <path
          d="M0 54 C120 42 220 56 340 50 S560 40 680 50 S900 58 1010 48 S1140 44 1200 52 L1200 80 L0 80 Z"
          fill="hsl(var(--background))"
        />
      )}
    </svg>
  )
}

/** A Santa hat, for the corner of the greeting and the logo. */
export function SantaHat({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 44 36" className={className} aria-hidden>
      <path d="M6 27 C7 15 14 6 25 5 C33 4.5 38 9 40 16 C36 13 31 12.5 28 14 C31 18 32 23 32 27 Z" fill={RED} />
      <path d="M28 14 C31 18 32 23 32 27 L25 27 C26 21 26 17 28 14 Z" fill={RED_DARK} />
      <circle cx="40" cy="17" r="4.2" fill="#fff" />
      <rect x="3" y="24" width="32" height="9" rx="4.5" fill="#fff" />
      <rect x="5" y="29.5" width="28" height="3" rx="1.5" fill="#e5e7eb" />
    </svg>
  )
}

/** A Santa hat while the Christmas greeting is on, e.g. on the corner of a card. */
export function ChristmasHat({ className }: { className: string }) {
  const christmas = useChristmas()
  if (!christmas) return null
  return <SantaHat className={`pointer-events-none print:hidden ${className}`} />
}

/**
 * A Santa hat on the cow in the site header's logo, while the Christmas greeting is on.
 * Place it inside the logo link, made `relative`; it's sized for the 130 px logo.
 */
export function LogoSantaHat() {
  const christmas = useChristmas()
  if (!christmas) return null
  return <SantaHat className="pointer-events-none absolute left-[2px] top-[-1px] !ml-0 w-[26px] -rotate-[16deg] print:hidden" />
}

function Reindeer({ x, y, delay }: { x: number; y: number; delay: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="santa-bob" style={{ animationDelay: delay }}>
        <g className="santa-leg-back" stroke={DEER_DARK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M14 31 L6 39 L1 41" />
          <path d="M18 32 L11 42 L6 45" />
        </g>
        <g className="santa-leg-front" stroke={DEER_DARK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M35 31 L44 37 L50 35" />
          <path d="M38 32 L45 41 L51 41" />
        </g>
        <path d="M8 25 Q2 21 4 17 Q8 20 10 24 Z" fill={DEER_LIGHT} />
        <ellipse cx="24" cy="26" rx="17" ry="8.5" fill={DEER} />
        <path d="M12 29 Q24 36 37 29 Q24 33 12 29 Z" fill={DEER_LIGHT} />
        <path d="M33 22 Q38 14 43 11 L49 14 Q44 21 40 29 Z" fill={DEER} />
        <path d="M41 9 Q45 5 50 7 L57 11 Q59 14 55 15.5 L47 16 Q41 15 41 9 Z" fill={DEER} />
        <circle cx="57" cy="12.5" r="1.8" fill="#3b2416" />
        <path d="M43 8 L38 5.5 L44 6 Z" fill={DEER_DARK} />
        <circle cx="48.5" cy="10" r="1" fill="#1f2937" />
        <path
          d="M45 7 L42 0 M43 2.5 L39 0.5 M42 0 L41.5 -4 M47.5 6.5 L50 -1 M49 2.5 L53 0.5 M50 -1 L49.5 -5"
          stroke={ANTLER}
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
        <path d="M35 19 Q40 26 39 33" stroke={GOLD} strokeWidth="2" fill="none" />
        <circle cx="39" cy="33" r="1.9" fill={GOLD} />
      </g>
    </g>
  )
}

function Sparkle({ x, y, size = 1, delay }: { x: number; y: number; size?: number; delay: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path
        d="M0 -4 L1 -1 L4 0 L1 1 L0 4 L-1 1 L-4 0 L-1 -1 Z"
        fill="#fef9c3"
        className="season-blink"
        style={{ animationDelay: delay }}
      />
    </g>
  )
}

/**
 * Santa's sleigh and three reindeer crossing the sky every half minute, trailing
 * sparkles in the green-to-blue of the home page's headline.
 */
function SantaFlight() {
  const trail = `santa-trail-${useId().replace(/[^a-zA-Z0-9]/g, "")}`
  return (
    <div
      aria-hidden
      className="santa-flight pointer-events-none absolute inset-x-0 top-[12%] z-[5] print:hidden"
      style={{ "--santa-w": "380px" } as CSSProperties}
    >
      <svg viewBox="0 20 440 100" className="w-[230px] -rotate-6 sm:w-[300px] lg:w-[360px]">
        <defs>
          <linearGradient id={trail} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={GREEN} stopOpacity="0" />
            <stop offset="0.55" stopColor={GREEN} stopOpacity="0.6" />
            <stop offset="1" stopColor={BLUE} stopOpacity="0.9" />
          </linearGradient>
        </defs>
        <path d="M0 116 Q75 112 146 102" stroke={`url(#${trail})`} strokeWidth="8" strokeLinecap="round" fill="none" opacity="0.3" />
        <path d="M0 116 Q75 112 146 102" stroke={`url(#${trail})`} strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <Sparkle x={34} y={113} size={0.7} delay="-0.2s" />
        <Sparkle x={58} y={104} size={0.9} delay="-0.9s" />
        <Sparkle x={80} y={113} size={0.8} delay="-1.4s" />
        <Sparkle x={104} y={101} size={1.1} delay="-0.5s" />
        <Sparkle x={128} y={108} size={0.9} delay="-1.1s" />

        <path d="M240 76 L297 79 L357 71 L417 63" stroke={GOLD} strokeWidth="1.4" fill="none" />
        <path d="M211 74 Q255 66 300 60" stroke="#a16207" strokeWidth="1.1" fill="none" />

        <g transform="translate(140 30)">
          <g className="santa-bob" style={{ animationDelay: "-0.9s" }}>
            <rect x="13" y="36" width="15" height="16" rx="1.5" fill={BLUE} />
            <rect x="19" y="36" width="3" height="16" fill={GOLD} />
            <rect x="13" y="42" width="15" height="3" fill={GOLD} />
            <rect x="24" y="31" width="12" height="13" rx="1.5" fill={GREEN} />
            <rect x="29" y="31" width="2.5" height="13" fill="#fff" />
            <path d="M30.2 31 C26 26 23 29.5 27 31 Z M30.2 31 C34.5 26 37.5 29.5 33.5 31 Z" fill="#fff" />

            <path d="M33 54 Q31 38 44 34 Q57 34 60 46 L61 54 Z" fill={RED} />
            <path d="M53 42 Q62 44 68 44" stroke={RED} strokeWidth="6" strokeLinecap="round" fill="none" />
            <rect x="64" y="40.5" width="3.5" height="7" rx="1.5" fill="#fff" />
            <circle cx="71" cy="44" r="3" fill={GREEN_DARK} />
            <circle cx="48" cy="25" r="6.5" fill={SKIN} />
            <path d="M41.5 25.5 Q40.5 37 48.5 39.5 Q56.5 37.5 55.5 26.5 Q52.5 30.5 48.5 30 Q44.5 30 41.5 25.5 Z" fill="#fff" />
            <ellipse cx="51.5" cy="28.6" rx="3.4" ry="1.6" fill="#f3f4f6" />
            <circle cx="54" cy="26.5" r="1.6" fill="#e59a78" />
            <circle cx="51" cy="23.5" r="0.9" fill="#1f2937" />
            <path d="M41 21 Q42 11 50 11 Q56 11.5 57 20 Z" fill={RED} />
            <path d="M44 14 Q36 9 31 17 L34.5 18.5 Q38 14 45 17.5 Z" fill={RED} />
            <circle cx="31.5" cy="18.5" r="3" fill="#fff" />
            <rect x="40" y="18.5" width="18" height="4.5" rx="2.25" fill="#fff" />

            <path
              d="M3 50 Q1 36 8 33 Q15 32 15 41 L16 52 L80 52 Q87 52 91 46 Q95 40 100 41 Q105 43 102 51 Q97 65 80 68 L19 68 Q5 66 3 50 Z"
              fill={GREEN_DARK}
            />
            <path d="M15 52 L80 52 Q87 52 91 46 Q95 40 100 41" stroke={GOLD} strokeWidth="1.6" fill="none" strokeLinecap="round" />
            <path d="M26 60 Q36 66 46 60 T66 60" stroke={GOLD} strokeWidth="1.4" fill="none" strokeLinecap="round" />
            <path d="M24 68 L24 77 M72 68 L72 77" stroke={GOLD} strokeWidth="2" />
            <path d="M8 77 L84 77 Q100 77 104 67 Q106 61 101 61" stroke={GOLD} strokeWidth="2.6" fill="none" strokeLinecap="round" />
          </g>
        </g>

        <Reindeer x={258} y={46} delay="-0.6s" />
        <Reindeer x={318} y={38} delay="-0.3s" />
        <Reindeer x={378} y={30} delay="0s" />
      </svg>
    </div>
  )
}

/**
 * Christmas on a page's photo header: snowy ground with trees and presents along the
 * bottom edge, and Santa flying over on the home page ("hero") and the sign-in and
 * registration photo ("panel"). "form" is for under those forms on phones, where the
 * photo is hidden. Shows only while the Christmas greeting is switched on
 * (lib/seasons.ts). Place it inside the photo's `relative` box, which must hide overflow
 * when Santa flies; it sits above the photo and below the words.
 */
export default function ChristmasScenery({ size }: { size: "hero" | "banner" | "panel" | "form" }) {
  const christmas = useChristmas()
  if (!christmas) return null

  if (size === "form") {
    return (
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-36 lg:hidden print:hidden">
        <SnowGround layer="far" className="absolute inset-x-0 bottom-0 h-10 w-full" />
        {/* Centred: clear of the stop-snow button (left) and the WhatsApp button (right). */}
        <div className="absolute bottom-1 left-1/2 flex -translate-x-1/2 items-end">
          <ChristmasTree className="h-16" delay={0.4} />
          <Gift box={BLUE} ribbon={GOLD} className="-ml-1 mb-1 w-6" />
          <ChristmasTree className="-ml-1 h-24" />
          <Gift box={GREEN} ribbon="#fff" className="-ml-1 mb-1 w-5" />
        </div>
        <SnowGround layer="near" className="absolute inset-x-0 bottom-0 h-10 w-full" />
      </div>
    )
  }

  if (size === "panel") {
    return (
      <>
        <SantaFlight />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-48 print:hidden">
          <SnowGround layer="far" className="absolute inset-x-0 bottom-0 h-12 w-full" />
          {/* Clear of the stop-snow button in the bottom-left corner. */}
          <div className="absolute bottom-2 left-[16%] flex items-end">
            <ChristmasTree className="h-24" delay={0.8} />
            <Gift box={GOLD} ribbon={GREEN_DARK} className="-ml-1 mb-1 w-7" />
          </div>
          <div className="absolute bottom-2 right-[7%] flex items-end">
            <ChristmasTree className="h-24" delay={0.4} />
            <Gift box={BLUE} ribbon={GOLD} className="-ml-1 mb-1 w-7" />
            <ChristmasTree className="-ml-1 h-36" />
            <Gift box={GREEN} ribbon="#fff" className="-ml-1 mb-2 w-6" />
          </div>
          <SnowGround layer="near" className="absolute inset-x-0 bottom-0 h-12 w-full" />
        </div>
      </>
    )
  }

  if (size === "banner") {
    return (
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-32 print:hidden">
        <SnowGround layer="far" className="absolute inset-x-0 bottom-0 h-8 w-full sm:h-10" />
        <div className="absolute bottom-1 right-[5%] hidden items-end sm:flex">
          <ChristmasTree className="h-20" delay={0.4} />
          <Gift box={BLUE} ribbon={GOLD} className="-ml-1 mb-1 w-6" />
          <ChristmasTree className="-ml-1 h-28" />
        </div>
        <SnowGround layer="near" className="absolute inset-x-0 bottom-0 h-8 w-full sm:h-10" />
      </div>
    )
  }

  return (
    <>
      <SantaFlight />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-60 print:hidden">
        <SnowGround layer="far" className="absolute inset-x-0 bottom-0 h-12 w-full sm:h-16" />
        <div className="absolute bottom-2 left-[38%] hidden items-end lg:flex">
          <ChristmasTree className="h-24" delay={0.8} />
          <Gift box={GOLD} ribbon={GREEN_DARK} className="-ml-1 mb-1 w-7" />
        </div>
        <div className="absolute bottom-2 right-[16%] flex items-end sm:right-[10%]">
          <ChristmasTree className="h-20 sm:h-32" delay={0.4} />
          <Gift box={BLUE} ribbon={GOLD} className="-ml-1 mb-1 w-6 sm:w-8" />
          <ChristmasTree className="-ml-1 h-28 sm:h-48" />
          <Gift box={GREEN} ribbon="#fff" className="-ml-1 mb-2 w-5 sm:mb-3 sm:w-7" />
          <ChristmasTree className="-ml-1 hidden h-24 sm:block" delay={1.1} />
        </div>
        <SnowGround layer="near" className="absolute inset-x-0 bottom-0 h-12 w-full sm:h-16" />
      </div>
    </>
  )
}
