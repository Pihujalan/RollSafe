import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { checkDocs, MAX_DOCS, runCheck, TooManyDocsError, type DocResult } from "../check.js";
import { specSchema, type Spec } from "../spec.js";

const spec = (fields: Record<string, unknown>): Spec => specSchema.parse({ fields });
const failing = (results: DocResult[]) =>
  results.filter((r) => r.errors.length > 0).map((r) => r.index);

const name = { type: "string" };
const HEX = "507f1f77bcf86cd799439011";

describe("runCheck", () => {
  it("fails forward when a required field with no default is added", async () => {
    const result = await runCheck(
      spec({ name }),
      spec({ name, role: { type: "string", required: true } }),
      [{ name: "a" }],
    );
    expect(result.forward[0]!.errors).toMatchObject([{ path: "role", kind: "required" }]);
    expect(result.verdict).toBe("block");
  });

  it("passes forward when that field has a default, and shows the value as changed", async () => {
    const result = await runCheck(
      spec({ name }),
      spec({ name, role: { type: "string", required: true, default: "user" } }),
      [{ name: "a" }],
    );
    expect(result.forward[0]!.errors).toEqual([]);
    expect(result.forward[0]!.changed).toEqual([
      { path: "role", before: undefined, after: "user" },
    ]);
    expect(result.verdict).toBe("warn");
  });

  it("fails exactly the documents using a removed enum value", async () => {
    const docs = [{ s: "a" }, { s: "b" }, { s: "a" }, { s: "b" }];
    const result = await runCheck(
      spec({ s: { type: "string", enum: ["a", "b"] } }),
      spec({ s: { type: "string", enum: ["a"] } }),
      docs,
    );
    expect(failing(result.forward)).toEqual([1, 3]);
    expect(result.rollbackSkipped).toEqual([1, 3]);
    expect(result.rollback.map((r) => r.index)).toEqual([0, 2]);
  });

  it("reports a cast error when a string becomes a number", async () => {
    const result = await runCheck(
      spec({ n: { type: "string" } }),
      spec({ n: { type: "number" } }),
      [{ n: "42" }, { n: "abc" }],
    );
    expect(failing(result.forward)).toEqual([1]);
    expect(result.forward[1]!.errors).toMatchObject([{ path: "n" }]);
    expect(result.forward[1]!.dropped).toEqual([]);
    expect(result.forward[1]!.changed).toEqual([]);
    expect(result.forward[0]!.changed).toEqual([{ path: "n", before: "42", after: 42 }]);
  });

  it("reports a new field as dropped by the old schema on rollback", async () => {
    const result = await runCheck(
      spec({ name }),
      spec({ name, plan: { type: "string", default: "free" } }),
      [{ name: "a" }],
    );
    expect(result.rollback[0]!.dropped).toEqual(["plan"]);
    expect(result.verdict).toBe("warn");
  });

  it("reports a removed field as dropped going forward", async () => {
    const result = await runCheck(spec({ name, age: { type: "number" } }), spec({ name }), [
      { name: "a", age: 3 },
    ]);
    expect(result.forward[0]!.dropped).toEqual(["age"]);
    expect(result.verdict).toBe("warn");
  });

  it("finds a change nested inside an object field", async () => {
    const address = (city: object) => ({ type: "object", fields: { city } });
    const result = await runCheck(
      spec({ address: address({ type: "string" }) }),
      spec({ address: address({ type: "string", required: true }) }),
      [{ address: { city: "Pune" } }, { address: {} }],
    );
    expect(result.diff).toEqual([{ path: "address.city", kind: "requiredAdded", risk: "danger" }]);
    expect(failing(result.forward)).toEqual([1]);
    expect(result.forward[1]!.errors.map((e) => e.path)).toEqual(["address.city"]);
  });

  it("reports errors on rollback that the new schema allows", async () => {
    const result = await runCheck(
      spec({ s: { type: "string", enum: ["a"] } }),
      spec({ s: { type: "string", enum: ["a", "b"] } }),
      [{ s: "b" }],
    );
    expect(failing(result.forward)).toEqual([]);
    expect(failing(result.rollback)).toEqual([0]);
    expect(result.verdict).toBe("block");
  });

  it("is safe when nothing changes", async () => {
    const same = spec({ name, at: { type: "date" }, owner: { type: "objectId" } });
    const result = await runCheck(same, same, [
      { _id: HEX, name: "a", at: "2024-01-01T00:00:00Z", owner: HEX },
    ]);
    expect(result.verdict).toBe("safe");
  });
});

