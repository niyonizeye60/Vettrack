"use client"

import { useEffect, useRef } from "react"

/** Where the fireworks go: the home page's header, another page's header, or the sign-in photo. */
export type FireworksArea = "hero" | "banner" | "panel"

// The site's green, blue and yellow, a shade lighter so they glow against the night
// sky, and white. Willows trail the pale gold of the home page's rating stars.
const COLOURS = ["#4ade80", "#22c55e", "#3d9eff", "#0080ff", "#facc15", "#ffffff"]
const WILLOW = "#fde68a"
const ROCKET = "#fef3c7"
const SPRITE = 32
// How fast a rocket slows as it climbs, in pixels per frame per frame.
const ROCKET_DRAG = 0.09
const MAX_SPARKS = 1200

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
  drag: number
  gravity: number
  sprite: HTMLCanvasElement
  /** Gold willows crackle: they skip frames at random. */
  flicker: boolean
}

interface Rocket {
  x: number
  y: number
  vx: number
  vy: number
}

interface Sky {
  /** Where shells may burst. */
  x0: number
  x1: number
  y0: number
  y1: number
  /** How big a burst is. */
  scale: number
  sparks: number
  /** Milliseconds between launches. */
  gap: [number, number]
}

/**
 * Where the shells burst. Always under the site header. On wide screens they keep to the
 * photo's open side, away from the words; on phones they go above the words.
 */
function skyFor(area: FireworksArea, w: number, h: number): Sky {
  if (area === "hero") {
    if (w >= 1024) {
      const y0 = Math.max(170, h * 0.2)
      return { x0: w * 0.56, x1: w * 0.92, y0, y1: Math.max(y0 + 40, h * 0.4), scale: 1.45, sparks: 84, gap: [420, 950] }
    }
    return { x0: w * 0.2, x1: w * 0.8, y0: 160, y1: 210, scale: 0.8, sparks: 56, gap: [800, 1600] }
  }
  if (area === "banner") {
    if (w >= 768) return { x0: w * 0.6, x1: w * 0.92, y0: 120, y1: Math.max(130, h - 130), scale: 0.95, sparks: 64, gap: [650, 1400] }
    return { x0: w * 0.2, x1: w * 0.8, y0: 130, y1: Math.max(140, h * 0.45), scale: 0.7, sparks: 48, gap: [1000, 2000] }
  }
  return { x0: w * 0.15, x1: w * 0.85, y0: h * 0.1, y1: h * 0.26, scale: 1.15, sparks: 72, gap: [600, 1300] }
}

/** A glowing dot: white in the middle, the colour around it, fading out. */
function makeSprite(colour: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = SPRITE
  const ctx = canvas.getContext("2d")!
  const c = SPRITE / 2
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c)
  glow.addColorStop(0, "#ffffff")
  glow.addColorStop(0.2, colour)
  glow.addColorStop(0.5, `${colour}66`)
  glow.addColorStop(1, `${colour}00`)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, SPRITE, SPRITE)
  return canvas
}

const between = (a: number, b: number) => a + Math.random() * (b - a)

/**
 * Fireworks over a photo header for New Year: rockets climbing and bursting into the
 * site's colours, a few at a time. Fills the nearest positioned box, so place it inside
 * the photo's box, between the photo and the words. Draws nothing for anyone whose device
 * asks for less motion, and stops while it is scrolled out of sight or the tab is hidden.
 */
