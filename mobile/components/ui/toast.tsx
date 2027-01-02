import { useEffect } from "react"
import { AccessibilityInfo, Text, View } from "react-native"

const SHOWN_MS = 2500

/** A short message about what just happened. Hides by itself. */
export function Toast({
    text,
    onHide,
}: {
    text: string | null
    onHide: () => void
}) {
    useEffect(() => {
        if (!text) return
        AccessibilityInfo.announceForAccessibility(text)
        const timer = setTimeout(onHide, SHOWN_MS)
        return () => clearTimeout(timer)
    }, [text, onHide])

    if (!text) return null
    return (
        <View
            pointerEvents="none"
            className="absolute left-0 right-0 top-3 items-center"
        >
            <View className="rounded-full border border-border bg-card px-4 py-2">
                <Text
                    accessibilityLiveRegion="polite"
                    className="text-sm font-medium text-foreground"
                >
                    {text}
                </Text>
            </View>
        </View>
    )
}
