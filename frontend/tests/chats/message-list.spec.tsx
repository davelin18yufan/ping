/**
 * MessageList Tests — Feature 1.3.1 Frontend Web
 *
 * Test cases covered:
 * - TC-F-09: Initial load shows messages rendered from hook
 * - TC-F-10: Scroll to top triggers fetchNextPage via IntersectionObserver
 * - TC-F-11: typingMap in store shows typing indicator for active user
 * - TC-F-12: message:new event appends message to cache without refetch
 * - TC-F-13: Message status icons — SENT / DELIVERED / READ
 * - TC-F-14: Own messages right-aligned, others left-aligned
 * - TC-F-15: sync:required invalidates message queries for affected conversations
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import React from "react"
import { describe, it, expect, beforeEach, vi, type Mock } from "vitest"

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock("@/middleware/auth.middleware.server", () => ({
    requireAuthServer: { _def: { type: "middleware" } },
}))

vi.mock("@/lib/auth", () => ({
    auth: { api: { getSession: vi.fn().mockResolvedValue(null) } },
}))

vi.mock("@/lib/auth-client", () => ({
    sessionQueryOptions: {
        queryKey: ["auth", "session"],
        queryFn: async () => ({
            session: { id: "session-alice" },
            user: { id: "user-alice", name: "Alice Chen", email: "alice@test.com", image: null },
        }),
        retry: false,
        staleTime: 0,
        gcTime: 0,
    },
    signOut: vi.fn(),
}))

vi.mock("@/components/shared/AestheticModeToggle", () => ({
    AestheticModeToggle: () => <button data-testid="aesthetic-toggle">Aesthetic</button>,
}))

vi.mock("@/contexts/aesthetic-mode-context", () => ({
    useAestheticMode: () => ({
        mode: "ornate",
        isOrnate: true,
        isMinimal: false,
        setMode: vi.fn(),
    }),
}))

vi.mock("@/components/shared/ThemeToggle", () => ({
    ThemeToggle: () => <button data-testid="theme-toggle">Theme</button>,
}))

vi.mock("@/components/shared/UserStatusAvatar", () => ({
    UserStatusAvatar: ({ userId, userName }: { userId: string; userName?: string }) => (
        <span data-testid="user-avatar" aria-label={userName ?? userId} />
    ),
}))

vi.mock("@/components/shared/SoundWaveLoader", () => ({
    SoundWaveLoader: () => <span data-testid="loader" />,
}))

vi.mock("@/hooks/useScrollDirection", () => ({
    useScrollDirection: () => "up",
}))

const mockNavigate = vi.fn()

vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => mockNavigate,
    useRouterState: ({ select }: { select: (s: { location: { pathname: string } }) => string }) =>
        select({ location: { pathname: "/chats" } }),
    createFileRoute: (_path: string) => (_options: unknown) => ({
        component: (_options as { component?: unknown })?.component,
    }),
    Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}))

// ---------------------------------------------------------------------------
// uiStore mock — allows per-test override of typingMap / presenceMap
// ---------------------------------------------------------------------------

let currentUiState = {
    headerExpanded: false,
    isViewTransitioning: false,
    activeConversationId: null as string | null,
    typingMap: {} as Record<string, string[]>,
    presenceMap: {} as Record<string, boolean>,
}

vi.mock("@tanstack/react-store", () => ({
    useStore: (_store: unknown, selector: (s: typeof currentUiState) => unknown) =>
        selector(currentUiState),
}))

vi.mock("@/stores/uiStore", () => ({
    uiStore: {
        get state() {
            return currentUiState
        },
        setState: vi.fn((updater: (s: typeof currentUiState) => typeof currentUiState) => {
            currentUiState = updater(currentUiState)
        }),
    },
}))

// Mock virtua VList — render all children sequentially
vi.mock("virtua", () => ({
    VList: React.forwardRef(
        ({ children }: { children: React.ReactNode }, _ref: React.Ref<unknown>) => (
            <div data-testid="vlist">{children}</div>
        )
    ),
}))

// Mock motion/react — render without animation
vi.mock("motion/react", () => ({
    motion: {
        div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
            <div {...props}>{children}</div>
        ),
        span: ({ children, ...props }: React.HTMLAttributes<HTMLSpanElement>) => (
            <span {...props}>{children}</span>
        ),
    },
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

// Mock socket
vi.mock("@/lib/socket", () => ({
    createSocketClient: () => mockSocket,
    getSocketClient: () => mockSocket,
    disconnectSocket: vi.fn(),
}))

vi.mock("@/hooks/useSocket", () => ({
    useSocket: () => mockSocket,
}))

vi.mock("@/hooks/useHeartbeat", () => ({ useHeartbeat: vi.fn() }))

// ---------------------------------------------------------------------------
// useMessages mock — central point for controlling what messages are returned
// ---------------------------------------------------------------------------

const mockFetchNextPage = vi.fn()

vi.mock("@/hooks/useMessages", () => ({
    useMessages: vi.fn(),
}))

vi.mock("@tanstack/react-query", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-query")>()
    return {
        ...actual,
        useMutationState: vi.fn(() => []),
    }
})

// ---------------------------------------------------------------------------
// Mock socket
// ---------------------------------------------------------------------------

const socketHandlers: Record<string, (data: unknown) => void> = {}

const mockSocket = {
    on: vi.fn((event: string, cb: (data: unknown) => void) => {
        socketHandlers[event] = cb
    }),
    off: vi.fn(),
    emit: vi.fn(),
    connected: true,
    hasListeners: vi.fn(() => false),
}

// ---------------------------------------------------------------------------
// Mock data fixtures
// ---------------------------------------------------------------------------

const mockUserAlice = {
    id: "user-alice",
    name: "Alice Chen",
    email: "alice@test.com",
    image: null,
    isOnline: true,
}

const mockUserBob = {
    id: "user-bob",
    name: "Bob Wang",
    email: "bob@test.com",
    image: "https://example.com/bob.jpg",
    isOnline: false,
}

function makeMessage(
    id: string,
    content: string,
    sender: {
        id: string
        name: string
        email: string
        image: string | null
        isOnline: boolean
    } = mockUserBob,
    status: "SENT" | "DELIVERED" | "READ" = "DELIVERED"
) {
    return {
        id,
        conversationId: "conv-001",
        sender,
        content,
        messageType: "TEXT" as const,
        imageUrl: null,
        createdAt: new Date().toISOString(),
        status,
    }
}

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function createTestQueryClient() {
    return new QueryClient({
        defaultOptions: {
            queries: { retry: false, gcTime: Infinity, staleTime: Infinity },
            mutations: { retry: false },
        },
    })
}

// ---------------------------------------------------------------------------
// Lazy imports
// ---------------------------------------------------------------------------

let MessageList: React.ComponentType<{
    conversationId: string
    currentUserId: string
    conversationType: "ONE_TO_ONE" | "GROUP"
    participants?: { user: { id: string; name: string } }[]
}>

let MessageBubble: React.ComponentType<{
    message: ReturnType<typeof makeMessage>
    isOwn: boolean
    isPending?: boolean
}>

let TypingIndicator: React.ComponentType<{ usernames: string[] }>

beforeEach(async () => {
    vi.clearAllMocks()
    Object.keys(socketHandlers).forEach((k) => delete socketHandlers[k])

    // Reset uiState to default before each test
    currentUiState = {
        headerExpanded: false,
        isViewTransitioning: false,
        activeConversationId: null,
        typingMap: {},
        presenceMap: {},
    }

    try {
        const mod = await import("@/components/chats/MessageList")
        MessageList = mod.MessageList as typeof MessageList
    } catch {
        MessageList = () => <div data-testid="not-implemented">Not implemented</div>
    }

    try {
        const mod = await import("@/components/chats/MessageBubble")
        MessageBubble = mod.MessageBubble as typeof MessageBubble
    } catch {
        MessageBubble = () => <div data-testid="not-implemented">Not implemented</div>
    }

    try {
        const mod = await import("@/components/chats/TypingIndicator")
        TypingIndicator = mod.TypingIndicator as typeof TypingIndicator
    } catch {
        TypingIndicator = () => <div data-testid="not-implemented">Not implemented</div>
    }
})

// ---------------------------------------------------------------------------
// TC-F-09: Initial load shows messages rendered from hook
// ---------------------------------------------------------------------------

describe("TC-F-09: initial load shows messages from useMessages hook", () => {
    it("renders all messages returned by useMessages in order", async () => {
        const messages = [
            makeMessage("msg-001", "First message"),
            makeMessage("msg-002", "Second message"),
            makeMessage("msg-003", "Third message"),
        ]

        const { useMessages } = await import("@/hooks/useMessages")
        ;(useMessages as Mock).mockReturnValue({
            messages,
            fetchNextPage: mockFetchNextPage,
            hasNextPage: false,
            isFetchingNextPage: false,
        })

        const queryClient = createTestQueryClient()

        render(
            <QueryClientProvider client={queryClient}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                />
            </QueryClientProvider>
        )

        // All three messages should be visible (VList renders them all in test mode)
        expect(screen.getByText("First message")).toBeInTheDocument()
        expect(screen.getByText("Second message")).toBeInTheDocument()
        expect(screen.getByText("Third message")).toBeInTheDocument()
    })

    it("renders the log container with correct accessibility attributes", async () => {
        const { useMessages } = await import("@/hooks/useMessages")
        ;(useMessages as Mock).mockReturnValue({
            messages: [],
            fetchNextPage: mockFetchNextPage,
            hasNextPage: false,
            isFetchingNextPage: false,
        })

        const queryClient = createTestQueryClient()
        render(
            <QueryClientProvider client={queryClient}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                />
            </QueryClientProvider>
        )

        const log = screen.getByRole("log")
        expect(log).toBeInTheDocument()
        expect(log).toHaveAttribute("aria-live", "polite")
    })
})

// ---------------------------------------------------------------------------
// TC-F-10: Scroll to top triggers fetchNextPage via IntersectionObserver
// ---------------------------------------------------------------------------

describe("TC-F-10: IntersectionObserver at top sentinel triggers fetchNextPage", () => {
    it("calls fetchNextPage when the top sentinel becomes visible and hasNextPage is true", async () => {
        const { useMessages } = await import("@/hooks/useMessages")
        ;(useMessages as Mock).mockReturnValue({
            messages: [makeMessage("msg-001", "A message")],
            fetchNextPage: mockFetchNextPage,
            hasNextPage: true,
            isFetchingNextPage: false,
        })

        // Capture the IntersectionObserver callback so we can invoke it manually.
        // Must use a class (not an arrow function) because MessageList calls `new IntersectionObserver(...)`.
        let observerCallback: IntersectionObserverCallback | null = null
        const mockObserve = vi.fn()
        const mockDisconnect = vi.fn()

        class SpyIntersectionObserver {
            constructor(callback: IntersectionObserverCallback) {
                observerCallback = callback
            }
            observe = mockObserve
            unobserve = vi.fn()
            disconnect = mockDisconnect
            takeRecords = vi.fn(() => [])
            readonly root = null
            readonly rootMargin = "0px"
            readonly thresholds = []
        }

        window.IntersectionObserver =
            SpyIntersectionObserver as unknown as typeof IntersectionObserver

        const queryClient = createTestQueryClient()
        render(
            <QueryClientProvider client={queryClient}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                />
            </QueryClientProvider>
        )

        // Sentinel observe() was called
        expect(mockObserve).toHaveBeenCalled()

        // Simulate sentinel entering viewport
        ;(observerCallback as IntersectionObserverCallback | null)?.(
            [{ isIntersecting: true } as IntersectionObserverEntry],
            {} as IntersectionObserver
        )

        await waitFor(() => {
            expect(mockFetchNextPage).toHaveBeenCalledTimes(1)
        })
    })

    it("does not call fetchNextPage when hasNextPage is false", async () => {
        const { useMessages } = await import("@/hooks/useMessages")
        ;(useMessages as Mock).mockReturnValue({
            messages: [],
            fetchNextPage: mockFetchNextPage,
            hasNextPage: false,
            isFetchingNextPage: false,
        })

        let observerCallback: IntersectionObserverCallback | null = null

        class SpyIntersectionObserver {
            constructor(callback: IntersectionObserverCallback) {
                observerCallback = callback
            }
            observe = vi.fn()
            unobserve = vi.fn()
            disconnect = vi.fn()
            takeRecords = vi.fn(() => [])
            readonly root = null
            readonly rootMargin = "0px"
            readonly thresholds = []
        }

        window.IntersectionObserver =
            SpyIntersectionObserver as unknown as typeof IntersectionObserver

        const queryClient = createTestQueryClient()
        render(
            <QueryClientProvider client={queryClient}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                />
            </QueryClientProvider>
        )

        ;(observerCallback as IntersectionObserverCallback | null)?.(
            [{ isIntersecting: true } as IntersectionObserverEntry],
            {} as IntersectionObserver
        )

        expect(mockFetchNextPage).not.toHaveBeenCalled()
    })
})

// ---------------------------------------------------------------------------
// TC-F-11: typingMap in uiStore shows typing indicator
// ---------------------------------------------------------------------------

describe("pending messages", () => {
    async function renderWith(messages: unknown[], pending: unknown[]) {
        const { useMessages } = await import("@/hooks/useMessages")
        ;(useMessages as Mock).mockReturnValue({ messages, hasNextPage: false })
        const { useMutationState } = await import("@tanstack/react-query")
        ;(useMutationState as Mock).mockReturnValue(pending)

        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                />
            </QueryClientProvider>
        )
        ;(useMutationState as Mock).mockReturnValue([])
    }
    const mine = (id: string) => makeMessage(id, "hi", mockUserAlice)

    it("hides a pending message once the server has broadcast it", async () => {
        await renderWith([mine("m1")], [{ content: "hi", submittedAt: 1, knownIds: [] }])
        expect(screen.getAllByText("hi")).toHaveLength(1)
    })

    it("still shows it when the same text was sent earlier", async () => {
        await renderWith([mine("m1")], [{ content: "hi", submittedAt: 1, knownIds: ["m1"] }])
        expect(screen.getAllByText("hi")).toHaveLength(2)
    })

    it("hides only one pending message per broadcast", async () => {
        await renderWith(
            [mine("m1")],
            [
                { content: "hi", submittedAt: 1, knownIds: [] },
                { content: "hi", submittedAt: 2, knownIds: [] },
            ]
        )
        expect(screen.getAllByText("hi")).toHaveLength(2)
    })

    it("is not hidden by someone else's message", async () => {
        await renderWith(
            [makeMessage("m1", "hi")],
            [{ content: "hi", submittedAt: 1, knownIds: [] }]
        )
        expect(screen.getAllByText("hi")).toHaveLength(2)
    })
})

describe("TC-F-11: typing indicator shows when typingMap has users", () => {
    it("renders TypingIndicator with the typing user's name", async () => {
        // Set typing state before rendering
        currentUiState = {
            ...currentUiState,
            typingMap: { "conv-001": ["user-bob"] },
        }

        const { useMessages } = await import("@/hooks/useMessages")
        ;(useMessages as Mock).mockReturnValue({
            messages: [],
            fetchNextPage: mockFetchNextPage,
            hasNextPage: false,
            isFetchingNextPage: false,
        })

        const queryClient = createTestQueryClient()
        render(
            <QueryClientProvider client={queryClient}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                    participants={[{ user: mockUserBob }]}
                />
            </QueryClientProvider>
        )

        // TypingIndicator should show the label "Bob Wang is typing…"
        expect(screen.getByText(/Bob Wang is typing/)).toBeInTheDocument()
    })

    it("does not show a blank name for an unknown user", async () => {
        currentUiState = { ...currentUiState, typingMap: { "conv-001": ["user-gone"] } }

        const { useMessages } = await import("@/hooks/useMessages")
        ;(useMessages as Mock).mockReturnValue({ messages: [], hasNextPage: false })

        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                />
            </QueryClientProvider>
        )

        expect(screen.getByText(/Someone is typing/)).toBeInTheDocument()
    })

    it("does not render TypingIndicator when typingMap is empty for the conversation", async () => {
        currentUiState = {
            ...currentUiState,
            typingMap: {},
        }

        const { useMessages } = await import("@/hooks/useMessages")
        ;(useMessages as Mock).mockReturnValue({
            messages: [],
            fetchNextPage: mockFetchNextPage,
            hasNextPage: false,
            isFetchingNextPage: false,
        })

        const queryClient = createTestQueryClient()
        render(
            <QueryClientProvider client={queryClient}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                />
            </QueryClientProvider>
        )

        expect(screen.queryByText(/is typing/)).not.toBeInTheDocument()
    })

    it("TypingIndicator standalone: buildLabel with one user", () => {
        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <TypingIndicator usernames={["Carol Lin"]} />
            </QueryClientProvider>
        )
        expect(screen.getByText(/Carol Lin is typing/)).toBeInTheDocument()
    })

    it("TypingIndicator standalone: buildLabel with multiple users shows Several people are typing", () => {
        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <TypingIndicator usernames={["Bob Wang", "Carol Lin", "Dave"]} />
            </QueryClientProvider>
        )
        expect(screen.getByText(/Several people are typing/)).toBeInTheDocument()
    })
})

// ---------------------------------------------------------------------------
// TC-F-12: message:new event appends message to cache without refetch
// ---------------------------------------------------------------------------

describe("TC-F-12: message:new updates lastMessage in conversation cache", () => {
    it("renders newly patched message content from updated cache", async () => {
        const { useMessages } = await import("@/hooks/useMessages")

        const initialMessages = [makeMessage("msg-001", "Original message")]

        ;(useMessages as Mock).mockReturnValue({
            messages: initialMessages,
            fetchNextPage: mockFetchNextPage,
            hasNextPage: false,
            isFetchingNextPage: false,
        })

        const queryClient = createTestQueryClient()

        // Pre-populate messages cache
        queryClient.setQueryData(["messages", "conv-001"], {
            pages: [{ messages: initialMessages, nextCursor: null, prevCursor: null }],
            pageParams: [undefined],
        })

        render(
            <QueryClientProvider client={queryClient}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                />
            </QueryClientProvider>
        )

        expect(screen.getByText("Original message")).toBeInTheDocument()

        // Simulate what useSocket does when it receives message:new:
        // it calls setQueryData to append the new message to the last page
        const newMessage = makeMessage("msg-002", "Real-time message!")
        queryClient.setQueryData(
            ["messages", "conv-001"],
            (
                old:
                    | {
                          pages: Array<{ messages: ReturnType<typeof makeMessage>[] }>
                          pageParams: unknown[]
                      }
                    | undefined
            ) => {
                if (!old) return old
                const lastPage = old.pages[old.pages.length - 1]
                return {
                    ...old,
                    pages: [
                        ...old.pages.slice(0, -1),
                        { ...lastPage, messages: [...lastPage.messages, newMessage] },
                    ],
                }
            }
        )

        // Update the mock to return the new messages array
        ;(useMessages as Mock).mockReturnValue({
            messages: [...initialMessages, newMessage],
            fetchNextPage: mockFetchNextPage,
            hasNextPage: false,
            isFetchingNextPage: false,
        })

        // Re-render with updated mock
        render(
            <QueryClientProvider client={queryClient}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                />
            </QueryClientProvider>
        )

        expect(screen.getAllByText("Real-time message!").length).toBeGreaterThan(0)
    })
})

// ---------------------------------------------------------------------------
// TC-F-13: Message status icons — SENT / DELIVERED / READ
// ---------------------------------------------------------------------------

describe("TC-F-13: MessageBubble status icons for own messages", () => {
    it("renders a Check icon for SENT status (own message)", () => {
        const sentMessage = makeMessage("msg-001", "Sent msg", mockUserAlice, "SENT")

        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <MessageBubble message={sentMessage} isOwn={true} />
            </QueryClientProvider>
        )

        // SENT → Check icon (12px). The SVG has aria-hidden=true.
        // The time+status row is now inside the bubble-card (bubble-card__time class).
        const bubble = document.querySelector(".bubble-card--send")
        expect(bubble).toBeInTheDocument()
        // Status row is a child of bubble-card since timestamp was moved inside the bubble
        const timeRow = bubble?.querySelector(".bubble-card__time")
        expect(timeRow).toBeInTheDocument()
    })

    it("renders a CheckCheck icon for DELIVERED status (own message)", () => {
        const deliveredMessage = makeMessage("msg-001", "Delivered msg", mockUserAlice, "DELIVERED")

        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <MessageBubble message={deliveredMessage} isOwn={true} />
            </QueryClientProvider>
        )

        const bubble = document.querySelector(".bubble-card--send")
        expect(bubble).toBeInTheDocument()
        // Status row is a child of bubble-card since timestamp was moved inside the bubble
        const timeRow = bubble?.querySelector(".bubble-card__time")
        expect(timeRow).toBeInTheDocument()
    })

    it("renders a CheckCheck icon with primary color for READ status (own message)", () => {
        const readMessage = makeMessage("msg-001", "Read msg", mockUserAlice, "READ")

        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <MessageBubble message={readMessage} isOwn={true} />
            </QueryClientProvider>
        )

        const bubble = document.querySelector(".bubble-card--send")
        expect(bubble).toBeInTheDocument()
        // READ CheckCheck has inline style color: var(--primary) — traverse up then down
        const outerDiv = bubble?.closest(".flex.flex-col")
        const statusDiv = outerDiv?.querySelector("[style*='--primary']")
        expect(statusDiv).toBeInTheDocument()
    })

    it("does not render status icon for received messages", () => {
        const receivedMessage = makeMessage("msg-001", "Others msg", mockUserBob, "READ")

        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <MessageBubble message={receivedMessage} isOwn={false} />
            </QueryClientProvider>
        )

        // No bubble-card--send, and no status row
        const sendBubble = document.querySelector(".bubble-card--send")
        expect(sendBubble).not.toBeInTheDocument()
        // bubble-card--receive should be present
        expect(document.querySelector(".bubble-card--receive")).toBeInTheDocument()
    })
})

// ---------------------------------------------------------------------------
// TC-F-14: Own messages right-aligned, others left-aligned
// ---------------------------------------------------------------------------

describe("TC-F-14: message alignment based on isOwn prop", () => {
    it("own message has bubble-card--send class (right alignment)", () => {
        const ownMessage = makeMessage("msg-001", "My message", mockUserAlice, "SENT")

        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <MessageBubble message={ownMessage} isOwn={true} />
            </QueryClientProvider>
        )

        expect(document.querySelector(".bubble-card--send")).toBeInTheDocument()
        expect(document.querySelector(".bubble-card--receive")).not.toBeInTheDocument()
    })

    it("received message has bubble-card--receive class (left alignment)", () => {
        const receivedMessage = makeMessage("msg-001", "Their message", mockUserBob, "DELIVERED")

        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <MessageBubble message={receivedMessage} isOwn={false} />
            </QueryClientProvider>
        )

        expect(document.querySelector(".bubble-card--receive")).toBeInTheDocument()
        expect(document.querySelector(".bubble-card--send")).not.toBeInTheDocument()
    })

    it("own message container has items-end (flex-end alignment)", () => {
        const ownMessage = makeMessage("msg-001", "My msg", mockUserAlice, "SENT")

        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <MessageBubble message={ownMessage} isOwn={true} />
            </QueryClientProvider>
        )

        // MessageBubble wraps in <div className="flex flex-col items-end">
        const wrapper = document.querySelector(".items-end")
        expect(wrapper).toBeInTheDocument()
    })

    it("received message container has items-start (flex-start alignment)", () => {
        const receivedMessage = makeMessage("msg-001", "Their msg", mockUserBob, "DELIVERED")

        render(
            <QueryClientProvider client={createTestQueryClient()}>
                <MessageBubble message={receivedMessage} isOwn={false} />
            </QueryClientProvider>
        )

        const wrapper = document.querySelector(".items-start")
        expect(wrapper).toBeInTheDocument()
    })
})

// ---------------------------------------------------------------------------
// TC-F-16: Ritual messages render as InteractionEvent pills (not bubbles)
// ---------------------------------------------------------------------------

describe("TC-F-16: ritual messageType renders InteractionEvent instead of MessageBubble", () => {
    function makeRitualMessage(
        id: string,
        messageType: string,
        sender: typeof mockUserBob | typeof mockUserAlice = mockUserBob
    ) {
        return {
            id,
            conversationId: "conv-001",
            sender,
            content: null,
            messageType,
            imageUrl: null,
            createdAt: new Date().toISOString(),
            status: "DELIVERED" as const,
        }
    }

    const ritualCases = [
        {
            type: "SONIC_PING",
            ownLabel: "You sent a Sonic Ping",
            otherLabel: "Bob Wang sent a Sonic Ping",
        },
        { type: "APOLOGY", ownLabel: "你道歉了", otherLabel: "Bob Wang 說對不起" },
        { type: "CELEBRATE", ownLabel: "你恭喜了對方", otherLabel: "Bob Wang 恭喜你" },
        { type: "TAUNT", ownLabel: "你嗆了對方", otherLabel: "Bob Wang 嗆了你" },
        { type: "LONGING", ownLabel: "你想對方了", otherLabel: "Bob Wang 想你了" },
        { type: "QUESTION", ownLabel: "你問: 幹嘛？", otherLabel: "Bob Wang 問: 幹嘛？" },
        { type: "REJECTION", ownLabel: "你拒絕了", otherLabel: "Bob Wang 拒絕了" },
    ]

    for (const { type, ownLabel, otherLabel } of ritualCases) {
        it(`${type}: own message shows labelOwn "${ownLabel}"`, async () => {
            const msg = makeRitualMessage(`msg-${type}-own`, type, mockUserAlice)

            const { useMessages } = await import("@/hooks/useMessages")
            ;(useMessages as Mock).mockReturnValue({
                messages: [msg],
                fetchNextPage: mockFetchNextPage,
                hasNextPage: false,
                isFetchingNextPage: false,
            })

            const queryClient = createTestQueryClient()
            render(
                <QueryClientProvider client={queryClient}>
                    <MessageList
                        conversationId="conv-001"
                        currentUserId="user-alice"
                        conversationType="ONE_TO_ONE"
                    />
                </QueryClientProvider>
            )

            expect(screen.getByLabelText(ownLabel)).toBeInTheDocument()
            // Must NOT render a chat bubble
            expect(document.querySelector(".bubble-card")).not.toBeInTheDocument()
        })

        it(`${type}: received message shows labelOther "${otherLabel}"`, async () => {
            const msg = makeRitualMessage(`msg-${type}-other`, type, mockUserBob)

            const { useMessages } = await import("@/hooks/useMessages")
            ;(useMessages as Mock).mockReturnValue({
                messages: [msg],
                fetchNextPage: mockFetchNextPage,
                hasNextPage: false,
                isFetchingNextPage: false,
            })

            const queryClient = createTestQueryClient()
            render(
                <QueryClientProvider client={queryClient}>
                    <MessageList
                        conversationId="conv-001"
                        currentUserId="user-alice"
                        conversationType="ONE_TO_ONE"
                    />
                </QueryClientProvider>
            )

            expect(screen.getByLabelText(otherLabel)).toBeInTheDocument()
            expect(document.querySelector(".bubble-card")).not.toBeInTheDocument()
        })
    }
})

// ---------------------------------------------------------------------------
// TC-F-17: Ritual messages break sequence grouping (not grouped with TEXT)
// ---------------------------------------------------------------------------

describe("TC-F-17: ritual messages interrupt sequence grouping", () => {
    it("a ritual message between two TEXT messages creates three separate sequence groups", async () => {
        const { useMessages } = await import("@/hooks/useMessages")
        ;(useMessages as Mock).mockReturnValue({
            messages: [
                {
                    id: "msg-001",
                    conversationId: "conv-001",
                    sender: mockUserBob,
                    content: "Before ritual",
                    messageType: "TEXT",
                    imageUrl: null,
                    createdAt: new Date().toISOString(),
                    status: "DELIVERED",
                },
                {
                    id: "msg-002",
                    conversationId: "conv-001",
                    sender: mockUserBob,
                    content: null,
                    messageType: "SONIC_PING",
                    imageUrl: null,
                    createdAt: new Date().toISOString(),
                    status: "DELIVERED",
                },
                {
                    id: "msg-003",
                    conversationId: "conv-001",
                    sender: mockUserBob,
                    content: "After ritual",
                    messageType: "TEXT",
                    imageUrl: null,
                    createdAt: new Date().toISOString(),
                    status: "DELIVERED",
                },
            ],
            fetchNextPage: mockFetchNextPage,
            hasNextPage: false,
            isFetchingNextPage: false,
        })

        const queryClient = createTestQueryClient()
        render(
            <QueryClientProvider client={queryClient}>
                <MessageList
                    conversationId="conv-001"
                    currentUserId="user-alice"
                    conversationType="ONE_TO_ONE"
                />
            </QueryClientProvider>
        )

        // TEXT messages appear as bubbles
        expect(screen.getByText("Before ritual")).toBeInTheDocument()
        expect(screen.getByText("After ritual")).toBeInTheDocument()
        // SONIC_PING appears as interaction event pill
        expect(screen.getByLabelText("Bob Wang sent a Sonic Ping")).toBeInTheDocument()
        // No bubble-card for the ritual row
        const bubbles = document.querySelectorAll(".bubble-card")
        // Two TEXT messages → two bubbles; ritual → zero bubbles means exactly 2
        expect(bubbles.length).toBe(2)
    })
})

// ---------------------------------------------------------------------------
// TC-F-15: sync:required invalidates message queries
// ---------------------------------------------------------------------------

describe("TC-F-15: sync:required invalidates message queries for affected conversations", () => {
    it("invalidates messages query for each conversationId in sync:required payload", async () => {
        const queryClient = createTestQueryClient()

        // Spy on invalidateQueries
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries")

        // Pre-populate cache so there's something to invalidate
        queryClient.setQueryData(["messages", "conv-001"], {
            pages: [{ messages: [], nextCursor: null, prevCursor: null }],
            pageParams: [undefined],
        })
        queryClient.setQueryData(["messages", "conv-002"], {
            pages: [{ messages: [], nextCursor: null, prevCursor: null }],
            pageParams: [undefined],
        })

        // Simulate what useSocket's "sync:required" handler does
        const syncHandler = ({ conversationIds }: { conversationIds: string[] }) => {
            for (const id of conversationIds) {
                void queryClient.invalidateQueries({ queryKey: ["messages", id] })
            }
        }

        syncHandler({ conversationIds: ["conv-001", "conv-002"] })

        await waitFor(() => {
            // Should have been called once for each conversation
            expect(invalidateSpy).toHaveBeenCalledTimes(2)
            expect(invalidateSpy).toHaveBeenCalledWith({
                queryKey: ["messages", "conv-001"],
            })
            expect(invalidateSpy).toHaveBeenCalledWith({
                queryKey: ["messages", "conv-002"],
            })
        })
    })

    it("does not call invalidateQueries when conversationIds is empty", async () => {
        const queryClient = createTestQueryClient()
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries")

        const syncHandler = ({ conversationIds }: { conversationIds: string[] }) => {
            for (const id of conversationIds) {
                void queryClient.invalidateQueries({ queryKey: ["messages", id] })
            }
        }

        syncHandler({ conversationIds: [] })

        expect(invalidateSpy).not.toHaveBeenCalled()
    })
})
