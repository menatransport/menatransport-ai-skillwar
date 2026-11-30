import type { Stage1Result, Stage2Result } from "@/types/contract";
import { LETTER_TOKENS } from "./orderLetter";

/** Prompts for the two AI stages. Rules come from the steering file domain-rules.md. */

export interface CorridorChoice {
  canonicalRoadId: string;
  roadNameStandard: string;
  aliases: string[];
  districts: string[];
}

const STAGE1_SYSTEM = `You read Thai documents about roadwork, excavation and utility construction in Bangkok and return structured JSON. Return JSON only.

General rules:
- Never guess. If the document does not say something, use null (roadSide: "UNKNOWN").
- Convert Thai numerals to Arabic numerals. Convert Buddhist Era years (พ.ศ.) to Gregorian by subtracting 543 (for example 2570 becomes 2027). Write months as YYYY-MM.
- isRelevant is true only for a plan, announcement or request about road, sidewalk, excavation, pipe, cable, drainage, tunnel or similar construction work. Anything else (menus, receipts, personal letters, unrelated photos) is false.
- canonicalRoadId: choose the id from the road list whose name or alias matches the document. If the road is not in the provided id list, return the standard Thai road name found in the document (for example "ถนนสายไหม", "ถนนสุขาภิบาล 5", "ถนนบางนา-ตราด"); use null only if no road name is mentioned at all in the document.
- Common names to normalise: "ถ.เลียบด่วนรามอินทรา" and "เลียบทางด่วนเอกมัย-รามอินทรา" mean ถนนประดิษฐ์มนูธรรม; "ถ.พระราม 9", "พระรามเก้า", "พระราม ๙" mean ถนนพระรามที่ 9; "ถ.อโศก" and "สุขุมวิท 21" mean ถนนอโศกมนตรี; "ถ.พหลโยธิน", "พหลโยธิน 49" mean ถนนพหลโยธิน; "ถ.สายไหม", "ซอยสายไหม 26" mean ถนนสายไหม.
- roadSide: ODD when the document says the odd-numbered soi side (ฝั่งซอยเลขคี่) or lists only odd soi numbers, EVEN for the even-numbered side (ฝั่งซอยเลขคู่), BOTH_SIDES, CENTRAL for the median or central carriageway, otherwise UNKNOWN. ขาเข้า/ขาออก alone does not give the soi side.
- soiRange, landmarkStart and landmarkEnd: copy the wording of the document. Do not translate them to kilometers.
- district: the district name without the word เขต.
- extractionConfidence is 0 to 100. Use below 60 when the document gives no soi range and no landmark, or only a wide area such as a whole district.
- agencyGroup: BMA_PUBLIC_WORKS (สำนักการโยธา กทม.), BMA_DRAINAGE (สำนักการระบายน้ำ), BMA_DISTRICT_OFFICE (สำนักงานเขต), MEA (การไฟฟ้านครหลวง), MWA (การประปานครหลวง), TELECOM (NT, AIS, True, กสทช. and other telecom), MRTA (รฟม.), PTT (ปตท.), HIGHWAYS_GROUP (กรมทางหลวง, กรมทางหลวงชนบท, การทางพิเศษ), OTHER (anything else).
- excavationDepthMeters: the depth in meters if stated. surfaceType: ASPHALT for asphalt (แอสฟัลต์, ยางมะตอย) or CONCRETE for reinforced concrete (ค.ส.ล., คอนกรีต) restoration, otherwise null.
- budgetTHB: a number in baht, without separators.`;

export function buildStage1Request(args: {
  documentText: string;
  hasMedia: boolean;
  corridors: CorridorChoice[];
}): { system: string; prompt: string } {
  const roadList =
    args.corridors.length === 0
      ? "(road list unavailable: use null for canonicalRoadId)"
      : args.corridors
          .map((c) => `- ${c.canonicalRoadId}: ${c.roadNameStandard} | aliases: ${c.aliases.join(", ")} | districts: ${c.districts.join(", ")}`)
          .join("\n");

  const documentPart = args.hasMedia
    ? "The document is attached as a file. Read it directly." + (args.documentText ? `\n\nAdditional text from the user:\n${args.documentText}` : "")
    : `DOCUMENT TEXT (numerals already converted):\n"""\n${args.documentText}\n"""`;

  return {
    system: STAGE1_SYSTEM,
    prompt: `ROAD LIST:\n${roadList}\n\n${documentPart}\n\nExtract the fields.`,
  };
}

const STAGE3_SYSTEM = `You help check a new roadwork plan against a road's landmark chain. Return JSON only.

Your job is limited to reading the document. Do not compute overlaps, scores, savings or conflict levels: the system does that.

1. Place the new work on the landmark chain. Using the landmark names and kilometers given, find the kilometer where the work starts and ends. If a soi or landmark is not listed, place it between the two nearest listed landmarks using the soi numbers or order, and say so in planKmBasis. If you cannot place it with reasonable confidence, return null for both. Never extrapolate outside the chain.
2. roadOwnerIfNotBma: the agency that owns the road right-of-way when the document or the road shows it is not BMA (กรมทางหลวง, กรมทางหลวงชนบท, การทางพิเศษแห่งประเทศไทย, for example ถนนกาญจนาภิเษก or ถนนราชพฤกษ์). Otherwise null.
3. overlapsPttGasPipeline is true only if the document says the work crosses or follows a PTT high-pressure natural gas pipeline. overlapsMrtaStructure is true only if it says the work touches an MRTA tunnel, station or pier. Otherwise false.
4. orderLetterTh: a short, formal Thai official letter body (about 150 to 250 words) asking the agencies to coordinate and dig once together (Joint Trenching) for the overlapping section. Write the heading line เรื่อง, the opening, the reason, the request and the closing. Refer to the new project by its agency, title and road as given. Use these placeholder tokens exactly where the facts belong and write no other figure for them: ${LETTER_TOKENS.agencies} for the agencies, ${LETTER_TOKENS.kmRange} for the kilometer range, ${LETTER_TOKENS.overlap} for the overlap length, ${LETTER_TOKENS.savings} for the repair cost saved. The tokens already include their units (กม., เมตร, บาท), so never write a unit after them. Do not include personal names, phone numbers or ID numbers.`;

export function buildStage3Request(args: {
  stage1: Stage1Result;
  stage2: Stage2Result;
  roadName: string;
  documentExcerpt: string;
}): { system: string; prompt: string } {
  const { stage1, stage2 } = args;
  const chain = stage2.landmarksChainKm.map((l) => `km ${l.km} | ${l.name}`).join("\n");
  const loc = stage1.roadLocation;
  const plan = [
    `road: ${args.roadName} (${loc.canonicalRoadId ?? "unknown id"})`,
    `district: ${stage1.district ?? "not stated"}`,
    `soi range: ${loc.soiRange ?? "not stated"}`,
    `start landmark: ${loc.landmarkStart ?? "not stated"}`,
    `end landmark: ${loc.landmarkEnd ?? "not stated"}`,
    `road side: ${loc.roadSide}`,
    `agency: ${stage1.agency}`,
    `period: ${stage1.projectPeriod.startMonth ?? "?"} to ${stage1.projectPeriod.endMonth ?? "?"}`,
  ].join("\n");

  return {
    system: STAGE3_SYSTEM,
    prompt: `NEW PLAN (already extracted):\n${plan}\n\nLANDMARK CHAIN FOR ${args.roadName} (kilometers increase along the road):\n${chain}\n\nDOCUMENT TEXT:\n"""\n${args.documentExcerpt}\n"""\n\nPlace the work on the chain and fill the other fields.`,
  };
}
