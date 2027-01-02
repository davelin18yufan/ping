import { formatMessageDate } from "@shared/chat/format"
import { resolveRitualLabels } from "@shared/chat/ritualLabels"
import type { Conversation, Message } from "@shared/chat/types"
import { useMemo, useRef, useState } from "react"
import {
    ActivityIndicator,
    FlatList,
    Text,
    View,
    type NativeScrollEvent,
    type NativeSyntheticEvent,
} from "react-native"

import { Button } from "@/components/ui/button"
import type { OutgoingMessage } from "@/stores/chatStore"

import { MessageRow } from "./messageRow"

/** Closer to the newest message than this counts as being at the bottom */
const BOTTOM_DISTANCE = 80
const KEEP_POSITION = {
    minIndexForVisible: 0,
    autoscrollToTopThreshold: BOTTOM_DISTANCE,
}

type Row =
    | { kind: "date"; key: string; label: string }
    | {
          kind: "message"
          key: string
          message: Message
          senderName: string | null
          outgoing?: OutgoingMessage
      }

/** Rows from newest to oldest, because the list is upside down */
function createRows(
    messages: Message[],
    outgoing: OutgoingMessage[],
    isGroup: boolean,
    currentUserId: string
): Row[] {
    const rows: Row[] = []
    let previous: Message | undefined
    const items = [
        ...messages.map((message) => ({ message, outgoing: undefined })),
        ...outgoing.map((item) => ({ message: item.message, outgoing: item })),
    ]
    for (const item of items) {
        const { message } = item
        const day = new Date(message.createdAt).toDateString()
        const isNewDay =
            !previous || new Date(previous.createdAt).toDateString() !== day
        if (isNewDay) {
            rows.push({
                kind: "date",
                key: `date:${message.id}`,
                label: formatMessageDate(message.createdAt),
            })
        }
        const isFirstOfSender =
            isNewDay || previous?.sender.id !== message.sender.id
        rows.push({
            kind: "message",
            key: message.id,
            ...item,
            senderName:
                isGroup &&
                isFirstOfSender &&
                message.sender.id !== currentUserId
                    ? message.sender.name
                    : null,
        })
        previous = message
    }
    return rows.reverse()
}

interface MessageListProps {
    conversation: Conversation
    currentUserId: string
    /** Oldest first */
    messages: Message[]
    outgoing: OutgoingMessage[]
    isLoadingOlder: boolean
    isOlderError: boolean
    onLoadOlder: () => void
    onOpenActions: (message: Message, bubble: View | null) => void
    onReply: (message: Message) => void
}

export function MessageList({
    conversation,
    currentUserId,
    messages,
    outgoing,
    isLoadingOlder,
    isOlderError,
    onLoadOlder,
    onOpenActions,
    onReply,
}: MessageListProps) {
    const listRef = useRef<FlatList<Row>>(null)
    const isGroup = conversation.type === "GROUP"
    const rows = useMemo(
        () => createRows(messages, outgoing, isGroup, currentUserId),
        [messages, outgoing, isGroup, currentUserId]
    )
    const ritualLabels = useMemo(
        () => resolveRitualLabels(conversation.ritualLabels, isGroup),
        [conversation.ritualLabels, isGroup]
    )

    const newest = messages.at(-1)
    const [openedAt] = useState(newest?.createdAt ?? "")
    const [isAtBottom, setIsAtBottom] = useState(true)
    const [seenId, setSeenId] = useState(newest?.id)
    if (isAtBottom && seenId !== newest?.id) setSeenId(newest?.id)
    const hasUnseen =
        !isAtBottom &&
        newest !== undefined &&
        newest.id !== seenId &&
        newest.sender.id !== currentUserId

    const handleScroll = ({
        nativeEvent,
    }: NativeSyntheticEvent<NativeScrollEvent>) =>
        setIsAtBottom(nativeEvent.contentOffset.y < BOTTOM_DISTANCE)

    return (
        <View className="flex-1">
            <FlatList
                ref={listRef}
                testID="message-list"
                inverted
                data={rows}
                keyExtractor={(row) => row.key}
                renderItem={({ item }) =>
                    item.kind === "date" ? (
                        <Text className="py-3 text-center text-xs font-semibold text-foreground">
                            {item.label}
                        </Text>
                    ) : (
                        <MessageRow
                            message={item.message}
                            isOwn={item.message.sender.id === currentUserId}
                            currentUserId={currentUserId}
                            onOpenActions={onOpenActions}
                            onReply={onReply}
                            senderName={item.senderName}
                            ritualLabels={ritualLabels}
                            outgoing={item.outgoing}
                            isNew={
                                item.message.sender.id !== currentUserId &&
                                item.message.createdAt > openedAt
                            }
                        />
                    )
                }
                maintainVisibleContentPosition={KEEP_POSITION}
                onEndReached={onLoadOlder}
                onScroll={handleScroll}
                scrollEventThrottle={100}
                keyboardDismissMode="interactive"
                keyboardShouldPersistTaps="handled"
                initialNumToRender={20}
                contentContainerClassName="py-2"
                ListFooterComponent={
                    isLoadingOlder ? (
                        <ActivityIndicator
                            accessibilityLabel="Loading older messages"
                            className="p-4"
                        />
                    ) : isOlderError ? (
                        <View className="items-center p-4">
                            <Button
                                variant="outline"
                                size="lg"
                                onPress={onLoadOlder}
                            >
                                Load older messages
                            </Button>
                        </View>
                    ) : null
                }
            />
            {hasUnseen ? (
                <Button
                    size="lg"
                    variant="outline"
                    className="absolute bottom-3 self-center rounded-full"
                    onPress={() =>
                        listRef.current?.scrollToOffset({ offset: 0 })
                    }
                >
                    New messages
                </Button>
            ) : null}
        </View>
    )
}
