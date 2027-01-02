import assert from "node:assert/strict";
import test from "node:test";
import { validateSheetAvailability } from "./sheet-availability.js";

const sheets = Array.from({ length: 15 }, (_, i) => ({
  width: 2440,
  height: 1220,
  grainDirection: i < 10 ? ("NONE" as const) : ("LENGTH" as const),
}));
const pieces = Array.from({ length: 6 }, (_, i) => ({
  pieceCode: `P-00000${i + 1}`,
  width: i < 2 ? 300 : 764,
  height: i < 2 ? 1200 : 300,
  part: {
    grain: i < 2 || i >= 4,
    grainDirection:
      i < 2
        ? ("LENGTH" as const)
        : i < 4
          ? ("NONE" as const)
          : ("WIDTH" as const),
    rotatable: i === 2 || i === 3,
  },
}));

test("reports only incompatible pieces and counts eligible stock by size and grain", () => {
  assert.throws(() => validateSheetAvailability(pieces, sheets, "Oak"), {
    message:
      "No compatible sheet for P-000005 (764x300, required grain WIDTH, rotation disabled), P-000006 (764x300, required grain WIDTH, rotation disabled). Available sheets for Oak at this factory (15): 10 × 2440x1220 grain NONE, 5 × 2440x1220 grain LENGTH.",
  });
});

test("allows compatible rotation and reports empty stock", () => {
  const rotated = pieces.map((piece) => ({
    ...piece,
    part: { ...piece.part, rotatable: true },
  }));
  validateSheetAvailability(rotated, sheets, "Oak");
  assert.throws(
    () => validateSheetAvailability(pieces, [], "Oak"),
    /and 1 more.*Oak at this factory \(0\): none/,
  );
});
