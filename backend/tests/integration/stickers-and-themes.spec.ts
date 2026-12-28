/**
 * Sticker and Theme Integration Tests (Feature 1.4.2)
 *
 * Covers TC-S-01, 02, 04-09, 11 and 12 from docs/Feature-1.4.2-TDD-Tests.md.
 * TC-S-03 and TC-S-10 depend on StickerPack.isActive, which is not in the schema.
 */

import { afterEach, beforeEach, describe, expect, test } from "bun:test"

import { PrismaClient } from "@generated/prisma/client"
import { executeGraphQL, parseGraphQLResponse } from "@tests/fixtures/graphql"
import { createTestPrismaClient } from "@tests/fixtures/prisma"

import { seedStickerPacks, STICKER_PACKS } from "../../prisma/stickers"

const USER_ALICE = { id: "st-alice", email: "st-alice@test.com", name: "Alice" }
const USER_BOB = { id: "st-bob", email: "st-bob@test.com", name: "Bob" }
const USER_CAROL = { id: "st-carol", email: "st-carol@test.com", name: "Carol" }
const ALL_USERS = [USER_ALICE, USER_BOB, USER_CAROL]
const USER_IDS = ALL_USERS.map((u) => u.id)

const PACK_ID = "st-pack"
const STICKER_FIRST = "st-sticker-first"
const STICKER_SECOND = "st-sticker-second"

const PACKS_QUERY = `query { stickerPacks { slug name thumbnailUrl stickers { id name sortOrder } } }`
const SEND_MUTATION = `
    mutation Send($conversationId: ID!, $stickerId: ID!) {
        sendSticker(conversationId: $conversationId, stickerId: $stickerId) {
            id messageType content conversationId
            sticker { id url }
            sender { id }
        }
    }`
const THEME_MUTATION = `
    mutation Theme($themeSlug: String!) {
        updateUserTheme(themeSlug: $themeSlug) { id themeSlug }
    }`

type GQLResult = {
    data?: Record<string, any> | null
    errors?: Array<{ message: string; extensions?: { code?: string } }>
}

