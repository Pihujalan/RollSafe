import { Schema, type SchemaDefinition } from "mongoose";
import type { FieldSpec, Spec } from "./spec.js";

// autoIndex/autoCreate off: building a model must never queue a database operation.
// suppressReservedKeysWarning: users' fields may be named "errors", "get", "save" and so on.
// Silencing the warning is safe because spec.ts rejects the names that break validation, and
// __tests__/names.test.ts checks that every other colliding name is still validated.
const OPTIONS = {
  strict: true,
  minimize: false,
  autoIndex: false,
  autoCreate: false,
  suppressReservedKeysWarning: true,
} as const;

export function specToSchema(spec: Spec): Schema {
  return new Schema(toDefinition(spec.fields), OPTIONS);
}

function toDefinition(fields: Record<string, FieldSpec>): SchemaDefinition {
  const paths = Object.entries(fields).map(([name, field]) => [name, toPath(field)]);
  return Object.fromEntries(paths) as SchemaDefinition;
}

/** Mongoose path options. Only options present in the spec are set. */
function toPath(field: FieldSpec, inArray = false): Record<string, unknown> {
  const options = {
    required: field.required,
    default: field.default,
    enum: field.enum,
    min: toLimit(field, field.min),
    max: toLimit(field, field.max),
    minLength: field.minLength,
    maxLength: field.maxLength,
  };
  const present = Object.entries(options).filter(([, value]) => value !== undefined);
  return { type: toType(field, inArray), ...Object.fromEntries(present) };
}

function toLimit(field: FieldSpec, value: string | number | undefined) {
  return field.type === "date" && value !== undefined ? new Date(value) : value;
}

function toType(field: FieldSpec, inArray: boolean): unknown {
  switch (field.type) {
    case "string":
      return String;
    case "number":
      return Number;
    case "boolean":
      return Boolean;
    case "date":
      return Date;
    case "objectId":
      return Schema.Types.ObjectId;
    case "array":
      return [toPath(field.of!, true)];
    case "object":
      // As Mongoose does by default, objects in arrays get an _id and single nested ones do not here.
      return new Schema(toDefinition(field.fields!), { ...OPTIONS, _id: inArray });
  }
}
