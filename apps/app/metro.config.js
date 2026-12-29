const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");
const fs = require("fs");

const config = getDefaultConfig(__dirname);

// @rocksky/sdk is installed as a file: dependency symlinked into the monorepo;
// Metro only serves files it watches, so the real location must be watched.
const sdkRoot = path.resolve(__dirname, "../../sdk/typescript");
config.watchFolders = [
  sdkRoot,
  path.resolve(__dirname, "../shared"),
  path.resolve(__dirname, "../../packages/actor-profile"),
];
// The shared station validator uses the app's copy of Zod in standalone builds.
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  zod: path.resolve(__dirname, "node_modules/zod"),
};

// The silent media-session anchor ships as FLAC (not in Metro's defaults).
if (!config.resolver.assetExts.includes("flac")) {
  config.resolver.assetExts.push("flac");
}

// Resolve the SDK's subpath exports explicitly — Metro's package-exports
// handling doesn't reliably follow them through bun's per-file symlinks.
const sdkDist = fs.existsSync(path.join(__dirname, ".generated/rocksky-sdk/index.js"))
  ? path.join(__dirname, ".generated/rocksky-sdk")
  : path.join(sdkRoot, "dist");
const sdkEntries = {
  "@rocksky/sdk": path.join(sdkDist, "index.js"),
  "@rocksky/sdk/remote": path.join(sdkDist, "remote.js"),
  "@rocksky/sdk/dedup": path.join(sdkDist, "dedup.js"),
};

const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (sdkEntries[moduleName]) {
    return { type: "sourceFile", filePath: sdkEntries[moduleName] };
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