describe("Feature 1.4.2 - Stickers and Themes (Backend)", () => {
    let prisma: PrismaClient
    let conversationId: string
    let aliceToken: string

    async function gql(query: string, variables?: Record<string, unknown>, token?: string) {
        const response = await executeGraphQL(query, variables, token)
        return (await parseGraphQLResponse(response)) as GQLResult
    }

    async function createSession(userId: string): Promise<string> {
        const token = `st-session-${userId}-${crypto.randomUUID()}`
        await prisma.session.create({
            data: { userId, token, expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
        })
        return token
    }

    async function seedPack(): Promise<void> {
        await prisma.stickerPack.create({
            data: {
                id: PACK_ID,
                slug: "st-pack",
                name: "Test Pack",
                thumbnailUrl: "/stickers/test/first.svg",
                stickers: {
                    // Inserted out of order on purpose: sortOrder must decide the result
                    create: [
                        { id: STICKER_SECOND, name: "Second", url: "/s/2.svg", sortOrder: 1 },
                        { id: STICKER_FIRST, name: "First", url: "/s/1.svg", sortOrder: 0 },
                    ],
                },
            },
        })
    }

    beforeEach(async () => {
        prisma = createTestPrismaClient()
        await prisma.stickerPack.deleteMany()
        await prisma.user.createMany({
            data: ALL_USERS.map((u) => ({ ...u, emailVerified: true })),
            skipDuplicates: true,
        })
        const conversation = await prisma.conversation.create({
            data: {
                type: "ONE_TO_ONE",
                participants: {
                    create: [{ userId: USER_ALICE.id }, { userId: USER_BOB.id }],
                },
            },
        })
        conversationId = conversation.id
        aliceToken = await createSession(USER_ALICE.id)
    })

    afterEach(async () => {
        await prisma.message.deleteMany({ where: { conversationId } })
        await prisma.conversation.deleteMany({ where: { id: conversationId } })
        await prisma.stickerPack.deleteMany()
        await prisma.user.deleteMany({ where: { id: { in: USER_IDS } } })
        await prisma.$disconnect()
    })

    describe("stickerPacks", () => {
        test("TC-S-01: returns packs with stickers ordered by sortOrder", async () => {
            await seedPack()
            const { data, errors } = await gql(PACKS_QUERY, undefined, aliceToken)

            expect(errors).toBeUndefined()
            expect(data?.stickerPacks).toHaveLength(1)
            expect(data?.stickerPacks[0].slug).toBe("st-pack")
            expect(data?.stickerPacks[0].stickers.map((s: { id: string }) => s.id)).toEqual([
                STICKER_FIRST,
                STICKER_SECOND,
            ])
        })

        test("TC-S-02: requires authentication", async () => {
            const { errors } = await gql(PACKS_QUERY)
            expect(errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED")
        })

        test("TC-S-11: returns an empty array when there are no packs", async () => {
            const { data, errors } = await gql(PACKS_QUERY, undefined, aliceToken)
            expect(errors).toBeUndefined()
            expect(data?.stickerPacks).toEqual([])
        })
    })

    describe("sendSticker", () => {
        test("TC-S-04: creates a STICKER message without text content", async () => {
            await seedPack()
            const { data, errors } = await gql(
                SEND_MUTATION,
                { conversationId, stickerId: STICKER_FIRST },
                aliceToken
            )

            expect(errors).toBeUndefined()
            expect(data?.sendSticker).toMatchObject({
                messageType: "STICKER",
                content: null,
                conversationId,
                sticker: { id: STICKER_FIRST, url: "/s/1.svg" },
                sender: { id: USER_ALICE.id },
            })

            const stored = await prisma.message.findUnique({ where: { id: data?.sendSticker.id } })
            expect(stored?.messageType).toBe("STICKER")
            expect(stored?.stickerId).toBe(STICKER_FIRST)
            expect(stored?.content).toBeNull()
        })

        test("TC-S-05: rejects a user outside the conversation", async () => {
            await seedPack()
            const carolToken = await createSession(USER_CAROL.id)
            const { errors } = await gql(
                SEND_MUTATION,
                { conversationId, stickerId: STICKER_FIRST },
                carolToken
            )

            expect(errors?.[0]?.extensions?.code).toBe("FORBIDDEN")
            expect(await prisma.message.count({ where: { conversationId } })).toBe(0)
        })

        test.each(["st-does-not-exist", ""])(
            "TC-S-06/12: rejects unknown stickerId %p",
            async (stickerId) => {
                const { errors } = await gql(
                    SEND_MUTATION,
                    { conversationId, stickerId },
                    aliceToken
                )
                expect(errors?.[0]?.extensions?.code).toBe("NOT_FOUND")
                expect(await prisma.message.count({ where: { conversationId } })).toBe(0)
            }
        )

        test("TC-S-07: requires authentication", async () => {
            await seedPack()
            const { errors } = await gql(SEND_MUTATION, {
                conversationId,
                stickerId: STICKER_FIRST,
            })
            expect(errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED")
        })
    })

    test("forwardMessage keeps the sticker", async () => {
        await seedPack()
        const source = await prisma.message.create({
            data: {
                conversationId,
                senderId: USER_BOB.id,
                messageType: "STICKER",
                stickerId: STICKER_FIRST,
            },
        })
        const { data, errors } = await gql(
            `mutation Forward($messageId: ID!, $target: ID!) {
                forwardMessage(messageId: $messageId, targetConversationId: $target) {
                    messageType sticker { id }
                }
            }`,
            { messageId: source.id, target: conversationId },
            aliceToken
        )

        expect(errors).toBeUndefined()
        expect(data?.forwardMessage).toEqual({
            messageType: "STICKER",
            sticker: { id: STICKER_FIRST },
        })
    })

    describe("updateUserTheme", () => {
        test.each(["amber", "pine", "frost"])(
            "TC-S-08: persists %s and returns the user",
            async (themeSlug) => {
                const { data, errors } = await gql(THEME_MUTATION, { themeSlug }, aliceToken)

                expect(errors).toBeUndefined()
                expect(data?.updateUserTheme).toEqual({ id: USER_ALICE.id, themeSlug })

                const me = await gql(`query { me { themeSlug } }`, undefined, aliceToken)
                expect(me.data?.me.themeSlug).toBe(themeSlug)
            }
        )

        test.each(["neon-chaos", "", "FROST", "a".repeat(200)])(
            "TC-S-09: rejects unregistered slug %p and keeps the stored theme",
            async (themeSlug) => {
                await prisma.user.update({
                    where: { id: USER_ALICE.id },
                    data: { themeSlug: "pine" },
                })
                const { errors } = await gql(THEME_MUTATION, { themeSlug }, aliceToken)

                expect(errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT")
                const user = await prisma.user.findUnique({ where: { id: USER_ALICE.id } })
                expect(user?.themeSlug).toBe("pine")
            }
        )

        test("requires authentication", async () => {
            const { errors } = await gql(THEME_MUTATION, { themeSlug: "amber" })
            expect(errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED")
        })
    })

    describe("seedStickerPacks", () => {
        test("can run twice without duplicating rows or losing sent stickers", async () => {
            await seedStickerPacks(prisma)
            const [pack] = STICKER_PACKS
            const stickerId = pack!.stickers[0]!.id
            const sent = await gql(SEND_MUTATION, { conversationId, stickerId }, aliceToken)
            expect(sent.errors).toBeUndefined()

            await seedStickerPacks(prisma)

            const total = STICKER_PACKS.reduce((sum, p) => sum + p.stickers.length, 0)
            expect(await prisma.stickerPack.count()).toBe(STICKER_PACKS.length)
            expect(await prisma.sticker.count()).toBe(total)
            const message = await prisma.message.findUnique({
                where: { id: sent.data?.sendSticker.id },
            })
            expect(message?.stickerId).toBe(stickerId)
        })

        test("every seeded sticker has its image in the web app", async () => {
            for (const pack of STICKER_PACKS) {
                for (const url of [pack.thumbnailUrl, ...pack.stickers.map((s) => s.url)]) {
                    const file = Bun.file(`${import.meta.dir}/../../../frontend/public${url}`)
                    expect(await file.exists()).toBe(true)
                }
            }
        })
    })
})
