import { flattenMessages } from "@shared/chat/cache"
import type { ConversationUser } from "@shared/chat/types"
import { GraphQLClientError } from "@shared/graphql/client"
import { useHeaderHeight } from "@react-navigation/elements"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useStore } from "@tanstack/react-store"
import { Stack, useLocalSearchParams, useRouter } from "expo-router"
import { useEffect, useMemo } from "react"
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Text,
    View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { ConnectionBanner } from "@/components/chat/connectionBanner"
import { MessageComposer } from "@/components/chat/messageComposer"
import { MessageList } from "@/components/chat/messageList"
import { TypingIndicator } from "@/components/chat/typingIndicator"
import { Button } from "@/components/ui/button"
import {
    conversationsQueryOptions,
    messagesQueryOptions,
} from "@/graphql/conversations"
import { useMarkAsRead } from "@/hooks/useMarkAsRead"
import { authClient } from "@/lib/auth"
import { describeConversation } from "@/lib/conversation"
import { chatStore, type OutgoingMessage } from "@/stores/chatStore"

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
                />
                <TypingIndicator
                    conversationId={id}
                    participants={conversation.participants}
                />
                <MessageComposer conversationId={id} sender={sender} />
            </KeyboardAvoidingView>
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
