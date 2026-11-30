import { z } from "zod";
import type { AgencyGroup, RoadSide } from "@/types/contract";

/**
 * What the AI is asked to return in Stage 1 and Stage 3.
 * The same schemas are sent to the provider (as JSON Schema) and used to check the answer.
 * They carry no numeric bounds or patterns on purpose: out-of-range numbers are corrected
 * by the guardrails, and malformed months are dropped by the orchestrator.
 */

const AGENCY_GROUPS = [
  "BMA_PUBLIC_WORKS",
  "BMA_DRAINAGE",
  "BMA_DISTRICT_OFFICE",
  "MEA",
  "MWA",
  "TELECOM",
  "MRTA",
  "PTT",
  "HIGHWAYS_GROUP",
  "OTHER",
] as const satisfies readonly AgencyGroup[];

const ROAD_SIDES = ["ODD", "EVEN", "BOTH_SIDES", "CENTRAL", "UNKNOWN"] as const satisfies readonly RoadSide[];

export const stage1OutputSchema = z.object({
  isRelevant: z.boolean().describe("true only if the document is a roadwork, excavation, construction or utility plan or request"),
  roadLocation: z.object({
    canonicalRoadId: z.string().nullable().describe("canonicalRoadId from the provided road list, or null if the road is not in the list"),
    soiRange: z.string().nullable().describe("soi numbers or names as written, for example 'ซอยสุขุมวิท 18 ถึง 24'"),
    landmarkStart: z.string().nullable().describe("starting landmark as written in the document"),
    landmarkEnd: z.string().nullable().describe("ending landmark as written in the document"),
    roadSide: z.enum(ROAD_SIDES).describe("ODD or EVEN soi side, BOTH_SIDES, CENTRAL carriageway, or UNKNOWN"),
  }),
  district: z.string().nullable().describe("district name without the word เขต"),
  extractionConfidence: z.number().describe("0 to 100: how sure you are about the road location"),
  agency: z.string().describe("name of the agency that owns the project, as written"),
  agencyGroup: z.enum(AGENCY_GROUPS),
  projectPeriod: z.object({
    startMonth: z.string().nullable().describe("YYYY-MM in the Gregorian year"),
    endMonth: z.string().nullable().describe("YYYY-MM in the Gregorian year"),
  }),
  budgetTHB: z.number().nullable(),
  excavationDepthMeters: z.number().nullable().describe("excavation depth in meters if stated"),
  surfaceType: z.enum(["ASPHALT", "CONCRETE"]).nullable().describe("road surface to be restored, if stated"),
});
export type Stage1Output = z.infer<typeof stage1OutputSchema>;

export const stage3OutputSchema = z.object({
  planKmStart: z.number().nullable().describe("kilometer on the provided landmark chain where the new work starts, null if it cannot be placed"),
  planKmEnd: z.number().nullable().describe("kilometer on the provided landmark chain where the new work ends, null if it cannot be placed"),
  planKmBasis: z.string().describe("one or two Thai sentences naming the landmarks used to place the work on the chain"),
  roadOwnerIfNotBma: z.string().nullable().describe("name of the agency that owns the road right-of-way if it is not BMA (for example กรมทางหลวง), otherwise null"),
  overlapsPttGasPipeline: z.boolean().describe("true only if the document says the work crosses or runs along a PTT high-pressure gas pipeline"),
  overlapsMrtaStructure: z.boolean().describe("true only if the document says the work touches an MRTA tunnel or station structure"),
  orderLetterTh: z.string().nullable().describe("Thai official letter body, using the placeholder tokens from the instructions"),
});
export type Stage3Output = z.infer<typeof stage3OutputSchema>;

const jsonSchemaCache = new WeakMap<z.ZodType, object>();

/** JSON Schema for the provider, without the `$schema` key. */
export function toProviderJsonSchema(schema: z.ZodType): object {
  const cached = jsonSchemaCache.get(schema);
  if (cached) return cached;
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  void _ignored;
  jsonSchemaCache.set(schema, rest);
  return rest;
}
