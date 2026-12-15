import { prisma } from "../config/prisma.js";
import { Prisma } from "../generated/browser.js";

export const MIN_OFFCUT_WIDTH = 300;
export const MIN_OFFCUT_HEIGHT = 300;

export const isUsableOffcut = (width: number, height: number): boolean => {
  return width >= MIN_OFFCUT_WIDTH && height >= MIN_OFFCUT_HEIGHT;
};

/**
 * Format a number with leading zeros.
 */
export const padNumber = (value: number, digits: number): string => {
  return String(value).padStart(digits, "0");
};

/**
 * Generate next Item number within an Order.
 *
 * Example:
 * Order 10:
 *   Item 1
 *   Item 2
 *   Item 3
 */
export async function generateItemNumber(orderId: string): Promise<number> {
  const lastItem = await prisma.orderItem.findFirst({
    where: {
      orderId,
    },
    orderBy: {
      itemNumber: "desc",
    },
    select: {
      itemNumber: true,
    },
  });

  return (lastItem?.itemNumber ?? 0) + 1;
}

/**
 * Generate next Part number within an Order Item.
 *
 * Example:
 * Item 2:
 *   Part 1
 *   Part 2
 *   Part 3
 */
export async function generatePartNumber(orderItemId: string): Promise<number> {
  const lastPart = await prisma.orderPart.findFirst({
    where: {
      orderItemId,
    },
    orderBy: {
      partNumber: "desc",
    },
    select: {
      partNumber: true,
    },
  });

  return (lastPart?.partNumber ?? 0) + 1;
}

/**
 * Generate next Piece number within a Part.
 *
 * Example:
 * Part 3:
 *   Piece 1
 *   Piece 2
 *   Piece 3
 */

/**
 * Generate Hardware code.
 *
 * Example:
 * HW-0001
 */
export async function generateHardwareCode(companyId: string): Promise<string> {
  const lastHardware = await prisma.hardware.findFirst({
    where: { companyId },
    orderBy: {
      createdAt: "desc",
    },
    select: {
      code: true,
    },
  });

  let nextNumber = 1;

  if (lastHardware?.code) {
    const sequence = Number(lastHardware.code.split("-")[1]);

    if (!Number.isNaN(sequence)) {
      nextNumber = sequence + 1;
    }
  }

  return `HW-${padNumber(nextNumber, 4)}`;
}

/**
 * Generate Package code.
 *
 * Example:
 * PKG-0001
 */
// export async function generatePackageCode(): Promise<string> {
//   const lastPackage = await prisma.package.findFirst({
//     orderBy: {
//       createdAt: "desc",
//     },
//     select: {
//       packageNo: true,
//     },
//   });

//   let nextNumber = 1;

//   if (lastPackage?.packageNo) {
//     const sequence = Number(lastPackage.packageNo.split("-")[1]);

//     if (!Number.isNaN(sequence)) {
//       nextNumber = sequence + 1;
//     }
//   }

//   return `PKG-${padNumber(nextNumber, 4)}`;
// }

/**
 * Generate Shipment number.
 *
 * Example:
 * SHIP-0001
 */
/**
 * Generate Optimization number.
 *
 * Example:
 * OPT-0001
 */
/**
 * Generate physical Sheet code.
 *
 * Example:
 * SHEET-0001
 */
