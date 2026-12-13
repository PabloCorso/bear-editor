import type { Route } from "./+types/elma-level";
import { parseElmaOnlineLevelId } from "~/levels/elma-online-levels";
import { EditorPage } from "~/routes/home";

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

export default function ElmaLevel({ loaderData }: Route.ComponentProps) {
  return (
    <EditorPage
      key={loaderData.levelIndex}
      initialLevel={{ kind: "elma-online", id: loaderData.levelIndex }}
    />
  );
}

function routeError(status: number, message: string) {
  return new Response(message, { status, statusText: message });
}
