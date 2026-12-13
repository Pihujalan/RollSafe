import { describe, expect, it } from "vitest";
import type { Spec } from "../../../server/src/lib/spec";
import type { Change, DocResult, RunResult, RunSummary } from "../../../server/src/lib/types";
import {
  affectedIndexes,
  cleanMessage,
  docCountsLabel,
  docsTouching,
  fieldRows,
  markdownReport,
  reasonFor,
  reasonLine,
  statusOf,
  tabLabels,
  toSchemaPath,
} from "./results";

const none = { errors: 0, dropped: 0, changed: 0 };
const summary = (over: Partial<RunSummary> = {}): RunSummary => ({
  docs: 30,
  diff: { safe: 0, warn: 0, danger: 0 },
  forward: none,
  rollback: none,
  ...over,
});
const doc = (index: number, over: Partial<DocResult> = {}): DocResult => ({
  index,
  errors: [],
  dropped: [],
  changed: [],
  ...over,
});

describe("reasonLine", () => {
  it("names failures first", () => {
    const line = reasonLine(summary({ forward: { errors: 1, dropped: 4, changed: 0 } }));
    expect(line).toBe("1 document fails the new schema (of 30 sampled).");
  });

  it("describes silent rewrites in both directions", () => {
    const line = reasonLine(
      summary({ forward: { ...none, changed: 2 }, rollback: { ...none, dropped: 3 } }),
    );
    expect(line).toBe(
      "2 documents have values rewritten going forward; 3 documents lose fields on rollback (of 30 sampled).",
    );
  });

  it("mentions a dangerous change no document hit", () => {
    const line = reasonLine(summary({ diff: { safe: 0, warn: 0, danger: 1 } }));
    expect(line).toBe("1 risky schema change, although no sampled document was affected.");
  });

  it("says when everything passes", () => {
    expect(reasonLine(summary())).toBe("All 30 sampled documents pass in both directions.");
  });
});

describe("documents", () => {
  const result: RunResult = {
    diff: [],
    forward: [doc(0), doc(1, { errors: [{ path: "age", kind: "Number", message: "no" }] }), doc(2)],
    rollback: [doc(0, { dropped: ["country"] }), doc(2)],
    rollbackSkipped: [1],
    summary: summary({ docs: 3 }),
    verdict: "block",
  };

  it("counts a document once however many directions it is affected in", () => {
    expect(affectedIndexes(result)).toEqual([0, 1]);
  });

  it("treats a document without a result as skipped", () => {
    expect(result.rollback.find((item) => item.index === 1)).toBeUndefined();
    expect([statusOf(undefined), statusOf(result.forward[1]), statusOf(result.rollback[0])]).toEqual([
      "skipped",
      "block",
      "warn",
    ]);
  });

  it("matches array paths in documents to schema paths", () => {
    expect(toSchemaPath("items.0.price")).toBe("items[].price");
    expect(toSchemaPath("tags.12")).toBe("tags[]");
    const results = [doc(0, { dropped: ["items.3.price"] }), doc(1, { dropped: ["itemsOld"] })];
    const touching = docsTouching({ ...result, forward: results }, "forward", "items", []);
    expect(touching.map(({ index }) => index)).toEqual([0]);
  });

  it("counts a finding on a parent only for documents that have the field", () => {
    const documents = [{ address: { city: "Pune" } }, { address: {} }, { items: [{ price: 1 }] }];
    const forward = [
      doc(0, { dropped: ["address"] }),
      doc(1, { dropped: ["address"] }),
      doc(2, { changed: [{ path: "items", before: documents[2]!.items, after: [] }] }),
    ];
    const count = (field: string) =>
      docsTouching({ ...result, forward }, "forward", field, documents).map(({ index }) => index);
    expect(count("address.city")).toEqual([0]);
    expect(count("items[].price")).toEqual([2]);
  });
});

