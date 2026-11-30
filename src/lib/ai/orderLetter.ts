/**
 * The AI writes the wording of the Joint Trenching Order. The numbers in it are not the AI's:
 * the AI uses placeholder tokens, and this module fills them with the values the code computed.
 */

export const LETTER_TOKENS = {
  kmRange: "{{KM_RANGE}}",
  overlap: "{{OVERLAP_M}}",
  savings: "{{SAVINGS_THB}}",
  agencies: "{{AGENCY_LIST}}",
} as const;

export const LETTER_FOOTER_TH = "(ร่างโดยระบบ ต้องผ่านการตรวจสอบโดยเจ้าหน้าที่ผู้มีอำนาจก่อนลงนามทุกครั้ง)";

export interface LetterFacts {
  kmStart: number;
  kmEnd: number;
  overlapMeters: number;
  savingsTHB: number;
  /** The new plan's agency first, then the agencies it conflicts with. No duplicates. */
  agencies: string[];
}

const formatInt = (value: number) => Math.round(value).toLocaleString("en-US");
const formatKm = (value: number) => String(Number(value.toFixed(3)));

export function formatLetterFacts(facts: LetterFacts): Record<keyof typeof LETTER_TOKENS, string> {
  const low = Math.min(facts.kmStart, facts.kmEnd);
  const high = Math.max(facts.kmStart, facts.kmEnd);
  return {
    kmRange: `กม. ${formatKm(low)} ถึง กม. ${formatKm(high)}`,
    overlap: facts.overlapMeters > 0 ? `${formatInt(facts.overlapMeters)} เมตร` : "ไม่พบช่วงทับซ้อนฝั่งเดียวกันกับโครงการที่ทราบ",
    savings: `${formatInt(facts.savingsTHB)} บาท`,
    agencies: facts.agencies.join(", "),
  };
}

/** Fills the tokens. Facts whose token the AI left out are added in a short block so no figure is ever missing. */
export function fillOrderLetter(body: string | null | undefined, facts: LetterFacts): string {
  const values = formatLetterFacts(facts);
  let text = (body ?? "").trim();
  const missing: string[] = [];

  (Object.keys(LETTER_TOKENS) as (keyof typeof LETTER_TOKENS)[]).forEach((key) => {
    const token = LETTER_TOKENS[key];
    if (text.includes(token)) text = text.split(token).join(values[key]);
    else missing.push(key);
  });

  if (missing.length > 0 || text === "") {
    const lines: string[] = [];
    if (missing.includes("agencies")) lines.push(`- หน่วยงานที่เกี่ยวข้อง: ${values.agencies}`);
    if (missing.includes("kmRange")) lines.push(`- ช่วงที่ทับซ้อน: ${values.kmRange}`);
    if (missing.includes("overlap")) lines.push(`- ระยะทับซ้อนฝั่งเดียวกัน: ${values.overlap}`);
    if (missing.includes("savings")) lines.push(`- งบซ่อมผิวจราจรที่คาดว่าประหยัดได้: ${values.savings}`);
    text = `${text}${text ? "\n\n" : ""}ข้อมูลประกอบการพิจารณา\n${lines.join("\n")}`;
  }
  // The tokens already carry their units. If the AI wrote the unit again after a token, keep one.
  text = text.replace(/(เมตร)(\s*เมตร)+/g, "$1").replace(/(บาท)(\s*บาท)+/g, "$1");
  return `${text}\n\n${LETTER_FOOTER_TH}`;
}
