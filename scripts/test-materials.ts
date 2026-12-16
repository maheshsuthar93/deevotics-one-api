// Run against a disposable migrated database only. Never use application data.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/config/prisma.js";
import { createMaterialSchema } from "../src/modules/material/material.validation.js";
import {
  createMaterial, getMaterials, isDuplicateMaterial, materialMetadata, materialResponse, updateMaterial,
} from "../src/modules/material/material.service.js";

const url = new URL(process.env.DATABASE_URL!);
assert.equal(url.hostname, "localhost");
assert.match(url.searchParams.get("host") ?? "", /^\/tmp\/material-test\.[a-zA-Z0-9]+$/);
try {
  const company = async () => (await prisma.company.create({ data: { name: randomUUID() } })).id;
  const id = await company();
  const base = createMaterialSchema.parse({
    type: "MDF", name: "Board", unit: "SHEET", thickness: 18,
  });
  for (const [key, labels] of Object.entries(materialMetadata)) {
    assert(!createMaterialSchema.safeParse({ ...base, [key]: "Custom" }).success);
    for (const value of Object.keys(labels)) {
      assert(createMaterialSchema.safeParse({ ...base, [key]: value }).success);
    }
  }
  const results = await Promise.allSettled([
    createMaterial(id, base),
    createMaterial(id, { ...base, brand: null, name: "Changed", specification: "  " }),
  ]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const failure = results.find(r => r.status === "rejected");
  assert.ok(failure && isDuplicateMaterial(failure.reason), String(failure?.reason));
  await createMaterial(await company(), base);
  const input = createMaterialSchema.parse({
    ...base, brand: "ACTION_TESA", color: "OFF_WHITE", finish: "HIGH_GLOSS",
    designCode: " D  12 ", specification: "Exterior grade",
  });
  const [first, second] = await Promise.all([
    createMaterial(id, input), createMaterial(id, { ...input, thickness: 12 }),
  ]);
  assert.notEqual(first.code, second.code);
  assert.deepEqual(materialResponse(first).attributeLabels, ["Action TESA", "Off White", "High Gloss"]);
  await assert.rejects(createMaterial(id, {
    ...input, name: "Renamed", designCode: "d 12", specification: "EXTERIOR  GRADE",
    defaultHeight: 1000, isActive: false,
  }), isDuplicateMaterial);
  await assert.rejects(updateMaterial(second.id, id, input), isDuplicateMaterial);
  await updateMaterial(first.id, id, { name: "Renamed" });
  for (const term of ["action tesa", "off-white", "high_gloss"]) {
    assert.equal((await getMaterials(id, 1, 20, term)).pagination.total, 2);
  }
  const cleared = await updateMaterial(first.id, id, { brand: null, finish: null, color: null });
  assert.equal(cleared?.brand, null);
  await createMaterial(id, { ...base, grainDirection: "WIDTH" });
  await createMaterial(id, { ...base, unit: "SQM" });
  console.log("Material validation, metadata, concurrency, search and edit tests passed");
} finally {
  await prisma.$disconnect();
}
