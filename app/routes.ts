import {
  index,
  layout,
  type RouteConfig,
  route,
} from "@react-router/dev/routes";

const desktop = process.env.BEAR_DESKTOP === "1";

export default (desktop
  ? [
      layout("routes/editor-layout.tsx", [
        index("routes/editor-index.tsx"),
        route("internal/:number?", "routes/internal-level.desktop.tsx"),
      ]),
      route("templates", "routes/templates.tsx"),
      route("room/:room", "routes/home.tsx", { id: "room" }),
      route("int/:number?", "routes/internal-alias.desktop.tsx"),
    ]
  : [
      layout("routes/editor-layout.tsx", [
        index("routes/editor-index.tsx"),
        route("level/:id", "routes/elma-level.tsx"),
        route("internal/:number", "routes/internal-level.tsx"),
      ]),
      route("templates", "routes/templates.tsx"),
      route("room/:room", "routes/home.tsx", { id: "room" }),
      route("lev/:id", "routes/elma-level-alias.ts"),
      route("internal", "routes/internal-index.ts"),
      route("int/:number?", "routes/internal-alias.ts"),
    ]) satisfies RouteConfig;
