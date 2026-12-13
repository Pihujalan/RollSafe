import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { Run } from "../models/Run.js";
import { SampleCollection } from "../models/SampleCollection.js";
import { seedCleanUsers, seedUsers } from "../seed.js";
import { connectTestDatabase } from "./testDatabase.js";

const app = createApp();
const MISSING_ID = "507f1f77bcf86cd799439011";
let closeDatabase: (() => Promise<void>) | undefined;

// TEST_MONGO_URI may point at a remote cluster, where each call takes much longer.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 });

const clear = () => Promise.all([SampleCollection.deleteMany({}), Run.deleteMany({})]);

// The first in-memory run downloads a MongoDB binary, so allow plenty of time.
beforeAll(async () => {
  closeDatabase = await connectTestDatabase();
  await Promise.all([SampleCollection.init(), Run.init()]);
}, 600_000);

afterAll(async () => {
  if (!closeDatabase) return; // Never connected, so there is nothing to clear.
  await clear();
  await closeDatabase();
});

beforeEach(async () => {
  await clear();
});

const name = { type: "string" };
const oldSpec = { fields: { name, age: { type: "number" } } };
const safeSpec = { fields: { ...oldSpec.fields } };
const blockingSpec = { fields: { ...oldSpec.fields, email: { type: "string", required: true } } };

const createCollection = (body: object = {}) =>
  request(app)
    .post("/api/collections")
    .send({ name: "people", documents: [{ name: "Asha", age: 30 }], ...body });

const createRun = (collectionId: string, newSpec: object) =>
  request(app).post("/api/runs").send({ collectionId, oldSpec, newSpec });

describe("collections", () => {
  it("creates, lists with a count, and returns one", async () => {
    const created = await createCollection({ description: "test" });
    expect(created.status).toBe(201);

    const list = await request(app).get("/api/collections");
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ name: "people", count: 1 });
    expect(list.body[0]).not.toHaveProperty("documents");

    const one = await request(app).get(`/api/collections/${created.body._id}`);
    expect(one.body.documents).toEqual([{ name: "Asha", age: 30 }]);
  });

  it("keeps empty objects in documents", async () => {
    const created = await createCollection({ documents: [{ meta: {} }] });
    const one = await request(app).get(`/api/collections/${created.body._id}`);
    expect(one.body.documents).toEqual([{ meta: {} }]);
  });

  it("returns 409 for a duplicate name", async () => {
    await createCollection();
    const again = await createCollection({ name: "  people  " });
    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: "Already exists", details: { name: "people" } });
  });

  it.each([
    ["a short name", { name: "a" }],
    ["no documents", { documents: [] }],
    ["501 documents", { documents: Array.from({ length: 501 }, () => ({})) }],
    ["a document that is not an object", { documents: [1] }],
    ["a bad $oid", { documents: [{ _id: { $oid: "nope" } }] }],
    ["a bad $date", { documents: [{ at: { $date: "nope" } }] }],
    ["an unknown $ key", { documents: [{ a: { $where: "1" } }] }],
    ["a __proto__ key", JSON.parse('{"documents":[{"__proto__":{"a":1}}]}') as object],
    ["an unknown body field", { extra: true }],
  ])("returns 400 with details for %s", async (_label, body) => {
    const response = await createCollection(body);
    expect(response.status).toBe(400);
    expect(response.body.details.length).toBeGreaterThan(0);
    expect(await SampleCollection.countDocuments()).toBe(0);
  });

  it("returns 413 for a body over 1 MB, and accepts one over 100 KB", async () => {
    const sized = (length: number) => createCollection({ documents: [{ a: "x".repeat(length) }] });
    expect((await sized(1_100_000)).status).toBe(413);
    expect((await sized(200_000)).status).toBe(201);
  });

  it.each([
    ["get", "/api/collections/bad"],
    ["delete", "/api/collections/bad"],
    ["get", "/api/runs/bad"],
    ["get", "/api/runs?collectionId=bad"],
    ["get", "/api/runs"],
  ] as const)("returns 400 for %s %s", async (method, url) => {
    const response = await request(app)[method](url);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Validation failed");
  });

  it.each([
    ["get", `/api/collections/${MISSING_ID}`],
    ["delete", `/api/collections/${MISSING_ID}`],
    ["get", `/api/runs/${MISSING_ID}`],
    ["get", `/api/runs?collectionId=${MISSING_ID}`],
  ] as const)("returns 404 for %s %s", async (method, url) => {
    expect((await request(app)[method](url)).status).toBe(404);
  });

  it("parses Extended JSON into real ids and dates", async () => {
    const created = await createCollection({
      documents: [
        {
          _id: { $oid: MISSING_ID },
          at: { $date: "2024-03-01T10:00:00Z" },
          canonical: { $date: { $numberLong: "1709287200000" } },
          n: { $numberInt: "5" },
        },
      ],
    });
    expect(created.status).toBe(201);

    const stored = await SampleCollection.findById(created.body._id).lean();
    const document = stored!.documents[0] as Record<string, unknown>;
    expect(document._id).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(document.at).toBeInstanceOf(Date);
    expect(document.canonical).toBeInstanceOf(Date);
    expect(document.n).toBe(5);

    const spec = {
      fields: {
        at: { type: "date" },
        canonical: { type: "date" },
        n: { type: "number" },
      },
    };
    const run = await request(app)
      .post("/api/runs")
      .send({ collectionId: created.body._id, oldSpec: spec, newSpec: spec });
    expect(run.body.verdict).toBe("safe");
  });

  it("deletes a collection together with its runs only", async () => {
    const first = (await createCollection()).body._id as string;
    const second = (await createCollection({ name: "others" })).body._id as string;
    await createRun(first, safeSpec);
    await createRun(second, safeSpec);

    expect((await request(app).delete(`/api/collections/${first}`)).status).toBe(204);
    expect(await Run.countDocuments({ collectionId: first })).toBe(0);
    expect(await Run.countDocuments({ collectionId: second })).toBe(1);
  });
});

