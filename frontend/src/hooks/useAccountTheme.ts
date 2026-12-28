/**
 * useAccountTheme — reads and changes the active theme.
 *
 * The theme lives in preferenceStore so it applies instantly and before paint.
 * When logged in, the choice is also saved to the account, and the account's
 * saved theme is applied on load so it follows the user across devices.
 */

import type { ThemeSlug } from "@shared/themes/registry"
import { isValidThemeSlug } from "@shared/themes/registry"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"

import { UPDATE_USER_THEME_MUTATION } from "@/graphql/operations/user"
import { accountThemeQueryOptions } from "@/graphql/options/user"
import { useTheme } from "@/hooks/useTheme"
import { graphqlFetch } from "@/lib/graphql-client"
import { preferenceStore, setTheme } from "@/stores/preferenceStore"

export function useAccountTheme(isAuthenticated: boolean) {
    const { slug } = useTheme()
    const queryClient = useQueryClient()
    const { queryKey } = accountThemeQueryOptions

    const { data: savedSlug } = useQuery({
        ...accountThemeQueryOptions,
        enabled: isAuthenticated,
    })

    useEffect(() => {
        if (isAuthenticated && savedSlug && isValidThemeSlug(savedSlug)) setTheme(savedSlug)
    }, [isAuthenticated, savedSlug])

    const { mutate, isError } = useMutation({
        mutationFn: (themeSlug: ThemeSlug) =>
            graphqlFetch(UPDATE_USER_THEME_MUTATION, { themeSlug }),
        // Run saves one at a time so the last choice is the one that is kept
        scope: { id: "account-theme" },
        onMutate: async (themeSlug) => {
            const previous = preferenceStore.state.themeSlug
            setTheme(themeSlug)
            // A load still in flight must not overwrite the new choice
            await queryClient.cancelQueries({ queryKey })
            queryClient.setQueryData(queryKey, themeSlug)
            return { previous }
        },
        onError: (_error, themeSlug, context) => {
            // Skip the rollback if the user has already picked something else
            if (!context || preferenceStore.state.themeSlug !== themeSlug) return
            setTheme(context.previous)
            queryClient.setQueryData(queryKey, context.previous)
        },
    })

    const selectTheme = (next: ThemeSlug) => {
        if (next === slug) return
        if (isAuthenticated) mutate(next)
        else setTheme(next)
    }

    return { slug, selectTheme, hasSaveError: isError }
}
