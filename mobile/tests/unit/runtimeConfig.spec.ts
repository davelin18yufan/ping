import fs from "fs"
import path from "path"

import { cssToReactNativeRuntime } from "react-native-css-interop/css-to-rn"
import tailwindcss from "tailwindcss"

import tailwindConfig from "../../tailwind.config"
import { shadows } from "../../../shared/design-tokens/shadows"

// The copy of PostCSS that Tailwind uses
const postcss = jest.requireActual(
    require.resolve("postcss", { paths: [require.resolve("tailwindcss")] })
)

const projectRoot = path.resolve(__dirname, "../..")

describe("Mobile runtime configuration", () => {
    it("uses the exact React version required by the React Native renderer", () => {
        const renderer = fs.readFileSync(
            path.join(
                projectRoot,
                "node_modules/react-native/Libraries/Renderer/implementations/ReactNativeRenderer-dev.js"
            ),
            "utf8"
        )
        const expected = renderer.match(
            /"([\d.]+)" !== isomorphicReactPackageVersion/
        )?.[1]
        const { version } = JSON.parse(
            fs.readFileSync(
                path.join(projectRoot, "node_modules/react/package.json"),
                "utf8"
            )
        )

        expect(expected).toBeDefined()
        expect(version).toBe(expected)
    })

    it("resolves the NativeWind JSX runtime from the project", () => {
        expect(
            fs.existsSync(
                path.join(
                    projectRoot,
                    "node_modules/react-native-css-interop/package.json"
                )
            )
        ).toBe(true)
    })

    it("exposes the box-shadow scale and only valid colors to Tailwind", () => {
        const extend = tailwindConfig.theme?.extend

        expect(extend?.boxShadow).toEqual(shadows)
        expect(extend?.colors).not.toHaveProperty("glass-blur")
    })

    it("gives every color a light and a dark value on the device", async () => {
        const css = fs.readFileSync(
            path.join(projectRoot, "app/global.css"),
            "utf8"
        )
        const { css: compiled } = await postcss([
            tailwindcss(tailwindConfig),
        ]).process(css, { from: undefined })
        const { rootVariables = {} } = cssToReactNativeRuntime(compiled)

        // Tailwind leaves out the colors that no screen uses
        const values = Object.values(rootVariables)
        expect(values.length).toBeGreaterThan(0)
        for (const value of values) {
            expect(value).toEqual({
                light: expect.anything(),
                dark: expect.anything(),
            })
        }
        const background = rootVariables["--color-background"]
        expect(background?.light).not.toEqual(background?.dark)
    })
})
