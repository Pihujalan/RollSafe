import { describe, expect, it } from "vitest";
import { diffSpecs } from "../diff.js";
import { specSchema } from "../spec.js";

const diff = (before: object, after: object) =>
  diffSpecs(specSchema.parse({ fields: before }), specSchema.parse({ fields: after }));
const field = (before: object, after: object) =>
  diff({ a: before }, { a: after }).map((c) => `${c.kind}:${c.risk}`);
const str = { type: "string" };

describe("diffSpecs", () => {
  it("reports added, required and removed fields", () => {
    expect(diff({ old: str }, { neu: { ...str, required: true } })).toEqual([
      { path: "old", kind: "removed", risk: "danger" },
      { path: "neu", kind: "added", risk: "safe" },
      { path: "neu", kind: "requiredAdded", risk: "danger" },
    ]);
  });

  it.each([
    [str, { type: "number" }, ["typeChanged:danger"]],
    [str, { ...str, required: true, default: "x" }, ["requiredAdded:warn", "defaultChanged:warn"]],
    [{ ...str, required: true }, str, ["requiredRemoved:warn"]],
    [str, { ...str, enum: ["x"] }, ["enumNarrowed:danger"]],
    [{ ...str, enum: ["x"] }, str, ["enumWidened:warn"]],
    [{ ...str, enum: ["x"] }, { ...str, enum: ["y"] }, ["enumNarrowed:danger", "enumWidened:warn"]],
    [str, { ...str, maxLength: 5 }, ["limitTightened:danger"]],
    [{ ...str, minLength: 5 }, { ...str, minLength: 2 }, ["limitLoosened:warn"]],
    [{ type: "number", max: 5 }, { type: "number", max: 9 }, ["limitLoosened:warn"]],
    [
      { type: "date", min: "2024-01-01" },
      { type: "date", min: "2025-01-01" },
      ["limitTightened:danger"],
    ],
  ])("compares %j with %j", (before, after, expected) => {
    expect(field(before, after)).toEqual(expected);
  });

  it("uses nested and array paths", () => {
    const shape = (leaf: object) => ({
      address: { type: "object", fields: { city: leaf } },
      tags: { type: "array", of: leaf },
      items: { type: "array", of: { type: "object", fields: { price: leaf } } },
    });
    expect(diff(shape(str), shape({ type: "number" })).map((c) => c.path)).toEqual([
      "address.city",
      "tags[]",
      "items[].price",
    ]);
  });
});
