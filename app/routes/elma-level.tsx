import type { Route } from "./+types/elma-level";
import { parseElmaOnlineLevelId } from "~/levels/elma-online-levels";

export function clientLoader({ params }: Route.ClientLoaderArgs) {
  const levelIndex = parseElmaOnlineLevelId(params.id);
  if (levelIndex === null) {
    throw routeError(404, "Invalid level ID.");
  }
  return { levelIndex };
}

export function meta() {
  return [{ title: "Elma Online level · Bear Level Editor" }];
}

export default function ElmaLevel() {
  return null;
}

function routeError(status: number, message: string) {
  return new Response(message, { status, statusText: message });
}
