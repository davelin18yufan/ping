/** Connection and app lifecycle (TC-M-C-15 to TC-M-C-18) */

import { act, screen, waitFor } from "expo-router/testing-library"
import { AccessibilityInfo } from "react-native"

import { open, receive, saveSession, sent, setAppState } from "../helpers/app"
import {
    broadcast,
    makeConversation,
    makeMessage,
    serveConversations,
    serveMessages,
} from "../helpers/chat"
import { sockets } from "../helpers/edges"

beforeEach(() => {
    saveSession("alice")
    serveConversations(makeConversation())
    serveMessages(makeMessage())
})
afterEach(() => jest.useRealTimers())

const emitted = (event: string) =>
    sockets.at(-1)!.emit.mock.calls.filter(([name]) => name === event)
const openRoom = async () => {
    open("/chats/c1")
    await screen.findByText("hello")
    await waitFor(() => expect(sockets).toHaveLength(1))
}

it("reports being away and coming back (TC-M-C-15)", async () => {
    await openRoom()
    await setAppState("background")
    expect(emitted("user:away")).toHaveLength(1)

    jest.useFakeTimers()
    await act(async () => jest.advanceTimersByTime(90_000))
    expect(emitted("heartbeat")).toHaveLength(0)

    await setAppState("active")
    expect(emitted("heartbeat")).toHaveLength(1)
    await act(async () => jest.advanceTimersByTime(60_000))
    expect(emitted("heartbeat")).toHaveLength(3)
    jest.useRealTimers()

    await waitFor(() => expect(sent("Messages")).toHaveLength(2))
    expect(sent("Conversations")).toHaveLength(2)
})

it("does not treat a short interruption as being away (TC-M-C-15)", async () => {
    await openRoom()
    await setAppState("inactive")
    await setAppState("active")
    expect(emitted("user:away")).toHaveLength(0)
    expect(sent("Messages")).toHaveLength(1)
})

it("reconnects when coming back without a connection (TC-M-C-15)", async () => {
    await openRoom()
    await setAppState("background")
    sockets[0]!.connected = false
    await setAppState("active")
    expect(sockets[0]!.connect).toHaveBeenCalledTimes(1)
})

it("catches up after reconnecting and says when offline (TC-M-C-16)", async () => {
    await openRoom()
    await receive("connect")
    expect(screen.queryByText("Reconnecting…")).toBeNull()
    await receive("disconnect", "transport close")
    expect(screen.getAllByText("Reconnecting…")).not.toHaveLength(0)
    await receive("connect")
    expect(screen.queryByText("Reconnecting…")).toBeNull()

    serveMessages(makeMessage(), makeMessage({ id: "2", content: "missed" }))
    await receive("sync:required", { conversationIds: ["c1"] })
    expect(await screen.findByText("missed")).toBeOnTheScreen()
})

it("handles each event once after reopening and reconnecting (TC-M-C-17)", async () => {
    await openRoom()
    screen.unmount()
    open("/")
    await screen.findByText("Bob Lin")
    await waitFor(() => expect(sockets).toHaveLength(2))
    expect(sockets[0]!.disconnect).toHaveBeenCalled()
    await receive("disconnect", "transport close")
    await receive("connect")

    await receive("message:new", broadcast(makeMessage({ id: "new" })))
    expect(screen.getByLabelText(/, 1 unread$/)).toBeOnTheScreen()
})

it("announces new messages in the open conversation (TC-M-C-18)", async () => {
    await openRoom()
    const announce = jest.mocked(AccessibilityInfo.announceForAccessibility)
    const event = broadcast(makeMessage({ id: "new", content: "psst" }))
    await receive("message:new", event)
    await receive("message:new", event)
    expect(announce.mock.calls).toEqual([["Bob Lin: psst"]])
})

it("names every button and makes it large enough (TC-M-C-18)", async () => {
    await openRoom()
    const buttons = screen.getAllByRole("button")
    expect(buttons.length).toBeGreaterThan(0)
    for (const button of buttons) {
        expect(button).toHaveAccessibleName()
        expect(button.props.className).toMatch(/min-h-1[1-9]|h-1[1-9]/)
    }
})
