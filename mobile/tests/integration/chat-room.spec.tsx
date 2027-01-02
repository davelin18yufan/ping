/** Chat room (TC-M-C-05 to TC-M-C-14) */

import { formatMessageDate } from "@shared/chat/format"
import type { Message } from "@shared/chat/types"
import { router } from "expo-router"
import {
    act,
    fireEvent,
    screen,
    waitFor,
    within,
} from "expo-router/testing-library"

import {
    graphqlError,
    json,
    open,
    press,
    receive,
    saveSession,
    sent,
    server,
    setAppState,
    fakeClock,
} from "../helpers/app"
import {
    at,
    broadcast,
    chatUser,
    makeConversation,
    makeMessage,
    messagePage,
    serveConversations,
    serveMessages,
} from "../helpers/chat"
import { sockets } from "../helpers/edges"

beforeEach(() => {
    saveSession("alice")
    serveConversations(makeConversation())
    serveMessages()
})

const alice = chatUser("alice")
const input = () => screen.getByLabelText("Message")
const type = (text: string) => fireEvent.changeText(input(), text)
const list = () => screen.getByTestId("message-list")
/** Texts of the messages, oldest first. The list is upside down. */
const shown = () =>
    screen
        .getAllByTestId("message-text")
        .map((node) => String(node.props.children))
        .reverse()
const openRoom = async (id = "c1") => {
    open(`/chats/${id}`)
    await screen.findByLabelText("Message")
    await waitFor(() => expect(list()).toBeOnTheScreen())
}
const scrollTo = (y: number) =>
    fireEvent.scroll(list(), {
        nativeEvent: {
            contentOffset: { x: 0, y },
            contentSize: { width: 400, height: 3000 },
            layoutMeasurement: { width: 400, height: 700 },
        },
    })
/** Hold the answer to SendMessage until the test gives it */
function holdSend() {
    let answer = (_response: Response) => {}
    server.graphql.SendMessage = () =>
        new Promise((resolve) => (answer = resolve))
    return (message: Message) =>
        act(async () => answer(json({ data: { sendMessage: message } })))
}
const emitted = (event: string) =>
    sockets.at(-1)!.emit.mock.calls.filter(([name]) => name === event)

it("opens from the list and shows messages in order (TC-M-C-05)", async () => {
    serveMessages(
        makeMessage({ id: "1", content: "first", createdAt: at(0, 4) }),
        makeMessage({ id: "2", content: "second", createdAt: at(1) }),
        makeMessage({
            id: "3",
            content: "mine",
            sender: alice,
            createdAt: at(2),
        })
    )
    open()
    fireEvent.press(await screen.findByTestId("conversation-row"))
    await screen.findByText("mine")
    expect(shown()).toEqual(["first", "second", "mine"])
    // The heading follows the shared format, which adds the year for past years
    expect(screen.getByText(formatMessageDate(at(0, 4)))).toBeOnTheScreen()
    expect(screen.getAllByText(formatMessageDate(at(1)))).not.toHaveLength(0)
    expect(screen.getByLabelText(/^You: mine/).props.className).toContain(
        "self-end"
    )
    expect(screen.getByLabelText(/^Bob Lin: second/).props.className).toContain(
        "self-start"
    )
    expect(within(list()).queryByText("Bob Lin")).toBeNull()
})

it("shows the sender in groups (TC-M-C-05)", async () => {
    serveConversations(makeConversation({ type: "GROUP", name: "Team" }))
    serveMessages(
        makeMessage({ id: "1" }),
        makeMessage({ id: "2", createdAt: at(1) }),
        makeMessage({ id: "3", createdAt: at(2), sender: alice })
    )
    await openRoom()
    // Once for messages in a row, and never for your own
    expect(await within(list()).findAllByText("Bob Lin")).toHaveLength(1)
    expect(within(list()).queryByText("Alice Chen")).toBeNull()
})

it("shows other kinds of messages (TC-M-C-06)", async () => {
    serveMessages(
        makeMessage({ id: "1", messageType: "APOLOGY", content: null }),
        makeMessage({ id: "2", messageType: "STICKER", content: null }),
        makeMessage({ id: "3", messageType: "IMAGE", content: null }),
        makeMessage({ id: "4", content: null, deletedAt: at(1) }),
        makeMessage({
            id: "5",
            messageType: "HOLOGRAM" as never,
            content: null,
        })
    )
    await openRoom()
    expect(await screen.findByText("Bob Lin 說對不起")).toBeOnTheScreen()
    expect(shown()).toEqual([
        "[Sticker]",
        "[Image]",
        "Message deleted",
        "[Message]",
    ])
})

