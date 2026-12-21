"use client"

import { useEffect, useRef } from "react"

interface Flake {
  x: number
  y: number
  size: number
  speed: number
  sway: number
  phase: number
  alpha: number
  crystal: boolean
  angle: number
  spin: number
}

const SPRITE = 48

/**
 * A soft white dot, or a six-armed crystal. A pale blue edge lets a flake show over the
 * white parts of the page as well as over photos.
 */
function makeSprite(crystal: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = SPRITE
  const ctx = canvas.getContext("2d")!
  const c = SPRITE / 2
  if (crystal) {
    ctx.lineCap = "round"
    const arms = (width: number, colour: string) => {
      ctx.strokeStyle = colour
      ctx.lineWidth = width
      for (let i = 0; i < 6; i++) {
        ctx.save()
        ctx.translate(c, c)
        ctx.rotate((i * Math.PI) / 3)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(0, -c + 4)
        ctx.moveTo(0, -c * 0.5)
        ctx.lineTo(-c * 0.22, -c * 0.68)
        ctx.moveTo(0, -c * 0.5)
        ctx.lineTo(c * 0.22, -c * 0.68)
        ctx.stroke()
        ctx.restore()
      }
    }
    arms(7, "rgba(150, 186, 220, 0.4)")
    arms(3, "rgba(255, 255, 255, 0.95)")
    return canvas
  }
  const dot = ctx.createRadialGradient(c, c, 0, c, c, c)
  dot.addColorStop(0, "rgba(240, 247, 253, 1)")
  dot.addColorStop(0.45, "rgba(214, 231, 247, 1)")
  dot.addColorStop(1, "rgba(214, 231, 247, 0)")
  ctx.fillStyle = dot
  ctx.fillRect(0, 0, SPRITE, SPRITE)
  return canvas
}

function newFlake(width: number, height: number, anywhere: boolean): Flake {
  const crystal = Math.random() < 0.14
  // Near flakes are bigger, faster and brighter; far ones small and faint.
  const depth = Math.random()
  return {
    x: Math.random() * width,
    y: anywhere ? Math.random() * height : -20 - Math.random() * 40,
    size: crystal ? 11 + depth * 10 : 5 + depth * 8,
    speed: 0.35 + depth * 0.95,
    sway: 0.5 + Math.random(),
    phase: Math.random() * Math.PI * 2,
    alpha: 0.5 + depth * 0.5,
    crystal,
    angle: Math.random() * Math.PI,
    spin: (Math.random() - 0.5) * 0.02,
  }
}

/**
 * Snow falling over the whole window, behind the site header. Draws nothing for
 * anyone whose device asks for less motion, and stops while the tab is hidden.
 * `behind` puts it under anything raised above z-index 1, such as a form people type
 * in, instead of over the whole page.
 */
export default function Snowfall({ behind = false }: { behind?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const dot = makeSprite(false)
    const crystal = makeSprite(true)
    let width = 0
    let height = 0
    let flakes: Flake[] = []
    let frame = 0
    let last = 0

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      const wanted = Math.round(Math.min(150, Math.max(50, (width * height) / 9000)))
      while (flakes.length < wanted) flakes.push(newFlake(width, height, true))
      flakes = flakes.slice(0, wanted)
    }

    const draw = (now: number) => {
      const step = last ? Math.min(now - last, 50) / 16.7 : 1
      last = now
      const wind = Math.sin(now / 9000) * 0.35
      ctx.clearRect(0, 0, width, height)
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i]
        f.phase += 0.012 * f.sway * step
        f.y += f.speed * step
        f.x += (Math.sin(f.phase) * 0.45 + wind) * step
        if (f.y > height + 20) flakes[i] = newFlake(width, height, false)
        else if (f.x > width + 20) f.x = -20
        else if (f.x < -20) f.x = width + 20
        ctx.globalAlpha = f.alpha
        if (f.crystal) {
          f.angle += f.spin * step
          ctx.save()
          ctx.translate(f.x, f.y)
          ctx.rotate(f.angle)
          ctx.drawImage(crystal, -f.size / 2, -f.size / 2, f.size, f.size)
          ctx.restore()
        } else {
          ctx.drawImage(dot, f.x - f.size / 2, f.y - f.size / 2, f.size, f.size)
        }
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
