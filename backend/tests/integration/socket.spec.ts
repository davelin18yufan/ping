/**
 * Socket.io Integration Tests
 *
 * Tests Socket.io WebSocket server, authentication middleware,
 * connection handling, Redis integration, and heartbeat/presence.
 *
 * Test Coverage:
 *  1.  Socket.io server initialization
 *  2.  Authenticated user successful connection
 *  3.  Unauthenticated user connection rejection
 *  4.  Redis userId → socketId mapping
 *  5.  Disconnect cleanup in Redis
 *  6.  Multi-device connections (same user, multiple sockets)
 *  7.  Invalid session token rejection
 *  8.  Expired session token rejection
 *
 * Heartbeat & Presence (Feature 1.4.1):
 *  9.  Connect sets user:online key with TTL ≤ 35s (not persistent)
 *  10. heartbeat event refreshes Redis TTL back to ~35s
 *  11. user:away event immediately deletes user:online key
 *  12. user:away broadcasts presence:changed { isOnline: false } to shared room
 *  13. Connect broadcasts presence:changed { isOnline: true } to shared room
 *  14. Final disconnect broadcasts presence:changed { isOnline: false }
 *  15. Disconnect with remaining socket does NOT broadcast presence:changed
 *  16. user:away does NOT affect other users' Redis keys
 *  17. presence:changed is NOT received by users sharing no conversation
 *  18. me { isOnline } returns false when user:online key absent in Redis
 *  19. me { isOnline } returns true when user:online key present in Redis
 *  20. searchUsers returns correct isOnline for each result
 */

import { describe, test, expect, beforeAll, beforeEach, afterEach, afterAll } from "bun:test"
import { PrismaClient } from "@generated/prisma/client"
import type { Socket } from "socket.io-client"
import { createTestPrismaClient, cleanupTestPrisma } from "@tests/fixtures/prisma"
import {
    createAuthenticatedSocketClient,
    createUnauthenticatedSocketClient,
    createTestUserForSocket,
    waitForSocketEvent,
    waitForSocketConnect,
    disconnectSocket,
} from "@tests/fixtures/socket"
import {
    executeGraphQL,
    createTestUserWithSession,
    parseGraphQLResponse,
} from "@tests/fixtures/graphql"
import { startTestServer, stopTestServer } from "@tests/fixtures/server"
import { redis } from "@/lib/redis"

// ─────────────────────────────────────────────────────────────────────────────
// Helpers shared by Heartbeat & Presence tests
// ─────────────────────────────────────────────────────────────────────────────

/** Presence event payload emitted by `presence:changed`. */
type PresencePayload = { userId: string; isOnline: boolean; timestamp: string }

/**
 * Wait for the next `presence:changed` event on a socket.
 * Returns null if no event arrives within `timeout` ms — used to assert
 * that an event does NOT occur.
 */
function waitForPresenceOrNull(socket: Socket, timeout = 600): Promise<PresencePayload | null> {
    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            socket.off("presence:changed", handler)
            resolve(null)
        }, timeout)

        const handler = (data: PresencePayload) => {
            clearTimeout(timer)
            resolve(data)
        }

        socket.once("presence:changed", handler)
    })
}

/**
 * Collect ALL `presence:changed` events on a socket for `durationMs`.
 * Useful when multiple events may arrive and we need to inspect all of them.
 */
function collectPresenceEvents(socket: Socket, durationMs: number): Promise<PresencePayload[]> {
    return new Promise((resolve) => {
        const events: PresencePayload[] = []
        const handler = (data: PresencePayload) => events.push(data)

        socket.on("presence:changed", handler)

        setTimeout(() => {
            socket.off("presence:changed", handler)
            resolve(events)
        }, durationMs)
    })
}

/** `presence:changed` events that report the given user as online. */
function onlineEventsFor(events: PresencePayload[], userId: string) {
    return events.filter((e) => e.userId === userId && e.isOnline)
}

/**
 * Create two users sharing a ONE_TO_ONE conversation.
 * Returns both users, their session tokens, and the conversation ID.
 */
async function createTwoUsersInConversation(prisma: PrismaClient) {
    const ts = Date.now()
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

    const userA = await prisma.user.create({
        data: {
            email: `heartbeat-a-${ts}@example.com`,
            name: "Heartbeat User A",
            emailVerified: true,
        },
    })
    const userB = await prisma.user.create({
        data: {
            email: `heartbeat-b-${ts}@example.com`,
            name: "Heartbeat User B",
            emailVerified: true,
        },
    })

    const tokenA = `heartbeat-sess-a-${ts}`
    const tokenB = `heartbeat-sess-b-${ts}`
    await prisma.session.createMany({
        data: [
            { userId: userA.id, token: tokenA, expiresAt },
            { userId: userB.id, token: tokenB, expiresAt },
        ],
    })

    const conversation = await prisma.conversation.create({
        data: {
            type: "ONE_TO_ONE",
            participants: {
                create: [
                    { userId: userA.id, role: "MEMBER" },
                    { userId: userB.id, role: "MEMBER" },
                ],
            },
        },
    })

    return { userA, userB, tokenA, tokenB, conversationId: conversation.id }
}

