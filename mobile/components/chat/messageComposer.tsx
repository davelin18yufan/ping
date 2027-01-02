import type { ConversationUser } from "@shared/chat/types"
import { useTheme } from "@react-navigation/native"
import { useStore } from "@tanstack/react-store"
import SendHorizontal from "lucide-react-native/icons/send-horizontal"
import { useEffect, useRef } from "react"
import { Pressable, TextInput, View } from "react-native"

import { useTyping } from "@/hooks/useTyping"
import { sendMessage } from "@/lib/messages"
import { chatStore, setDraft, setReplyingTo } from "@/stores/chatStore"

interface MessageComposerProps {
    conversationId: string
    sender: ConversationUser
}

export function MessageComposer({
    conversationId,
    sender,
}: MessageComposerProps) {
    const { colors } = useTheme()
    const typing = useTyping(conversationId)
    const draft = useStore(
        chatStore,
        (state) => state.draftMessages[conversationId] ?? ""
    )
    const isBlank = draft.trim() === ""
    const input = useRef<TextInput>(null)
    const replyingToId = useStore(
        chatStore,
        (state) => state.replyingTo[conversationId]?.id
    )

    // Starting a reply is starting to write
    useEffect(() => {
        if (replyingToId) input.current?.focus()
    }, [replyingToId])

    const handleChange = (text: string) => {
        setDraft(conversationId, text)
        if (text.trim()) typing.type()
        else typing.stop()
    }

    const handleSend = () => {
        // From the store, because a second tap can come before the next render
        const content = chatStore.state.draftMessages[conversationId]?.trim()
        if (!content) return
        const replyTo = chatStore.state.replyingTo[conversationId]
        setDraft(conversationId, "")
        setReplyingTo(conversationId, undefined)
        typing.stop()
        sendMessage({ conversationId, content, sender, replyTo })
    }

    return (
        <View className="flex-row items-end gap-2 border-t border-border bg-background px-4 py-2">
            <TextInput
                ref={input}
                accessibilityLabel="Message"
                placeholder="Message"
                multiline
                value={draft}
                onChangeText={handleChange}
                onBlur={typing.stop}
                className="max-h-32 min-h-11 flex-1 rounded-2xl border border-border bg-card px-4 py-2.5 text-base text-foreground placeholder:text-muted-foreground"
            />
            <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send message"
                accessibilityState={{ disabled: isBlank }}
                disabled={isBlank}
                onPress={handleSend}
                className={`h-11 w-11 items-center justify-center rounded-full border border-border bg-card active:opacity-80 ${isBlank ? "opacity-50" : ""}`}
            >
                <SendHorizontal color={colors.text} size={20} />
            </Pressable>
        </View>
    )
}
