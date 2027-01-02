import type { Conversation, Message } from "@shared/chat/types"
import { useRef, useState } from "react"
import { FlatList, Text, View } from "react-native"

import { Avatar } from "@/components/ui/avatar"
import { SheetOption, Sheet } from "@/components/ui/sheet"
import { describeConversation } from "@/lib/conversation"
import { forwardMessage } from "@/lib/messageActions"

/** Pick where to forward a message */
export function ForwardPicker({
    message,
    conversations,
    currentUserId,
    onForwarded,
    onClose,
}: {
    message: Message
    /** Every conversation but the one the message is in */
    conversations: Conversation[]
    currentUserId: string
    onForwarded: (name: string) => void
    onClose: () => void
}) {
    const [error, setError] = useState<string | null>(null)
    const [sendingTo, setSendingTo] = useState<string | null>(null)
    // A second tap can come before the next render
    const isBusy = useRef(false)

    const forward = async (conversation: Conversation, name: string) => {
        if (isBusy.current) return
        isBusy.current = true
        setSendingTo(conversation.id)
        setError(null)
        const isDone = await forwardMessage(
            message,
            conversation.id,
            currentUserId
        )
        isBusy.current = false
        setSendingTo(null)
        if (isDone) onForwarded(name)
        else setError("Couldn't forward the message")
    }

    return (
        <Sheet testID="forward-picker" closeLabel="Close" onClose={onClose}>
            <View className="gap-1 px-4 pb-2">
                <Text
                    accessibilityRole="header"
                    className="text-base font-semibold text-foreground"
                >
                    Forward to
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
            {conversations.length === 0 ? (
                <Text className="px-4 pb-6 pt-2 text-base text-foreground">
                    No other conversations yet
                </Text>
            ) : (
                <FlatList
                    data={conversations}
                    keyExtractor={({ id }) => id}
                    contentContainerClassName="pb-2"
                    renderItem={({ item }) => {
                        const { name, image } = describeConversation(
                            item,
                            currentUserId
                        )
                        return (
                            <SheetOption
                                label={`Forward to ${name}`}
                                disabled={sendingTo !== null}
                                icon={
                                    <Avatar
                                        src={image ?? undefined}
                                        alt={name}
                                        size="sm"
                                    />
                                }
                                onPress={() => void forward(item, name)}
                            />
                        )
                    }}
                />
            )}
        </Sheet>
    )
}
