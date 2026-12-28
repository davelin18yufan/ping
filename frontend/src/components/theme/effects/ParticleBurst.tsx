import { useEffect, useRef } from "react"

import { prefersReducedMotion } from "@/hooks/useReducedMotion"

interface ParticleBurstProps {
    asset: string
    count?: number
    spread?: number
    trigger?: "mount" | "hover"
}

interface BurstParticle {
    x: number
    y: number
    vx: number
    vy: number
    opacity: number
    size: number
}

/**
 * ParticleBurst — one-shot canvas burst animation.
 *
 * Fires particles outward from the center of the canvas element.
 * When trigger="mount" it fires immediately on mount.
 * When trigger="hover" it is the parent's responsibility to remount
 * this component on hover (React key trick recommended).
 */
export function ParticleBurst({ asset, count = 8, spread = 40, trigger }: ParticleBurstProps) {
    const ref = useRef<HTMLCanvasElement>(null)

    useEffect(() => {
        if (trigger !== "mount") return
        burst(ref.current, asset, count, spread)
    }, [asset, count, spread, trigger])

    return (
        <canvas
            ref={ref}
            aria-hidden
            className="pointer-events-none absolute inset-0 h-full w-full"
            style={{ zIndex: 10 }}
        />
    )
}

function burst(canvas: HTMLCanvasElement | null, asset: string, count: number, spread: number) {
    if (!canvas) return
    if (prefersReducedMotion()) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const img = new Image()
    img.src = asset

    img.onload = () => {
        // Match the drawing size to the element so particles are not stretched
        canvas.width = canvas.clientWidth
        canvas.height = canvas.clientHeight
        const cx = canvas.width / 2
        const cy = canvas.height / 2

        const particles: BurstParticle[] = Array.from({ length: count }, () => ({
            x: cx,
            y: cy,
            vx: (Math.random() - 0.5) * spread,
            vy: (Math.random() - 0.5) * spread,
            opacity: 1,
            size: 8 + Math.random() * 8,
        }))

        let animId: number

        function tick() {
            ctx!.clearRect(0, 0, canvas!.width, canvas!.height)
            let alive = false

            for (const p of particles) {
                if (p.opacity <= 0) continue
                alive = true
                ctx!.globalAlpha = p.opacity
                ctx!.drawImage(img, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
                p.x += p.vx * 0.1
                p.y += p.vy * 0.1
                p.vy += 0.3 // gravity
                p.opacity -= 0.02
            }

            if (alive) {
                animId = requestAnimationFrame(tick)
            } else {
                cancelAnimationFrame(animId)
            }
        }

        tick()
    }
}
