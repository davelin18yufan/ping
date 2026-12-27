import { preferenceStore } from "@stores/preferenceStore"
import { TanStackDevtools } from "@tanstack/react-devtools"
import type { QueryClient } from "@tanstack/react-query"
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from "@tanstack/react-router"
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools"
import { useStore } from "@tanstack/react-store"
import { useEffect } from "react"

import { useHeartbeat } from "@/hooks/useHeartbeat"
import { useSessionGuard } from "@/hooks/useSessionGuard"
import TanStackQueryDevtools from "@/integrations/tanstack-query/devtools"
import * as TanstackQuery from "@/integrations/tanstack-query/root-provider"
import type { AuthSession } from "@/lib/auth-client"

import appCss from "../styles.css?url"

interface PingContext {
    queryClient: QueryClient
    session?: AuthSession | null
}

export const Route = createRootRouteWithContext<PingContext>()({
    head: () => ({
        meta: [
            {
                charSet: "utf-8",
            },
            {
                name: "viewport",
                content: "width=device-width, initial-scale=1",
            },
            {
                title: "Ping Messenger",
            },
        ],
        links: [
            {
                rel: "stylesheet",
                href: appCss,
            },
        ],
    }),

    shellComponent: RootDocument,
    component: RootComponent,
})

/**
 * PreferenceHtmlManager
 * Keeps <html> data attributes (data-theme, data-aesthetic) and .minimal class
 * in sync with the preferenceStore. This replaces the old HtmlClassManager
 * which required AestheticModeProvider context.
 */
function PreferenceHtmlManager() {
    const themeSlug = useStore(preferenceStore, (s) => s.themeSlug)
    const aestheticMode = useStore(preferenceStore, (s) => s.aestheticMode)

    useEffect(() => {
        document.documentElement.dataset.theme = themeSlug
    }, [themeSlug])

    useEffect(() => {
        document.documentElement.dataset.aesthetic = aestheticMode
        document.documentElement.classList.toggle("minimal", aestheticMode === "minimal")
    }, [aestheticMode])

    return null
}

/**
 * SessionGuardMounter
 * Mounts the useSessionGuard hook inside the app shell.
 */
function SessionGuardMounter() {
    useSessionGuard()
    return null
}

/**
 * HeartbeatMounter
 * Mounts the useHeartbeat hook as a singleton at the root layout.
 * Emits Socket.io "heartbeat" every 30 s and "user:away" on tab hide / unload.
 */
function HeartbeatMounter() {
    useHeartbeat()
    return null
}

/**
 * RootDocument — HTML shell (shellComponent)
 *
 * Renders the static HTML structure only: <html>, <head>, <body>.
 * Must NOT use router context hooks (not available in shellComponent).
 * App-level providers and components live in RootComponent below.
 *
 * The inline <script> runs before any CSS paint to prevent FOUC when
 * restoring theme/aesthetic preferences from localStorage.
 */
function RootDocument({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <head>
                {/* FOUC prevention: apply theme/aesthetic before first paint */}
                <script
                    dangerouslySetInnerHTML={{
                        __html:
                            `try{var p=JSON.parse(localStorage.getItem('ping-preferences')||'{}');` +
                            `document.documentElement.dataset.theme=p.themeSlug||'frost';` +
                            `document.documentElement.dataset.aesthetic=p.aestheticMode||'ornate';` +
                            `if(p.aestheticMode==='minimal')document.documentElement.classList.add('minimal')}catch(e){}`,
                    }}
                />
                <HeadContent />
            </head>
            <body>
                {children}
                <Scripts />
            </body>
        </html>
    )
}

/**
 * RootComponent — application shell (component)
 *
 * Wraps the entire route tree with QueryClientProvider and other
 * app-level providers. Rendered inside RootDocument's {children}.
 * Has full access to router context (queryClient, session, etc.).
 */
function RootComponent() {
    const { queryClient } = Route.useRouteContext()

    return (
        <TanstackQuery.Provider queryClient={queryClient}>
            <PreferenceHtmlManager />
            <SessionGuardMounter />
            <HeartbeatMounter />
            <Outlet />
            <TanStackDevtools
                config={{
                    position: "bottom-right",
                }}
                plugins={[
                    {
                        name: "Tanstack Router",
                        render: <TanStackRouterDevtoolsPanel />,
                    },
                    TanStackQueryDevtools,
                ]}
            />
        </TanstackQuery.Provider>
    )
}
