import type { Prisma } from "../../generated/client.js";

const grouping = new Intl.NumberFormat("en-IN");
const dates = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export const dateLabel = (date: Date) => dates.format(date);

export function inr(value: Prisma.Decimal) {
  const [rupees, paise] = value.toFixed(2).split(".");
  return "₹" + grouping.format(BigInt(rupees)) + "." + paise;
}

const small =
  "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(
    " ",
  );
const tens = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];
const scales = [
  [10000000n, "Crore"],
  [100000n, "Lakh"],
  [1000n, "Thousand"],
  [100n, "Hundred"],
] as const;

function words(n: bigint): string {
  for (const [scale, label] of scales) {
    if (n >= scale)
      return (
        words(n / scale) +
        " " +
        label +
        (n % scale ? " " + words(n % scale) : "")
      );
  }
  if (n < 20n) return small[Number(n)];
  return tens[Number(n / 10n)] + (n % 10n ? " " + words(n % 10n) : "");
}
export function amountInWords(value: Prisma.Decimal) {
  const [whole, fraction] = value.toFixed(2).split(".").map(BigInt);
  const amount = words(whole) + (whole === 1n ? " Rupee" : " Rupees");
  const coins = fraction
    ? " and " + words(fraction) + (fraction === 1n ? " Paisa" : " Paise")
    : "";
  return amount + coins + " Only.";
}
