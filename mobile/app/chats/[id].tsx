import { flattenMessages } from "@shared/chat/cache"
import type { ConversationUser, Message } from "@shared/chat/types"
import { GraphQLClientError } from "@shared/graphql/client"
import { useHeaderHeight } from "@react-navigation/elements"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useStore } from "@tanstack/react-store"
import { Stack, useLocalSearchParams, useRouter } from "expo-router"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
    AccessibilityInfo,
    ActivityIndicator,
    KeyboardAvoidingView,
    Text,
    View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { ConnectionBanner } from "@/components/chat/connectionBanner"
import { DeleteDialog } from "@/components/chat/deleteDialog"
import { ForwardPicker } from "@/components/chat/forwardPicker"
import { MessageActionSheet } from "@/components/chat/messageActionSheet"
import { MessageComposer } from "@/components/chat/messageComposer"
import { MessageList } from "@/components/chat/messageList"
import { PinnedBanner } from "@/components/chat/pinnedBanner"
import { ReplyBar } from "@/components/chat/replyBar"
import { TypingIndicator } from "@/components/chat/typingIndicator"
import { Button } from "@/components/ui/button"
import { Toast } from "@/components/ui/toast"
import {
    conversationsQueryOptions,
    messagesQueryOptions,
} from "@/graphql/conversations"
import { useMarkAsRead } from "@/hooks/useMarkAsRead"
import { authClient } from "@/lib/auth"
import { describeConversation } from "@/lib/conversation"
import {
    copyMessage,
    pinMessage,
    removeForMe,
    unpinMessage,
    type MessageAction,
} from "@/lib/messageActions"
import {
    chatStore,
    setReplyingTo,
    type OutgoingMessage,
} from "@/stores/chatStore"

const NO_OUTGOING: OutgoingMessage[] = []

function isForbidden(error: Error | null) {
    return (
        error instanceof GraphQLClientError &&
        error.errors.some(({ extensions }) => extensions?.code === "FORBIDDEN")
    )
}

export default function ChatRoomScreen() {
    const { id } = useLocalSearchParams<{ id: string }>()
    // Drafts, scroll position and typing belong to one conversation
    return <ChatRoom key={id} id={id} />
}

