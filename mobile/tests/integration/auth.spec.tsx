/**
 * Mobile sign-in (TC-M-L-01 to TC-M-L-09)
 *
 * Runs the real screens, router, Better Auth client and query cache. Only the
 * edges of the app are faked: fetch, the browser, SecureStore and the socket.
 */

import { fireEvent, screen, waitFor } from "expo-router/testing-library"
import * as WebBrowser from "expo-web-browser"
import { io } from "socket.io-client"

import { queryClient } from "@/lib/session"
import { chatStore } from "@/stores/chatStore"

import {
    NOT_SIGNED_IN,
    SESSION_COOKIE,
    graphqlError,
    json,
    open,
    press,
    receive,
    saveSession,
    sent,
    server,
    type UserId,
} from "../helpers/app"
import { sockets, storage } from "../helpers/edges"

const NETWORK_ERROR = "Can't reach Ping. Check your connection and try again."

/** What the browser hands back after a finished sign-in */
function browserReturns(name: UserId) {
    const cookie = encodeURIComponent(
        `${SESSION_COOKIE}=${name}; Path=/; HttpOnly`
    )
    jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValue({
        type: "success",
        url: `ping://auth/callback?cookie=${cookie}`,
    })
}

const openProfile = async () => {
    fireEvent.press(await screen.findByRole("button", { name: /^Profile/ }))
    return screen.findByRole("button", { name: "Sign out" })
}

describe("signed out (TC-M-L-01)", () => {
    it.each(["/", "/profile", "/chats/abc"])(
        "shows sign-in instead of %s",
        async (url) => {
            open(url)
            expect(await screen.findByText(NOT_SIGNED_IN)).toBeOnTheScreen()
            expect(screen.queryByText("No conversations yet")).toBeNull()
            expect(screen.queryByText("Sign out")).toBeNull()
            expect(sent("/graphql")).toHaveLength(0)
            expect(io).not.toHaveBeenCalled()
        }
    )

    it("does not flash the sign-in screen while checking", async () => {
        saveSession("alice")
        open()
        expect(screen.queryByText(NOT_SIGNED_IN)).toBeNull()
        await screen.findByText("No conversations yet")
    })
})

describe("signed in (TC-M-L-02)", () => {
    beforeEach(() => saveSession("alice"))

    it("opens the conversation list", async () => {
        open()
        expect(
            await screen.findByText("No conversations yet")
        ).toBeOnTheScreen()
    })

    it("leaves the sign-in screen", async () => {
        open("/auth/login")
        expect(
            await screen.findByText("No conversations yet")
        ).toBeOnTheScreen()
        expect(screen.queryByText(NOT_SIGNED_IN)).toBeNull()
    })
})

describe("signing in", () => {
    it.each(["Google", "GitHub"])(
        "opens conversations after %s (TC-M-L-03)",
        async (provider) => {
            browserReturns("alice")
            open()
            await screen.findByText(NOT_SIGNED_IN)
            press(`Continue with ${provider}`)

            expect(
                await screen.findByText("No conversations yet")
            ).toBeOnTheScreen()
            expect(String(sent("/sign-in/social")[0]?.init.body)).toContain(
                provider.toLowerCase()
            )
        }
    )

    it("sends one request for repeated taps (TC-M-L-03)", async () => {
        jest.mocked(WebBrowser.openAuthSessionAsync).mockReturnValue(
            new Promise(() => {})
        )
        open()
        await screen.findByText(NOT_SIGNED_IN)
        press("Continue with GitHub")
        press("Continue with GitHub")
        press("Continue with Google")
        await waitFor(() =>
            expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalled()
        )
        expect(sent("/sign-in/social")).toHaveLength(1)
        expect(
            screen.getByRole("button", { name: "Continue with Google" })
        ).toBeDisabled()
    })

    it("shows no error when the browser is closed (TC-M-L-04)", async () => {
        jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValue({
            type: WebBrowser.WebBrowserResultType?.CANCEL ?? "cancel",
        } as never)
        open()
        await screen.findByText(NOT_SIGNED_IN)
        press("Continue with GitHub")
        await waitFor(() =>
            expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalled()
        )
        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Continue with GitHub" })
            ).toBeEnabled()
        )
        expect(screen.queryByRole("alert")).toBeNull()
    })

    it("explains a network failure and can retry (TC-M-L-05)", async () => {
        open()
        await screen.findByText(NOT_SIGNED_IN)
        server.offline = true
        press("Continue with GitHub")
        expect(await screen.findByText(NETWORK_ERROR)).toBeOnTheScreen()
        expect(screen.queryByText(/Network request failed/)).toBeNull()

        server.offline = false
        browserReturns("alice")
        press("Continue with GitHub")
        expect(
            await screen.findByText("No conversations yet")
        ).toBeOnTheScreen()
    })
})

