/** Stable A/B layout per pair id so blind rating does not reveal which side had the skill. */
export function blindSides(pairId: string): { a: "skill" | "none"; b: "skill" | "none" } {
  let h = 0;
  for (let i = 0; i < pairId.length; i++) h = (h * 31 + pairId.charCodeAt(i)) | 0;
  return h % 2 === 0 ? { a: "skill", b: "none" } : { a: "none", b: "skill" };
}