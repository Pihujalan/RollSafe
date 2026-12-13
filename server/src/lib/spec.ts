import { z } from "zod";

export const FIELD_TYPES = [
  "string",
  "number",
  "boolean",
  "date",
  "objectId",
  "array",
  "object",
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

// A field with one of these names replaces part of a Mongoose document, so validation breaks or hangs.
const MONGOOSE_INTERNALS = new Set([
  "_doc",
  "__index",
  "__parentArray",
  "invalidate",
  "markModified",
  "modifiedPaths",
  "ownerDocument",
  "toBSON",
  "toObject",
  "validate",
]);

// Mongoose also skips validation for names found on every object, such as "toString".
const isReserved = (name: string) =>
  name === "prototype" || name in Object.prototype || MONGOOSE_INTERNALS.has(name);

const fieldName = z
  .string()
  .min(1)
  .refine(
    (name) =>
      !name.includes(".") && !name.includes("\0") && !name.startsWith("$") && !isReserved(name),
    "Field names cannot contain '.' or a null character, start with '$' or be a reserved name",
  );

const limit = z.union([z.number(), z.string()]);
const length = z.number().int().nonnegative();

export const fieldSpecSchema = z
  .strictObject({
    type: z.enum(FIELD_TYPES),
    required: z.boolean().optional(),
    default: z.unknown().optional(),
    enum: z.array(z.union([z.string(), z.number()])).min(1).optional(),
    min: limit.optional(),
    max: limit.optional(),
    minLength: length.optional(),
    maxLength: length.optional(),
    get of() {
      return fieldSpecSchema.optional();
    },
    get fields() {
      return z.record(fieldName, fieldSpecSchema).optional();
    },
  })
  .superRefine((field, ctx) => {
    for (const [key, message] of ruleViolations(field)) {
      ctx.addIssue({ code: "custom", path: [key], message });
    }
  });

export const specSchema = z.preprocess(
  rejectProtoKeys,
  z.strictObject({ fields: z.record(fieldName, fieldSpecSchema) }),
);

export type FieldSpec = z.infer<typeof fieldSpecSchema>;
export type Spec = z.infer<typeof specSchema>;

interface Rules {
  type: FieldType;
  of?: { type: FieldType; required?: boolean; default?: unknown };
  fields?: unknown;
  enum?: (string | number)[];
  min?: string | number;
  max?: string | number;
  minLength?: number;
  maxLength?: number;
}

type Violation = [key: keyof Rules, message: string];

/** Rejects anything Mongoose would silently ignore, so a spec never promises a check it won't run. */
function ruleViolations(field: Rules): Violation[] {
  return [...shapeViolations(field), ...enumViolations(field), ...limitViolations(field)];
}

function shapeViolations({ type, of, fields }: Rules): Violation[] {
  const found: Violation[] = [];
  if ((type === "array") !== (of !== undefined)) {
    found.push(["of", "'of' is required for arrays and not allowed elsewhere"]);
  }
  if ((type === "object") !== (fields !== undefined)) {
    found.push(["fields", "'fields' is required for objects and not allowed elsewhere"]);
  }
  if (of?.default !== undefined) {
    found.push(["of", "'default' has no effect on array items"]);
  }
  if (of?.type === "array" && of.required !== undefined) {
    found.push(["of", "'required' has no effect on an array inside an array"]);
  }
  return found;
}

function enumViolations({ type, enum: values }: Rules): Violation[] {
  if (values === undefined) return [];
  if (type !== "string" && type !== "number") {
    return [["enum", "'enum' only applies to string and number"]];
  }
  if (values.every((value) => typeof value === type)) return [];
  return [["enum", `every 'enum' value must be a ${type}`]];
}

function limitViolations(field: Rules): Violation[] {
  const found: Violation[] = [];
  for (const key of ["min", "max"] as const) {
    const value = field[key];
    if (value !== undefined && !isLimitFor(field.type, value)) {
      found.push([key, `'${key}' needs a number on number fields or a date string on date fields`]);
    }
  }
  for (const key of ["minLength", "maxLength"] as const) {
    if (field[key] !== undefined && field.type !== "string") {
      found.push([key, `'${key}' only applies to string`]);
    }
  }
  if (isAbove(field.min, field.max)) found.push(["min", "'min' is greater than 'max'"]);
  if (isAbove(field.minLength, field.maxLength)) {
    found.push(["minLength", "'minLength' is greater than 'maxLength'"]);
  }
  return found;
}

function isLimitFor(type: FieldType, value: string | number): boolean {
  if (type === "number") return typeof value === "number";
  return type === "date" && typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isAbove(low: string | number | undefined, high: string | number | undefined): boolean {
  if (low === undefined || high === undefined) return false;
  const toNumber = (value: string | number) =>
    typeof value === "number" ? value : Date.parse(value);
  return toNumber(low) > toNumber(high);
}

/** zod skips "__proto__" keys without an error, so look for them before parsing. */
function rejectProtoKeys(input: unknown, ctx: z.RefinementCtx): unknown {
  if (hasProtoKey(input)) {
    ctx.addIssue({ code: "custom", message: "'__proto__' is not allowed as a key" });
  }
  return input;
}

function hasProtoKey(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  return Object.hasOwn(value, "__proto__") || Object.values(value).some(hasProtoKey);
}
