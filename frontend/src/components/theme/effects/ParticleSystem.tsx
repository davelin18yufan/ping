"use client"

import type { AmbientEffect } from "@shared/themes/engine/types"
import { useEffect, useRef } from "react"

import { useReducedMotion } from "@/hooks/useReducedMotion"

type ParticleSystemProps = Extract<AmbientEffect, { type: "particle-system" }>

interface Particle {
    x: number
    y: number
    vx: number
    vy: number
    opacity: number
    size: number
    image: HTMLImageElement
}

/**
 * ParticleSystem — canvas-based ambient particle renderer.
 *
 * Renders a fixed, full-screen canvas behind the UI (pointer-events: none)
 * and continuously animates particles according to the theme manifest config.
 *
 * Accessibility:
 *   - Returns null entirely (no DOM node) when `prefers-reduced-motion: reduce` is active.
 *   - Pauses the rAF loop when the browser tab is hidden; resumes on visibility restore.
 *
 * Modes:
 *   - "rise"        — particles originate at the bottom and float upward
 *   - "fall"        — particles originate at the top and fall downward
 *   - "swarm"       — particles start at random positions and drift lazily
 *   - "float-drift" — alias for "swarm", gentle random movement
 */
export function ParticleSystem({
    mode,
    asset,
    density = 12,
    speed = [0.3, 1.0],
    sway = 20,
    opacity = 0.7,
    zIndex = -1,
}: ParticleSystemProps) {
    const prefersReducedMotion = useReducedMotion()
    const canvasRef = useRef<HTMLCanvasElement>(null)

    useEffect(() => {
        if (prefersReducedMotion) return

        const canvas = canvasRef.current
        if (!canvas) return
        const ctx = canvas.getContext("2d")
        if (!ctx) return

        let animId: number
        let running = true
        const particles: Particle[] = []
        const img = new Image()
        img.src = asset

        const resize = () => {
            canvas.width = window.innerWidth
            canvas.height = window.innerHeight
        }
        resize()
        window.addEventListener("resize", resize)

        function tick() {
            if (!running || !ctx || !canvas) return
            ctx.clearRect(0, 0, canvas.width, canvas.height)

            for (const p of particles) {
                ctx.globalAlpha = p.opacity * opacity
                ctx.drawImage(p.image, p.x, p.y, p.size, p.size)
                updateParticle(p, sway, mode)

                // Respawn when particle exits the viewport
                if (
                    p.y < -p.size ||
                    p.y > canvas.height + p.size ||
                    p.x < -p.size ||
                    p.x > canvas.width + p.size
                ) {
                    const fresh = spawnParticle(canvas, img, speed, mode)
                    Object.assign(p, fresh)
                }
            }

            animId = requestAnimationFrame(tick)
        }

        // Pause rAF when tab is hidden to save GPU/CPU; resume on visibility restore
        const onVisibility = () => {
            if (document.visibilityState === "hidden") {
                running = false
                cancelAnimationFrame(animId)
            } else {
                running = true
                tick()
            }
        }
        document.addEventListener("visibilitychange", onVisibility)

        img.onload = () => {
            if (!running) return
            const count = Math.floor(((canvas.width * canvas.height) / 1000) * (density / 12))
            for (let i = 0; i < count; i++) {
                const particle = spawnParticle(canvas, img, speed, mode)
                // Start spread over the whole screen instead of as one dense wave
                particle.y = Math.random() * canvas.height
                particles.push(particle)
            }
            tick()
        }

        return () => {
            running = false
            cancelAnimationFrame(animId)
            window.removeEventListener("resize", resize)
            document.removeEventListener("visibilitychange", onVisibility)
        }
    }, [prefersReducedMotion, asset, density, speed, sway, opacity, mode])

    if (prefersReducedMotion) return null

    return (
        <canvas
            ref={canvasRef}
            aria-hidden
            className="pointer-events-none fixed inset-0 h-full w-full"
            style={{ zIndex }}
        />
    )
}

function spawnParticle(
    canvas: HTMLCanvasElement,
    img: HTMLImageElement,
    speed: [number, number],
    mode: string
): Particle {
    const [minS, maxS] = speed
    const spd = minS + Math.random() * (maxS - minS)
    const size = 8 + Math.random() * 16
    let x: number, y: number, vx: number, vy: number

    if (mode === "rise") {
        x = Math.random() * canvas.width
        y = canvas.height + size
        vx = (Math.random() - 0.5) * 0.5
        vy = -spd
    } else if (mode === "fall") {
        x = Math.random() * canvas.width
        y = -size
        vx = (Math.random() - 0.5) * 0.5
        vy = spd
    } else {
        // "swarm" | "float-drift"
        x = Math.random() * canvas.width
        y = Math.random() * canvas.height
        const angle = Math.random() * Math.PI * 2
        vx = Math.cos(angle) * spd
        vy = Math.sin(angle) * spd
    }

    return {
        x,
        y,
        vx,
        vy,
        opacity: 0.5 + Math.random() * 0.5,
        size,
        image: img,
    }
}

function updateParticle(p: Particle, sway: number, mode: string) {
    p.x += p.vx + Math.sin(Date.now() / 1000 + p.y) * (sway / 200)
    p.y += p.vy

    if (mode === "swarm" || mode === "float-drift") {
        // Gentle random steering
        p.vx += (Math.random() - 0.5) * 0.02
        p.vy += (Math.random() - 0.5) * 0.02
        // Clamp speed to prevent runaway acceleration
        const spd = Math.hypot(p.vx, p.vy)
        if (spd > 1.5) {
            p.vx /= spd
            p.vy /= spd
        }
    }
}
