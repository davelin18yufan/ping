/**
 * Stickers Resolvers
 *
 * GraphQL resolvers for the Content Pack system (sticker packs) and App Theme Engine.
 * Implements:
 * - stickerPacks: list all packs with their stickers (for the picker UI)
 * - sendSticker: send a sticker as a message (messageType = STICKER, content = null)
 * - updateUserTheme: update the current user's global app theme preference
 * - Message.sticker: field resolver backed by a per-request DataLoader
 */

import { GraphQLError } from "graphql"
import type { GraphQLContext } from "../context"
import type { MessageRecord, StickerPackParent, StickerParent, UserRecord } from "../types"
import { requireAuth, getParticipant, toISO } from "./utils"
import { getIO } from "@/socket"
import { MessageType, MessageStatusType } from "@generated/prisma/enums"

/** Must match the themes registered in shared/themes/registry.ts */
const VALID_THEME_SLUGS = new Set(["frost", "amber", "pine"])

// ---------------------------------------------------------------------------
// Query Resolvers
// ---------------------------------------------------------------------------

const Query = {
    stickerPacks: async (
        _parent: unknown,
        _args: Record<string, never>,
        context: GraphQLContext
    ): Promise<StickerPackParent[]> => {
        requireAuth(context)

        return context.prisma.stickerPack.findMany({
            orderBy: { sortOrder: "asc" },
            select: {
                id: true,
                name: true,
                slug: true,
                description: true,
                thumbnailUrl: true,
                isOfficial: true,
                sortOrder: true,
                stickers: {
                    orderBy: { sortOrder: "asc" },
                    select: { id: true, packId: true, name: true, url: true, sortOrder: true },
                },
            },
        })
    },
}

// ---------------------------------------------------------------------------
// Mutation Resolvers
// ---------------------------------------------------------------------------

const Mutation = {
    sendSticker: async (
        _parent: unknown,
        args: { conversationId: string; stickerId: string },
        context: GraphQLContext
    ): Promise<MessageRecord> => {
        const userId = requireAuth(context)

        // Run sticker existence check and participant auth in parallel
        const [sticker, participant] = await Promise.all([
            context.prisma.sticker.findUnique({
                where: { id: args.stickerId },
                select: { id: true },
            }),
            getParticipant(context.prisma, args.conversationId, userId),
        ])

        if (!sticker) {
            throw new GraphQLError("Sticker not found", {
                extensions: { code: "NOT_FOUND", status: 404 },
            })
        }
        if (!participant) {
            throw new GraphQLError("Not a participant of this conversation", {
                extensions: { code: "FORBIDDEN", status: 403 },
            })
        }

        const message = await context.prisma.message.create({
            data: {
                conversationId: args.conversationId,
                senderId: userId,
                content: null,
                messageType: MessageType.STICKER,
                stickerId: args.stickerId,
            },
            select: {
                id: true,
                conversationId: true,
                senderId: true,
                content: true,
                messageType: true,
                imageUrl: true,
                stickerId: true,
                createdAt: true,
                replyToId: true,
                pinnedAt: true,
                deletedAt: true,
            },
        })

        const messageRecord: MessageRecord = {
            id: message.id,
            conversationId: message.conversationId,
            senderId: message.senderId,
            content: message.content,
            messageType: message.messageType,
            imageUrl: message.imageUrl,
            stickerId: message.stickerId,
            createdAt: message.createdAt.toISOString(),
            status: MessageStatusType.SENT,
            replyToId: message.replyToId,
            pinnedAt: toISO(message.pinnedAt),
            deletedAt: toISO(message.deletedAt),
            replyTo: null,
        }

        try {
            const io = getIO()
            io.to(args.conversationId).emit("message:new", {
                message: messageRecord,
                conversationId: args.conversationId,
            })
        } catch {
            // Non-fatal in test environment
        }

        return messageRecord
    },

    updateUserTheme: async (
        _parent: unknown,
        args: { themeSlug: string },
        context: GraphQLContext
    ): Promise<UserRecord> => {
        const userId = requireAuth(context)

        if (!VALID_THEME_SLUGS.has(args.themeSlug)) {
            throw new GraphQLError("Unknown theme", {
                extensions: { code: "BAD_USER_INPUT", status: 400 },
            })
        }

        const user = await context.prisma.user.update({
            where: { id: userId },
            data: { themeSlug: args.themeSlug },
            select: {
                id: true,
                email: true,
                emailVerified: true,
                name: true,
                image: true,
                createdAt: true,
                updatedAt: true,
                statusMessage: true,
                aestheticMode: true,
                themeSlug: true,
            },
        })

        return {
            ...user,
            createdAt: user.createdAt.toISOString(),
            updatedAt: user.updatedAt.toISOString(),
        }
    },
}

// ---------------------------------------------------------------------------
// Type-level Resolvers
// ---------------------------------------------------------------------------

/**
 * Message.sticker field resolver.
 * Delegates to a per-request DataLoader to batch sticker lookups across
 * all STICKER messages in a single message list query.
 */
const messageStickerResolver = async (
    parent: MessageRecord,
    _args: unknown,
    context: GraphQLContext
): Promise<StickerParent | null> => {
    if (!parent.stickerId) return null
    return context.loaders.sticker.load(parent.stickerId)
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export const stickersResolvers = {
    Query,
    Mutation,
    messageStickerResolver,
}
