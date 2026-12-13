import { describe, expect, it } from "vitest";
import { specSchema } from "../spec.js";
import { specToSchema } from "../specToSchema.js";

const accepts = (input: unknown) => specSchema.safeParse(input).success;
const acceptsField = (field: unknown) => accepts({ fields: { a: field } });

describe("specSchema", () => {
  it("accepts a nested spec", () => {
    const item = { type: "object", fields: { price: { type: "number", min: 0 } } };
    expect(acceptsField({ type: "array", of: item })).toBe(true);
  });

  it.each([
    ["no fields", {}],
    ["not an object", "{}"],
    ["unknown top-level key", { fields: {}, extra: 1 }],
  ])("rejects a spec with %s", (_label, input) => {
    expect(accepts(input)).toBe(false);
  });

  it.each([
    ["an unknown type", { type: "text" }],
    ["a misspelt option", { type: "string", require: true }],
    ["an array without of", { type: "array" }],
    ["an object without fields", { type: "object" }],
    ["of on a string", { type: "string", of: { type: "string" } }],
    ["enum on a boolean", { type: "boolean", enum: ["x"] }],
    ["a mistyped enum value", { type: "number", enum: ["1"] }],
    ["minLength on a number", { type: "number", minLength: 1 }],
    ["a string min on a number", { type: "number", min: "1" }],
    ["min above max", { type: "number", min: 2, max: 1 }],
    ["a bad nested field", { type: "object", fields: { b: { type: "nope" } } }],
    ["a name every object has", { type: "object", fields: { toString: { type: "string" } } }],
    ["a name Mongoose uses", { type: "object", fields: { validate: { type: "string" } } }],
    ["a default on array items", { type: "array", of: { type: "string", default: "x" } }],
    [
      "required on an inner array",
      { type: "array", of: { type: "array", required: true, of: { type: "string" } } },
    ],
    ["a dotted nested name",{ type: "object", fields: { "b.c": { type: "string" } } }],
  ])("rejects %s", (_label, field) => {
    expect(acceptsField(field)).toBe(false);
  });

  it("rejects a __proto__ field instead of silently skipping it", () => {
    expect(accepts(JSON.parse('{"fields":{"__proto__":{"type":"string"}}}'))).toBe(false);
  });
});

describe("specToSchema", () => {
  it("builds a strict schema, including a field named type", () => {
    const schema = specToSchema(specSchema.parse({ fields: { type: { type: "string" } } }));
    expect(schema.get("strict")).toBe(true);
    expect(schema.path("type").instance).toBe("String");
  });
});
