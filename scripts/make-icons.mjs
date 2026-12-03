import { PNG } from 'pngjs'
import { mkdirSync, writeFileSync } from 'node:fs'

const BG = [0x0b, 0x0f, 0x17, 255]        // #0B0F17
const EMERALD = [0x10, 0xb9, 0x81, 255]   // #10B981
const WHITE = [255, 255, 255, 255]
const TRANSPARENT = [0, 0, 0, 0]

// letra "G" en bloques 5x5
const G = [
  [0, 1, 1, 1, 0],
  [1, 0, 0, 0, 1],
  [1, 0, 0, 0, 0],
  [1, 0, 1, 1, 1],
  [1, 0, 0, 0, 1],
  [0, 1, 1, 1, 0],
]

function make(size, maskable) {
  const png = new PNG({ width: size, height: size })
  const r = maskable ? 0 : Math.round(size * 0.18)
  const border = Math.max(2, Math.round(size * 0.02))
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      let inside = true
      if (!maskable) {
        const cx = x < r ? r : x >= size - r ? size - r - 1 : x
        const cy = y < r ? r : y >= size - r ? size - r - 1 : y
        if ((x < r || x >= size - r) && (y < r || y >= size - r)) {
          const dx = x - cx, dy = y - cy
          inside = dx * dx + dy * dy <= r * r
        }
      }
      let px = inside ? BG : TRANSPARENT
      // marco esmeralda
      if (inside) {
        const edge = x < border || y < border || x >= size - border || y >= size - border
        if (edge) px = EMERALD
      }
      png.data[i] = px[0]; png.data[i + 1] = px[1]; png.data[i + 2] = px[2]; png.data[i + 3] = px[3]
    }
  }
  // letra G centrada (más pequeña en maskable para safe zone)
  const scale = maskable ? 0.6 : 1.0
  const cell = Math.floor((size * 0.5 * scale) / 5)
  const glyphW = 5 * cell
  const glyphH = 6 * cell
  const ox = Math.floor((size - glyphW) / 2)
  const oy = Math.floor((size - glyphH) / 2)
  for (let gy = 0; gy < 6; gy++) {
    for (let gx = 0; gx < 5; gx++) {
      if (!G[gy][gx]) continue
      for (let dy = 0; dy < cell; dy++) {
        for (let dx = 0; dx < cell; dx++) {
          const x = ox + gx * cell + dx
          const y = oy + gy * cell + dy
          if (x < 0 || y < 0 || x >= size || y >= size) continue
          const i = (y * size + x) * 4
          const px = gx === 0 && (gy === 1 || gy === 2) ? EMERALD : WHITE
          png.data[i] = px[0]; png.data[i + 1] = px[1]; png.data[i + 2] = px[2]; png.data[i + 3] = px[3]
        }
      }
    }
  }
  return PNG.sync.write(png)
}

mkdirSync('public/icons', { recursive: true })
writeFileSync('public/icons/icon-192.png', make(192, false))
writeFileSync('public/icons/icon-512.png', make(512, false))
writeFileSync('public/icons/icon-512-maskable.png', make(512, true))
console.log('icons ok')
