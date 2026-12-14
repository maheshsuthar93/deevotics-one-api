export type GrainAxis = "NONE" | "LENGTH" | "WIDTH" | null | undefined;
export type PartOrientationRules = {
  grain: boolean;
  grainDirection: GrainAxis;
  rotatable: boolean;
};

const rotateAxis = (axis: GrainAxis): GrainAxis => {
  if (axis === "LENGTH") return "WIDTH";
  if (axis === "WIDTH") return "LENGTH";
  return axis;
};

/**
 * Grain direction describes the axis along which a piece or sheet grain runs.
 * In the layout viewer, LENGTH is vertical and WIDTH is horizontal. A quarter
 * turn swaps those axes. Grain-off parts ignore axes. A directional grain
 * requirement cannot be satisfied by a missing/NONE axis.
 */
export const isGrainCompatible = (
  grainRequired: boolean,
  pieceDirection: GrainAxis,
  sheetDirection: GrainAxis,
  pieceRotated: boolean,
  sheetRotated = false,
): boolean => {
  if (!grainRequired) return true;
  if (!pieceDirection || pieceDirection === "NONE") return false;
  if (!sheetDirection || sheetDirection === "NONE") return false;

  const pieceAxis = pieceRotated
    ? rotateAxis(pieceDirection)
    : pieceDirection;
  const sheetAxis = sheetRotated
    ? rotateAxis(sheetDirection)
    : sheetDirection;

  return pieceAxis === sheetAxis;
};

export const isOrientationCompatible = (
  part: PartOrientationRules,
  sheetDirection: GrainAxis,
  pieceRotated: boolean,
  sheetRotated = false,
): boolean => {
  if (pieceRotated && !part.rotatable) return false;
  return isGrainCompatible(
    part.grain,
    part.grainDirection,
    sheetDirection,
    pieceRotated,
    sheetRotated,
  );
};
