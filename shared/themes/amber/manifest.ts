import type { ThemeManifest } from "../engine/types"

export const amberManifest: ThemeManifest = {
    slug: "amber",
    name: "Amber",
    description: "Living fire. Embers rise with the conversation.",
    author: "official",
    previewColor: "oklch(0.68 0.16 55)",
    effects: {
        ambient: [
            {
                type: "particle-system",
                mode: "rise",
                asset: "/themes/amber/ember.svg",
                density: 1.5,
                speed: [0.5, 1.8],
                sway: 20,
                opacity: 0.7,
            },
        ],
        slots: {
            "conversation-item:hover": [
                {
                    type: "particle-burst",
                    asset: "/themes/amber/ember-small.svg",
                    count: 6,
                    spread: 30,
                },
            ],
        },
    },
}
