import { Navigate, useParams } from "react-router";
import { ErrorPage } from "~/components/error-page";
import {
  getInternalLevelAssetName,
  getInternalLevelName,
  parseInternalLevelNumber,
} from "~/levels/internal-levels";
import { EditorPage } from "~/routes/home";

export default function DesktopInternalLevel() {
  const { number: rawNumber } = useParams();
  if (rawNumber === undefined) return <Navigate replace to="/internal/1" />;
  const number = parseInternalLevelNumber(rawNumber);
  if (number === null) {
    return <ErrorPage heading="Page not found" openEditor />;
  }
  if (rawNumber !== String(number)) {
    return <Navigate replace to={`/internal/${number}`} />;
  }
  return (
    <EditorPage
      key={number}
      initialLevel={{
        kind: "builtin",
        name: getInternalLevelAssetName(number),
        displayName: getInternalLevelName(number),
      }}
    />
  );
}