describe("fieldRows", () => {
  const oldSpec: Spec = {
    fields: {
      address: { type: "object", fields: { city: { type: "string" } } },
      tags: { type: "array", of: { type: "string" } },
      role: { type: "string", enum: ["a", "b"] },
    },
  };
  const newSpec: Spec = {
    fields: {
      tags: { type: "array", of: { type: "string" } },
      role: { type: "string", enum: ["a"] },
      country: { type: "string" },
    },
  };
  const diff: Change[] = [
    { path: "address", kind: "removed", risk: "danger" },
    { path: "role", kind: "enumNarrowed", risk: "danger" },
    { path: "country", kind: "added", risk: "safe" },
  ];

  it("keeps children under their parent, carrying its risk", () => {
    const rows = fieldRows(oldSpec, newSpec, diff, "forward");
    expect(rows.map(({ path, shape, risk }) => [path, shape, risk])).toEqual([
      ["address", "removed", "danger"],
      ["address.city", "removed", "danger"],
      ["tags", "unchanged", null],
      ["role", "rules", "danger"],
      ["country", "added", "safe"],
    ]);
  });

  it("swaps the sides on rollback", () => {
    const rows = fieldRows(oldSpec, newSpec, diff, "rollback");
    expect(rows.find(({ path }) => path === "country")).toMatchObject({ shape: "removed", from: "string" });
    expect(rows.find(({ path }) => path === "tags")).toMatchObject({ from: "string[]", to: "string[]" });
  });
});

describe("markdownReport", () => {
  const secret = "private@example.com";
  const changed = [{ path: "email", before: secret, after: 1 }];
  const result: RunResult = {
    diff: Array.from({ length: 7 }, (_, i) => ({
      path: `f${i}`,
      kind: "added" as const,
      risk: i === 6 ? ("danger" as const) : ("safe" as const),
    })),
    forward: [0, 1, 2, 3].map((index) =>
      doc(index, {
        errors: [{ path: "age", kind: "Number", message: `Cast failed for value "${secret}"` }],
        changed,
      }),
    ),
    rollback: [],
    rollbackSkipped: [0, 1, 2, 3],
    summary: summary({ docs: 4, forward: { errors: 4, dropped: 0, changed: 4 } }),
    verdict: "block",
  };
  const report = markdownReport(result, "users");

  it("never includes a value from a document", () => {
    expect(report).not.toContain(secret);
    expect(report).toContain("fails `age` (Number)");
  });

  it("lists five changes, riskiest first, and three documents", () => {
    const changes = report.split("\n").filter((line) => line.startsWith("| `"));
    expect(changes).toHaveLength(5);
    expect(changes[0]).toBe("| `f6` | Added | danger |");
    expect(report.match(/^- Document #/gm)).toHaveLength(3);
    expect(report).toContain("…and 1 more.");
  });
});

describe("one change per field in the report", () => {
  const result: RunResult = {
    diff: [
      { path: "country", kind: "added", risk: "safe" },
      { path: "country", kind: "requiredAdded", risk: "danger" },
      { path: "role", kind: "enumWidened", risk: "safe" },
    ],
    forward: [],
    rollback: [],
    rollbackSkipped: [],
    summary: summary({ docs: 0, diff: { safe: 2, warn: 0, danger: 1 } }),
    verdict: "warn",
  };

  it("keeps only the riskiest change of a field that has two", () => {
    const rows = markdownReport(result, "users").split("\n").filter((line) => line.startsWith("| `"));
    expect(rows).toEqual(["| `country` | Now required | danger |", "| `role` | More allowed values | safe |"]);
  });
});

describe("counts", () => {
  const age = { path: "age", kind: "Number", message: "no" };
  const results = [
    doc(0, { errors: [age, { ...age, path: "name" }], changed: [{ path: "x", before: 1, after: 2 }] }),
    doc(1, { errors: [age] }),
  ];

  it("labels History counts as documents and tab counts as items", () => {
    expect(docCountsLabel({ errors: 2, dropped: 0, changed: 1 })).toEqual([
      "2 docs failing",
      "0 docs dropping fields",
      "1 doc changed",
    ]);
    expect(tabLabels([{ path: "age", kind: "typeChanged", risk: "danger" }], results)).toEqual([
      "1 schema change",
      "3 errors",
      "0 dropped fields",
      "1 changed value",
    ]);
  });
});

describe("cleanMessage", () => {
  const raw = 'Cast to Number failed for value "x" (type string) at path "age" for model "RollSafeCheck"';

  it("strips the internal model name and nothing else", () => {
    expect(cleanMessage(raw)).toBe('Cast to Number failed for value "x" (type string) at path "age"');
    expect(cleanMessage("Path `country` is required.")).toBe("Path `country` is required.");
  });

  it("is applied to the one-line reason", () => {
    const line = reasonFor(doc(0, { errors: [{ path: "age", kind: "Number", message: raw }] }));
    expect(line).toBe('age: Cast to Number failed for value "x" (type string) at path "age"');
  });
});
