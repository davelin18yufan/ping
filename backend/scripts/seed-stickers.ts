/**
 * Load the official sticker packs into the database.
 * Safe to re-run: packs and stickers are upserted by their fixed ids.
 *
 * Usage: bun run db:seed:stickers
 */

import { PrismaPg } from "@prisma/adapter-pg"

import { PrismaClient } from "../generated/prisma/client"
import { seedStickerPacks, STICKER_PACKS } from "../prisma/stickers"

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error("DATABASE_URL is not defined")

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) })

try {
    await seedStickerPacks(prisma)
    const total = STICKER_PACKS.reduce((sum, pack) => sum + pack.stickers.length, 0)
    console.log(`Seeded ${STICKER_PACKS.length} sticker pack(s), ${total} stickers`)
} finally {
    await prisma.$disconnect()
}
