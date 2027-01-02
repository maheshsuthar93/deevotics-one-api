import assert from "node:assert/strict";
import test from "node:test";
import { calculateRemainingAreas } from "./remaining-area.util.js";

test("panel saw keeps the area below the top and bottom panels intact", () => {
  const areas = calculateRemainingAreas(2440, 1220, [
    { x: 1367, y: 0, width: 764, height: 300 },
    { x: 0, y: 0, width: 300, height: 1200 },
    { x: 602, y: 0, width: 764, height: 300 },
    { x: 301, y: 0, width: 300, height: 1200 },
  ], 1);
  assert.deepEqual(areas, [
    { x: 602, y: 301, width: 1529, height: 899, status: "PENDING" },
    { x: 2132, y: 0, width: 308, height: 1200, status: "PENDING" },
    { x: 0, y: 1201, width: 2440, height: 19, status: "SCRAP" },
  ]);
});

test("separates short runs on either side of a tall panel and stops at the row boundary", () => {
  const areas = calculateRemainingAreas(400, 403.2, [
    { x: 0, y: 0, width: 100, height: 100 },
    { x: 103.2, y: 0, width: 200, height: 300 },
    { x: 306.4, y: 0, width: 93.6, height: 100 },
    { x: 0, y: 303.2, width: 400, height: 100 },
  ], 3.2);
  assert.equal(areas.length, 2);
  assert.deepEqual(areas.map(a => a.status), ["PENDING", "SCRAP"]);
  assert.deepEqual(areas.map(a => a.x), [0, 306.4]);
  assert.ok(areas.every(a => a.y === 103.2 && a.y + a.height === 300));
});

test("exact fits leave no offcut when the blade consumes the entire gap", () => {
  assert.deepEqual(calculateRemainingAreas(202, 200, [
    { x: 0, y: 0, width: 100, height: 198 },
    { x: 102, y: 0, width: 100, height: 200 },
  ], 2), []);
});

test("rejects rows and pieces without room for a straight saw cut", () => {
  const first = { x: 0, y: 0, width: 100, height: 200 };
  assert.throws(() => calculateRemainingAreas(300, 300, [
    first, { ...first, x: 101 },
  ], 2), /kerf/);
  assert.throws(() => calculateRemainingAreas(300, 300, [
    first, { ...first, x: 150, y: 50 },
  ], 2), /straight saw cut/);
});
