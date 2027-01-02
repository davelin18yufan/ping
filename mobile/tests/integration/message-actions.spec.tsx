/**
 * Message actions (TC-M-A-01 to TC-M-A-11,
 * docs/architecture/Feature-1.3.3-Mobile-TDD-Tests.md)
 */

import type { Message } from "@shared/chat/types"
import { router } from "expo-router"
import {
    act,
    fireEvent,
    screen,
    waitFor,
    within,
} from "expo-router/testing-library"
import { AccessibilityInfo } from "react-native"
import { State } from "react-native-gesture-handler"
import {
    fireGestureHandler,
    getByGestureTestId,
} from "react-native-gesture-handler/jest-utils"

import {
    graphqlError,
    json,
    open,
    press,
    receive,
    saveSession,
    sent,
    server,
} from "../helpers/app"
import {
    chatUser,
    makeConversation,
    makeMessage,
    serveConversations,
    serveMessages,
} from "../helpers/chat"
import { clipboard, haptics } from "../helpers/edges"

const alice = chatUser("alice")
const recently = () => new Date(Date.now() - 60_000).toISOString()

beforeEach(() => {
    saveSession("alice")
    serveConversations(makeConversation())
    serveMessages(makeMessage())
})

const openRoom = async () => {
    open("/chats/c1")
    await screen.findByLabelText("Message")
    await waitFor(() =>
        expect(screen.getByTestId("message-list")).toBeOnTheScreen()
    )
}
const bubble = (name: string | RegExp) => screen.getByLabelText(name)
const longPress = (name: string | RegExp) =>
    fireEvent(bubble(name), "longPress")
const sheet = () => screen.queryByTestId("message-actions")
/** Names of the actions offered, in order */
const actions = () =>
    within(screen.getByTestId("message-actions"))
        .getAllByRole("button")
        .map((node) => node.props.accessibilityLabel as string)
        .filter((name) => name !== "Close actions")
const choose = (name: string) =>
    fireEvent.press(
        within(screen.getByTestId("message-actions")).getByRole("button", {
            name,
        })
    )
/** Texts of the messages, oldest first. The list is upside down. */
const shown = () =>
    screen
        .queryAllByTestId("message-text")
        .map((node) => String(node.props.children))
        .reverse()
const swipe = (id: string, x: number, y = 0) =>
    act(() =>
        fireGestureHandler(getByGestureTestId(`swipe-reply-${id}`), [
            { state: State.BEGAN, translationX: 0, translationY: 0 },
            { state: State.ACTIVE, translationX: x / 2, translationY: y / 2 },
            { state: State.END, translationX: x, translationY: y },
        ])
    )
/** What a swipe does reaches React a tick later */
const settle = () =>
    act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50))
    })
/** Requests leave one tick after the tap */
const sentOnce = async (operation: string) => {
    await waitFor(() => expect(sent(operation)).toHaveLength(1))
    return sent(operation)[0]?.variables
}
/** Hold an answer until the test gives it */
function hold(operation: string) {
    let answer = (_response: Response) => {}
    server.graphql[operation] = () =>
        new Promise((resolve) => (answer = resolve))
    return (response: Response) => act(async () => answer(response))
}

