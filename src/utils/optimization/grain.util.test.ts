import assert from "node:assert/strict";
import test from "node:test";
import { isOrientationCompatible } from "./grain.util.js";

test("grain off permits rotation when rotatable", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: false, grainDirection: "NONE", rotatable: true },
      "LENGTH",
      true,
    ),
    true,
  );
});

test("grain off still respects rotatable false", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: false, grainDirection: "NONE", rotatable: false },
      "LENGTH",
      true,
    ),
    false,
  );
});

test("grain length aligns with a length sheet without rotation", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: true, grainDirection: "LENGTH", rotatable: false },
      "LENGTH",
      false,
    ),
    true,
  );
});

test("grain width aligns with a width sheet without rotation", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: true, grainDirection: "WIDTH", rotatable: false },
      "WIDTH",
      false,
    ),
    true,
  );
});

test("directional grain rejects an incompatible sheet axis", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: true, grainDirection: "LENGTH", rotatable: false },
      "WIDTH",
      false,
    ),
    false,
  );
});

test("grain does not allow rotation when rotatable is false", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: true, grainDirection: "LENGTH", rotatable: false },
      "WIDTH",
      true,
    ),
    false,
  );
});

test("rotatable grain can turn 90 degrees when the axes then align", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: true, grainDirection: "LENGTH", rotatable: true },
      "WIDTH",
      true,
    ),
    true,
  );
});

test("grain true with NONE is an invalid orientation requirement", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: true, grainDirection: "NONE", rotatable: true },
      "LENGTH",
      false,
    ),
    false,
  );
});

test("a directional grain requirement cannot use a sheet with NONE grain", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: true, grainDirection: "LENGTH", rotatable: true },
      "NONE",
      false,
    ),
    false,
  );
});

test("grain-free parts can use sheets with NONE grain direction", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: false, grainDirection: "NONE", rotatable: true },
      "NONE",
      true,
    ),
    true,
  );
});

test("rotating a sheet swaps its grain axis for compatibility", () => {
  assert.equal(
    isOrientationCompatible(
      { grain: true, grainDirection: "WIDTH", rotatable: false },
      "LENGTH",
      false,
      true,
    ),
    true,
  );
});
