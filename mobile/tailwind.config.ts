import type { Config } from "tailwindcss"
import plugin from "tailwindcss/plugin"
import {
    colors,
    spacing,
    fontSize as sharedFontSize,
    fontFamily,
    nativeBorderRadius,
    shadows,
} from "../shared/design-tokens"
import { oklchToRgb } from "../shared/design-tokens/utils/oklch-to-rgb"
import type { ColorTokens } from "../shared/design-tokens/types"

const colorNames = (Object.keys(colors) as (keyof ColorTokens)[])
    // glassBlur is a length, not a color
    .filter((name) => name !== "glassBlur")
    .map((name) => ({
        name,
        kebabName: name.replace(/([A-Z])/g, "-$1").toLowerCase(),
    }))

/** CSS variables for one mode. React Native cannot read OKLCH, so use RGB. */
function createColorVariables(mode: "light" | "dark") {
    return Object.fromEntries(
        colorNames.map(({ name, kebabName }) => [
            `--color-${kebabName}`,
            oklchToRgb(colors[name][mode]),
        ])
    )
}

/**
 * Convert readonly fontSize object to mutable format for Tailwind
 */
function convertFontSize() {
    const result: Record<string, [string, { lineHeight: string }]> = {}

    Object.entries(sharedFontSize).forEach(([key, value]) => {
        result[key] = [value[0], { lineHeight: value[1].lineHeight }]
    })

    return result
}

/**
 * Convert numeric borderRadius to string format (px) for Tailwind
 */
function convertBorderRadius() {
    const result: Record<string, string> = {}

    Object.entries(nativeBorderRadius).forEach(([key, value]) => {
        result[key] = typeof value === "number" ? `${value}px` : value
    })

    return result
}

/**
 * Tailwind CSS configuration for Mobile (React Native + NativeWind)
 * Integrates with shared design tokens from /shared/design-tokens
 */
const config: Config = {
    content: [
        "./App.{js,jsx,ts,tsx}",
        "./app/**/*.{js,jsx,ts,tsx}",
        "./components/**/*.{js,jsx,ts,tsx}",
        "./screens/**/*.{js,jsx,ts,tsx}",
        "./src/**/*.{js,jsx,ts,tsx}",
    ],
    presets: [require("nativewind/preset")],
    darkMode: "media",
    theme: {
        extend: {
            // Colors: variables that follow the light or dark mode of the device
            colors: Object.fromEntries(
                colorNames.map(({ kebabName }) => [
                    kebabName,
                    `var(--color-${kebabName})`,
                ])
            ),

            // Spacing: Same as Web
            spacing,

            // Typography: Font sizes with line heights (converted from readonly)
            fontSize: convertFontSize(),

            // Font families: Join arrays to strings
            fontFamily: {
                sans: fontFamily.sans.join(", "),
                mono: fontFamily.mono.join(", "),
            },

            // Border radius: Converted to string format (px)
            borderRadius: convertBorderRadius(),

            // Box shadow: Use web shadow strings
            // Note: For React Native, use nativeShadows directly in components
            boxShadow: shadows,
        },
    },
    plugins: [
        plugin(({ addBase }) => {
            addBase({
                ":root": createColorVariables("light"),
                "@media (prefers-color-scheme: dark)": {
                    ":root": createColorVariables("dark"),
                },
            })
        }),
    ],
}

export default config
