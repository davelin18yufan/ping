import type { ThemeSlotName } from "@shared/themes/engine/types"

import { useAestheticMode } from "@/contexts/aesthetic-mode-context"
import { useTheme } from "@/hooks/useTheme"

import { CssOverlay } from "./effects/CssOverlay"
import { ParticleBurst } from "./effects/ParticleBurst"

interface ThemeSlotProps {
    /** The named slot this component is injected into */
    name: ThemeSlotName
    /** When to fire one-shot effects (particle-burst) */
    trigger?: "mount" | "hover"
}

/**
 * ThemeSlot — zero-UI injection point for theme-driven effects.
 *
 * Place a <ThemeSlot name="conversation-item:hover" /> inside any
 * component that wants to receive theme-specific effects at that slot.
 * Returns null when the active theme has no effects for the slot.
 *
 * Example:
 * ```tsx
 * <ConversationItem ...>
 *   <ThemeSlot name="conversation-item:hover" trigger="hover" />
 * </ConversationItem>
 * ```
 */
export function ThemeSlot({ name, trigger = "mount" }: ThemeSlotProps) {
    const { manifest } = useTheme()
    const { isMinimal } = useAestheticMode()
    const slotEffects = manifest.effects?.slots?.[name]

    if (isMinimal || !slotEffects || slotEffects.length === 0) return null

    return (
        <>
            {slotEffects.map((effect, i) => {
                if (effect.type === "particle-burst") {
                    return (
                        <ParticleBurst
                            key={`${effect.type}-${i}`}
                            asset={effect.asset}
                            count={effect.count}
                            spread={effect.spread}
                            trigger={trigger}
                        />
                    )
                }
                if (effect.type === "css-effect") {
                    return <CssOverlay key={`${effect.type}-${i}`} className={effect.className} />
                }
                return null
            })}
        </>
    )
}
