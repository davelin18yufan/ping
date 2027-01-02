import { getReplyPreview } from "@shared/chat/format"
import type { Message } from "@shared/chat/types"
import type { LucideIcon } from "lucide-react-native"
import Copy from "lucide-react-native/icons/copy"
import EyeOff from "lucide-react-native/icons/eye-off"
import Forward from "lucide-react-native/icons/forward"
import Pin from "lucide-react-native/icons/pin"
import PinOff from "lucide-react-native/icons/pin-off"
import Reply from "lucide-react-native/icons/reply"
import Trash2 from "lucide-react-native/icons/trash-2"
import { useEffect, useRef } from "react"
import { AccessibilityInfo, Text, View } from "react-native"

import { Sheet, SheetOption } from "@/components/ui/sheet"
import { getMessageActions, type MessageAction } from "@/lib/messageActions"
import { useTokenColor } from "@/lib/theme"

/** Long enough for the sheet to be on screen */
const FOCUS_DELAY_MS = 300

const OPTIONS: Record<
    MessageAction,
    { label: string; Icon: LucideIcon; isDestructive?: boolean }
> = {
    reply: { label: "Reply", Icon: Reply },
    copy: { label: "Copy", Icon: Copy },
    forward: { label: "Forward", Icon: Forward },
    pin: { label: "Pin", Icon: Pin },
    unpin: { label: "Unpin", Icon: PinOff },
    delete: { label: "Delete", Icon: Trash2, isDestructive: true },
    removeForMe: { label: "Remove for me", Icon: EyeOff },
}

export function MessageActionSheet({
    message,
    isOwn,
    onAction,
    onClose,
}: {
    message: Message
    isOwn: boolean
    onAction: (action: MessageAction) => void
    onClose: () => void
}) {
    const foreground = useTokenColor("foreground")
    const destructive = useTokenColor("destructive")
    const first = useRef<View>(null)

    useEffect(() => {
        const timer = setTimeout(() => {
            if (first.current) {
                AccessibilityInfo.sendAccessibilityEvent(first.current, "focus")
            }
        }, FOCUS_DELAY_MS)
        return () => clearTimeout(timer)
    }, [])

    return (
        <Sheet
            testID="message-actions"
            closeLabel="Close actions"
            onClose={onClose}
        >
            <Text
                numberOfLines={1}
                className="px-4 pb-2 text-sm text-foreground"
            >
                {getReplyPreview(message)}
            </Text>
            <View className="pb-2">
                {getMessageActions(message, isOwn).map((action, index) => {
                    const { label, Icon, isDestructive } = OPTIONS[action]
                    return (
                        <SheetOption
                            key={action}
                            ref={index === 0 ? first : undefined}
                            label={label}
                            isDestructive={isDestructive}
                            icon={
                                <Icon
                                    size={20}
                                    color={
                                        isDestructive ? destructive : foreground
                                    }
                                />
                            }
                            onPress={() => onAction(action)}
                        />
                    )
                })}
            </View>
        </Sheet>
    )
}
