import {
  isOrientationCompatible,
  type PartOrientationRules,
} from "../../utils/optimization/grain.util.js";

type Size = { width: number; height: number };
type Sheet = Size & { grainDirection: "NONE" | "LENGTH" | "WIDTH" };
type Piece = Size & { pieceCode: string; part: PartOrientationRules };

export const canPieceFitSheet = (piece: Piece, sheet: Sheet) => {
  const normalFits = piece.width <= sheet.width && piece.height <= sheet.height;

  const rotatedFits =
    piece.part.rotatable &&
    piece.height <= sheet.width &&
    piece.width <= sheet.height;

  return (
    (normalFits &&
      isOrientationCompatible(piece.part, sheet.grainDirection, false)) ||
    (rotatedFits &&
      isOrientationCompatible(piece.part, sheet.grainDirection, true))
  );
};

export function validateSheetAvailability(
  pieces: Piece[],
  sheets: Sheet[],
  material: string,
) {
  const blocked = pieces.filter(
    (piece) => !sheets.some((sheet) => canPieceFitSheet(piece, sheet)),
  );
  if (!blocked.length) return;

  const counts = new Map<string, number>();
  for (const sheet of sheets) {
    const key = `${sheet.width}x${sheet.height} grain ${sheet.grainDirection}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  // Bound the API message for large orders and mixed offcut inventories.
  const summarize = (items: string[]) => {
    const shown = items.slice(0, 5).join(", ");
    return items.length > 5 ? `${shown} and ${items.length - 5} more` : shown;
  };
  const requirements = summarize(
    blocked
      .sort((a, b) => a.pieceCode.localeCompare(b.pieceCode))
      .map(({ pieceCode, width, height, part }) => {
        const grain = !part.grain
          ? "any"
          : part.grainDirection && part.grainDirection !== "NONE"
            ? part.grainDirection
            : "unspecified (required)";
        return `${pieceCode} (${width}x${height}, required grain ${grain}, rotation ${part.rotatable ? "allowed" : "disabled"})`;
      }),
  );
  const inventory = summarize(
    [...counts]
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => `${count} × ${key}`),
  );
  throw new Error(
    `No compatible sheet for ${requirements}. Available sheets for ${material} at this factory (${sheets.length}): ${inventory || "none"}.`,
  );
}
