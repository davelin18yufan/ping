/**
 * StickerPickerButton — opens a tabbed sticker picker popover.
 *
 * Click-outside mirrors RitualPickerButton: document mousedown checks
 * containment against the root container.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Sticker as StickerIcon } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"

import { SEND_STICKER_MUTATION, STICKER_PACKS_QUERY } from "@/graphql/operations/user"
import { conversationsQueryOptions } from "@/graphql/options/conversations"
import { graphqlFetch } from "@/lib/graphql-client"
import type { Message, StickerPack } from "@/types/conversations"

interface StickerPickerButtonProps {
    conversationId: string
    disabled?: boolean
}

export function StickerPickerButton({
    conversationId,
    disabled = false,
}: StickerPickerButtonProps) {
    const [isPickerOpen, setIsPickerOpen] = useState(false)
    const [activePackId, setActivePackId] = useState<string | null>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const queryClient = useQueryClient()

    const { data: stickerPacks, isPending: isPacksLoading } = useQuery({
        queryKey: ["stickerPacks"] as const,
        queryFn: async () => {
            const data = await graphqlFetch<{ stickerPacks: StickerPack[] }>(STICKER_PACKS_QUERY)
            return data.stickerPacks
        },
        staleTime: 5 * 60_000,
        gcTime: 30 * 60_000,
    })

    useEffect(() => {
        if (activePackId || !stickerPacks || stickerPacks.length === 0) return
        setActivePackId(stickerPacks[0]?.id ?? null)
    }, [activePackId, stickerPacks])

    const mutation = useMutation({
        mutationFn: (stickerId: string) =>
            graphqlFetch<{ sendSticker: Message }>(SEND_STICKER_MUTATION, {
                conversationId,
                stickerId,
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["messages", conversationId] })
            void queryClient.invalidateQueries({ queryKey: conversationsQueryOptions.queryKey })
        },
    })

    useEffect(() => {
        if (!isPickerOpen) return

        const handleMouseDown = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setIsPickerOpen(false)
            }
        }

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setIsPickerOpen(false)
            }
        }

        document.addEventListener("mousedown", handleMouseDown)
        document.addEventListener("keydown", handleKeyDown)
        return () => {
            document.removeEventListener("mousedown", handleMouseDown)
            document.removeEventListener("keydown", handleKeyDown)
        }
    }, [isPickerOpen])

    const { mutate } = mutation
    const handleStickerSelect = useCallback(
        (stickerId: string) => {
            setIsPickerOpen(false)
            mutate(stickerId)
        },
        [mutate]
    )

    const activePack = stickerPacks?.find((pack) => pack.id === activePackId) ?? stickerPacks?.[0]

    return (
        <div ref={containerRef} style={{ position: "relative" }}>
            <button
                type="button"
                className="glass-button glass-button--icon"
                onClick={() => setIsPickerOpen((prev) => !prev)}
                aria-label="Send a sticker"
                aria-expanded={isPickerOpen}
                aria-haspopup="true"
                title="Sticker"
                disabled={disabled}
            >
                <StickerIcon size={16} aria-hidden="true" />
            </button>

            {isPickerOpen && (
                <div className="sticker-picker" role="menu" aria-label="Sticker picker">
                    {isPacksLoading ? (
                        <p className="sticker-picker__empty" aria-live="polite">
                            Loading stickers…
                        </p>
                    ) : stickerPacks && stickerPacks.length > 0 ? (
                        <>
                            <div className="sticker-picker__tabs" role="tablist">
                                {stickerPacks.map((pack) => (
                                    <button
                                        key={pack.id}
                                        type="button"
                                        className="sticker-picker__tab"
                                        onClick={() => setActivePackId(pack.id)}
                                        role="tab"
                                        aria-selected={pack.id === activePack?.id}
                                    >
                                        {pack.name}
                                    </button>
                                ))}
                            </div>

                            <div className="sticker-picker__grid" aria-label={activePack?.name}>
                                {activePack?.stickers.map((sticker) => (
                                    <button
                                        key={sticker.id}
                                        type="button"
                                        className="sticker-picker__item"
                                        onClick={() => handleStickerSelect(sticker.id)}
                                        role="menuitem"
                                        aria-label={sticker.name}
                                    >
                                        <img
                                            src={sticker.url}
                                            alt={sticker.name}
                                            width={56}
                                            height={56}
                                            draggable={false}
                                            className="select-none"
                                        />
                                    </button>
                                ))}
                            </div>
                        </>
                    ) : (
                        <p className="sticker-picker__empty">No stickers yet</p>
                    )}
                </div>
            )}
        </div>
    )
}
