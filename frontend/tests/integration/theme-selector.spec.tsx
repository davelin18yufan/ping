/**
 * ThemeSelector Tests — Feature 1.4.2 (TC-F-S-11)
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ThemeSelector } from "@/components/theme/ThemeSelector"
import { preferenceStore, setTheme } from "@/stores/preferenceStore"

const mockGraphqlFetch = vi.fn()

vi.mock("@/lib/graphql-client", () => ({
    graphqlFetch: (...args: unknown[]) => mockGraphqlFetch(...args),
}))

const isMutation = (query: unknown) => String(query).includes("updateUserTheme")
const mutationCalls = () => mockGraphqlFetch.mock.calls.filter(([query]) => isMutation(query))

function mockServer(savedTheme: string, save?: () => Promise<unknown>) {
    mockGraphqlFetch.mockImplementation(
        async (query: string, variables?: { themeSlug: string }) => {
            if (!isMutation(query)) return { me: { id: "u1", themeSlug: savedTheme } }
            if (save) return save()
            return { updateUserTheme: { id: "u1", themeSlug: variables?.themeSlug } }
        }
    )
}

function setup(isAuthenticated = true) {
    render(
        <QueryClientProvider
            client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
        >
            <ThemeSelector isAuthenticated={isAuthenticated} />
        </QueryClientProvider>
    )
    return userEvent.setup()
}

const themeButton = (name: string) => screen.getByRole("button", { name })
const expectActive = (name: string) =>
    waitFor(() => expect(themeButton(name)).toHaveAttribute("aria-pressed", "true"))

describe("ThemeSelector", () => {
    beforeEach(() => {
        mockGraphqlFetch.mockReset()
        act(() => setTheme("frost"))
    })

    it("TC-F-S-11: marks the active theme, applies and saves a new choice", async () => {
        mockServer("frost")
        const user = setup()

        await expectActive("Frost")
        expect(themeButton("Amber")).toHaveAttribute("aria-pressed", "false")
        expect(themeButton("Pine")).toHaveAttribute("aria-pressed", "false")

        await user.click(themeButton("Amber"))

        await expectActive("Amber")
        expect(themeButton("Frost")).toHaveAttribute("aria-pressed", "false")
        expect(document.documentElement.dataset.theme).toBe("amber")
        await waitFor(() => expect(mutationCalls()).toHaveLength(1))
        expect(mutationCalls()[0]?.[1]).toEqual({ themeSlug: "amber" })
    })

    it("applies the theme saved on the account", async () => {
        mockServer("pine")
        setup()
        await expectActive("Pine")
        expect(mutationCalls()).toHaveLength(0)
    })

    it("ignores a saved theme this client does not know", async () => {
        mockServer("future-theme")
        setup()
        await waitFor(() => expect(mockGraphqlFetch).toHaveBeenCalled())
        await expectActive("Frost")
    })

    it("restores the previous theme when saving fails", async () => {
        mockServer("frost", () => Promise.reject(new Error("offline")))
        const user = setup()
        await expectActive("Frost")

        await user.click(themeButton("Pine"))

        expect(await screen.findByText("Could not save the theme")).toBeInTheDocument()
        await expectActive("Frost")
    })

    it("does not let a slow initial load overwrite a new choice", async () => {
        let resolveLoad: (value: unknown) => void = () => {}
        mockGraphqlFetch.mockImplementation((query: string) =>
            isMutation(query)
                ? Promise.resolve({ updateUserTheme: { id: "u1", themeSlug: "amber" } })
                : new Promise((resolve) => {
                      resolveLoad = resolve
                  })
        )
        const user = setup()
        await user.click(themeButton("Amber"))
        await waitFor(() => expect(mutationCalls()).toHaveLength(1))

        await act(async () => {
            resolveLoad({ me: { id: "u1", themeSlug: "pine" } })
        })
        expect(preferenceStore.state.themeSlug).toBe("amber")
    })

    it("works locally without calling the API when logged out", async () => {
        const user = setup(false)
        await user.click(themeButton("Pine"))
        await expectActive("Pine")
        expect(mockGraphqlFetch).not.toHaveBeenCalled()
    })
})
