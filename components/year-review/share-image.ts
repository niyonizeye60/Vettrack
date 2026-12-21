/**
 * The year in review's shareable picture, drawn on a canvas: no library, and nothing
 * leaves the phone until the farmer shares it. Money is deliberately not on it.
 */

export interface ShareCardData {
  brand: string
  title: string
  subtitle: string
  tiles: { value: string; label: string }[]
  highlight: string | null
  note: string | null
  site: string
}

const W = 1080
const H = 1350
const PAD = 80

function fontFamily(): string {
  // The page's own font (next/font gives it a generated family name).
  return getComputedStyle(document.body).fontFamily || "system-ui, sans-serif"
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Draws `text` at the largest size up to `size` that fits `maxWidth`, never below `min`, then cuts it. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  weight: number,
  family: string,
  min = Math.round(size * 0.6)
) {
  let s = size
  ctx.font = `${weight} ${s}px ${family}`
  while (s > min && ctx.measureText(text).width > maxWidth) {
    s -= 2
    ctx.font = `${weight} ${s}px ${family}`
  }
  let shown = text
  while (shown.length > 1 && ctx.measureText(shown).width > maxWidth) shown = shown.slice(0, -2) + "…"
  ctx.fillText(shown, x, y)
}

export async function renderShareCard(data: ShareCardData): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready
  const canvas = document.createElement("canvas")
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas unavailable")
  const family = fontFamily()

  // Background: the app's greens, as on the cards.
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, "#064e3b")
  bg.addColorStop(0.55, "#166534")
  bg.addColorStop(1, "#0f766e")
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = "rgba(255,255,255,0.06)"
  ctx.beginPath()
  ctx.arc(W - 60, 120, 300, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(-40, H - 80, 220, 0, Math.PI * 2)
  ctx.fill()

  ctx.textBaseline = "alphabetic"
  ctx.fillStyle = "rgba(255,255,255,0.85)"
  fitText(ctx, data.brand.toUpperCase(), PAD, 130, W - PAD * 2, 32, 700, family)

  ctx.fillStyle = "#ffffff"
  fitText(ctx, data.title, PAD, 245, W - PAD * 2, 88, 800, family)
  ctx.fillStyle = "rgba(255,255,255,0.8)"
  fitText(ctx, data.subtitle, PAD, 310, W - PAD * 2, 40, 500, family)

  // Up to six tiles, two to a row.
  const gap = 30
  const tileW = (W - PAD * 2 - gap) / 2
  const tileH = 210
  const top = 380
  data.tiles.slice(0, 6).forEach((tile, i) => {
    const x = PAD + (i % 2) * (tileW + gap)
    const y = top + Math.floor(i / 2) * (tileH + gap)
    ctx.fillStyle = "rgba(255,255,255,0.12)"
    roundRect(ctx, x, y, tileW, tileH, 28)
    ctx.fill()
    ctx.fillStyle = "#ffffff"
    fitText(ctx, tile.value, x + 36, y + 110, tileW - 72, 76, 800, family)
    ctx.fillStyle = "rgba(255,255,255,0.85)"
    fitText(ctx, tile.label, x + 36, y + 165, tileW - 72, 34, 500, family)
  })

  const rows = Math.ceil(Math.min(data.tiles.length, 6) / 2)
  let y = top + rows * (tileH + gap) + 50
  if (data.highlight) {
    ctx.fillStyle = "#fcd34d"
    fitText(ctx, data.highlight, PAD, y, W - PAD * 2, 44, 700, family)
    y += 60
  }
  if (data.note) {
    ctx.fillStyle = "rgba(255,255,255,0.7)"
    fitText(ctx, data.note, PAD, y, W - PAD * 2, 30, 400, family)
  }

  ctx.fillStyle = "#ffffff"
  fitText(ctx, data.site, PAD, H - 80, W - PAD * 2, 36, 700, family)

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't make the picture"))), "image/png")
  )
}