function ChatRoom({ id }: { id: string }) {
    const router = useRouter()
    const headerHeight = useHeaderHeight()
    const user = authClient.useSession().data?.user
    const currentUserId = user?.id ?? ""

    const list = useQuery(conversationsQueryOptions)
    const conversation = list.data?.find((item) => item.id === id)
    const history = useInfiniteQuery({
        ...messagesQueryOptions(id),
        enabled: conversation !== undefined,
    })
    const messages = useMemo(
        () => flattenMessages(history.data),
        [history.data]
    )
    const outgoing = useStore(
        chatStore,
        (state) => state.outgoing[id] ?? NO_OUTGOING
    )

    // The message being acted on, and the panel open for it
    const [acting, setActing] = useState<{
        message: Message
        panel: "actions" | "forward" | "delete"
    } | null>(null)
    const [toast, setToast] = useState<string | null>(null)
    const actedOn = useRef<View | null>(null)
    const hideToast = useCallback(() => setToast(null), [])

    const openActions = useCallback((message: Message, bubble: View | null) => {
        actedOn.current = bubble
        setActing({ message, panel: "actions" })
    }, [])
    const reply = useCallback(
        (message: Message) => setReplyingTo(id, message),
        [id]
    )
    const closePanel = () => {
        setActing(null)
        // Back to the message the panel was opened from
        if (actedOn.current) {
            AccessibilityInfo.sendAccessibilityEvent(actedOn.current, "focus")
        }
    }
    const unpin = (messageId: string) =>
        void unpinMessage(id, messageId).then(
            (isDone) => isDone || setToast("Couldn't unpin the message")
        )

    const runAction = (action: MessageAction) => {
        if (!acting) return
        const { message } = acting
        if (
            action === "forward" ||
            action === "delete" ||
            action === "removeForMe"
        ) {
            setActing({
                message,
                panel: action === "forward" ? "forward" : "delete",
            })
            return
        }
        closePanel()
        if (action === "reply") reply(message)
        if (action === "copy") {
            void copyMessage(message).then((isDone) =>
                setToast(isDone ? "Copied" : "Couldn't copy")
            )
        }
        if (action === "pin") {
            void pinMessage(message).then(
                (isDone) => isDone || setToast("Couldn't pin the message")
            )
        }
        if (action === "unpin") unpin(message.id)
    }
    const removeActedOn = () => {
        if (!acting) return
        const { message } = acting
        closePanel()
        void removeForMe(message).then(
            (isDone) => isDone || setToast("Couldn't remove the message")
        )
    }

    useMarkAsRead(conversation, currentUserId)
    useEffect(() => {
        const setCurrent = (currentConversationId: string | null) =>
            chatStore.setState((state) => ({ ...state, currentConversationId }))
        setCurrent(id)
        return () => setCurrent(null)
    }, [id])

    const isMissing = list.isSuccess && !list.isFetching && !conversation
    if (isMissing || isForbidden(history.error)) {
        return (
            <Notice text="This conversation isn't available.">
                <Button
                    variant="outline"
                    size="lg"
                    onPress={() => router.dismissTo("/")}
                >
                    Back to chats
                </Button>
            </Notice>
        )
    }

    if ((list.isError && !list.data) || (history.isError && !history.data)) {
        return (
            <Notice text="The messages didn't load.">
                <Button
                    variant="outline"
                    size="lg"
                    onPress={() =>
                        void (list.data ? history.refetch() : list.refetch())
                    }
                >
                    Try again
                </Button>
            </Notice>
        )
    }

    if (!conversation || !history.data || !user) {
        return (
            <View className="flex-1 bg-background">
                <Stack.Screen options={{ title: "" }} />
                <ActivityIndicator
                    accessibilityLabel="Loading messages"
                    className="p-8"
                />
            </View>
        )
    }

    const { name } = describeConversation(conversation, currentUserId)
    const sender: ConversationUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image ?? null,
        isOnline: true,
    }

    return (
        <SafeAreaView edges={["bottom"]} className="flex-1 bg-background">
            <Stack.Screen options={{ title: name }} />
            <KeyboardAvoidingView
                behavior="padding"
                keyboardVerticalOffset={headerHeight}
                className="flex-1"
            >
                <ConnectionBanner />
                <PinnedBanner
                    conversation={conversation}
                    messages={messages}
                    onUnpin={unpin}
                />
                <MessageList
                    conversation={conversation}
                    currentUserId={currentUserId}
                    messages={messages}
                    outgoing={outgoing}
                    isLoadingOlder={history.isFetchingNextPage}
                    isOlderError={history.isFetchNextPageError}
                    onLoadOlder={() => {
                        if (!history.hasNextPage) return
                        void history.fetchNextPage({ cancelRefetch: false })
                    }}
                    onOpenActions={openActions}
                    onReply={reply}
                />
                <TypingIndicator
                    conversationId={id}
                    participants={conversation.participants}
                />
                <ReplyBar conversationId={id} messages={messages} />
                <MessageComposer conversationId={id} sender={sender} />
            </KeyboardAvoidingView>
            <Toast text={toast} onHide={hideToast} />
            {acting?.panel === "actions" ? (
                <MessageActionSheet
                    message={acting.message}
                    isOwn={acting.message.sender.id === currentUserId}
                    onAction={runAction}
                    onClose={closePanel}
                />
            ) : null}
            {acting?.panel === "delete" ? (
                <DeleteDialog
                    message={acting.message}
                    isOwn={acting.message.sender.id === currentUserId}
                    onRemoveForMe={removeActedOn}
                    onClose={closePanel}
                />
            ) : null}
            {acting?.panel === "forward" ? (
                <ForwardPicker
                    message={acting.message}
                    conversations={(list.data ?? []).filter(
                        (item) => item.id !== id
                    )}
                    currentUserId={currentUserId}
                    onForwarded={(target) => {
                        closePanel()
                        setToast(`Forwarded to ${target}`)
                    }}
                    onClose={closePanel}
                />
            ) : null}
        </SafeAreaView>
    )
}

function Notice({
    text,
    children,
}: {
    text: string
    children: React.ReactNode
}) {
    return (
        <View className="flex-1 items-center justify-center gap-4 bg-background p-8">
            <Stack.Screen options={{ title: "" }} />
            <Text
                accessibilityRole="alert"
                className="text-center text-base text-foreground"
            >
                {text}
            </Text>
            {children}
        </View>
    )
}
