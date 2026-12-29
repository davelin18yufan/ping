import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}

// ─── Chat DOM events ───────────────────────────────────────────────────────────

/** Dispatches "message:scrollTo" so MessageList can scroll to a specific message. */
export function dispatchScrollToMessage(messageId: string): void {
    window.dispatchEvent(new CustomEvent("message:scrollTo", { detail: { messageId } }))
}