describe("action sheet (TC-M-A-01, TC-M-A-11)", () => {
    it("opens on a long press and closes from the backdrop", async () => {
        await openRoom()
        longPress(/^Bob Lin: hello/)
        expect(sheet()).toBeOnTheScreen()
        expect(sheet()?.props.accessibilityViewIsModal).toBe(true)
        press("Close actions")
        expect(sheet()).toBeNull()
    })

    it("closes with the Android back button", async () => {
        await openRoom()
        longPress(/^Bob Lin: hello/)
        fireEvent(sheet()!, "requestClose")
        expect(sheet()).toBeNull()
    })

    it("opens for screen readers through the message's actions", async () => {
        await openRoom()
        const message = bubble(/^Bob Lin: hello/)
        expect(message.props.accessibilityActions).toContainEqual(
            expect.objectContaining({ name: "longpress" })
        )
        fireEvent(message, "accessibilityAction", {
            nativeEvent: { actionName: "longpress" },
        })
        expect(sheet()).toBeOnTheScreen()
    })

    it("moves focus to the first action", async () => {
        await openRoom()
        longPress(/^Bob Lin: hello/)
        await waitFor(() =>
            expect(
                AccessibilityInfo.sendAccessibilityEvent
            ).toHaveBeenCalledWith(expect.anything(), "focus")
        )
    })

    it("does not open for a message that is still sending", async () => {
        hold("SendMessage")
        await openRoom()
        fireEvent.changeText(screen.getByLabelText("Message"), "on its way")
        press("Send message")
        longPress(/^You: on its way/)
        expect(sheet()).toBeNull()
    })

    it("gives every action a name, 44pt and an icon", async () => {
        serveMessages(makeMessage({ sender: alice, createdAt: recently() }))
        await openRoom()
        longPress(/^You: hello/)
        for (const node of within(sheet()!).getAllByRole("button")) {
            expect(node.props.accessibilityLabel).toBeTruthy()
        }
        const remove = within(sheet()!).getByRole("button", { name: "Delete" })
        expect(remove.props.className).toContain("min-h-11")
        expect(within(remove).getByText("Delete").props.className).toContain(
            "text-destructive"
        )
    })
})

describe("actions offered (TC-M-A-02)", () => {
    const offered = async (message: Message) => {
        serveMessages(message)
        await openRoom()
        longPress(
            new RegExp(`^${message.sender.id === "alice" ? "You" : "Bob Lin"}:`)
        )
        return actions()
    }

    it("own text", async () => {
        expect(await offered(makeMessage({ sender: alice }))).toEqual([
            "Reply",
            "Copy",
            "Forward",
            "Pin",
            "Delete",
        ])
    })

    it("someone else's text", async () => {
        expect(await offered(makeMessage())).toEqual([
            "Reply",
            "Copy",
            "Forward",
            "Pin",
            "Remove for me",
        ])
    })

    it("a sticker has nothing to copy", async () => {
        expect(
            await offered(
                makeMessage({ messageType: "STICKER", content: null })
            )
        ).toEqual(["Reply", "Forward", "Pin", "Remove for me"])
    })

    it("a sonic ping cannot be copied or forwarded", async () => {
        expect(
            await offered(
                makeMessage({ messageType: "SONIC_PING", content: null })
            )
        ).toEqual(["Reply", "Pin", "Remove for me"])
    })

    it("a retracted message can only be removed", async () => {
        expect(
            await offered(makeMessage({ content: null, deletedAt: recently() }))
        ).toEqual(["Remove for me"])
    })

    it("a pinned message offers Unpin", async () => {
        expect(await offered(makeMessage({ pinnedAt: recently() }))).toContain(
            "Unpin"
        )
    })
})

describe("swipe to reply (TC-M-A-03)", () => {
    const replying = () => screen.queryByText("Replying to Bob Lin")

    it("starts a reply past 60pt, with one tap of haptics", async () => {
        await openRoom()
        swipe("m1", 61)
        await waitFor(() => expect(replying()).toBeOnTheScreen())
        expect(haptics.impactAsync).toHaveBeenCalledTimes(1)
    })

    it.each([
        ["exactly 60pt", 60, 0],
        ["to the left", -80, 0],
        ["mostly down, a scroll", 80, 31],
    ])("does nothing %s", async (_name, x, y) => {
        await openRoom()
        swipe("m1", x, y)
        await settle()
        expect(replying()).toBeNull()
        expect(haptics.impactAsync).not.toHaveBeenCalled()
    })

    it("does nothing on a retracted message", async () => {
        serveMessages(makeMessage({ content: null, deletedAt: recently() }))
        await openRoom()
        swipe("m1", 80)
        await settle()
        expect(replying()).toBeNull()
        expect(haptics.impactAsync).not.toHaveBeenCalled()
    })
})

