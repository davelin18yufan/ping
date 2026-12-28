/**
 * StickerPickerButton Tests — Feature 1.4.2
 *
 * TC-F-S-01 to TC-F-S-04, plus the empty state.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { StickerPickerButton } from "@/components/chats/StickerPickerButton"

const mockGraphqlFetch = vi.fn()

vi.mock("@/lib/graphql-client", () => ({
    graphqlFetch: (...args: unknown[]) => mockGraphqlFetch(...args),
}))

const makePack = (id: string, name: string, stickerName: string) => ({
    id,
    name,
    slug: id,
    description: null,
    thumbnailUrl: `/stickers/${id}/thumb.svg`,
    isOfficial: true,
    sortOrder: 0,
    stickers: [
        {
            id: `${id}-1`,
            packId: id,
            name: stickerName,
            url: `/stickers/${id}/1.svg`,
            sortOrder: 0,
        },
    ],
})

function setup(packs = [makePack("banter", "Banter", "Boom"), makePack("cozy", "Cozy", "Hug")]) {
    mockGraphqlFetch.mockImplementation(async (query: string) =>
        query.includes("SendSticker") ? { sendSticker: { id: "msg-1" } } : { stickerPacks: packs }
    )
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
        <QueryClientProvider client={queryClient}>
            <StickerPickerButton conversationId="conv-1" />
        </QueryClientProvider>
    )
    return userEvent.setup()
}

const getTrigger = () => screen.getByRole("button", { name: "Send a sticker" })

describe("StickerPickerButton", () => {
    beforeEach(() => {
        mockGraphqlFetch.mockReset()
    })

    it("TC-F-S-01: renders a collapsed trigger", () => {
        setup()
        expect(getTrigger()).toHaveAttribute("aria-expanded", "false")
        expect(getTrigger()).toHaveAttribute("aria-haspopup", "true")
        expect(screen.queryByRole("menu")).not.toBeInTheDocument()
    })

    it("TC-F-S-02: opens the picker and switches between packs", async () => {
        const user = setup()
        await user.click(getTrigger())

        expect(getTrigger()).toHaveAttribute("aria-expanded", "true")
        expect(await screen.findByRole("img", { name: "Boom" })).toHaveAttribute(
            "src",
            "/stickers/banter/1.svg"
        )

        await user.click(screen.getByRole("tab", { name: "Cozy" }))
        expect(screen.getByRole("img", { name: "Hug" })).toBeInTheDocument()
        expect(screen.queryByRole("img", { name: "Boom" })).not.toBeInTheDocument()
    })

    it("TC-F-S-03: sends the chosen sticker and closes", async () => {
        const user = setup()
        await user.click(getTrigger())
        await user.click(await screen.findByRole("menuitem", { name: "Boom" }))

        expect(screen.queryByRole("menu")).not.toBeInTheDocument()
        await waitFor(() =>
            expect(mockGraphqlFetch).toHaveBeenCalledWith(expect.stringContaining("sendSticker"), {
                conversationId: "conv-1",
                stickerId: "banter-1",
            })
        )
    })

    it("TC-F-S-04: closes on Escape without sending", async () => {
        const user = setup()
        await user.click(getTrigger())
        await screen.findByRole("menuitem", { name: "Boom" })
        await user.keyboard("{Escape}")

        expect(screen.queryByRole("menu")).not.toBeInTheDocument()
        expect(getTrigger()).toHaveAttribute("aria-expanded", "false")
        expect(mockGraphqlFetch).toHaveBeenCalledTimes(1)
    })

    it("shows an empty state when there are no packs", async () => {
        const user = setup([])
        await user.click(getTrigger())
        expect(await screen.findByText("No stickers yet")).toBeInTheDocument()
    })
})
