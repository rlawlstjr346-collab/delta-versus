import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Zero-KV architecture: strictly staticAssetsIncrementalCache (zero KV bindings, zero daily write quota burn)
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
});