it("loads older messages once (TC-M-C-07)", async () => {
    server.graphql.Messages = ({ before }) =>
        before
            ? messagePage([makeMessage({ id: "old", content: "old" })])
            : messagePage(
                  [
                      makeMessage({
                          id: "new",
                          content: "new",
                          createdAt: at(9),
                      }),
                  ],
                  "cursor"
              )
    await openRoom()
    await screen.findByText("new")
    fireEvent(list(), "endReached")
    fireEvent(list(), "endReached")
    await screen.findByText("old")
    expect(shown()).toEqual(["old", "new"])
    expect(list().props.maintainVisibleContentPosition).toBeTruthy()

    fireEvent(list(), "endReached")
    await act(async () => {})
    expect(sent("Messages").map(({ variables }) => variables?.before)).toEqual([
        undefined,
        "cursor",
    ])
})

it("can retry when messages fail to load", async () => {
    server.graphql.Messages = () => json({ errors: [{ message: "Boom" }] })
    open("/chats/c1")
    await screen.findByRole("button", { name: "Try again" })
    serveMessages(makeMessage())
    press("Try again")
    expect(await screen.findByText("hello")).toBeOnTheScreen()
})

describe("sending (TC-M-C-08)", () => {
    const text = "嗨 👋\nsecond line"
    const delivered = makeMessage({
        id: "s1",
        content: text,
        sender: alice,
        createdAt: at(5),
    })

    it("shows the message at once, then as sent", async () => {
        const answer = holdSend()
        await openRoom()
        type(`${text}  `)
        const button = screen.getByRole("button", { name: "Send message" })
        fireEvent.press(button)
        fireEvent.press(button)

        expect(input().props.value).toBe("")
        expect(await screen.findByText(/Sending/)).toBeOnTheScreen()
        expect(shown()).toEqual([text])

        await answer(delivered)
        expect(shown()).toEqual([text])
        expect(screen.queryByText(/Sending/)).toBeNull()
        expect(screen.getByText(/Sent/)).toBeOnTheScreen()
        expect(sent("SendMessage").map((r) => r.variables)).toEqual([
            { conversationId: "c1", content: text },
        ])
    })

    it.each(["", "  \n "])("does not send %j", async (blank) => {
        await openRoom()
        type(blank)
        expect(
            screen.getByRole("button", { name: "Send message" })
        ).toBeDisabled()
    })

    it("shows it once when the broadcast comes first (TC-S-M-03)", async () => {
        const answer = holdSend()
        await openRoom()
        type(text)
        press("Send message")
        await receive("message:new", broadcast(delivered))
        expect(shown()).toEqual([text])
        await answer(delivered)
        expect(shown()).toEqual([text])
    })

    it("shows it once when the answer comes first (TC-S-M-03)", async () => {
        const answer = holdSend()
        await openRoom()
        type(text)
        press("Send message")
        await answer(delivered)
        // The same text again: the late broadcast belongs to the first one
        holdSend()
        type(text)
        press("Send message")
        await receive("message:new", broadcast(delivered))
        expect(shown()).toEqual([text, text])
        expect(screen.getByText(/Sending/)).toBeOnTheScreen()
    })
})

it("keeps a failed message and can retry it (TC-M-C-09)", async () => {
    await openRoom()
    server.offline = true
    type("important")
    press("Send message")
    await screen.findByRole("button", { name: /^Not sent.*important/ })

    // A reload must not lose it
    server.offline = false
    await receive("sync:required", { conversationIds: ["c1"] })
    await waitFor(() => expect(sent("Messages")).toHaveLength(2))
    expect(shown()).toEqual(["important"])

    server.graphql.SendMessage = () =>
        json({
            data: {
                sendMessage: makeMessage({
                    id: "s1",
                    content: "important",
                    sender: alice,
                }),
            },
        })
    press(/^Not sent/)
    await screen.findByText(/Sent/)
    expect(shown()).toEqual(["important"])
})

describe("receiving (TC-M-C-10)", () => {
    const incoming = makeMessage({
        id: "in",
        content: "surprise",
        createdAt: at(20),
    })

    it("shows a message once", async () => {
        await openRoom()
        await receive("message:new", broadcast(incoming))
        await receive("message:new", broadcast(incoming))
        expect(shown()).toEqual(["surprise"])
        expect(
            screen.queryByRole("button", { name: "New messages" })
        ).toBeNull()
    })

    it("offers to jump down while reading older messages", async () => {
        serveMessages(makeMessage())
        await openRoom()
        await screen.findByText("hello")
        scrollTo(900)
        expect(
            screen.queryByRole("button", { name: "New messages" })
        ).toBeNull()
        await receive("message:new", broadcast(incoming))
        expect(
            screen.getByRole("button", { name: "New messages" })
        ).toBeOnTheScreen()
        scrollTo(0)
        expect(
            screen.queryByRole("button", { name: "New messages" })
        ).toBeNull()
    })

    it("does not lose a message that arrives while loading", async () => {
        let answer = (_response: Response) => {}
        server.graphql.Messages = () =>
            new Promise((resolve) => (answer = resolve))
        open("/chats/c1")
        await waitFor(() => expect(sent("Messages")).toHaveLength(1))
        await receive("message:new", broadcast(incoming))
        const outdated = messagePage([])
        serveMessages(incoming)
        await act(async () => answer(outdated))
        expect(await screen.findByText("surprise")).toBeOnTheScreen()
    })
})

