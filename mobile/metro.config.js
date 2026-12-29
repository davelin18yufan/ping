const path = require("path")

const { getDefaultConfig } = require("expo/metro-config")
const { withNativeWind } = require("nativewind/metro")

const config = getDefaultConfig(__dirname)

// Web uses a newer React than React Native supports. Code in /shared must use
// the mobile copy, otherwise two React instances end up in the bundle.
const SINGLETONS = /^(react|react-dom|react-native)(\/|$)/
const projectOrigin = path.join(__dirname, "package.json")
const sharedRoot = path.resolve(__dirname, "../shared") + path.sep

config.resolver.resolveRequest = (context, moduleName, platform) => {
    const isSharedImport =
        context.originModulePath.startsWith(sharedRoot) &&
        SINGLETONS.test(moduleName)

    return context.resolveRequest(
        isSharedImport
            ? { ...context, originModulePath: projectOrigin }
            : context,
        moduleName,
        platform
    )
}

module.exports = withNativeWind(config, {
    input: "./app/global.css",
    // The default is 14, which makes every size smaller than on the web
    inlineRem: 16,
})
