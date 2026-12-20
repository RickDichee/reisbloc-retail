import { useEffect, useRef, useState } from 'react'

type DimensionMode = '2d' | '3d' | '4d'

interface Vec4 {
  x: number
  y: number
  z: number
  w: number
}

// 16 vertices of a 4D hypercube (tesseract): (±1, ±1, ±1, ±1)
const VERTICES: Vec4[] = []
for (let i = 0; i < 16; i++) {
  VERTICES.push({
    x: i & 1 ? 1 : -1,
    y: i & 2 ? 1 : -1,
    z: i & 4 ? 1 : -1,
    w: i & 8 ? 1 : -1,
  })
}

// 32 edges connecting vertices that differ in exactly 1 bit
const EDGES: Array<{ a: number; b: number; kind: 'outer' | 'inner' | 'bridge' }> = []
for (let i = 0; i < 16; i++) {
  for (let j = i + 1; j < 16; j++) {
    const diff = i ^ j
    if (diff === 1 || diff === 2 || diff === 4 || diff === 8) {
      const kind = diff === 8 ? 'bridge' : (i & 8) === 0 ? 'outer' : 'inner'
      EDGES.push({ a: i, b: j, kind })
    }
  }
}

export default function TesseractStage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [mode, setMode] = useState<DimensionMode>('4d')
  const [telemetry, setTelemetry] = useState({ xw: '042', zw: '118' })

  const stateRef = useRef({
    mode: '4d' as DimensionMode,
    isDragging: false,
    lastX: 0,
    lastY: 0,
    velX: 0.005,
    velY: 0.0035,
    angleXY: 0.35,
    angleXZ: 0.62,
    angleYZ: 0.44,
    angleXW: 0.74,
    angleZW: 2.06,
    scrollOffset: 0,
    dim3Factor: 1,
    dim4Factor: 1,
  })

  useEffect(() => {
    stateRef.current.mode = mode
  }, [mode])

  useEffect(() => {
    const handleScroll = () => {
      stateRef.current.scrollOffset = window.scrollY * 0.0022
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let rafId = 0
    let frameCount = 0

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.floor(rect.width * dpr))
      canvas.height = Math.max(1, Math.floor(rect.height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    window.addEventListener('resize', resize)

    const render = () => {
      const s = stateRef.current
      const rect = canvas.getBoundingClientRect()
      const width = rect.width
      const height = rect.height

      // Smoothly morph between 2D (Flatland), 3D (Cube), and 4D (Tesseract)
      const target3 = s.mode === '2d' ? 0.0 : 1.0
      const target4 = s.mode === '4d' ? 1.0 : s.mode === '3d' ? 0.0 : 0.28
      s.dim3Factor += (target3 - s.dim3Factor) * 0.09
      s.dim4Factor += (target4 - s.dim4Factor) * 0.09

      if (!s.isDragging) {
        if (!prefersReducedMotion) {
          s.angleXZ += s.velX
          s.angleYZ += s.velY
          s.angleXW += 0.0075 * s.dim4Factor
          s.angleZW += 0.0052 * s.dim4Factor
          // Dampen drag velocity smoothly back to ambient drift
          s.velX += (0.0045 - s.velX) * 0.04
          s.velY += (0.003 - s.velY) * 0.04
        }
      }

      const xw = (s.angleXW + s.scrollOffset) * s.dim4Factor
      const zw = (s.angleZW + s.scrollOffset * 0.7) * s.dim4Factor
      const xz = s.angleXZ * s.dim3Factor
      const yz = s.angleYZ * s.dim3Factor

      const cosXW = Math.cos(xw)
      const sinXW = Math.sin(xw)
      const cosZW = Math.cos(zw)
      const sinZW = Math.sin(zw)
      const cosXZ = Math.cos(xz)
      const sinXZ = Math.sin(xz)
      const cosYZ = Math.cos(yz)
      const sinYZ = Math.sin(yz)

      ctx.clearRect(0, 0, width, height)

      // Subtle architectural crosshairs on warm paper/dark stage
      const cx = width / 2
      const cy = height / 2
      const baseScale = Math.min(width, height) * 0.24

      ctx.save()
      ctx.strokeStyle = 'rgba(28, 43, 57, 0.12)'
      ctx.lineWidth = 1
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(cx, 0)
      ctx.lineTo(cx, height)
      ctx.moveTo(0, cy)
      ctx.lineTo(width, cy)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(cx, cy, baseScale * 1.45, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()

      // Project 16 4D vertices -> 3D -> 2D screen coordinates
      const projected = VERTICES.map(v => {
        // 4D XW rotation
        const x1 = v.x * cosXW - v.w * sinXW
        const w1 = v.x * sinXW + v.w * cosXW

        // 4D ZW rotation
        const z1 = v.z * cosZW - w1 * sinZW
        const w2 = v.z * sinZW + w1 * cosZW

        // 4D -> 3D stereographic-like perspective
        const wDist = 3.1
        const p4 = s.mode === '2d' ? (v.w > 0 ? 0.62 : 1.0) : wDist / (wDist - w2 * 0.85 * s.dim4Factor)

        const x3 = x1 * p4
        const y3 = v.y * p4
        const z3 = z1 * p4

        // 3D XZ & YZ rotation
        const rx = x3 * cosXZ - z3 * sinXZ
        const rz1 = x3 * sinXZ + z3 * cosXZ
        const ry = y3 * cosYZ - rz1 * sinYZ
        const rz2 = y3 * sinYZ + rz1 * cosYZ

        // 3D -> 2D perspective
        const zDist = 4.2
        const p3 = zDist / (zDist - rz2 * 0.7 * s.dim3Factor)

        return {
          sx: cx + rx * p3 * baseScale,
          sy: cy + ry * p3 * baseScale,
          depth: rz2 + w2 * 0.5,
          wVal: w2,
        }
      })

      // Sort edges back-to-front for crisp depth layering
      const sortedEdges = [...EDGES].sort((e1, e2) => {
        const d1 = projected[e1.a].depth + projected[e1.b].depth
        const d2 = projected[e2.a].depth + projected[e2.b].depth
        return d1 - d2
      })

      for (const edge of sortedEdges) {
        const pa = projected[edge.a]
        const pb = projected[edge.b]
        const avgDepth = (pa.depth + pb.depth) * 0.5
        const alpha = Math.min(1, Math.max(0.35, 0.68 + avgDepth * 0.18))

        ctx.beginPath()
        ctx.moveTo(pa.sx, pa.sy)
        ctx.lineTo(pb.sx, pb.sy)

        if (edge.kind === 'bridge') {
          // Kintsugi golden-coral 4th-dimension seams
          ctx.strokeStyle = `rgba(230, 126, 81, ${alpha})`
          ctx.lineWidth = 2.4
        } else if (edge.kind === 'inner') {
          // Earthy teal inner hyper-cell
          ctx.strokeStyle = `rgba(14, 154, 167, ${alpha})`
          ctx.lineWidth = 2.2
        } else {
          // Warm marine structural outer frame
          ctx.strokeStyle = `rgba(28, 43, 57, ${alpha})`
          ctx.lineWidth = 2.8
        }
        ctx.lineCap = 'square'
        ctx.stroke()
      }

      // Draw crisp square brutalist nodes at the 16 vertices
      for (let i = 0; i < projected.length; i++) {
        const p = projected[i]
        const size = p.depth > 0 ? 6 : 4.5
        ctx.fillStyle = (i & 8) !== 0 ? '#E67E51' : '#1C2B39'
        ctx.fillRect(p.sx - size / 2, p.sy - size / 2, size, size)
      }

      frameCount++
      if (frameCount % 12 === 0) {
        const degXW = Math.round((((xw * 180) / Math.PI) % 360 + 360) % 360)
        const degZW = Math.round((((zw * 180) / Math.PI) % 360 + 360) % 360)
        setTelemetry({
          xw: String(degXW).padStart(3, '0'),
          zw: String(degZW).padStart(3, '0'),
        })
      }

      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
    }
  }, [])

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    stateRef.current.isDragging = true
    stateRef.current.lastX = e.clientX
    stateRef.current.lastY = e.clientY
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!stateRef.current.isDragging) return
    const dx = e.clientX - stateRef.current.lastX
    const dy = e.clientY - stateRef.current.lastY
    stateRef.current.lastX = e.clientX
    stateRef.current.lastY = e.clientY

    stateRef.current.angleXZ += dx * 0.011
    stateRef.current.angleYZ += dy * 0.011
    stateRef.current.angleXW += dx * 0.007
    stateRef.current.velX = dx * 0.0025
    stateRef.current.velY = dy * 0.0025
  }

  const onPointerUp = () => {
    stateRef.current.isDragging = false
  }

  return (
    <div className="flex flex-col h-full min-h-[420px] lg:min-h-[540px] bg-[#EDF1F4] select-none">
      {/* Top Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b-2 border-[#1C2B39] bg-[#F8FAFB] font-['JetBrains_Mono',monospace] text-[11px] font-bold uppercase tracking-wider text-[#1C2B39]">
        <span>FIG.01 // TESERACTO INTERACTIVO</span>
        <span className="tabular-nums text-[#0E9AA7]">
          θ_XW:{telemetry.xw}° · θ_ZW:{telemetry.zw}°
        </span>
      </div>

      {/* Interactive 4D Canvas */}
      <div className="relative flex-1 min-h-[310px]">
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-label="Proyección interactiva en 4 dimensiones del hipercubo Reisbloc. Arrastra para rotar."
          className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
        />

        <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-['JetBrains_Mono',monospace] font-bold uppercase text-[#1C2B39]/75">
          <span>[ARRASTRA O HAZ SCROLL]</span>
          <span>16 VÉRTICES / 32 ARISTAS</span>
        </div>
      </div>

      {/* Dimensional Switcher (Flatland -> 3D -> 4D) */}
      <div
        role="group"
        aria-label="Cambiar dimensión de proyección"
        className="grid grid-cols-3 border-t-2 border-[#1C2B39] divide-x-2 divide-[#1C2B39] bg-[#F8FAFB]"
      >
        <button
          type="button"
          onClick={() => setMode('2d')}
          aria-pressed={mode === '2d'}
          className={`py-3 px-2 font-['JetBrains_Mono',monospace] text-xs font-bold uppercase transition-colors ${
            mode === '2d'
              ? 'bg-[#1C2B39] text-[#F8FAFB]'
              : 'text-[#1C2B39] hover:bg-[#DCE4E9]'
          }`}
        >
          2D · FLATLAND
        </button>
        <button
          type="button"
          onClick={() => setMode('3d')}
          aria-pressed={mode === '3d'}
          className={`py-3 px-2 font-['JetBrains_Mono',monospace] text-xs font-bold uppercase transition-colors ${
            mode === '3d'
              ? 'bg-[#0E9AA7] text-white'
              : 'text-[#1C2B39] hover:bg-[#DCE4E9]'
          }`}
        >
          3D · CUBO
        </button>
        <button
          type="button"
          onClick={() => setMode('4d')}
          aria-pressed={mode === '4d'}
          className={`py-3 px-2 font-['JetBrains_Mono',monospace] text-xs font-bold uppercase transition-colors ${
            mode === '4d'
              ? 'bg-[#E67E51] text-white'
              : 'text-[#1C2B39] hover:bg-[#DCE4E9]'
          }`}
        >
          4D · HIPERCUBO
        </button>
      </div>
    </div>
  )
}