describe("read state (TC-M-C-11)", () => {
    it("marks unread messages as read once", async () => {
        serveConversations(
            makeConversation({ unreadCount: 2, lastMessage: makeMessage() })
        )
        open()
        await screen.findByText("2")
        fireEvent.press(screen.getByTestId("conversation-row"))
        await waitFor(() => expect(sent("MarkMessagesAsRead")).toHaveLength(1))
        await screen.findByLabelText("Message")
        await waitFor(() => expect(screen.queryByText("2")).toBeNull())
        expect(sent("MarkMessagesAsRead")).toHaveLength(1)
    })

    it("does nothing without unread messages", async () => {
        await openRoom()
        expect(sent("MarkMessagesAsRead")).toHaveLength(0)
    })

    it("waits until the app is in front", async () => {
        await openRoom()
        await setAppState("background")
        await receive("message:new", broadcast(makeMessage({ id: "in" })))
        expect(sent("MarkMessagesAsRead")).toHaveLength(0)
        await setAppState("active")
        await waitFor(() => expect(sent("MarkMessagesAsRead")).toHaveLength(1))
    })
})

describe("typing (TC-M-C-12)", () => {
    const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms))
    const starts = () => emitted("typing:start").length
    const stops = () => emitted("typing:stop").length

    it("reports typing without an event per letter", async () => {
        await openRoom()
        fakeClock()
        type("h")
        type("he")
        type("hey")
        expect(emitted("typing:start")).toEqual([
            ["typing:start", { conversationId: "c1" }],
        ])
        await wait(2900)
        expect(stops()).toBe(0)
        await wait(200)
        expect(stops()).toBe(1)
    })

    it("repeats itself, because the server forgets after 8 seconds", async () => {
        await openRoom()
        fakeClock()
        for (let second = 0; second < 8; second++) {
            type("x".repeat(second + 1))
            await wait(1000)
        }
        expect(starts()).toBe(2)
        expect(stops()).toBe(0)
    })

    it("stops when sending and when leaving", async () => {
        holdSend()
        open()
        fireEvent.press(await screen.findByTestId("conversation-row"))
        await screen.findByLabelText("Message")
        await waitFor(() => expect(sockets).toHaveLength(1))
        type("hey")
        press("Send message")
        expect(stops()).toBe(1)
        type("again")
        act(() => router.back())
        await waitFor(() => expect(stops()).toBe(2))
    })

    it("shows who is typing, for at most 8 seconds", async () => {
        await openRoom()
        fakeClock()
        const typing = (isTyping: boolean) =>
            receive("typing:update", {
                conversationId: "c1",
                userId: "bob",
                isTyping,
            })
        await typing(true)
        expect(screen.getByText("Bob Lin is typing…")).toBeOnTheScreen()
        await typing(false)
        expect(screen.queryByText(/is typing/)).toBeNull()

        await typing(true)
        await wait(7900)
        expect(screen.getByText("Bob Lin is typing…")).toBeOnTheScreen()
        await wait(200)
        expect(screen.queryByText(/is typing/)).toBeNull()
    })
})

it("keeps a draft for each conversation (TC-M-C-13)", async () => {
    serveConversations(
        makeConversation(),
        makeConversation({ id: "c2", type: "GROUP", name: "Team" })
    )
    await openRoom("c1")
    type("for bob")
    screen.unmount()

    await openRoom("c2")
    expect(input().props.value).toBe("")
    screen.unmount()

    await openRoom("c1")
    expect(input().props.value).toBe("for bob")
})

it.each([
    ["does not exist", () => serveConversations()],
    [
        "is no longer yours",
        () => (server.graphql.Messages = () => graphqlError("FORBIDDEN")),
    ],
])("explains that a conversation %s (TC-M-C-14)", async (_name, arrange) => {
    arrange()
    open("/chats/c1")
    expect(
        await screen.findByText("This conversation isn't available.")
    ).toBeOnTheScreen()
    press("Back to chats")
    expect(
        await screen.findByRole("header", { name: "Chats" })
    ).toBeOnTheScreen()
})
