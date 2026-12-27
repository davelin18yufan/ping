import fs from "fs"
import path from "path"

import tailwindConfig from "../../tailwind.config"
import { shadows } from "../../../shared/design-tokens/shadows"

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
})
