import { z } from "zod";
import { MAX_DOCS } from "../lib/check.js";
import { isWithinDepth, MAX_DEPTH } from "../lib/ejson.js";
import { specViolations } from "../lib/limits.js";
import { specSchema } from "../lib/spec.js";

const apiSpec = specSchema.superRefine((spec, ctx) => {
  for (const message of specViolations(spec)) ctx.addIssue({ code: "custom", message });
});

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "Must be a 24-character hex id");

export const idParams = z.object({ id: objectId });

export const runsQuery = z.object({ collectionId: objectId });

export const collectionBody = z.strictObject({
  name: z.string().trim().min(2).max(60),
  description: z.string().optional(),
  // The documents themselves are checked by parseDocuments.
  documents: z.array(z.unknown()).min(1).max(MAX_DOCS),
});

export const runBody = z.preprocess(
  (body, ctx) => {
    // specSchema is recursive, so refuse very deep input before it gets there.
    if (isWithinDepth(body)) return body;
    ctx.addIssue({ code: "custom", message: `Body is nested more than ${MAX_DEPTH} levels` });
    return z.NEVER;
  },
  z.strictObject({ collectionId: objectId, oldSpec: apiSpec, newSpec: apiSpec }),
);
