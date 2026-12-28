/**
 * Official sticker packs.
 *
 * Images live in frontend/public/stickers. IDs are fixed so the seed can be
 * re-run, in any environment, without breaking messages that use a sticker.
 *
 * Usage: bun run db:seed:stickers
 */

import type { PrismaClient } from "../generated/prisma/client"

interface StickerSeed {
    id: string
    name: string
    url: string
}

interface StickerPackSeed {
    id: string
    slug: string
    name: string
    description: string
    thumbnailUrl: string
    stickers: StickerSeed[]
}

const banter = (slug: string, name: string): StickerSeed => ({
    id: `banter-${slug}`,
    name,
    url: `/stickers/banter/${slug}.svg`,
})

export const STICKER_PACKS: StickerPackSeed[] = [
    {
        id: "pack-banter",
        slug: "banter",
        name: "Banter",
        description: "Loud feelings for people who can take it.",
        thumbnailUrl: "/stickers/banter/hmph.svg",
        stickers: [
            banter("hmph", "Hmph"),
            banter("boom", "Boom"),
            banter("eye-roll", "Eye roll"),
            banter("smug", "Smug"),
            banter("cry", "Cry me a river"),
            banter("zip-it", "Zip it"),
            banter("shocked", "Excuse me?"),
            banter("truce", "Truce"),
        ],
    },
]

export async function seedStickerPacks(prisma: PrismaClient): Promise<void> {
    for (const [packOrder, { stickers, id, ...pack }] of STICKER_PACKS.entries()) {
        const packData = { ...pack, sortOrder: packOrder }
        await prisma.stickerPack.upsert({
            where: { id },
            update: packData,
            create: { id, ...packData },
        })
        for (const [sortOrder, { id: stickerId, ...sticker }] of stickers.entries()) {
            const stickerData = { ...sticker, packId: id, sortOrder }
            await prisma.sticker.upsert({
                where: { id: stickerId },
                update: stickerData,
                create: { id: stickerId, ...stickerData },
            })
        }
    }
}
