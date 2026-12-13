import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { checkDocs } from "../check.js";
import { specSchema } from "../spec.js";

/** Every property a Mongoose document or subdocument has: the names a field could collide with. */
function mongooseNames(): string[] {
  const child = new mongoose.Schema({});
  const Model = new mongoose.Mongoose().model(
    "Names",
    new mongoose.Schema({ one: child, many: [child] }),
  );
  const parent = new Model({ one: {}, many: [{}] });
  const names = new Set(["_doc", "errors", "isNew", "type", "collection", "schema", "options", "remove"]);
  for (let value of [parent, parent.get("one"), parent.get("many")[0]] as object[]) {
    for (; value; value = Object.getPrototypeOf(value)) {
      Object.getOwnPropertyNames(value).forEach((name) => names.add(name));
    }
  }
  return [...names];
}

type Wrap = [label: string, field: (leaf: object) => object, doc: (value: object) => object];

const wraps: Wrap[] = [
  ["at the top level", (leaf) => leaf, (value) => value],
  [
    "inside an object",
    (leaf) => ({ o: { type: "object", fields: leaf } }),
    (value) => ({ o: value }),
  ],
  [
    "inside an array of objects",
    (leaf) => ({ o: { type: "array", of: { type: "object", fields: leaf } } }),
    (value) => ({ o: [value] }),
  ],
];

/** A field name is usable if a missing value and a bad value fail and a good one passes cleanly. */
async function isChecked(name: string, [, field, doc]: Wrap): Promise<boolean> {
  const parsed = specSchema.safeParse({
    fields: field({ [name]: { type: "number", required: true } }),
  });
  if (!parsed.success) return true; // Rejected up front, which is safe.
  try {
    const docs = [doc({}), doc({ [name]: "abc" }), doc({ [name]: 5 })];
    // Some collisions never settle, so give each name a time limit.
    const results = await Promise.race([
      checkDocs(parsed.data, docs as Record<string, unknown>[]),
      new Promise<never>((_resolve, reject) => setTimeout(reject, 200)),
    ]);
    const [missing, bad, good] = results.map((r) => r.errors.length + r.dropped.length);
    return missing! > 0 && bad! > 0 && good === 0;
  } catch {
    return false;
  }
}

describe("field names that collide with Mongoose", () => {
  it.each(wraps)("are either rejected or fully checked %s", async (...wrap) => {
    const broken: string[] = [];
    for (const name of mongooseNames()) {
      if (!(await isChecked(name, wrap))) broken.push(name);
    }
    expect(broken.join(" ")).toBe("");
  }, 60_000);
});