/** Connect a socket and wait for the `authenticated` confirmation. */
async function connectAndAuth(socket: Socket) {
    socket.connect()
    await waitForSocketConnect(socket)
    await waitForSocketEvent(socket, "authenticated")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite
// ─────────────────────────────────────────────────────────────────────────────

describe("Socket.io Integration", () => {
    let testPrisma: PrismaClient
    const connectedSockets: Socket[] = []

    beforeAll(async () => {
        await startTestServer()
    })

    afterAll(async () => {
        await stopTestServer()
    })

    beforeEach(() => {
        testPrisma = createTestPrismaClient()
    })

    afterEach(async () => {
        // Disconnect all sockets
        await Promise.all(connectedSockets.map((s) => disconnectSocket(s)))
        connectedSockets.length = 0

        // Cleanup Prisma
        await cleanupTestPrisma(testPrisma)

        // Cleanup Redis test keys
        const keys = await redis.keys("user:*")
        if (keys.length > 0) {
            await redis.del(...keys)
        }
    })

    // =========================================================================
    // Connection & Authentication (TC 1–8)
    // =========================================================================

    /**
     * Test Case 1: Socket.io Server Initialization
     */
    test("should initialize Socket.io server successfully", async () => {
        const { sessionToken } = await createTestUserForSocket(testPrisma)

        const socket = createAuthenticatedSocketClient(sessionToken)
        connectedSockets.push(socket)

        expect(socket).toBeDefined()
        expect(socket.io).toBeDefined()
    })

    /**
     * Test Case 2: Authenticated User Successful Connection
     */
    test("should connect authenticated user successfully", async () => {
        const { user, sessionToken } = await createTestUserForSocket(testPrisma)

        const socket = createAuthenticatedSocketClient(sessionToken)
        connectedSockets.push(socket)

        socket.connect()
        await waitForSocketConnect(socket)

        const authData = await waitForSocketEvent<{
            userId: string
            socketId: string
        }>(socket, "authenticated")

        expect(authData.userId).toBe(user.id)
        expect(socket.id).toBeDefined()
        expect(authData.socketId).toBe(socket.id!) // oxlint-disable-line typescript/no-non-null-assertion
        expect(socket.connected).toBe(true)
    })

    /**
     * Test Case 3: Unauthenticated User Connection Rejection
     */
    test("should reject unauthenticated user connection", async () => {
        const socket = createUnauthenticatedSocketClient()
        connectedSockets.push(socket)

        socket.connect()

        await expect(waitForSocketConnect(socket, 2000)).rejects.toThrow("Unauthorized")
        expect(socket.connected).toBe(false)
    })

    /**
     * Test Case 4: Redis userId → socketId Mapping
     */
    test("should map userId to socketId in Redis", async () => {
        const { user, sessionToken } = await createTestUserForSocket(testPrisma)

        const socket = createAuthenticatedSocketClient(sessionToken)
        connectedSockets.push(socket)

        socket.connect()
        await waitForSocketConnect(socket)
        await waitForSocketEvent(socket, "authenticated")

        const socketIds = await redis.smembers(`user:sockets:${user.id}`)
        expect(socket.id).toBeDefined()
        expect(socketIds).toContain(socket.id!) // oxlint-disable-line typescript/no-non-null-assertion

        const isOnline = await redis.get(`user:online:${user.id}`)
        expect(isOnline).toBe("true")
    })

    /**
     * Test Case 5: Disconnect Cleanup in Redis
     */
    test("should cleanup Redis on disconnect", async () => {
        const { user, sessionToken } = await createTestUserForSocket(testPrisma)

        const socket = createAuthenticatedSocketClient(sessionToken)
        connectedSockets.push(socket)

        socket.connect()
        await waitForSocketConnect(socket)
        await waitForSocketEvent(socket, "authenticated")

        const socketIdBeforeDisconnect = socket.id
        expect(socketIdBeforeDisconnect).toBeDefined()

        await disconnectSocket(socket)
        // handleDisconnect now calls broadcastPresence (extra Prisma query), allow extra time
        await new Promise((resolve) => setTimeout(resolve, 400))

        const socketIds = await redis.smembers(`user:sockets:${user.id}`)
        expect(socketIds).not.toContain(socketIdBeforeDisconnect)

        const isOnline = await redis.get(`user:online:${user.id}`)
        expect(isOnline).toBeNull()
    })

    /**
     * Test Case 6: Multi-Device Connections
     */
    test("should support multiple sockets for same user", async () => {
        const { user, sessionToken } = await createTestUserForSocket(testPrisma)

        const socket1 = createAuthenticatedSocketClient(sessionToken)
        const socket2 = createAuthenticatedSocketClient(sessionToken)
        connectedSockets.push(socket1, socket2)

        socket1.connect()
        await waitForSocketConnect(socket1, 10000)
        await waitForSocketEvent(socket1, "authenticated", 10000)

        await new Promise((resolve) => setTimeout(resolve, 100))

        socket2.connect()
        await waitForSocketConnect(socket2, 10000)
        await waitForSocketEvent(socket2, "authenticated", 10000)

        const socketIds = await redis.smembers(`user:sockets:${user.id}`)
        expect(socket1.id).toBeDefined()
        expect(socket2.id).toBeDefined()
        expect(socketIds).toContain(socket1.id!) // oxlint-disable-line typescript/no-non-null-assertion
        expect(socketIds).toContain(socket2.id!) // oxlint-disable-line typescript/no-non-null-assertion
        expect(socketIds.length).toBe(2)

        const isOnline = await redis.get(`user:online:${user.id}`)
        expect(isOnline).toBe("true")

        const socket1Id = socket1?.id
        const socket2Id = socket2.id! // oxlint-disable-line typescript/no-non-null-assertion

        await disconnectSocket(socket1)
        await new Promise((resolve) => setTimeout(resolve, 100))

        const remainingSockets = await redis.smembers(`user:sockets:${user.id}`)
        expect(remainingSockets).not.toContain(socket1Id)
        expect(remainingSockets).toContain(socket2Id)

        const stillOnline = await redis.get(`user:online:${user.id}`)
        expect(stillOnline).toBe("true")
    })

    /**
     * Test Case 7: Invalid Session Token Rejection
     */
    test("should reject invalid session token", async () => {
        const invalidToken = `invalid-session-${Date.now()}`

        const socket = createAuthenticatedSocketClient(invalidToken)
        connectedSockets.push(socket)

        socket.connect()

        await expect(waitForSocketConnect(socket, 2000)).rejects.toThrow("Unauthorized")
        expect(socket.connected).toBe(false)
    })

    /**
     * Test Case 8: Expired Session Token Rejection
     */
    test("should reject expired session token", async () => {
        const user = await testPrisma.user.create({
            data: {
                email: `test-expired-socket-${Date.now()}@example.com`,
                name: "Expired Socket User",
                emailVerified: true,
            },
        })

        const expiredToken = `expired-socket-session-${Date.now()}`
        await testPrisma.session.create({
            data: {
                userId: user.id,
                token: expiredToken,
                expiresAt: new Date(Date.now() - 1000 * 60 * 60), // 1 hour ago
            },
        })

        const socket = createAuthenticatedSocketClient(expiredToken)
        connectedSockets.push(socket)

        socket.connect()

        await expect(waitForSocketConnect(socket, 2000)).rejects.toThrow("Unauthorized")
        expect(socket.connected).toBe(false)
    })

    // =========================================================================
    // Heartbeat & Presence — Feature 1.4.1 (TC 9–20)
    // =========================================================================

    describe("Heartbeat & Presence (Feature 1.4.1)", () => {
        /**
         * Test Case 9: Connect sets user:online key with TTL (not persistent)
         */
        test("connect should set user:online key with TTL ≤ 35s", async () => {
            const { user, sessionToken } = await createTestUserForSocket(testPrisma)

            const socket = createAuthenticatedSocketClient(sessionToken)
            connectedSockets.push(socket)
            await connectAndAuth(socket)

            const ttl = await redis.ttl(`user:online:${user.id}`)
            expect(ttl).toBeGreaterThan(0)
            expect(ttl).toBeLessThanOrEqual(35)
        })

        /**
         * Test Case 10: heartbeat refreshes Redis TTL back to ~35s
         */
        test("heartbeat event should reset user:online TTL to ~35s", async () => {
            const { user, sessionToken } = await createTestUserForSocket(testPrisma)

            const socket = createAuthenticatedSocketClient(sessionToken)
            connectedSockets.push(socket)
            await connectAndAuth(socket)

            // Simulate time passing: forcibly reduce TTL
            await redis.expire(`user:online:${user.id}`, 5)
            const ttlBefore = await redis.ttl(`user:online:${user.id}`)
            expect(ttlBefore).toBeLessThanOrEqual(5)

            socket.emit("heartbeat")
            await new Promise((resolve) => setTimeout(resolve, 150))

            const ttlAfter = await redis.ttl(`user:online:${user.id}`)
            expect(ttlAfter).toBeGreaterThan(5)
            expect(ttlAfter).toBeLessThanOrEqual(35)
        })

        /**
         * Test Case 11: user:away immediately deletes user:online key
         */
        test("user:away event should immediately delete user:online key", async () => {
            const { user, sessionToken } = await createTestUserForSocket(testPrisma)

            const socket = createAuthenticatedSocketClient(sessionToken)
            connectedSockets.push(socket)
            await connectAndAuth(socket)

            const before = await redis.get(`user:online:${user.id}`)
            expect(before).toBe("true")

            socket.emit("user:away")
            await new Promise((resolve) => setTimeout(resolve, 150))

            const after = await redis.get(`user:online:${user.id}`)
            expect(after).toBeNull()
        })

        /**
         * Test Case 12: user:away broadcasts presence:changed { isOnline: false }
         */
        test("user:away should broadcast presence:changed { isOnline: false } to shared room", async () => {
            const { userB, tokenA, tokenB } = await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB)

            await connectAndAuth(socketA)
            await connectAndAuth(socketB)

            // Drain the connect-broadcast (isOnline: true for B) arriving at A
            await new Promise((resolve) => setTimeout(resolve, 200))

            const awayPromise = waitForSocketEvent<PresencePayload>(
                socketA,
                "presence:changed",
                3000
            )
            socketB.emit("user:away")

            const event = await awayPromise
            expect(event.userId).toBe(userB.id)
            expect(event.isOnline).toBe(false)
            expect(event.timestamp).toBeDefined()
        })

        /**
         * Test Case 13: Connect broadcasts presence:changed { isOnline: true }
         */
        test("connect should broadcast presence:changed { isOnline: true } to shared room", async () => {
            const { userB, tokenA, tokenB } = await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB)

            // Connect A first, start collecting events
            await connectAndAuth(socketA)
            const collectPromise = collectPresenceEvents(socketA, 1000)

            // B connects → broadcastPresence(isOnline: true)
            await connectAndAuth(socketB)

            const events = await collectPromise
            const connectEvent = events.find((e) => e.userId === userB.id && e.isOnline === true)
            expect(connectEvent).toBeDefined()
            expect(connectEvent!.timestamp).toBeDefined() // oxlint-disable-line typescript/no-non-null-assertion
        })

        /**
         * Test Case 14: Final disconnect broadcasts presence:changed { isOnline: false }
         */
        test("final disconnect should broadcast presence:changed { isOnline: false }", async () => {
            const { userB, tokenA, tokenB } = await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB)

            await connectAndAuth(socketA)
            await connectAndAuth(socketB)

            // Drain the connect-broadcast
            await new Promise((resolve) => setTimeout(resolve, 200))

            const disconnectPromise = waitForSocketEvent<PresencePayload>(
                socketA,
                "presence:changed",
                3000
            )
            await disconnectSocket(socketB)

            const event = await disconnectPromise
            expect(event.userId).toBe(userB.id)
            expect(event.isOnline).toBe(false)
        })

        /**
         * Test Case 15: Disconnect with remaining socket does NOT broadcast
         */
        test("disconnect with remaining socket should NOT broadcast presence:changed", async () => {
            const { userB, tokenA, tokenB } = await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB1 = createAuthenticatedSocketClient(tokenB)
            const socketB2 = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB1, socketB2)

            await connectAndAuth(socketA)
            await connectAndAuth(socketB1)
            await connectAndAuth(socketB2)

            // Drain connect-broadcasts from both B sockets
            await new Promise((resolve) => setTimeout(resolve, 300))

            // Disconnect one of B's sockets while B2 is still open
            const noEventPromise = waitForPresenceOrNull(socketA, 600)
            await disconnectSocket(socketB1)

            const event = await noEventPromise

            // If any event arrived, it must NOT be B going offline
            if (event !== null) {
                const isBOffline = event.userId === userB.id && event.isOnline === false
                expect(isBOffline).toBe(false)
            }

            // B still has an active socket → Redis key still present
            const ttl = await redis.ttl(`user:online:${userB.id}`)
            expect(ttl).toBeGreaterThan(0)
        })

        /**
         * Test Case 16: user:away on B should NOT touch user:online key for A
         */
        test("user:away should not affect other users' Redis keys", async () => {
            const { userA, tokenA, tokenB } = await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB)

            await connectAndAuth(socketA)
            await connectAndAuth(socketB)

            const aOnlineBefore = await redis.get(`user:online:${userA.id}`)
            expect(aOnlineBefore).toBe("true")

            socketB.emit("user:away")
            await new Promise((resolve) => setTimeout(resolve, 150))

            const aOnlineAfter = await redis.get(`user:online:${userA.id}`)
            expect(aOnlineAfter).toBe("true")
        })

        /**
         * Test Case 17: presence:changed not received by users in no shared conversation
         */
        test("presence:changed should NOT reach users sharing no conversation", async () => {
            const ts = Date.now()
            const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

            // Two users with NO shared conversation
            const userA = await testPrisma.user.create({
                data: {
                    email: `heartbeat-solo-a-${ts}@example.com`,
                    name: "Solo A",
                    emailVerified: true,
                },
            })
            const userC = await testPrisma.user.create({
                data: {
                    email: `heartbeat-solo-c-${ts}@example.com`,
                    name: "Solo C",
                    emailVerified: true,
                },
            })

            const tokenA = `heartbeat-solo-sess-a-${ts}`
            const tokenC = `heartbeat-solo-sess-c-${ts}`
            await testPrisma.session.createMany({
                data: [
                    { userId: userA.id, token: tokenA, expiresAt },
                    { userId: userC.id, token: tokenC, expiresAt },
                ],
            })

            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketC = createAuthenticatedSocketClient(tokenC)
            connectedSockets.push(socketA, socketC)

            await connectAndAuth(socketA)

            // Start listening on A before C connects
            const noEventPromise = waitForPresenceOrNull(socketA, 700)

            // C connects — broadcastPresence runs but A shares no room with C
            await connectAndAuth(socketC)

            const event = await noEventPromise
            if (event !== null) {
                expect(event.userId).not.toBe(userC.id)
            }
        })

        /**
         * Test Case 18: me { isOnline } returns false when key absent
         */
        test("me { isOnline } returns false when user:online key is absent", async () => {
            const { user, sessionToken } = await createTestUserWithSession(testPrisma)

            await redis.del(`user:online:${user.id}`)

            const response = await executeGraphQL(
                `query { me { id isOnline } }`,
                undefined,
                sessionToken
            )
            const result = await parseGraphQLResponse(response)

            expect(result.errors).toBeUndefined()
            expect((result.data as { me: { id: string; isOnline: boolean } }).me.isOnline).toBe(
                false
            )
        })

        /**
         * Test Case 19: me { isOnline } returns true when key present
         */
        test("me { isOnline } returns true when user:online key is present", async () => {
            const { user, sessionToken } = await createTestUserWithSession(testPrisma)

            await redis.setex(`user:online:${user.id}`, 35, "true")

            const response = await executeGraphQL(
                `query { me { id isOnline } }`,
                undefined,
                sessionToken
            )
            const result = await parseGraphQLResponse(response)

            expect(result.errors).toBeUndefined()
            expect((result.data as { me: { id: string; isOnline: boolean } }).me.isOnline).toBe(
                true
            )
        })

        /**
         * Test Case 20: searchUsers returns correct isOnline per user
         */
        test("searchUsers should return isOnline reflecting each user's Redis presence", async () => {
            const ts = Date.now()
            const { sessionToken } = await createTestUserWithSession(testPrisma)

            const onlineUser = await testPrisma.user.create({
                data: {
                    email: `search-online-${ts}@example.com`,
                    name: `OnlineTarget${ts}`,
                    emailVerified: true,
                },
            })
            await redis.setex(`user:online:${onlineUser.id}`, 35, "true")

            const offlineUser = await testPrisma.user.create({
                data: {
                    email: `search-offline-${ts}@example.com`,
                    name: `OfflineTarget${ts}`,
                    emailVerified: true,
                },
            })
            // No Redis key → offline

            const response = await executeGraphQL(
                `query($q: String!) { searchUsers(query: $q) { id isOnline } }`,
                { q: `Target${ts}` },
                sessionToken
            )
            const result = await parseGraphQLResponse(response)
            expect(result.errors).toBeUndefined()

            const users = (result.data as { searchUsers: Array<{ id: string; isOnline: boolean }> })
                .searchUsers

            const found = users.find((u) => u.id === onlineUser.id)
            const foundOffline = users.find((u) => u.id === offlineUser.id)

            expect(found).toBeDefined()
            expect(found!.isOnline).toBe(true) // oxlint-disable-line typescript/no-non-null-assertion

            expect(foundOffline).toBeDefined()
            expect(foundOffline!.isOnline).toBe(false) // oxlint-disable-line typescript/no-non-null-assertion
        })
    })

    // =========================================================================
    // Presence after returning — Feature 1.4.1 fix (TC-P-01 ~ TC-P-09)
    // Spec: docs/architecture/Feature-1.4.1-Presence-Return-TDD-Tests.md
    // =========================================================================

    /** Both users connected, and A has seen B go away. */
    async function connectAndSendBAway(prisma: PrismaClient) {
        const users = await createTwoUsersInConversation(prisma)
        const socketA = createAuthenticatedSocketClient(users.tokenA)
        const socketB = createAuthenticatedSocketClient(users.tokenB)
        connectedSockets.push(socketA, socketB)

        await connectAndAuth(socketA)
        await connectAndAuth(socketB)
        // Let the connect broadcast for B reach A before going away
        await new Promise((resolve) => setTimeout(resolve, 200))

        const away = waitForSocketEvent<PresencePayload>(socketA, "presence:changed", 3000)
        socketB.emit("user:away")
        const awayEvent = await away
        expect(awayEvent).toMatchObject({ userId: users.userB.id, isOnline: false })

        return { ...users, socketA, socketB }
    }

    describe("Presence after returning (Feature 1.4.1)", () => {
        test("TC-P-01: heartbeat after user:away broadcasts isOnline true", async () => {
            const { userB, socketA, socketB } = await connectAndSendBAway(testPrisma)

            const back = waitForSocketEvent<PresencePayload>(socketA, "presence:changed", 3000)
            socketB.emit("heartbeat")

            const event = await back
            expect(event.userId).toBe(userB.id)
            expect(event.isOnline).toBe(true)
            expect(typeof event.timestamp).toBe("string")
        })

        test("TC-P-02: heartbeat after the online key expired broadcasts isOnline true", async () => {
            const { userB, tokenA, tokenB } = await createTwoUsersInConversation(testPrisma)
            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB)
            await connectAndAuth(socketA)
            await connectAndAuth(socketB)
            await new Promise((resolve) => setTimeout(resolve, 200))

            // No heartbeat for longer than the TTL: the key is gone
            await redis.del(`user:online:${userB.id}`)

            const back = waitForSocketEvent<PresencePayload>(socketA, "presence:changed", 3000)
            socketB.emit("heartbeat")

            expect(await back).toMatchObject({ userId: userB.id, isOnline: true })
        })

        test("TC-P-03: heartbeat while online does not broadcast", async () => {
            const { userB, tokenA, tokenB } = await createTwoUsersInConversation(testPrisma)
            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB)
            await connectAndAuth(socketA)
            await connectAndAuth(socketB)
            await new Promise((resolve) => setTimeout(resolve, 200))

            const collecting = collectPresenceEvents(socketA, 500)
            socketB.emit("heartbeat")
            socketB.emit("heartbeat")

            const events = await collecting
            expect(events.filter((e) => e.userId === userB.id)).toHaveLength(0)
        })

        test("TC-P-04: heartbeat after user:away stores the online key with a TTL", async () => {
            const { userB, socketA, socketB } = await connectAndSendBAway(testPrisma)
            expect(await redis.get(`user:online:${userB.id}`)).toBeNull()

            const back = waitForSocketEvent<PresencePayload>(socketA, "presence:changed", 3000)
            socketB.emit("heartbeat")
            await back

            expect(await redis.get(`user:online:${userB.id}`)).toBe("true")
            const ttl = await redis.ttl(`user:online:${userB.id}`)
            expect(ttl).toBeGreaterThan(0)
            expect(ttl).toBeLessThanOrEqual(35)
        })

        test("TC-P-05: two heartbeats after user:away broadcast once", async () => {
            const { userB, socketA, socketB } = await connectAndSendBAway(testPrisma)

            const collecting = collectPresenceEvents(socketA, 700)
            socketB.emit("heartbeat")
            socketB.emit("heartbeat")

            expect(onlineEventsFor(await collecting, userB.id)).toHaveLength(1)
        })

        test("TC-P-06: heartbeats from two devices at once broadcast once", async () => {
            const { userB, tokenB, socketA, socketB } = await connectAndSendBAway(testPrisma)

            const secondDevice = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(secondDevice)
            await connectAndAuth(secondDevice)
            await new Promise((resolve) => setTimeout(resolve, 200))
            // Connecting the second device put B online again; go away once more
            const away = waitForSocketEvent<PresencePayload>(socketA, "presence:changed", 3000)
            socketB.emit("user:away")
            await away

            const collecting = collectPresenceEvents(socketA, 700)
            socketB.emit("heartbeat")
            secondDevice.emit("heartbeat")

            expect(onlineEventsFor(await collecting, userB.id)).toHaveLength(1)
        })

        test("TC-P-07: users sharing no conversation do not hear about the return", async () => {
            const { userB, socketB } = await connectAndSendBAway(testPrisma)

            const stranger = await testPrisma.user.create({
                data: {
                    email: `presence-stranger-${Date.now()}@example.com`,
                    name: "Stranger",
                    emailVerified: true,
                },
            })
            const strangerToken = `presence-stranger-sess-${Date.now()}`
            await testPrisma.session.create({
                data: {
                    userId: stranger.id,
                    token: strangerToken,
                    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
                },
            })
            const socketC = createAuthenticatedSocketClient(strangerToken)
            connectedSockets.push(socketC)
            await connectAndAuth(socketC)

            const collecting = collectPresenceEvents(socketC, 600)
            socketB.emit("heartbeat")

            expect((await collecting).filter((e) => e.userId === userB.id)).toHaveLength(0)
        })

        test("TC-P-08: a user without conversations can come back without errors", async () => {
            const { user, sessionToken } = await createTestUserForSocket(testPrisma)
            const socket = createAuthenticatedSocketClient(sessionToken)
            connectedSockets.push(socket)
            await connectAndAuth(socket)

            socket.emit("user:away")
            await new Promise((resolve) => setTimeout(resolve, 150))
            socket.emit("heartbeat")
            await new Promise((resolve) => setTimeout(resolve, 150))

            expect(await redis.get(`user:online:${user.id}`)).toBe("true")
            expect(socket.connected).toBe(true)
        })

        test("TC-P-09: me { isOnline } is true after coming back", async () => {
            const { tokenB, socketA, socketB } = await connectAndSendBAway(testPrisma)

            const back = waitForSocketEvent<PresencePayload>(socketA, "presence:changed", 3000)
            socketB.emit("heartbeat")
            await back

            const response = await executeGraphQL(`query { me { isOnline } }`, undefined, tokenB)
            const result = await parseGraphQLResponse(response)
            expect(result.errors).toBeUndefined()
            expect((result.data as { me: { isOnline: boolean } }).me.isOnline).toBe(true)
        })
    })

    // =========================================================================
    // Typing Indicators — Feature 1.2.2 (TC-T-01 ~ TC-T-05)
    // =========================================================================

    describe("Typing Indicators (Feature 1.2.2)", () => {
        /** typing:update payload emitted by the server */
        type TypingPayload = { userId: string; conversationId: string; isTyping: boolean }

        /**
         * Wait for the next `typing:update` event, or null if timeout expires.
         */
        function waitForTypingOrNull(socket: Socket, timeout = 600): Promise<TypingPayload | null> {
            return new Promise((resolve) => {
                const timer = setTimeout(() => {
                    socket.off("typing:update", handler)
                    resolve(null)
                }, timeout)

                const handler = (data: TypingPayload) => {
                    clearTimeout(timer)
                    resolve(data)
                }

                socket.once("typing:update", handler)
            })
        }

        /**
         * TC-T-01: typing:start sets TTL key in Redis
         */
        test("TC-T-01: typing:start should set typing key with TTL in Redis", async () => {
            const { userA, tokenA, conversationId } = await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            connectedSockets.push(socketA)
            await connectAndAuth(socketA)

            socketA.emit("typing:start", { conversationId })
            await new Promise((resolve) => setTimeout(resolve, 150))

            const ttl = await redis.ttl(`typing:${conversationId}:${userA.id}`)
            expect(ttl).toBeGreaterThan(0)
            expect(ttl).toBeLessThanOrEqual(8)
        })

        /**
         * TC-T-02: typing:start broadcasts typing:update { isTyping: true }
         */
        test("TC-T-02: typing:start should broadcast typing:update isTyping:true to room", async () => {
            const { userA, tokenA, tokenB, conversationId } =
                await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB)

            await connectAndAuth(socketA)
            await connectAndAuth(socketB)

            // B listens for typing events from A
            const typingPromise = waitForSocketEvent<TypingPayload>(socketB, "typing:update", 3000)

            socketA.emit("typing:start", { conversationId })

            const event = await typingPromise
            expect(event.userId).toBe(userA.id)
            expect(event.conversationId).toBe(conversationId)
            expect(event.isTyping).toBe(true)
        })

        /**
         * TC-T-03: typing:stop deletes Redis key and broadcasts isTyping:false
         */
        test("TC-T-03: typing:stop should delete Redis key and broadcast isTyping:false", async () => {
            const { userA, tokenA, tokenB, conversationId } =
                await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB)

            await connectAndAuth(socketA)
            await connectAndAuth(socketB)

            // Start typing first
            socketA.emit("typing:start", { conversationId })
            await new Promise((resolve) => setTimeout(resolve, 150))

            // Stop typing — B should receive isTyping:false
            const stopPromise = waitForSocketEvent<TypingPayload>(socketB, "typing:update", 3000)
            socketA.emit("typing:stop", { conversationId })

            const event = await stopPromise
            expect(event.userId).toBe(userA.id)
            expect(event.conversationId).toBe(conversationId)
            expect(event.isTyping).toBe(false)

            // Redis key should be gone
            const exists = await redis.exists(`typing:${conversationId}:${userA.id}`)
            expect(exists).toBe(0)
        })

        /**
         * TC-T-04: Non-participant typing:start is ignored — no broadcast
         */
        test("TC-T-04: typing:start from non-participant should not be broadcast", async () => {
            const { tokenB, conversationId } = await createTwoUsersInConversation(testPrisma)

            // Create a third user who is NOT in the conversation
            const ts = Date.now()
            const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
            const userC = await testPrisma.user.create({
                data: {
                    email: `typing-outsider-${ts}@example.com`,
                    name: "Outsider C",
                    emailVerified: true,
                },
            })
            const tokenC = `typing-outsider-sess-${ts}`
            await testPrisma.session.create({
                data: { userId: userC.id, token: tokenC, expiresAt },
            })

            const socketB = createAuthenticatedSocketClient(tokenB)
            const socketC = createAuthenticatedSocketClient(tokenC)
            connectedSockets.push(socketB, socketC)

            await connectAndAuth(socketB)
            await connectAndAuth(socketC)

            // B listens — should NOT receive any typing:update from C
            const noEventPromise = waitForTypingOrNull(socketB, 600)

            // C tries to send typing:start for a conversation it does not belong to
            socketC.emit("typing:start", { conversationId })

            const event = await noEventPromise
            if (event !== null) {
                // If any event arrived it must not be from C
                expect(event.userId).not.toBe(userC.id)
            }

            // Redis key should NOT have been set for the outsider
            const exists = await redis.exists(`typing:${conversationId}:${userC.id}`)
            expect(exists).toBe(0)
        })

        /**
         * TC-T-05: TTL expiry — Redis key vanishes automatically after 8 seconds
         * This is a lightweight check: we set a short TTL and verify the key is gone.
         */
        test("TC-T-05: typing Redis key expires automatically after TTL", async () => {
            const { userA, tokenA, conversationId } = await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            connectedSockets.push(socketA)
            await connectAndAuth(socketA)

            socketA.emit("typing:start", { conversationId })
            await new Promise((resolve) => setTimeout(resolve, 150))

            // Verify key exists
            const keyBefore = await redis.exists(`typing:${conversationId}:${userA.id}`)
            expect(keyBefore).toBe(1)

            // Manually expire the key immediately (simulates TTL expiry)
            await redis.expire(`typing:${conversationId}:${userA.id}`, 0)
            await new Promise((resolve) => setTimeout(resolve, 50))

            const keyAfter = await redis.exists(`typing:${conversationId}:${userA.id}`)
            expect(keyAfter).toBe(0)
        })

        /**
         * TC-T-06: user:away while typing should clear typing key and broadcast isTyping:false
         *
         * Scenario: A starts typing, then navigates away (user:away).
         * Expected:
         *   - typing:{conversationId}:{userId} key deleted from Redis
         *   - B receives typing:update { isTyping: false } for A
         */
        test("TC-T-06: user:away while typing should clear typing key and broadcast isTyping:false", async () => {
            const { userA, tokenA, tokenB, conversationId } =
                await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB)

            await connectAndAuth(socketA)
            await connectAndAuth(socketB)

            // A starts typing
            socketA.emit("typing:start", { conversationId })
            await new Promise((resolve) => setTimeout(resolve, 150))

            // Confirm typing key is set in Redis
            const keyBefore = await redis.exists(`typing:${conversationId}:${userA.id}`)
            expect(keyBefore).toBe(1)

            // B listens for the typing:update { isTyping: false } triggered by user:away
            const stopPromise = waitForSocketEvent<TypingPayload>(socketB, "typing:update", 3000)

            socketA.emit("user:away")

            const event = await stopPromise
            expect(event.userId).toBe(userA.id)
            expect(event.conversationId).toBe(conversationId)
            expect(event.isTyping).toBe(false)

            // Redis typing key must be deleted
            const keyAfter = await redis.exists(`typing:${conversationId}:${userA.id}`)
            expect(keyAfter).toBe(0)
        })

        /**
         * TC-T-07: New socket should receive initial typing state on connect
         *
         * Scenario: A is already typing. B connects.
         * Expected: B receives typing:update { isTyping: true, userId: A } immediately on connect
         * without needing to wait for the next typing:start from A.
         */
        test("TC-T-07: connecting socket should receive initial typing state for active typists", async () => {
            const { userA, tokenA, tokenB, conversationId } =
                await createTwoUsersInConversation(testPrisma)

            // A connects and starts typing before B joins
            const socketA = createAuthenticatedSocketClient(tokenA)
            connectedSockets.push(socketA)
            await connectAndAuth(socketA)

            socketA.emit("typing:start", { conversationId })
            await new Promise((resolve) => setTimeout(resolve, 150))

            // B connects while A is actively typing
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketB)

            // Start listening before connecting so we catch the initial push
            const initialTypingPromise = waitForSocketEvent<TypingPayload>(
                socketB,
                "typing:update",
                3000
            )
            socketB.connect()
            await waitForSocketConnect(socketB)
            await waitForSocketEvent(socketB, "authenticated")

            const event = await initialTypingPromise
            expect(event.userId).toBe(userA.id)
            expect(event.conversationId).toBe(conversationId)
            expect(event.isTyping).toBe(true)
        })

        /**
         * TC-T-08: Sender should NOT receive their own typing:update echo
         *
         * socket.to(room) excludes the sender. Verifies this semantics is preserved
         * so the sender's UI doesn't show their own "typing..." bubble.
         */
        test("TC-T-08: typing:start sender should not receive their own typing:update", async () => {
            const { tokenA, conversationId } = await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            connectedSockets.push(socketA)
            await connectAndAuth(socketA)

            const selfEchoPromise = waitForTypingOrNull(socketA, 500)
            socketA.emit("typing:start", { conversationId })

            const selfEvent = await selfEchoPromise
            // Sender must not receive their own event
            expect(selfEvent).toBeNull()
        })

        /**
         * TC-T-09: Rapid consecutive typing:start messages should reset TTL (idempotent)
         *
         * Each typing:start sets SETEX which overwrites the key and resets TTL.
         * The key should still exist with a fresh TTL after repeated calls.
         */
        test("TC-T-09: repeated typing:start should refresh TTL (idempotent)", async () => {
            const { userA, tokenA, conversationId } = await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            connectedSockets.push(socketA)
            await connectAndAuth(socketA)

            // Emit twice rapidly
            socketA.emit("typing:start", { conversationId })
            await new Promise((resolve) => setTimeout(resolve, 50))

            // Manually reduce TTL to simulate time passing
            await redis.expire(`typing:${conversationId}:${userA.id}`, 2)

            // Second typing:start should reset TTL back to 8
            socketA.emit("typing:start", { conversationId })
            await new Promise((resolve) => setTimeout(resolve, 150))

            const ttl = await redis.ttl(`typing:${conversationId}:${userA.id}`)
            expect(ttl).toBeGreaterThan(2)
            expect(ttl).toBeLessThanOrEqual(8)
        })

        /**
         * TC-T-10: Two users typing simultaneously should both broadcast independently
         *
         * Verifies that per-user STRING keys don't interfere with each other —
         * the old shared-SET pattern would have had a single TTL for both users.
         */
        test("TC-T-10: two users typing simultaneously should both have independent Redis keys", async () => {
            const { userA, userB, tokenA, tokenB, conversationId } =
                await createTwoUsersInConversation(testPrisma)

            const socketA = createAuthenticatedSocketClient(tokenA)
            const socketB = createAuthenticatedSocketClient(tokenB)
            connectedSockets.push(socketA, socketB)

            await connectAndAuth(socketA)
            await connectAndAuth(socketB)

            // Both start typing concurrently
            socketA.emit("typing:start", { conversationId })
            socketB.emit("typing:start", { conversationId })
            await new Promise((resolve) => setTimeout(resolve, 200))

            const ttlA = await redis.ttl(`typing:${conversationId}:${userA.id}`)
            const ttlB = await redis.ttl(`typing:${conversationId}:${userB.id}`)

            // Both keys exist with independent TTLs
            expect(ttlA).toBeGreaterThan(0)
            expect(ttlA).toBeLessThanOrEqual(8)
            expect(ttlB).toBeGreaterThan(0)
            expect(ttlB).toBeLessThanOrEqual(8)
        })
    })
})
