export const defaultPieceProcessTypes = [
  "Cutting",
  "Boring",
  "Edge Banding",
  "Drilling",
  "Sanding",
  "Finishing",
  "Painting",
  "Coating",
  "Polishing",
  "Assembly",
  "QC",
  "Packaging",
].map((name, index) => ({
  name,
  sequenceOrder: index + 1,
}));
