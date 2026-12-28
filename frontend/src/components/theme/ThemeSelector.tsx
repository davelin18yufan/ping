/**
 * ThemeSelector — one swatch button per registered theme.
 *
 * Swatch colors come from [data-theme-swatch] rules next to the theme tokens.
 */

import { THEME_SLUGS, THEMES } from "@shared/themes/registry"

import { useAccountTheme } from "@/hooks/useAccountTheme"

import "@/styles/components/theme-selector.css"

interface ThemeSelectorProps {
    /** Saves the choice to the account when true, otherwise only on this device */
    isAuthenticated: boolean
}

export function ThemeSelector({ isAuthenticated }: ThemeSelectorProps) {
    const { slug: activeSlug, selectTheme, hasSaveError } = useAccountTheme(isAuthenticated)

    return (
        <div className="theme-selector" role="group" aria-label="Color theme">
            {THEME_SLUGS.map((slug) => {
                const theme = THEMES.find((t) => t.slug === slug)
                return (
                    <button
                        key={slug}
                        type="button"
                        className="theme-selector__option"
                        data-theme-swatch={slug}
                        onClick={() => selectTheme(slug)}
                        aria-label={theme?.name}
                        aria-pressed={slug === activeSlug}
                        title={theme?.name}
                    >
                        <span className="theme-selector__swatch" aria-hidden="true" />
                    </button>
                )
            })}
            <span className="sr-only" aria-live="polite">
                {hasSaveError ? "Could not save the theme" : ""}
            </span>
        </div>
    )
}
