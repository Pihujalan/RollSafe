import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { runCheck } from "../lib/check.js";
import { parseDocuments } from "../lib/ejson.js";
import { specSchema } from "../lib/spec.js";

const read = async (file: string) =>
  JSON.parse(await readFile(new URL(`../../samples/${file}`, import.meta.url), "utf8")) as unknown;

// The four examples offered on the New check page, against the same current schema.
describe("example specs", () => {
  it("gives a mix of blocked, warned and safe documents for the mixed example", async () => {
    const { forward, verdict } = await runCheck(
      specSchema.parse(await read("users.old-spec.json")),
      specSchema.parse(await read("users.mixed-spec.json")),
      parseDocuments((await read("users.json")) as unknown[]),
    );
    const blocked = forward.filter((doc) => doc.errors.length > 0);
    const clean = forward.filter((doc) => !doc.errors.length && !doc.dropped.length && !doc.changed.length);
    expect(verdict).toBe("block");
    expect([blocked.length, forward.length - blocked.length - clean.length, clean.length]).toEqual([6, 6, 18]);
  });

  it.each([
    ["block", "users.json", "users.new-spec.json"],
    ["warn", "users.json", "users.warn-spec.json"],
    ["safe", "users-clean.json", "users.safe-spec.json"],
  ])("gives %s for %s with %s", async (verdict, documents, proposed) => {
    const result = await runCheck(
      specSchema.parse(await read("users.old-spec.json")),
      specSchema.parse(await read(proposed)),
      parseDocuments((await read(documents)) as unknown[]),
    );
    expect(result.verdict).toBe(verdict);
  });
});
