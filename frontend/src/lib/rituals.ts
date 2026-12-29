/**
 * rituals.ts — ritual metadata for the web app.
 *
 * Names and labels are shared with mobile and come from @shared/chat/rituals.
 * This file adds the icon, colors and animations. A new ritual needs one entry
 * in each.
 *
 * Usage:
 *   import { RITUAL_MAP, SELECTABLE_RITUALS } from "@/lib/rituals"
 *   const def = RITUAL_MAP.get("APOLOGY")
 */

import { RITUAL_TEXTS } from "@shared/chat/rituals"
import type { RitualText } from "@shared/chat/rituals"
import type { LucideIcon } from "lucide-react"
import { Flame, Heart, HeartCrack, HelpCircle, PartyPopper, XCircle, Zap } from "lucide-react"

// ─── Definition interface ─────────────────────────────────────────────────────

interface RitualVisuals {
    /** CSS color token reference, e.g. "var(--ritual-apology)" */
    readonly color: string
    /** Lucide icon component — rendered at whichever size the consumer needs */
    readonly icon: LucideIcon
    /** Whether this ritual appears in the ritual picker (false = system-only, e.g. SONIC_PING) */
    readonly selectable: boolean
    /** CSS class added to .chat-room-outer on send. null = no sender animation. */
    readonly senderCls: string | null
    /** Duration (ms) the sender animation class is held. 0 if senderCls is null. */
    readonly senderDuration: number
    /** CSS class appended to .sonic-incoming-overlay on the recipient's overlay */
    readonly overlayCssClass: string
    /** How long (ms) the incoming overlay auto-dismisses */
    readonly overlayDuration: number
    /**
     * Fallback text rendered inside the overlay when no custom overlay component
     * handles this ritual type. Omit if a dedicated component handles it.
     */
    readonly overlayFallbackText?: string
}

export type RitualDef = RitualText & RitualVisuals

// ─── Registry ─────────────────────────────────────────────────────────────────

const RITUAL_VISUALS: Record<RitualText["id"], RitualVisuals> = {
    SONIC_PING: {
        color: "var(--ritual-nudge)",
        icon: Zap,
        selectable: false,
        senderCls: null,
        senderDuration: 0,
        overlayCssClass: "ritual-overlay--nudge",
        overlayDuration: 1600,
        overlayFallbackText: "Anybody home?",
    },
    APOLOGY: {
        color: "var(--ritual-apology)",
        icon: HeartCrack,
        selectable: true,
        senderCls: "is-ritual-apology",
        senderDuration: 650,
        overlayCssClass: "ritual-overlay--apology",
        overlayDuration: 5000,
    },
    CELEBRATE: {
        color: "var(--ritual-celebrate)",
        icon: PartyPopper,
        selectable: true,
        senderCls: "is-ritual-celebrate",
        senderDuration: 550,
        overlayCssClass: "ritual-overlay--celebrate",
        overlayDuration: 1800,
    },
    TAUNT: {
        color: "var(--ritual-taunt)",
        icon: Flame,
        selectable: true,
        senderCls: "is-ritual-taunt",
        senderDuration: 380,
        overlayCssClass: "ritual-overlay--taunt",
        overlayDuration: 1600,
    },
    LONGING: {
        color: "var(--ritual-reconcile)",
        icon: Heart,
        selectable: true,
        senderCls: "is-ritual-longing",
        senderDuration: 760,
        overlayCssClass: "ritual-overlay--longing",
        overlayDuration: 1600,
        overlayFallbackText: "♥",
    },
    QUESTION: {
        color: "var(--ritual-question)",
        icon: HelpCircle,
        selectable: true,
        senderCls: "is-ritual-question",
        senderDuration: 480,
        overlayCssClass: "ritual-overlay--question",
        overlayDuration: 1600,
    },
    REJECTION: {
        color: "var(--ritual-reject)",
        icon: XCircle,
        selectable: true,
        senderCls: "is-ritual-rejection",
        senderDuration: 450,
        overlayCssClass: "ritual-overlay--rejection",
        overlayDuration: 1600,
        overlayFallbackText: "No",
    },
}

export const RITUAL_DEFINITIONS: RitualDef[] = RITUAL_TEXTS.map((text) => ({
    ...text,
    ...RITUAL_VISUALS[text.id],
}))

// ─── Derived lookups ──────────────────────────────────────────────────────────

/** O(1) map from ritual id → RitualDef */
export const RITUAL_MAP = new Map<string, RitualDef>(RITUAL_DEFINITIONS.map((r) => [r.id, r]))

/** Only the rituals that appear in the picker (excludes SONIC_PING) */
export const SELECTABLE_RITUALS = RITUAL_DEFINITIONS.filter((r) => r.selectable)

/** All ritual id strings (including SONIC_PING) */
export const RITUAL_IDS = RITUAL_DEFINITIONS.map((r) => r.id) as readonly string[]