describe("requests carry the session (TC-M-L-06)", () => {
    it("sends the cookie to GraphQL and the socket", async () => {
        saveSession("alice")
        open()
        await screen.findByText("No conversations yet")

        const cookie = expect.stringContaining(`${SESSION_COOKIE}=alice`)
        const { headers, init } = sent("/graphql")[0]!
        expect(headers.get("cookie")).toEqual(cookie)
        expect(headers.has("authorization")).toBe(false)
        // Otherwise the platform adds its own, possibly outdated, cookie
        expect(init.credentials).toBe("omit")

        await waitFor(() => expect(io).toHaveBeenCalledTimes(1))
        expect(io).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ extraHeaders: { Cookie: cookie } })
        )
    })
})

describe("signing out (TC-M-L-07)", () => {
    beforeEach(() => saveSession("alice"))

    async function expectSignedOut() {
        expect(await screen.findByText(NOT_SIGNED_IN)).toBeOnTheScreen()
        expect(sockets.at(-1)?.disconnect).toHaveBeenCalled()
        expect(queryClient.getQueryCache().getAll()).toEqual([])
        expect(chatStore.state.draftMessages).toEqual({})
        expect([...storage.values()].join()).not.toMatch(/alice/i)
    }

    it("clears everything on the device", async () => {
        open()
        chatStore.setState((s) => ({ ...s, draftMessages: { c1: "hi" } }))
        await openProfile()
        press("Sign out")
        await expectSignedOut()
        expect(sent("/sign-out")).toHaveLength(1)
    })

    it("also works offline", async () => {
        open()
        await openProfile()
        await waitFor(() => expect(io).toHaveBeenCalled())
        server.offline = true
        press("Sign out")
        await expectSignedOut()
    })

    it("does not show the previous account's data", async () => {
        open()
        expect(await openProfile()).toBeOnTheScreen()
        expect(screen.getByText("alice@test.com")).toBeOnTheScreen()
        press("Sign out")
        await screen.findByText(NOT_SIGNED_IN)

        browserReturns("bob")
        press("Continue with GitHub")
        await screen.findByText("No conversations yet")
        await openProfile()
        expect(screen.getByText("bob@test.com")).toBeOnTheScreen()
        expect(screen.queryByText("alice@test.com")).toBeNull()
    })
})

describe("expired session (TC-M-L-08)", () => {
    beforeEach(() => saveSession("alice"))

    it("returns to sign-in when GraphQL rejects the session", async () => {
        server.graphql.Conversations = () => graphqlError("UNAUTHENTICATED")
        open()
        expect(await screen.findByText(NOT_SIGNED_IN)).toBeOnTheScreen()
        expect(storage.get("ping_cookie")).toBe("{}")
    })

    it("returns to sign-in when the socket rejects the session", async () => {
        open()
        await waitFor(() => expect(sockets).toHaveLength(1))
        await receive(
            "connect_error",
            new Error("Unauthorized: Invalid session")
        )
        expect(await screen.findByText(NOT_SIGNED_IN)).toBeOnTheScreen()
    })

    it.each([
        ["a server error", () => json({}, 500)],
        [
            "a network error",
            () => {
                throw new TypeError("Network request failed")
            },
        ],
    ])("stays signed in after %s", async (_name, graphql) => {
        server.graphql.Conversations = graphql
        open()
        expect(
            await screen.findByRole(
                "button",
                { name: "Try again" },
                { timeout: 6000 } // After the automatic retries
            )
        ).toBeOnTheScreen()
        await receive("connect_error", new Error("timeout"))
        expect(screen.queryByText(NOT_SIGNED_IN)).toBeNull()

        server.graphql.Conversations = () =>
            json({ data: { conversations: [] } })
        press("Try again")
        expect(
            await screen.findByText("No conversations yet")
        ).toBeOnTheScreen()
    })
})

describe("callback link (TC-M-L-09)", () => {
    it("does not sign in with a cookie from the link", async () => {
        const cookie = encodeURIComponent(`${SESSION_COOKIE}=bob`)
        open(`/auth/callback?cookie=${cookie}&code=1`)
        expect(await screen.findByText(NOT_SIGNED_IN)).toBeOnTheScreen()
        expect(storage.get("ping_cookie") ?? "").not.toContain("bob")
    })

    it("keeps the current account when opened while signed in", async () => {
        saveSession("alice")
        open("/auth/callback?cookie=x")
        expect(
            await screen.findByText("No conversations yet")
        ).toBeOnTheScreen()
    })

    it("shows its own error text, not the text in the link", async () => {
        open("/auth/callback?error=denied&error_description=Call+555")
        expect(
            await screen.findByText("Sign-in didn't finish. Please try again.")
        ).toBeOnTheScreen()
        expect(screen.queryByText(/555|denied/)).toBeNull()
    })
})
