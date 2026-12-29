/**
 * Mobile sign-in (TC-M-L-01 to TC-M-L-09)
 *
 * Runs the real screens, router, Better Auth client and query cache. Only the
 * edges of the app are faked: fetch, the browser, SecureStore and the socket.
 */

import { render } from "@testing-library/react-native"
import { ExpoRoot } from "expo-router"
import {
    act,
    cleanup,
    fireEvent,
    getMockContext,
    screen,
    waitFor,
} from "expo-router/testing-library"
import * as WebBrowser from "expo-web-browser"
import { io } from "socket.io-client"

import { authClient } from "@/lib/auth"
import { clearSession, queryClient } from "@/lib/session"
import { chatStore } from "@/stores/chatStore"

const mockStorage = new Map<string, string>()
jest.mock("expo-secure-store", () => ({
    getItem: (key: string) => mockStorage.get(key) ?? null,
    setItem: (key: string, value: string) => void mockStorage.set(key, value),
    getItemAsync: async (key: string) => mockStorage.get(key) ?? null,
    setItemAsync: async (key: string, value: string) =>
        void mockStorage.set(key, value),
    deleteItemAsync: async (key: string) => void mockStorage.delete(key),
}))

jest.mock("expo-web-browser", () => ({
    openAuthSessionAsync: jest.fn(),
    dismissAuthSession: jest.fn(),
}))

type Handler = (...args: unknown[]) => void
const mockHandlers = new Map<string, Handler>()
const mockDisconnect = jest.fn()
jest.mock("socket.io-client", () => ({
    io: jest.fn(() => ({
        on: (event: string, handler: Handler) =>
            mockHandlers.set(event, handler),
        disconnect: mockDisconnect,
    })),
}))

const TOKEN = "better-auth.session_token"
const NOT_SIGNED_IN = "Sign in to start chatting"
const NETWORK_ERROR = "Can't reach Ping. Check your connection and try again."

const users = {
    alice: { id: "alice", name: "Alice Chen", email: "alice@test.com" },
    bob: { id: "bob", name: "Bob Lin", email: "bob@test.com" },
}

/** Requests the app sent, and how the fake server answers them */
let requests: { path: string; headers: Headers; init: RequestInit }[]
let server: {
    offline: boolean
    graphql: () => Response
}

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    })

function sessionFor(headers: Headers) {
    const name = headers.get("cookie")?.match(/session_token=(\w+)/)?.[1]
    const user = users[name as keyof typeof users]
    if (!user) return null
    const now = new Date().toISOString()
    return {
        user: { ...user, image: null, createdAt: now, updatedAt: now },
        session: {
            id: `session-${user.id}`,
            token: user.id,
            userId: user.id,
            expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        },
    }
}

const fakeFetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = new URL(String(input)).pathname
    const headers = new Headers(init.headers)
    requests.push({ path, headers, init })
    if (server.offline) throw new TypeError("Network request failed")

    if (path.endsWith("/get-session")) return json(sessionFor(headers))
    if (path.endsWith("/sign-in/social"))
        return json({ url: "https://github.com/login", redirect: true })
    if (path.endsWith("/sign-out")) return json({ success: true })
    if (path.endsWith("/graphql")) return server.graphql()
    return json({}, 404)
}

const sent = (path: string) => requests.filter((r) => r.path.endsWith(path))

function saveSession(name: keyof typeof users) {
    mockStorage.set("ping_cookie", JSON.stringify({ [TOKEN]: { value: name } }))
}

/** What the browser hands back after a finished sign-in */
function browserReturns(name: keyof typeof users) {
    const cookie = encodeURIComponent(`${TOKEN}=${name}; Path=/; HttpOnly`)
    jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValue({
        type: "success",
        url: `ping://auth/callback?cookie=${cookie}`,
    })
}

/** Like renderRouter, which would switch to fake timers and stall the requests */
function open(initialUrl = "/") {
    process.env.EXPO_ROUTER_IMPORT_MODE = "sync"
    render(<ExpoRoot context={getMockContext("./app")} location={initialUrl} />)
}
const press = (name: string | RegExp) =>
    fireEvent.press(screen.getByRole("button", { name }))
const openProfile = async () => {
    fireEvent.press(await screen.findByRole("button", { name: /^Profile/ }))
    return screen.findByRole("button", { name: "Sign out" })
}

beforeEach(async () => {
    jest.clearAllMocks()
    mockStorage.clear()
    mockHandlers.clear()
    requests = []
    server = {
        offline: false,
        graphql: () => json({ data: { conversations: [] } }),
    }
    jest.mocked(fetch).mockImplementation(fakeFetch)
    await clearSession()
    // The session has not been checked yet when the app starts
    const session = authClient.$store.atoms.session
    session?.set({ ...session.get(), isPending: true })
    requests = []
})

afterEach(() => {
    cleanup()
    // Its cleanup timers would keep Jest running
    queryClient.clear()
})

describe("signed out (TC-M-L-01)", () => {
    it.each(["/", "/profile"])("shows sign-in instead of %s", async (url) => {
        open(url)
        expect(await screen.findByText(NOT_SIGNED_IN)).toBeOnTheScreen()
        expect(screen.queryByText("No conversations yet")).toBeNull()
        expect(screen.queryByText("Sign out")).toBeNull()
        expect(sent("/graphql")).toHaveLength(0)
        expect(io).not.toHaveBeenCalled()
    })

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

        const cookie = expect.stringContaining(`${TOKEN}=alice`)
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
        expect(mockDisconnect).toHaveBeenCalled()
        expect(queryClient.getQueryCache().getAll()).toEqual([])
        expect(chatStore.state.draftMessages).toEqual({})
        expect([...mockStorage.values()].join()).not.toMatch(/alice/i)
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

    const unauthenticated = () =>
        json({
            errors: [
                {
                    message: "Not authenticated",
                    extensions: { code: "UNAUTHENTICATED" },
                },
            ],
        })

    it("returns to sign-in when GraphQL rejects the session", async () => {
        server.graphql = unauthenticated
        open()
        expect(await screen.findByText(NOT_SIGNED_IN)).toBeOnTheScreen()
        expect(mockStorage.get("ping_cookie")).toBe("{}")
    })

    it("returns to sign-in when the socket rejects the session", async () => {
        open()
        await waitFor(() =>
            expect(mockHandlers.has("connect_error")).toBe(true)
        )
        act(() =>
            mockHandlers.get("connect_error")?.(
                new Error("Unauthorized: Invalid session")
            )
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
        server.graphql = graphql
        open()
        expect(
            await screen.findByRole(
                "button",
                { name: "Try again" },
                { timeout: 6000 } // After the automatic retries
            )
        ).toBeOnTheScreen()
        act(() => mockHandlers.get("connect_error")?.(new Error("timeout")))
        expect(screen.queryByText(NOT_SIGNED_IN)).toBeNull()

        server.graphql = () => json({ data: { conversations: [] } })
        press("Try again")
        expect(
            await screen.findByText("No conversations yet")
        ).toBeOnTheScreen()
    })
})

describe("callback link (TC-M-L-09)", () => {
    it("does not sign in with a cookie from the link", async () => {
        const cookie = encodeURIComponent(`${TOKEN}=bob`)
        open(`/auth/callback?cookie=${cookie}&code=1`)
        expect(await screen.findByText(NOT_SIGNED_IN)).toBeOnTheScreen()
        expect(mockStorage.get("ping_cookie") ?? "").not.toContain("bob")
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
