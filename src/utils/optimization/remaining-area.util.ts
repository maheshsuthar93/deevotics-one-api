
export const MIN_REUSABLE_OFFCUT_WIDTH = 100;
export const MIN_REUSABLE_OFFCUT_HEIGHT = 100;

export type RemainingAreaStatus = "PENDING" | "SCRAP";

export type RemainingArea = {
  x: number;
  y: number;
  width: number;
  height: number;
  status: RemainingAreaStatus;
};

export type PlacedItem = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const isPositiveNumber = (value: number) =>
  Number.isFinite(value) && value > 0;

const validateSheetDimensions = (width: number, height: number) => {
  if (!isPositiveNumber(width) || !isPositiveNumber(height)) {
    throw new Error("Invalid sheet dimensions");
  }
};

const validateKerf = (kerf: number) => {
  if (!Number.isFinite(kerf) || kerf < 0) {
    throw new Error("Invalid kerf value");
  }
};

const validatePlacedItems = (
  sheetWidth: number,
  sheetHeight: number,
  items: PlacedItem[],
) => {
  for (const item of items) {
    if (
      !Number.isFinite(item.x) ||
      !Number.isFinite(item.y) ||
      !isPositiveNumber(item.width) ||
      !isPositiveNumber(item.height) ||
      item.x < 0 ||
      item.y < 0 ||
      item.x + item.width > sheetWidth ||
      item.y + item.height > sheetHeight
    ) {
      throw new Error("Invalid piece placement or placement outside sheet boundaries");
    }
  }

  // Ensure placed pieces do not overlap.
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];

      const overlaps =
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y;

      if (overlaps) {
        throw new Error("Optimization contains overlapping piece placements");
      }
    }
  }
};

const createRemainingArea = (
  area: Omit<RemainingArea, "status">,
): RemainingArea => ({
  ...area,
  status:
    area.width >= MIN_REUSABLE_OFFCUT_WIDTH &&
    area.height >= MIN_REUSABLE_OFFCUT_HEIGHT
      ? "PENDING"
      : "SCRAP",
});

export function calculateRemainingAreas(
  sheetWidth: number,
  sheetHeight: number,
  items: PlacedItem[],
  kerf: number = 0,
): RemainingArea[] {
  validateSheetDimensions(sheetWidth, sheetHeight);
  validateKerf(kerf);
  validatePlacedItems(sheetWidth, sheetHeight, items);

  // No pieces placed: the entire sheet remains usable.
  if (items.length === 0) {
    return [createRemainingArea({
      x: 0,
      y: 0,
      width: sheetWidth,
      height: sheetHeight,
    })];
  }

  // Group pieces by their starting Y coordinate.
  const rows = new Map<number, PlacedItem[]>();

  for (const item of items) {
    const row = rows.get(item.y) ?? [];
    row.push(item);
    rows.set(item.y, row);
  }

  const sortedRows = Array.from(rows.entries()).sort(
    ([yA], [yB]) => yA - yB,
  );

  const remainingAreas: RemainingArea[] = [];

  for (let i = 0; i < sortedRows.length; i++) {
    const [rowY, rowItems] = sortedRows[i];

    const rightMost = Math.max(
      ...rowItems.map((item) => item.x + item.width),
    );

    const rowBottom = Math.max(
      ...rowItems.map((item) => item.y + item.height),
    );

    // Isolate the row first, then separate adjacent runs of equal height.
    // Crosscut each run BEFORE splitting its pieces so the internal blade
    // gaps in the piece band remain solid wood in the offcut below it.
    rowItems.sort((a, b) => a.x - b.x);
    const tolerance = 1e-8; // Fractional kerfs accumulate rounding error.
    for (let start = 0; start < rowItems.length; ) {
      const first = rowItems[start];
      let end = start + 1;
      let right = first.x + first.width;
      while (end < rowItems.length) {
        const next = rowItems[end];
        const gap = next.x - right;
        if (gap < kerf - tolerance) {
          throw new Error("Insufficient saw kerf between pieces");
        }
        if (next.height !== first.height || gap > kerf + tolerance) break;
        right = next.x + next.width;
        end++;
      }

      const y = rowY + first.height + kerf;
      if (rowBottom - y > tolerance) {
        remainingAreas.push(
          createRemainingArea({
            x: first.x,
            y,
            width: right - first.x,
            height: rowBottom - y,
          }),
        );
      }
      start = end;
    }

    // Right-side leftover, excluding the kerf clearance.
    const rightAreaX = rightMost + kerf;
    const rightAreaWidth = sheetWidth - rightAreaX;
    const rightAreaHeight = rowBottom - rowY;

    if (rightAreaWidth > 0 && rightAreaHeight > 0) {
      remainingAreas.push(
        createRemainingArea({
          x: rightAreaX,
          y: rowY,
          width: rightAreaWidth,
          height: rightAreaHeight,
        }),
      );
    }

    // Space between rows is reusable only after kerf clearance.
    const nextRow = sortedRows[i + 1];

    if (nextRow) {
      const nextRowY = nextRow[0];
      const areaY = rowBottom + kerf;
      const areaHeight = nextRowY - areaY;

      if (areaHeight < -tolerance) {
        throw new Error("Rows cannot be separated by a straight saw cut");
      }
      if (areaHeight > tolerance) {
        remainingAreas.push(
          createRemainingArea({
            x: 0,
            y: areaY,
            width: sheetWidth,
            height: areaHeight,
          }),
        );
      }
    }
  }

  // Area below the last row, excluding kerf clearance.
  const lastRow = sortedRows[sortedRows.length - 1];

  if (lastRow) {
    const [, lastRowItems] = lastRow;

    const lastRowBottom = Math.max(
      ...lastRowItems.map((item) => item.y + item.height),
    );

    const bottomAreaY = lastRowBottom + kerf;
    const bottomAreaHeight = sheetHeight - bottomAreaY;

    if (bottomAreaHeight > 0) {
      remainingAreas.push(
        createRemainingArea({
          x: 0,
          y: bottomAreaY,
          width: sheetWidth,
          height: bottomAreaHeight,
        }),
      );
    }
  }

  return remainingAreas.filter(
    (area) => area.width > 0 && area.height > 0,
  );
}
