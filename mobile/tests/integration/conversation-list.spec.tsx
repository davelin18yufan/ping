/** Conversation list (TC-M-C-01 to TC-M-C-04) */

import { act, screen, waitFor, within } from "expo-router/testing-library"

import {
    json,
    open,
    press,
    receive,
    saveSession,
    sent,
    server,
} from "../helpers/app"
import {
    at,
    broadcast,
    chatUser,
    makeConversation,
    makeMessage,
    serveConversations,
} from "../helpers/chat"

beforeEach(() => saveSession("alice"))

const rows = () =>
    screen
        .getAllByTestId("conversation-row")
        .map((row) => row.props.accessibilityLabel as string)

const withLast = (id: string, minute: number, overrides = {}) =>
    makeConversation({
        id,
        type: "GROUP",
        name: id,
        lastMessage: makeMessage({ conversationId: id, createdAt: at(minute) }),
        ...overrides,
    })

it("shows each conversation, pinned ones first (TC-M-C-01)", async () => {
    serveConversations(
        makeConversation({
            unreadCount: 120,
            lastMessage: makeMessage({ content: "see you" }),
            participants: [
                { ...makeConversation().participants[0]! },
                {
                    ...makeConversation().participants[1]!,
                    user: chatUser("bob", { isOnline: true }),
                },
            ],
        }),
        withLast("Pinned", -60, { pinnedAt: at(0) })
    )
    open()
    expect(await screen.findByText("Bob Lin")).toBeOnTheScreen()
    expect(screen.getByText("see you")).toBeOnTheScreen()
    expect(screen.getAllByText("3/5")).toHaveLength(2)
    expect(screen.getByText("99+")).toBeOnTheScreen()
    expect(screen.getByText("BL")).toBeOnTheScreen()
    expect(screen.getByText("Bob: hello")).toBeOnTheScreen()
    expect(rows()).toEqual([
        "Pinned, Bob: hello, 3/5, pinned",
        "Bob Lin, see you, 3/5, online, 120 unread",
    ])
})

it("shortens long names (TC-M-C-01)", async () => {
    const name = "A very long group name ".repeat(6)
    serveConversations(makeConversation({ type: "GROUP", name }))
    open()
    expect((await screen.findByText(name)).props.numberOfLines).toBe(1)
})

it("tells loading, empty and failed apart (TC-M-C-02)", async () => {
    let answer = (_response: Response) => {}
    server.graphql.Conversations = () =>
        new Promise((resolve) => (answer = resolve))
    open()
    expect(
        await screen.findByLabelText("Loading conversations")
    ).toBeOnTheScreen()
    await waitFor(() => expect(sent("Conversations")).toHaveLength(1))
    await act(async () => answer(json({ errors: [{ message: "Boom" }] })))

    expect(await screen.findByRole("alert")).toBeOnTheScreen()
    expect(screen.queryByText("Boom")).toBeNull()
    expect(screen.queryByText("No conversations yet")).toBeNull()

    serveConversations()
    press("Try again")
    expect(await screen.findByText("No conversations yet")).toBeOnTheScreen()
})

it("reloads when pulled down, and keeps old data on failure (TC-M-C-02, TC-M-C-03)", async () => {
    serveConversations(makeConversation())
    open()
    await screen.findByText("Bob Lin")
    const control = () =>
        screen.getByTestId("conversation-list").props.refreshControl.props

    serveConversations(withLast("New group", 1))
    await act(async () => control().onRefresh())
    expect(await screen.findByText("New group")).toBeOnTheScreen()
    await waitFor(() => expect(control().refreshing).toBe(false))

    server.graphql.Conversations = () => json({ errors: [{ message: "Boom" }] })
    await act(async () => control().onRefresh())
    await waitFor(() => expect(control().refreshing).toBe(false))
    expect(screen.getByText("New group")).toBeOnTheScreen()
})

it("updates live (TC-M-C-04)", async () => {
    serveConversations(withLast("First", 2), withLast("Second", 1))
    open()
    await screen.findByText("First")

    await receive(
        "message:new",
        broadcast(
            makeMessage({
                id: "new",
                conversationId: "Second",
                content: "news",
                createdAt: at(3),
            })
        )
    )
    expect(rows()[0]).toBe("Second, Bob: news, 3/5, 1 unread")
})

it("shows who is online live (TC-M-C-04)", async () => {
    serveConversations(makeConversation())
    open()
    const row = await screen.findByTestId("conversation-row")
    expect(within(row).queryByLabelText("Status: online")).toBeNull()

    await receive("presence:changed", { userId: "bob", isOnline: true })
    expect(rows()[0]).toContain("online")
    await receive("presence:changed", { userId: "bob", isOnline: false })
    expect(rows()[0]).not.toContain("online")
})

it("reloads the list for an unknown conversation (TC-M-C-04)", async () => {
    open()
    await screen.findByText("No conversations yet")
    serveConversations(makeConversation())
    await receive("message:new", broadcast(makeMessage()))
    expect(await screen.findByText("Bob Lin")).toBeOnTheScreen()
})
