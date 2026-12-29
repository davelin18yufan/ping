/**
 * Runs the real app (screens, router, Better Auth client and query cache)
 * against a fake server.
 */

import { configure, render } from "@testing-library/react-native"
import { ExpoRoot } from "expo-router"
import {
    act,
    cleanup,
    fireEvent,
    getMockContext,
    screen,
    waitFor,
} from "expo-router/testing-library"
import { AppState, type AppStateStatus } from "react-native"

import { authClient } from "@/lib/auth"
import { clearSession, queryClient } from "@/lib/session"

import { sockets, storage } from "./edges"

// The first test of a file also compiles the app, which is slow without a cache
configure({ asyncUtilTimeout: 30_000 })

export const SESSION_COOKIE = "better-auth.session_token"
export const NOT_SIGNED_IN = "Sign in to start chatting"

export const users = {
    alice: { id: "alice", name: "Alice Chen", email: "alice@test.com" },
    bob: { id: "bob", name: "Bob Lin", email: "bob@test.com" },
}
export type UserId = keyof typeof users

interface SentRequest {
    path: string
    headers: Headers
    init: RequestInit
    /** Name of the GraphQL operation */
    operation?: string
    variables?: Record<string, unknown>
}

export const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    })

export const graphqlError = (code: string) =>
    json({ errors: [{ message: code, extensions: { code } }] })

type Resolver = (
    variables: Record<string, unknown>
) => Response | Promise<Response>

/** How the fake server answers. Reset before every test. */
export const server = {
    offline: false,
    requests: [] as SentRequest[],
    /** Answers by GraphQL operation name */
    graphql: {} as Record<string, Resolver>,
}

/** Requests whose path or GraphQL operation has this name */
export const sent = (name: string) =>
    server.requests.filter(
        ({ path, operation }) => path.endsWith(name) || operation === name
    )

function sessionFor(headers: Headers) {
    const id = headers.get("cookie")?.match(/session_token=(\w+)/)?.[1]
    const user = users[id as UserId]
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

async function fakeFetch(input: RequestInfo | URL, init: RequestInit = {}) {
    const path = new URL(String(input)).pathname
    const headers = new Headers(init.headers)
    const isGraphQL = path.endsWith("/graphql")
    const { query, variables = {} } = isGraphQL
        ? JSON.parse(String(init.body))
        : {}
    const operation = query?.match(/(?:query|mutation) (\w+)/)?.[1]
    server.requests.push({ path, headers, init, operation, variables })
    if (server.offline) throw new TypeError("Network request failed")

    if (path.endsWith("/get-session")) return json(sessionFor(headers))
    if (path.endsWith("/sign-in/social"))
        return json({ url: "https://github.com/login", redirect: true })
    if (path.endsWith("/sign-out")) return json({ success: true })
    return server.graphql[operation]?.(variables) ?? json({}, 404)
}

export function saveSession(id: UserId) {
    storage.set(
        "ping_cookie",
        JSON.stringify({ [SESSION_COOKIE]: { value: id } })
    )
}

/** Like renderRouter, which would switch to fake timers and stall the requests */
export function open(initialUrl = "/") {
    process.env.EXPO_ROUTER_IMPORT_MODE = "sync"
    render(<ExpoRoot context={getMockContext("./app")} location={initialUrl} />)
}

export const press = (name: string | RegExp) =>
    fireEvent.press(screen.getByRole("button", { name }))

/** React Query tells the screens about changes one tick later */
const realSetTimeout = setTimeout
const nextTick = () => new Promise((resolve) => realSetTimeout(resolve, 5))

/** Deliver an event on the newest connection */
export async function receive(event: string, ...args: unknown[]) {
    // Fake timers are only turned on after connecting, and would block waitFor
    if (sockets.length === 0)
        await waitFor(() => expect(sockets).not.toHaveLength(0))
    await act(async () => {
        sockets.at(-1)?.receive(event, ...args)
        await nextTick()
    })
}

const appStateListeners = new Set<(state: AppStateStatus) => void>()

export const setAppState = (state: AppStateStatus) =>
    act(async () => {
        AppState.currentState = state
        for (const listener of [...appStateListeners]) listener(state)
        await nextTick()
    })

beforeEach(async () => {
    jest.clearAllMocks()
    storage.clear()
    sockets.length = 0
    AppState.currentState = "active"
    appStateListeners.clear()
    jest.mocked(AppState.addEventListener).mockImplementation(
        (_event, listener) => {
            appStateListeners.add(listener)
            return { remove: () => appStateListeners.delete(listener) }
        }
    )
    server.offline = false
    server.graphql = {
        Conversations: () => json({ data: { conversations: [] } }),
        MarkMessagesAsRead: () => json({ data: { markMessagesAsRead: true } }),
    }
    jest.mocked(fetch).mockImplementation(fakeFetch)
    await clearSession()
    // The session has not been checked yet when the app starts
    const session = authClient.$store.atoms.session
    session?.set({ ...session.get(), isPending: true })
    server.requests = []
})

let isClockFake = false

/**
 * Control timers for the rest of the test. React keeps its own clock, because
 * it does not expect time to go back afterwards.
 */
export function fakeClock() {
    jest.useFakeTimers({
        doNotFake: [
            "nextTick",
            "performance",
            "queueMicrotask",
            "setImmediate",
        ],
    })
    isClockFake = true
}

afterEach(async () => {
    if (isClockFake) {
        // Work that is still waiting would otherwise be lost, and block the next test
        await act(async () => jest.runOnlyPendingTimers())
        jest.useRealTimers()
        isClockFake = false
    }
    cleanup()
    // Its cleanup timers would keep Jest running
    queryClient.clear()
})