export default function Fireworks({ area }: { area: FireworksArea }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const sprites = COLOURS.map(makeSprite)
    const willow = makeSprite(WILLOW)
    const white = sprites[sprites.length - 1]
    const rocketSprite = makeSprite(ROCKET)
    let width = 0
    let height = 0
    let sky = skyFor(area, 0, 0)
    let sparks: Spark[] = []
    let rockets: Rocket[] = []
    let frame = 0
    let last = 0
    let nextLaunch = 0
    let inView = false

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      sky = skyFor(area, width, height)
    }

    // From part-way down, so the trails don't cross the words, up to where it bursts.
    const launch = () => {
      if (sparks.length > MAX_SPARKS || width < 100) return
      const x = between(sky.x0, sky.x1)
      const top = between(sky.y0, sky.y1)
      const startY = Math.min(height, top + height * between(0.3, 0.45))
      const vy = -Math.sqrt(2 * ROCKET_DRAG * (startY - top))
      const startX = x + between(-30, 30)
      rockets.push({ x: startX, y: startY, vx: (x - startX) / (-vy / ROCKET_DRAG), vy })
    }

    const spark = (x: number, y: number, angle: number, speed: number, life: number, rest: Partial<Spark> & { sprite: HTMLCanvasElement }) => {
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        max: life,
        size: 12 * sky.scale,
        drag: 0.96,
        gravity: 0.045,
        flicker: false,
        ...rest,
      })
    }

    const burst = (x: number, y: number) => {
      const { scale, sparks: n } = sky
      const roll = Math.random()
      if (roll < 0.22) {
        // A willow: gold strands that hang, drift down and crackle.
        for (let i = 0; i < n; i++) {
          spark(x, y, Math.random() * Math.PI * 2, scale * between(0.8, 2.6), between(90, 125), {
            sprite: willow,
            size: 8 * scale,
            drag: 0.97,
            gravity: 0.028,
            flicker: true,
          })
        }
        return
      }
      const ring = roll < 0.42
      // White only as a second colour and in a ring's centre: alone it looks washed out.
      const main = sprites[Math.floor(Math.random() * (sprites.length - 1))]
      // Some bursts mix in a second colour.
      const other = roll > 0.7 ? sprites[Math.floor(Math.random() * sprites.length)] : main
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * Math.PI * 2 + between(-0.06, 0.06)
        // A ring keeps one speed; a round burst fills in, thickest at its edge.
        const speed = scale * (ring ? between(3.1, 3.3) : 3.3 * Math.sqrt(between(0.15, 1)))
        spark(x, y, angle, speed, between(60, 90), { sprite: i % 2 ? other : main })
      }
      if (ring) {
        for (let i = 0; i < n / 3; i++) {
          spark(x, y, Math.random() * Math.PI * 2, scale * between(0.4, 1.1), between(30, 45), { sprite: white, size: 8 * scale })
        }
      }
    }

    const dot = (sprite: HTMLCanvasElement, x: number, y: number, size: number, alpha: number) => {
      ctx.globalAlpha = alpha
      ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size)
    }

    const draw = (now: number) => {
      const step = last ? Math.min(now - last, 50) / 16.7 : 1
      last = now
      if (now >= nextLaunch) {
        launch()
        if (Math.random() < 0.35) launch()
        nextLaunch = now + between(sky.gap[0], sky.gap[1])
      }
      ctx.clearRect(0, 0, width, height)
      // Overlapping sparks add up to a brighter glow.
      ctx.globalCompositeOperation = "lighter"

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i]
        r.x += r.vx * step
        r.y += r.vy * step
        r.vy += ROCKET_DRAG * step
        if (r.vy >= -0.5) {
          rockets.splice(i, 1)
          burst(r.x, r.y)
          continue
        }
        for (let k = 4; k >= 0; k--) dot(rocketSprite, r.x - r.vx * k * 1.6, r.y - r.vy * k * 1.6, 8 - k, 1 - k * 0.2)
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]
        const drag = Math.pow(s.drag, step)
        s.vx *= drag
        s.vy = s.vy * drag + s.gravity * step
        s.x += s.vx * step
        s.y += s.vy * step
        s.life -= step
        if (s.life <= 0) {
          sparks[i] = sparks[sparks.length - 1]
          sparks.pop()
          continue
        }
        if (s.flicker && Math.random() < 0.3) continue
        const fade = s.life / s.max
        const size = s.size * (0.5 + 0.5 * fade)
        // A short streak behind each spark, longer while it's fast.
        dot(s.sprite, s.x - s.vx * 3, s.y - s.vy * 3, size * 0.6, fade * 0.35)
        dot(s.sprite, s.x - s.vx * 1.5, s.y - s.vy * 1.5, size * 0.8, fade * 0.6)
        dot(s.sprite, s.x, s.y, size, fade)
      }

      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = "source-over"
      frame = requestAnimationFrame(draw)
    }

    const start = () => {
      if (frame || motion.matches || document.hidden || !inView) return
      last = 0
      frame = requestAnimationFrame(draw)
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
    }
    const clear = () => {
      stop()
      sparks = []
      rockets = []
      ctx.clearRect(0, 0, width, height)
    }
    const onVisibility = () => (document.hidden ? stop() : start())
    const onMotion = () => (motion.matches ? clear() : start())

    const sizeWatch = new ResizeObserver(resize)
    const viewWatch = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      if (inView) start()
      else stop()
    })
    resize()
    sizeWatch.observe(canvas)
    viewWatch.observe(canvas)
    document.addEventListener("visibilitychange", onVisibility)
    motion.addEventListener("change", onMotion)
    return () => {
      stop()
      sizeWatch.disconnect()
      viewWatch.disconnect()
      document.removeEventListener("visibilitychange", onVisibility)
      motion.removeEventListener("change", onMotion)
    }
  }, [area])

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full print:hidden" />
}