describe("replying (TC-M-A-04, TC-M-A-05)", () => {
    const reply = async () => {
        await openRoom()
        longPress(/^Bob Lin: hello/)
        choose("Reply")
    }
    const sendText = (text: string) => {
        fireEvent.changeText(screen.getByLabelText("Message"), text)
        press("Send message")
    }
    const replyFromServer = makeMessage({
        id: "m2",
        sender: alice,
        content: "hi back",
        replyTo: {
            id: "m1",
            content: "hello",
            messageType: "TEXT",
            sender: { id: "bob", name: "Bob Lin", image: null },
            deletedAt: null,
        },
    })

    it("shows who is quoted above the composer, and can be cancelled", async () => {
        await reply()
        expect(screen.getByText("Replying to Bob Lin")).toBeOnTheScreen()
        expect(
            within(screen.getByTestId("reply-bar")).getByText("hello")
        ).toBeOnTheScreen()
        press("Cancel reply")
        expect(screen.queryByTestId("reply-bar")).toBeNull()
    })

    it("sends a reply, quoted while it is on its way", async () => {
        const answer = hold("ReplyToMessage")
        await reply()
        sendText("hi back")
        expect(await sentOnce("ReplyToMessage")).toEqual({
            conversationId: "c1",
            content: "hi back",
            replyToMessageId: "m1",
        })
        expect(sent("SendMessage")).toHaveLength(0)
        expect(screen.queryByTestId("reply-bar")).toBeNull()
        expect(
            within(bubble(/^You: hi back/)).getByText("Bob Lin")
        ).toBeOnTheScreen()

        await answer(json({ data: { replyToMessage: replyFromServer } }))
        expect(shown()).toEqual(["hello", "hi back"])
    })

    it("retries a failed reply as a reply", async () => {
        server.graphql.ReplyToMessage = () => graphqlError("INTERNAL")
        await reply()
        sendText("hi back")
        await screen.findByLabelText(/^Not sent: hi back/)
        server.graphql.ReplyToMessage = () =>
            json({ data: { replyToMessage: replyFromServer } })
        fireEvent.press(screen.getByLabelText(/^Not sent: hi back/))
        await waitFor(() => expect(sent("ReplyToMessage")).toHaveLength(2))
        expect(sent("ReplyToMessage")[1]?.variables?.replyToMessageId).toBe(
            "m1"
        )
    })

    it("keeps the reply for this conversation when leaving", async () => {
        await reply()
        act(() => router.back())
        await screen.findByTestId("conversation-row")
        fireEvent.press(screen.getByTestId("conversation-row"))
        expect(await screen.findByText("Replying to Bob Lin")).toBeOnTheScreen()
    })

    it("says so when the quoted message is retracted meanwhile", async () => {
        await reply()
        await receive("message:deleted", {
            messageId: "m1",
            conversationId: "c1",
            scope: "EVERYONE",
        })
        expect(
            within(screen.getByTestId("reply-bar")).getByText("Message deleted")
        ).toBeOnTheScreen()
    })

    it("quotes in the bubble, coloured like the web", async () => {
        serveMessages(
            makeMessage(),
            replyFromServer,
            makeMessage({
                id: "m3",
                content: "and you?",
                replyTo: {
                    id: "m2",
                    content: null,
                    messageType: "STICKER",
                    sender: { id: "alice", name: "Alice Chen", image: null },
                    deletedAt: null,
                },
            })
        )
        await openRoom()
        const quoteOf = (name: RegExp) =>
            within(bubble(name)).getByTestId("reply-quote")
        // Someone else quoted: primary. Own message quoted: muted.
        expect(quoteOf(/^You: hi back/).props.className).toContain(
            "border-primary"
        )
        expect(quoteOf(/^Bob Lin: and you\?/).props.className).toContain(
            "border-muted-foreground"
        )
        expect(
            within(quoteOf(/^Bob Lin: and you\?/)).getByText("[Sticker]")
        ).toBeOnTheScreen()
    })
})

describe("copy (TC-M-A-06)", () => {
    it("copies the text and says so", async () => {
        await openRoom()
        longPress(/^Bob Lin: hello/)
        choose("Copy")
        expect(clipboard.setStringAsync).toHaveBeenCalledWith("hello")
        expect(await screen.findByText("Copied")).toBeOnTheScreen()
        expect(sheet()).toBeNull()
    })

    it("says when copying failed", async () => {
        clipboard.setStringAsync.mockRejectedValueOnce(new Error("denied"))
        await openRoom()
        longPress(/^Bob Lin: hello/)
        choose("Copy")
        expect(await screen.findByText("Couldn't copy")).toBeOnTheScreen()
    })
})

