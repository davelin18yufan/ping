import { useAestheticMode } from "@/contexts/aesthetic-mode-context"
import { useTheme } from "@/hooks/useTheme"

import { CssOverlay } from "./effects/CssOverlay"
import { ParticleSystem } from "./effects/ParticleSystem"

/**
 * AmbientLayer — renders ambient effects defined in the active ThemeManifest.
 *
 * Mount this once per "room" (e.g. inside ChatRoom) to display theme-driven
 * background effects. Returns null when the active theme has no ambient effects.
 *
 * Example:
 * ```tsx
 * function ChatRoom() {
 *   return (
 *     <div className="relative h-full">
 *       <AmbientLayer />
 *       <MessageList />
 *     </div>
 *   )
 * }
 * ```
 */
export function AmbientLayer() {
    const { manifest } = useTheme()
    const { isMinimal } = useAestheticMode()
    const ambient = manifest.effects?.ambient

    if (isMinimal || !ambient || ambient.length === 0) return null

    return (
        <>
            {ambient.map((effect, i) => {
                if (effect.type === "particle-system") {
                    return <ParticleSystem key={`${effect.type}-${i}`} {...effect} />
                }
                if (effect.type === "css-overlay") {
                    return <CssOverlay key={`${effect.type}-${i}`} className={effect.className} />
                }
                // "image-overlay" intentionally not handled in AmbientLayer;
                // that variant is for native hints only.
                return null
            })}
        </>
    )
}
