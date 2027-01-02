/**
 * Colors for APIs that take values instead of class names. Everything else uses
 * NativeWind classes, which read the same tokens.
 */

import { DarkTheme, DefaultTheme, type Theme } from "@react-navigation/native"
import { colors } from "@shared/design-tokens/colors"
import { oklchToRgb } from "@shared/design-tokens/utils/oklch-to-rgb"
import { useColorScheme } from "react-native"

function createNavigationTheme(base: Theme, mode: "light" | "dark"): Theme {
    return {
        ...base,
        colors: {
            primary: oklchToRgb(colors.primary[mode]),
            background: oklchToRgb(colors.background[mode]),
            card: oklchToRgb(colors.card[mode]),
            text: oklchToRgb(colors.foreground[mode]),
            border: oklchToRgb(colors.border[mode]),
            notification: oklchToRgb(colors.destructive[mode]),
        },
    }
}

const themes = {
    light: createNavigationTheme(DefaultTheme, "light"),
    dark: createNavigationTheme(DarkTheme, "dark"),
}

export function useNavigationTheme(): Theme {
    return themes[useColorScheme() === "dark" ? "dark" : "light"]
}

/** One design token as a value, for icons and other props that take colors */
export function useTokenColor(name: "foreground" | "destructive" | "primary") {
    const mode = useColorScheme() === "dark" ? "dark" : "light"
    return oklchToRgb(colors[name][mode])
}