describe("forward (TC-M-A-07)", () => {
    const weekend = makeConversation({
        id: "c2",
        type: "GROUP",
        name: "Weekend",
    })
    const forwarded = makeMessage({
        id: "f1",
        conversationId: "c2",
        sender: alice,
    })
    const openPicker = async () => {
        await openRoom()
        longPress(/^Bob Lin: hello/)
        choose("Forward")
        return screen.getByTestId("forward-picker")
    }

    it("lists the other conversations and forwards once", async () => {
        serveConversations(makeConversation(), weekend)
        const answer = hold("ForwardMessage")
        const picker = await openPicker()
        expect(
            within(picker).queryByRole("button", { name: "Forward to Bob Lin" })
        ).toBeNull()
        const target = within(picker).getByRole("button", {
            name: "Forward to Weekend",
        })
        fireEvent.press(target)
        fireEvent.press(target)
        expect(await sentOnce("ForwardMessage")).toEqual({
            messageId: "m1",
            targetConversationId: "c2",
        })

        await answer(json({ data: { forwardMessage: forwarded } }))
        expect(sent("ForwardMessage")).toHaveLength(1)
        expect(
            await screen.findByText("Forwarded to Weekend")
        ).toBeOnTheScreen()
        expect(screen.queryByTestId("forward-picker")).toBeNull()
    })

    it("stays open and explains when forwarding fails", async () => {
        serveConversations(makeConversation(), weekend)
        server.graphql.ForwardMessage = () => graphqlError("INTERNAL")
        const picker = await openPicker()
        fireEvent.press(
            within(picker).getByRole("button", { name: "Forward to Weekend" })
        )
        expect(
            await within(picker).findByText("Couldn't forward the message")
        ).toBeOnTheScreen()
        expect(screen.getByTestId("forward-picker")).toBeOnTheScreen()
    })

    it("explains when there is nowhere else to forward to", async () => {
        const picker = await openPicker()
        expect(
            within(picker).getByText("No other conversations yet")
        ).toBeOnTheScreen()
    })
})

describe("pins (TC-M-A-08)", () => {
    const banner = () => screen.queryByTestId("pinned-banner")

    it("pins a message and shows it at the top", async () => {
        const answer = hold("PinMessage")
        serveMessages(makeMessage({ content: null, messageType: "STICKER" }))
        await openRoom()
        longPress(/^Bob Lin:/)
        choose("Pin")
        expect(await sentOnce("PinMessage")).toEqual({ messageId: "m1" })
        expect(within(banner()!).getByText("[Sticker]")).toBeOnTheScreen()
        await answer(
            json({ data: { pinMessage: { id: "m1", pinnedAt: recently() } } })
        )
        expect(banner()).toBeOnTheScreen()
    })

    it("replaces the pin when another message is pinned", async () => {
        server.graphql.PinMessage = () =>
            json({ data: { pinMessage: { id: "m2", pinnedAt: recently() } } })
        serveMessages(
            makeMessage({ pinnedAt: recently() }),
            makeMessage({ id: "m2", content: "newer" })
        )
        await openRoom()
        expect(within(banner()!).getByText("hello")).toBeOnTheScreen()
        longPress(/^Bob Lin: newer/)
        choose("Pin")
        expect(within(banner()!).getByText("newer")).toBeOnTheScreen()
        expect(within(banner()!).queryByText("hello")).toBeNull()
    })

    it("unpins from the banner", async () => {
        server.graphql.UnpinMessage = () =>
            json({ data: { unpinMessage: { id: "m1", pinnedAt: null } } })
        serveMessages(makeMessage({ pinnedAt: recently() }))
        await openRoom()
        press("Unpin message")
        expect(await sentOnce("UnpinMessage")).toEqual({ messageId: "m1" })
        expect(banner()).toBeNull()
    })

    it("puts everything back and explains when pinning fails", async () => {
        server.graphql.PinMessage = () => graphqlError("INTERNAL")
        await openRoom()
        longPress(/^Bob Lin: hello/)
        choose("Pin")
        expect(
            await screen.findByText("Couldn't pin the message")
        ).toBeOnTheScreen()
        expect(banner()).toBeNull()
    })
})

