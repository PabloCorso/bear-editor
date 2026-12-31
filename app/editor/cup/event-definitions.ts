import { internalLevels } from "~/levels/internal-levels";

export const cupEvents = internalLevels.map(({ number, title, assetName }) => ({
  id: number,
  title,
  assetName,
}));
