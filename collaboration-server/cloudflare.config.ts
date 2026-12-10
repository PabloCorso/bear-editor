import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "bear-editor-collaboration",
    compatibilityDate: "2026-12-06",
    entrypoint,
    observability: {
      enabled: true,
      logs: { enabled: true, invocationLogs: false },
      // Room paths contain bearer secrets; do not trace request URLs.
      traces: { enabled: false },
    },
    exports: { Rooms: exports.durableObject({ storage: "sqlite" }) },
    env: {
      Rooms: bindings.durableObject({
        worker: "bear-editor-collaboration",
        exportName: "Rooms",
      }),
      CONNECT_LIMIT: bindings.rateLimit({
        namespace: "1041",
        simple: { limit: 60, period: 60 },
      }),
      NETLIFY_SITE: bindings.text("bear-editor"),
    },
  },
});
