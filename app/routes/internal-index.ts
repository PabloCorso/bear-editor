import { redirect } from "react-router";

export function clientLoader() {
  return redirect("/internal/1", 302);
}

export default function AliasRoute() {
  return null;
}