describe("checkDocs", () => {
  it("does not report same-value date and ObjectId strings as changed", async () => {
    const date = { type: "date" };
    const id = { type: "objectId" };
    const target = spec({
      at: date,
      owner: id,
      meta: { type: "object", fields: { at: date, owner: id } },
      dates: { type: "array", of: date },
      ids: { type: "array", of: id },
    });
    const [result] = await checkDocs(target, [
      {
        _id: HEX,
        at: "2024-03-01",
        owner: HEX.toUpperCase(),
        meta: { at: "2024-03-01T10:30:00+05:30", owner: HEX },
        dates: ["2024-03-01T10:30:00.000Z"],
        ids: [HEX],
      },
    ]);
    expect(result).toEqual({ index: 0, errors: [], dropped: [], changed: [] });
  });

  it("still reports other casts and defaults", async () => {
    const target = spec({
      n: { type: "number" },
      at: { type: "date" },
      local: { type: "date" },
      role: { type: "string", default: "user" },
    });
    const [result] = await checkDocs(target, [
      { n: "42", at: "March 1, 2024", local: "2024-03-01T10:30:00" },
    ]);
    expect(result!.errors).toEqual([]);
    expect(result!.changed.map((c) => c.path).sort()).toEqual(["at", "local", "n", "role"]);
  });

  it("validates array items and arrays of objects", async () => {
    const target = spec({
      tags: { type: "array", of: { type: "string", enum: ["a"] } },
      items: {
        type: "array",
        of: { type: "object", fields: { price: { type: "number", required: true } } },
      },
    });
    const [result] = await checkDocs(target, [{ tags: ["a", "z"], items: [{ price: 1 }, { x: 1 }] }]);
    expect(result!.errors.map((e) => e.path).sort()).toEqual(["items.1.price", "tags.1"]);
    expect(result!.dropped).toEqual(["items.1.x"]);
  });

  it("reports an uncastable array item as an error only", async () => {
    const target = spec({ nums: { type: "array", of: { type: "number" } } });
    const [result] = await checkDocs(target, [{ nums: [1, "abc"] }]);
    expect(result!.errors.length).toBeGreaterThan(0);
    expect(result!.dropped).toEqual([]);
    expect(result!.changed).toEqual([]);
  });

  it("validates objects inside arrays of arrays", async () => {
    const cell = { type: "object", fields: { p: { type: "number", required: true } } };
    const target = spec({ rows: { type: "array", of: { type: "array", of: cell } } });
    const [result] = await checkDocs(target, [{ rows: [[{ p: 1 }, {}]] }]);
    expect(result!.errors.map((e) => e.path)).toEqual(["rows.0.1.p"]);
    expect(result!.changed).toEqual([]);
  });

  it("keeps the _id of objects in arrays and ignores a generated one", async () => {
    const item = { type: "object", fields: { price: { type: "number" } } };
    const target = spec({ items: { type: "array", of: item } });
    const results = await checkDocs(target, [
      { items: [{ _id: HEX, price: 1 }] },
      { items: [{ price: 1 }] },
    ]);
    expect(results).toEqual([
      { index: 0, errors: [], dropped: [], changed: [] },
      { index: 1, errors: [], dropped: [], changed: [] },
    ]);
  });

  it("handles null items, null objects and a required object item", async () => {
    const item = { type: "object", required: true, fields: { a: { type: "string" } } };
    const target = spec({
      list: { type: "array", of: item },
      meta: { type: "object", fields: { a: { type: "string" } } },
    });
    const results = await checkDocs(target, [{ meta: null }, { list: [null] }]);
    expect(results[0]).toMatchObject({ errors: [], dropped: [] });
    expect(failing(results)).toEqual([1]);
  });

  it("fails every document when a default has the wrong type", async () => {
    const target = spec({ n: { type: "number", default: "abc" } });
    expect(failing(await checkDocs(target, [{}, {}]))).toEqual([0, 1]);
  });

  it("rejects a document that is not an object", async () => {
    const docs = [null, [], "x"] as unknown as Record<string, unknown>[];
    expect(failing(await checkDocs(spec({ name }), docs))).toEqual([0, 1, 2]);
  });

  it("warns about a danger-level change even with no documents", async () => {
    const result = await runCheck(spec({ name }), spec({}), []);
    expect(result.verdict).toBe("warn");
  });

  it("does not modify the input or connect to a database", async () => {
    const doc = { n: "1", extra: true };
    await checkDocs(spec({ n: { type: "number" } }), [doc]);
    expect(doc).toEqual({ n: "1", extra: true });
    expect(mongoose.connection.readyState).toBe(0);
  });

  it(`accepts ${MAX_DOCS} documents and rejects one more`, async () => {
    const target = spec({ name });
    const docs = Array.from({ length: MAX_DOCS }, () => ({ name: "a" }));
    expect(await checkDocs(target, docs)).toHaveLength(MAX_DOCS);
    await expect(checkDocs(target, [...docs, {}])).rejects.toThrow(TooManyDocsError);
    await expect(runCheck(target, target, [...docs, {}])).rejects.toThrow("received 501");
  });
});
