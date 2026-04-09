import type { ThemeManifest } from "../engine/types"

export const pineManifest: ThemeManifest = {
    slug: "pine",
    name: "Pine",
    description: "Deep forest. Fireflies drift through the night.",
    author: "official",
    previewColor: "oklch(0.80 0.18 115)",
    effects: {
        ambient: [
            {
                type: "particle-system",
                mode: "swarm",
                asset: "/themes/pine/firefly.svg",
                density: 6,
                speed: [0.3, 0.9],
                sway: 60,
                opacity: 0.8,
            },
        ],
    },
}
