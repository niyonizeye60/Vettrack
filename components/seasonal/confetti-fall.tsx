"use client"

import { useEffect, useRef } from "react"

// The site's green, blue and yellow, two shades of each.
const COLOURS = ["#16a34a", "#22c55e", "#0080ff", "#3d9eff", "#facc15", "#eab308"]
const SPRITE = 32

interface Piece {
  x: number
  y: number
  w: number
  h: number
  colour: string
  speed: number
  sway: number
  phase: number
  angle: number
  spin: number
  /** Turning over as it falls: its height is drawn scaled by cos(flip). */
  flip: number
  flipSpeed: number
  alpha: number
  /** A twinkling gold sparkle instead of a paper strip. */
  glitter: boolean
}

/** A four-pointed gold sparkle with a soft glow, so it shows on photos and on white. */
function makeGlitter(): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = SPRITE
  const ctx = canvas.getContext("2d")!
  const c = SPRITE / 2
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c)
  glow.addColorStop(0, "rgba(250, 204, 21, 0.55)")
  glow.addColorStop(1, "rgba(250, 204, 21, 0)")
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, SPRITE, SPRITE)
  ctx.beginPath()
  ctx.moveTo(c, 2)
  ctx.quadraticCurveTo(c, c, SPRITE - 2, c)
  ctx.quadraticCurveTo(c, c, c, SPRITE - 2)
  ctx.quadraticCurveTo(c, c, 2, c)
  ctx.quadraticCurveTo(c, c, c, 2)
  ctx.fillStyle = "#eab308"
  ctx.fill()
  ctx.beginPath()
  ctx.arc(c, c, 2.2, 0, Math.PI * 2)
  ctx.fillStyle = "#fef9c3"
  ctx.fill()
  return canvas
}

function newPiece(width: number, height: number, anywhere: boolean): Piece {
  // Near pieces are bigger and faster; far ones small and slower.
  const depth = Math.random()
  const glitter = Math.random() < 0.18
  return {
    x: Math.random() * width,
    y: anywhere ? Math.random() * height : -20 - Math.random() * 40,
    w: glitter ? 9 + depth * 7 : 5 + depth * 5,
    h: 3 + depth * 2.5,
    colour: COLOURS[Math.floor(Math.random() * COLOURS.length)],
    speed: 0.55 + depth * 1.0,
    sway: 0.5 + Math.random(),
    phase: Math.random() * Math.PI * 2,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 0.06,
    flip: Math.random() * Math.PI * 2,
    flipSpeed: 0.04 + Math.random() * 0.07,
    alpha: 0.75 + depth * 0.25,
    glitter,
  }
}

/**
 * Confetti drifting down over the whole window for New Year, behind the site header:
 * paper strips in the site's colours turning over as they fall, and a few gold sparkles.
 * Draws nothing for anyone whose device asks for less motion, and stops while the tab
 * is hidden. `behind` puts it under anything raised above z-index 1, such as a form
 * people type in, instead of over the whole page.
 */
export default function ConfettiFall({ behind = false }: { behind?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const glitter = makeGlitter()
    let width = 0
    let height = 0
    let pieces: Piece[] = []
    let frame = 0
    let last = 0

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      // Fewer than the snow: colour catches the eye more than white does.
      const wanted = Math.round(Math.min(55, Math.max(24, (width * height) / 20000)))
      while (pieces.length < wanted) pieces.push(newPiece(width, height, true))
      pieces = pieces.slice(0, wanted)
    }

    const draw = (now: number) => {
      const step = last ? Math.min(now - last, 50) / 16.7 : 1
      last = now
      const wind = Math.sin(now / 9000) * 0.35
      ctx.clearRect(0, 0, width, height)
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i]
        p.phase += 0.012 * p.sway * step
        p.y += p.speed * step
        p.x += (Math.sin(p.phase) * 0.6 + wind) * step
        p.angle += p.spin * step
        p.flip += p.flipSpeed * step
        if (p.y > height + 20) pieces[i] = newPiece(width, height, false)
        else if (p.x > width + 20) p.x = -20
        else if (p.x < -20) p.x = width + 20
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.angle)
        if (p.glitter) {
          ctx.globalAlpha = p.alpha * (0.35 + 0.65 * Math.abs(Math.sin(p.flip)))
          ctx.drawImage(glitter, -p.w / 2, -p.w / 2, p.w, p.w)
        } else {
          ctx.globalAlpha = p.alpha
          ctx.scale(1, Math.cos(p.flip))
          ctx.fillStyle = p.colour
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
        }
        ctx.restore()
      }
      ctx.globalAlpha = 1
      frame = requestAnimationFrame(draw)
    }

    const start = () => {
      if (frame || motion.matches || document.hidden) return
      last = 0
      frame = requestAnimationFrame(draw)
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
    }
    const onVisibility = () => (document.hidden ? stop() : start())
    const onMotion = () => {
      if (motion.matches) {
        stop()
        ctx.clearRect(0, 0, width, height)
      } else start()
    }

    resize()
    start()
    window.addEventListener("resize", resize)
    document.addEventListener("visibilitychange", onVisibility)
    motion.addEventListener("change", onMotion)
    return () => {
      stop()
      window.removeEventListener("resize", resize)
      document.removeEventListener("visibilitychange", onVisibility)
      motion.removeEventListener("change", onMotion)
    }
  }, [])

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={`pointer-events-none fixed inset-0 h-full w-full print:hidden ${behind ? "z-[1]" : "z-40"}`}
    />
  )
}