describe("delete (TC-M-A-09)", () => {
    const dialog = () => screen.getByTestId("delete-dialog")
    const options = () =>
        within(dialog())
            .getAllByRole("button")
            .map((node) => node.props.accessibilityLabel as string)
    const openDialog = async (message: Message) => {
        serveMessages(makeMessage({ id: "m0", content: "earlier" }), message)
        await openRoom()
        longPress(new RegExp(`^(You|Bob Lin): ${message.content}`))
        choose(message.sender.id === "alice" ? "Delete" : "Remove for me")
    }

    it("offers both ways for an own recent message", async () => {
        await openDialog(
            makeMessage({
                sender: alice,
                createdAt: recently(),
                content: "oops",
            })
        )
        expect(options()).toEqual([
            "Delete for everyone",
            "Remove for me",
            "Cancel",
        ])
    })

    it("only removes for me after 24 hours", async () => {
        await openDialog(makeMessage({ sender: alice, content: "old" }))
        expect(options()).toEqual(["Remove for me", "Cancel"])
    })

    it("removes for me at once", async () => {
        hold("DeleteMessage")
        await openDialog(makeMessage({ id: "m1", content: "bye" }))
        fireEvent.press(
            within(dialog()).getByRole("button", { name: "Remove for me" })
        )
        expect(await sentOnce("DeleteMessage")).toEqual({
            messageId: "m1",
            scope: "OWN",
        })
        expect(shown()).toEqual(["earlier"])
    })

    it("brings the message back when removing fails", async () => {
        server.graphql.DeleteMessage = () => graphqlError("INTERNAL")
        await openDialog(makeMessage({ id: "m1", content: "bye" }))
        fireEvent.press(
            within(dialog()).getByRole("button", { name: "Remove for me" })
        )
        expect(
            await screen.findByText("Couldn't remove the message")
        ).toBeOnTheScreen()
        expect(shown()).toEqual(["earlier", "bye"])
    })

    it("deletes for everyone once", async () => {
        const answer = hold("DeleteMessage")
        await openDialog(
            makeMessage({
                sender: alice,
                createdAt: recently(),
                content: "oops",
            })
        )
        const everyone = within(dialog()).getByRole("button", {
            name: "Delete for everyone",
        })
        fireEvent.press(everyone)
        fireEvent.press(everyone)
        expect((await sentOnce("DeleteMessage"))?.scope).toBe("EVERYONE")
        await answer(json({ data: { deleteMessage: true } }))
        expect(sent("DeleteMessage")).toHaveLength(1)
        await waitFor(() =>
            expect(shown()).toEqual(["earlier", "Message deleted"])
        )
    })

    it("explains when it is too late for everyone", async () => {
        server.graphql.DeleteMessage = () => graphqlError("FORBIDDEN")
        await openDialog(
            makeMessage({
                sender: alice,
                createdAt: recently(),
                content: "oops",
            })
        )
        fireEvent.press(
            within(dialog()).getByRole("button", {
                name: "Delete for everyone",
            })
        )
        expect(
            await screen.findByText(
                "This message can no longer be deleted for everyone"
            )
        ).toBeOnTheScreen()
    })
})

describe("changes from others (TC-M-A-10)", () => {
    const banner = () => screen.queryByTestId("pinned-banner")

    it("shows pins and retractions without loading again", async () => {
        serveMessages(makeMessage(), makeMessage({ id: "m2", content: "two" }))
        await openRoom()
        const loads = sent("Messages").length

        await receive("message:pinned", {
            messageId: "m2",
            conversationId: "c1",
            pinnedAt: recently(),
        })
        expect(within(banner()!).getByText("two")).toBeOnTheScreen()

        await receive("message:unpinned", {
            messageId: "m2",
            conversationId: "c1",
        })
        expect(banner()).toBeNull()

        const retract = () =>
            receive("message:deleted", {
                messageId: "m1",
                conversationId: "c1",
                scope: "EVERYONE",
            })
        await retract()
        await retract()
        expect(shown()).toEqual(["Message deleted", "two"])
        expect(sent("Messages")).toHaveLength(loads)
    })

    it("takes events for a conversation that is not open", async () => {
        await openRoom()
        await receive("message:pinned", {
            messageId: "x1",
            conversationId: "c9",
            pinnedAt: recently(),
        })
        await receive("message:deleted", {
            messageId: "x1",
            conversationId: "c9",
            scope: "EVERYONE",
        })
        expect(shown()).toEqual(["hello"])
    })
})
