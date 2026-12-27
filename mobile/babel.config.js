module.exports = function (api) {
    const isTest = api.env("test")

    return {
        presets: [
            ["babel-preset-expo", { jsxImportSource: "nativewind" }],
            "nativewind/babel",
            // Jest runs on Node; Metro must keep the Hermes targets set by Expo
            ...(isTest
                ? [
                      ["@babel/preset-env", { targets: { node: "current" } }],
                      "@babel/preset-typescript",
                  ]
                : []),
        ],
        plugins: [],
    }
}