describe("runs", () => {
  it("saves a safe change", async () => {
    const { body } = await createCollection();
    const run = await createRun(body._id, safeSpec);
    expect(run.status).toBe(201);
    expect(run.body.verdict).toBe("safe");
  });

  it("saves a blocking change, and GET returns the same run", async () => {
    const { body } = await createCollection();
    const run = await createRun(body._id, blockingSpec);
    expect(run.body.verdict).toBe("block");
    expect(run.body.result.forward[0].errors[0].path).toBe("email");

    const one = await request(app).get(`/api/runs/${run.body._id}`);
    expect(one.body).toEqual(run.body);
  });

  it("lists runs newest first, with the summary only", async () => {
    const { body } = await createCollection();
    const first = await createRun(body._id, safeSpec);
    const second = await createRun(body._id, blockingSpec);

    const list = await request(app).get(`/api/runs?collectionId=${body._id}`);
    expect(list.body.map((r: { _id: string }) => r._id)).toEqual([second.body._id, first.body._id]);
    expect(Object.keys(list.body[0]).sort()).toEqual(
      ["_id", "collectionId", "createdAt", "result", "updatedAt", "verdict"],
    );
    expect(list.body[0].result).toEqual({ summary: second.body.result.summary });
  });

  it("limits the list to 50", async () => {
    const { body } = await createCollection();
    const run = { collectionId: body._id, oldSpec, newSpec: safeSpec, result: {}, verdict: "safe" };
    await Run.insertMany(Array.from({ length: 51 }, () => run));
    const list = await request(app).get(`/api/runs?collectionId=${body._id}`);
    expect(list.body).toHaveLength(50);
  });

  it("returns 400 naming the bad spec field, and 404 for a missing collection", async () => {
    const bad = await createRun(MISSING_ID, { fields: { a: { type: "nope" } } });
    expect(bad.status).toBe(400);
    expect(bad.body.details[0].path).toBe("newSpec.fields.a.type");
    expect((await createRun(MISSING_ID, safeSpec)).status).toBe(404);
  });

  it("returns 400 for a very deeply nested spec", async () => {
    let field: object = { type: "string" };
    for (let i = 0; i < 200; i++) field = { type: "array", of: field };
    expect((await createRun(MISSING_ID, { fields: { a: field } })).status).toBe(400);
  });
});

