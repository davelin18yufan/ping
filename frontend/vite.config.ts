import path from "node:path"

import { cloudflare } from "@cloudflare/vite-plugin"
import babel from "@rolldown/plugin-babel"
import tailwindcss from "@tailwindcss/vite"
import { devtools } from "@tanstack/devtools-vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import viteTsConfigPaths from "vite-tsconfig-paths"

const config = defineConfig({
    server: {
        port: 5173,
    },
    plugins: [
        devtools(),
        cloudflare({ viteEnvironment: { name: "ssr" } }),
        // this is the plugin that enables path aliases
        viteTsConfigPaths({
            projects: ["./tsconfig.json"],
        }),
        tailwindcss(),
        tanstackStart(),
        viteReact(),
        // plugin-react 6 no longer runs Babel itself, so the React Compiler
        // needs its own Babel plugin.
        babel({ presets: [reactCompilerPreset()] }),
    ],
    resolve: {
        alias: {
            react: path.resolve(import.meta.dirname, "node_modules/react"),
            "react-dom": path.resolve(import.meta.dirname, "node_modules/react-dom"),
        },
    },
})

export default config
