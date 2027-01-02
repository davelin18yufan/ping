import type { Message } from "@shared/chat/types"
import { useRef, useState } from "react"
import { Text, View } from "react-native"

import { Sheet, SheetOption } from "@/components/ui/sheet"
import {
    canDeleteForEveryone,
    deleteForEveryone,
    type RetractResult,
} from "@/lib/messageActions"

const ERRORS: Partial<Record<RetractResult, string>> = {
    tooLate: "This message can no longer be deleted for everyone",
    failed: "Couldn't delete the message",
}

/**
 * How to delete a message. Removing it for oneself is left to the caller,
 * because it shows at once; retracting waits for the server.
 */
export function DeleteDialog({
    message,
    isOwn,
    onRemoveForMe,
    onClose,
}: {
    message: Message
    isOwn: boolean
    onRemoveForMe: () => void
    onClose: () => void
}) {
    const [error, setError] = useState<string | null>(null)
    const [isRetracting, setIsRetracting] = useState(false)
    // A second tap can come before the next render
    const isBusy = useRef(false)
    const canRetract = isOwn && canDeleteForEveryone(message)

    const retract = async () => {
        if (isBusy.current) return
        isBusy.current = true
        setIsRetracting(true)
        setError(null)
        const result = await deleteForEveryone(message)
        isBusy.current = false
        setIsRetracting(false)
        if (result === "retracted") onClose()
        else setError(ERRORS[result] ?? null)
    }

    return (
        <Sheet testID="delete-dialog" closeLabel="Close" onClose={onClose}>
            <View className="gap-1 px-4 pb-2">
                <Text
                    accessibilityRole="header"
                    className="text-base font-semibold text-foreground"
                >
                    Delete message?
                </Text>
                {error ? (
                    <Text
                        accessibilityRole="alert"
                        className="text-sm text-destructive"
                    >
                        {error}
                    </Text>
                ) : null}
            </View>
            <View className="pb-2">
                {canRetract ? (
                    <SheetOption
                        label="Delete for everyone"
                        isDestructive
                        disabled={isRetracting}
                        onPress={() => void retract()}
                    />
                ) : null}
                <SheetOption
                    label="Remove for me"
                    disabled={isRetracting}
                    onPress={onRemoveForMe}
                />
                <SheetOption label="Cancel" onPress={onClose} />
            </View>
        </Sheet>
    )
}
