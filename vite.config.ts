import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

const isStorybook = process.env.npm_lifecycle_event?.includes("storybook");

// Chrome probes this URL for automatic workspace discovery during development.
const chromeDevtoolsProbe: Plugin = {
  name: "chrome-devtools-probe",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      if (
        request.url?.split("?")[0] !==
        "/.well-known/appspecific/com.chrome.devtools.json"
      ) {
        next();
        return;
      }

      response.statusCode = 404;
      response.end();
    });
  },
};

function compressedDefaultLgr(enabled: boolean): Plugin {
  const virtualModule = "virtual:bear-compressed-default-lgr";
  return {
    name: "bear-compressed-default-lgr",
    resolveId(id) {
      if (id === virtualModule) return "\0" + id;
    },
    load(id) {
      if (id !== "\0" + virtualModule) return;
      if (!enabled) return 'export default "";';
      const sourcePath = "app/assets/lgr/Default.lgr";
      this.addWatchFile(sourcePath);
      const reference = this.emitFile({
        type: "asset",
        name: "Default.lgr.gz",
        source: gzipSync(readFileSync(sourcePath), { level: 9 }),
      });
      return `export default import.meta.ROLLUP_FILE_URL_${reference};`;
    },
  };
}

function bundleReport(): Plugin {
  let clientBuild = false;
  return {
    name: "bear-bundle-report",
    apply: "build",
    configResolved(config) {
      clientBuild = !config.build.ssr;
    },
    generateBundle(_options, bundle) {
      if (!clientBuild) return;
      const chunks = Object.values(bundle).flatMap((entry) =>
        entry.type === "chunk" ? [entry] : [],
      );
      const packages = new Map<string, number>();
      const modules: Array<{ id: string; bytes: number; chunk: string }> = [];
      for (const chunk of chunks) {
        for (const [rawId, module] of Object.entries(chunk.modules)) {
          const id = rawId.replaceAll("\\", "/").replace(process.cwd() + "/", "");
          const bytes = module.renderedLength;
          if (!bytes) continue;
          const dependency = id.split("node_modules/").at(-1) ?? id;
          const parts = dependency.split("/");
          const name = id.includes("node_modules/")
            ? parts.slice(0, parts[0]?.startsWith("@") ? 2 : 1).join("/")
            : id.startsWith("app/") ? "app/" + (parts[1] ?? "") : "(other)";
          packages.set(name, (packages.get(name) ?? 0) + bytes);
          modules.push({ id, bytes, chunk: chunk.fileName });
        }
      }
      const report = {
        chunks: chunks.map((chunk) => ({
          file: chunk.fileName,
          name: chunk.name,
          entry: chunk.isEntry,
          dynamicEntry: chunk.isDynamicEntry,
          bytes: Buffer.byteLength(chunk.code),
          imports: chunk.imports,
          dynamicImports: chunk.dynamicImports,
        })),
        packages: [...packages].sort((a, b) => b[1] - a[1]),
        modules: modules.sort((a, b) => b.bytes - a.bytes),
      };
      console.log("[bundle-report] top packages (rendered, before final minification)");
      for (const [name, bytes] of report.packages.slice(0, 30)) {
        console.log("[bundle-report]", name, bytes);
      }
      console.log("[bundle-report] top modules");
      for (const module of report.modules.slice(0, 40)) {
        console.log("[bundle-report]", module.bytes, module.id, module.chunk);
      }
      console.log("[bundle-report] chunk graph");
      for (const chunk of report.chunks) {
        console.log("[bundle-report]", JSON.stringify(chunk));
      }
    },
  };
}

export default defineConfig(async ({ command, mode }) => {
  const plugins = [
    compressedDefaultLgr(command === "build" && process.env.BEAR_DESKTOP !== "1"),
    chromeDevtoolsProbe,
    tailwindcss(),
    tsconfigPaths(),
  ];

  if (process.env.BEAR_BUNDLE_REPORT === "1") plugins.push(bundleReport());

  // Only load React Router when actually needed
  if (!isStorybook && mode !== "test") {
    const { reactRouter } = await import("@react-router/dev/vite");
    plugins.push(reactRouter());
  }

  return {
    plugins,
    worker: { plugins: () => [tsconfigPaths()] },
    test: { include: ["app/**/*.test.ts", "app/**/*.test.tsx"] },
  };
});