describe("limits on hostile input", () => {
  const fieldsOf = (count: number) =>
    Object.fromEntries(Array.from({ length: count }, (_, i) => [`f${i}`, { type: "string" }]));

  it.each([
    ["too many fields", fieldsOf(201)],
    ["a long field name", { ["a".repeat(101)]: name }],
    ["a long enum", { a: { type: "number", enum: Array.from({ length: 1001 }, (_, i) => i) } }],
    ["a large default", { a: { type: "string", default: "x".repeat(1001) } }],
  ])("returns 400 for a spec with %s", async (_label, fields) => {
    const response = await createRun(MISSING_ID, { fields });
    expect(response.status).toBe(400);
    expect(response.body.details[0].path).toBe("newSpec");
  });

  it("returns 400 when fields times array items is too large", async () => {
    const { body } = await createCollection({ documents: [{ list: Array(1100).fill({}) }] });
    const response = await createRun(body._id, { fields: fieldsOf(200) });
    expect(response.status).toBe(400);
    expect(response.body.details[0].message).toContain("Too large to check");
  });

  it.each([
    ["a regular expression", { r: { $regularExpression: { pattern: "(", options: "" } } }],
    ["a _bsontype key", { a: { _bsontype: "x" } }],
    ["a null character in a key", { "a\u0000b": 1 }],
  ])("returns 400 for a document with %s", async (_label, document) => {
    expect((await createCollection({ documents: [document] })).status).toBe(400);
  });

  it.each([
    ["extra keys beside $oid", { _id: { $oid: MISSING_ID, note: "x" } }],
    ["a $ key beside ordinary ones", { name: "A", $numberInt: "5" }],
    ["a long too big to keep exactly", { n: { $numberLong: "9007199254740993" } }],
    ["a half-number", { n: { $numberInt: "5abc" } }],
    ["a date that does not exist", { at: { $date: "2024-02-30T00:00:00Z" } }],
    ["a date with no time zone", { at: { $date: "2024-03-01T10:00:00" } }],
    ["a numeric $oid", { _id: { $oid: 123 } }],
    ["a constructor key", { constructor: { name: "Date" } }],
    ["a prototype key", { prototype: "x" }],
  ])("returns 400 rather than altering %s", async (_label, document) => {
    expect((await createCollection({ documents: [document] })).status).toBe(400);
  });

  it("returns 400 for spec names and defaults that cannot be stored", async () => {
    const nameWithNull = await createRun(MISSING_ID, { fields: { "a\u0000b": name } });
    expect(nameWithNull.status).toBe(400);
    const badDefault = { type: "object", fields: {}, default: { _bsontype: "x" } };
    expect((await createRun(MISSING_ID, { fields: { a: badDefault } })).status).toBe(400);
  });

  it("can read back and check other Extended JSON types and deep nesting", async () => {
    let deep: unknown = 1;
    for (let i = 0; i < 85; i++) deep = [deep];
    const document = {
      decimal: { $numberDecimal: "1.5" },
      long: { $numberLong: "42" },
      binary: { $binary: { base64: "aGk=", subType: "00" } },
      uuid: { $uuid: "c8edabc3-f738-4ca3-b68d-ab92a91478a3" },
      stamp: { $timestamp: { t: 1, i: 1 } },
      deep,
    };
    const created = await createCollection({ documents: [document] });
    expect(created.status).toBe(201);
    expect((await request(app).get(`/api/collections/${created.body._id}`)).status).toBe(200);
    expect((await createRun(created.body._id, safeSpec)).status).toBe(201);
  });

  it("returns 400 for malformed JSON and a badly encoded URL", async () => {
    const malformed = await request(app)
      .post("/api/collections")
      .set("Content-Type", "application/json")
      .send("{");
    expect(malformed.status).toBe(400);
    expect((await request(app).get("/api/runs/%zz")).status).toBe(400);
  });

  it("returns 415, not 500, for an unsupported charset", async () => {
    const response = await request(app)
      .post("/api/collections")
      .set("Content-Type", "application/json; charset=latin1")
      .send("{}");
    expect(response.status).toBe(415);
  });
});

describe("seed", () => {
  const sample = async (file: string) =>
    JSON.parse(await readFile(new URL(`../../samples/${file}`, import.meta.url), "utf8")) as object;

  it("creates the tidy users once", async () => {
    expect(await seedCleanUsers()).toBe(true);
    expect(await seedCleanUsers()).toBe(false);
    const clean = await SampleCollection.findOne({ name: "users-clean" }).lean();
    expect(clean!.documents).toHaveLength(10);
  });

  it("creates messy users once, and the sample specs show a dangerous change", async () => {
    expect(await seedUsers()).toBe(true);
    expect(await seedUsers()).toBe(false);

    const users = await SampleCollection.findOne({ name: "users" }).lean();
    expect(users!.documents).toHaveLength(30);

    const run = await request(app)
      .post("/api/runs")
      .send({
        collectionId: String(users!._id),
        oldSpec: await sample("users.old-spec.json"),
        newSpec: await sample("users.new-spec.json"),
      });
    expect(run.body.verdict).toBe("block");
    expect(run.body.result.summary.diff.danger).toBeGreaterThan(0);
  });
});
