// What the result screens show, worked out from a run. No React and no requests.
import type { FieldSpec, Spec } from "../../../server/src/lib/spec";
import type { Change, Counts, DocResult, Risk, RunResult, RunSummary, Verdict } from "../../../server/src/lib/types";

export type Direction = "forward" | "rollback";
export type DocStatus = "safe" | "warn" | "block" | "skipped";

export const VERDICT_LABEL: Record<Verdict, string> = { block: "⊘ Block", warn: "△ Warn", safe: "✓ Safe" };

export const CHANGE_LABEL: Record<Change["kind"], string> = {
  added: "Added",
  removed: "Removed",
  typeChanged: "Type changed",
  requiredAdded: "Now required",
  requiredRemoved: "No longer required",
  enumNarrowed: "Fewer allowed values",
  enumWidened: "More allowed values",
  limitTightened: "Tighter limit",
  limitLoosened: "Looser limit",
  defaultChanged: "Default changed",
};

const RISK_ORDER: Record<Risk, number> = { danger: 0, warn: 1, safe: 2 };

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Mongoose names its internal model in some messages; that name means nothing to the reader. */
export const cleanMessage = (message: string) => message.replace(/ for model "[^"]*"/g, "");

/** History counts documents, so it says so: "30 docs failing · 0 docs dropping fields · 20 docs changed". */
export function docCountsLabel({ errors, dropped, changed }: Counts): string[] {
  const docs = (count: number) => plural(count, "doc");
  return [`${docs(errors)} failing`, `${docs(dropped)} dropping fields`, `${docs(changed)} changed`];
}

/** The finding tabs count items, not documents: one document can fail on several fields. */
export function tabLabels(diff: Change[], results: DocResult[]): string[] {
  const total = (pick: (doc: DocResult) => unknown[]) => results.reduce((sum, doc) => sum + pick(doc).length, 0);
  return [
    plural(diff.length, "schema change"),
    plural(total((doc) => doc.errors), "error"),
    plural(total((doc) => doc.dropped), "dropped field"),
    plural(total((doc) => doc.changed), "changed value"),
  ];
}

export function reasonLine({ docs, diff, forward, rollback }: RunSummary): string {
  const counted = (count: number, one: string, many: string) =>
    count > 0 ? [`${plural(count, "document")} ${count === 1 ? one : many}`] : [];

  const failures = [
    ...counted(forward.errors, "fails the new schema", "fail the new schema"),
    ...counted(rollback.errors, "fails the old schema after a rollback", "fail the old schema after a rollback"),
  ];
  if (failures.length > 0) return `${failures.join("; ")} (of ${docs} sampled).`;

  const rewrites = [
    ...counted(forward.dropped, "loses fields going forward", "lose fields going forward"),
    ...counted(forward.changed, "has values rewritten going forward", "have values rewritten going forward"),
    ...counted(rollback.dropped, "loses fields on rollback", "lose fields on rollback"),
    ...counted(rollback.changed, "has values rewritten on rollback", "have values rewritten on rollback"),
  ];
  if (rewrites.length > 0) return `${rewrites.join("; ")} (of ${docs} sampled).`;

  if (diff.danger > 0) {
    return `${plural(diff.danger, "risky schema change")}, although no sampled document was affected.`;
  }
  return docs === 1
    ? "The sampled document passes in both directions."
    : `All ${docs} sampled documents pass in both directions.`;
}

export const hasFindings = (doc: DocResult) =>
  doc.errors.length > 0 || doc.dropped.length > 0 || doc.changed.length > 0;

/** Documents with a finding in either direction, in order. */
export function affectedIndexes({ forward, rollback }: RunResult): number[] {
  const indexes = new Set([...forward, ...rollback].filter(hasFindings).map(({ index }) => index));
  return [...indexes].sort((a, b) => a - b);
}

export const changedFieldCount = (diff: Change[]) => new Set(diff.map(({ path }) => path)).size;

export function statusOf(doc: DocResult | undefined): DocStatus {
  if (!doc) return "skipped";
  if (doc.errors.length > 0) return "block";
  return hasFindings(doc) ? "warn" : "safe";
}

export function formatValue(value: unknown): string {
  if (value === undefined) return "(absent)";
  const text = JSON.stringify(value);
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}

/** One line about a document. It includes values, so it is for the screen only. */
export function reasonFor(doc: DocResult | undefined): string {
  if (!doc) return "Rollback skipped: it fails the new schema, so it could never have been saved.";
  const { errors, dropped, changed } = doc;
  const more = errors.length + dropped.length + changed.length - 1;
  const suffix = more > 0 ? ` (+${more} more)` : "";
  if (errors[0]) return `${errors[0].path || "document"}: ${cleanMessage(errors[0].message)}${suffix}`;
  if (dropped[0] !== undefined) return `${dropped[0]} is dropped${suffix}`;
  if (changed[0]) {
    const { path, before, after } = changed[0];
    return `${path}: ${formatValue(before)} → ${formatValue(after)}${suffix}`;
  }
  return "No issue detected.";
}

/** "items.0.price" in a document is "items[].price" in a spec. */
export const toSchemaPath = (path: string) => path.replace(/\.\d+(?=\.|$)/g, "[]");

const isAtOrUnder = (path: string, parent: string) =>
  path === parent || path.startsWith(`${parent}.`) || path.startsWith(`${parent}[]`);

/**
 * The documents with a finding on this schema field or anything inside it. A dropped,
 * rewritten or failing parent is reported without its children, so for those the
 * document itself is checked for the field.
 */
export function docsTouching(
  result: RunResult,
  direction: Direction,
  field: string,
  documents: unknown[],
): DocResult[] {
  return result[direction].filter((doc) => {
    // What the new schema saved, where it differs from the original.
    const saved = result.forward.find((item) => item.index === doc.index)?.changed ?? [];
    const valueAt = (path: string) =>
      (direction === "rollback" ? saved.find((change) => change.path === path)?.after : undefined) ??
      path.split(".").reduce<unknown>(member, documents[doc.index]);

    const touches = (path: string, ...values: unknown[]) => {
      const found = toSchemaPath(path);
      if (isAtOrUnder(found, field)) return true;
      if (!isAtOrUnder(field, found)) return false;
      const steps = field.slice(found.length).split(/(\[\])|\./).filter(Boolean);
      return (values.length > 0 ? values : [valueAt(path)]).some((value) => holds(value, steps));
    };

    return (
      doc.errors.some(({ path }) => touches(path)) ||
      doc.dropped.some((path) => touches(path)) ||
      doc.changed.some(({ path, before, after }) => touches(path, before, after))
    );
  });
}

const member = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null && Object.hasOwn(value, name)
    ? (value as Record<string, unknown>)[name]
    : undefined;

/** Whether the value has something at these steps; "[]" means any item of an array. */
function holds(value: unknown, [step, ...rest]: string[]): boolean {
  if (step === undefined) return value !== undefined;
  if (step === "[]") return Array.isArray(value) && value.some((item) => holds(item, rest));
  return holds(member(value, step), rest);
}

export interface FieldRow {
  path: string;
  /** Types in the direction shown; absent means the field is not on that side. */
  from?: string;
  to?: string;
  shape: "added" | "removed" | "type" | "rules" | "unchanged";
  risk: Risk | null;
}

const typeLabel = (field: FieldSpec): string =>
  field.type === "array" && field.of ? `${typeLabel(field.of)}[]` : field.type;

interface Node {
  type: string;
  /** The path of the field this one sits in; "" for a top-level field. */
  parent: string;
}

function flatten(fields: Record<string, FieldSpec>, parent: string, out: Map<string, Node>): void {
  for (const [name, field] of Object.entries(fields)) {
    visit(field, parent ? `${parent}.${name}` : name, parent, out);
  }
}

function visit(field: FieldSpec, path: string, parent: string, out: Map<string, Node>): void {
  out.set(path, { type: typeLabel(field), parent });
  if (field.fields) flatten(field.fields, path, out);
  if (field.of) visit(field.of, `${path}[]`, path, out);
}

/** Every field of both specs, parents before their children. */
export function fieldRows(oldSpec: Spec, newSpec: Spec, diff: Change[], direction: Direction): FieldRow[] {
  const before = new Map<string, Node>();
  const after = new Map<string, Node>();
  flatten(oldSpec.fields, "", before);
  flatten(newSpec.fields, "", after);
  const [from, to] = direction === "forward" ? [before, after] : [after, before];

  const changed = new Set(diff.map(({ path }) => path));
  const parents = new Map([...before, ...after].map(([path, { parent }]) => [path, parent]));
  // An array's item gets its own row only when something about the item changed.
  const shown = inTreeOrder(parents).filter((path) => !path.endsWith("[]") || changed.has(path));

  return shown.map((path) => {
    const own = diff.filter((change) => change.path === path);
    // A field inside an added, removed or retyped parent carries the parent's risk.
    const risks = (own.length > 0 ? own : diff.filter((change) => isAtOrUnder(path, change.path) &&
      ["added", "removed", "typeChanged"].includes(change.kind))).map(({ risk }) => risk);
    risks.sort((a, b) => RISK_ORDER[a] - RISK_ORDER[b]);

    const [fromType, toType] = [from.get(path)?.type, to.get(path)?.type];
    const shape: FieldRow["shape"] =
      fromType === undefined ? "added"
      : toType === undefined ? "removed"
      : fromType !== toType ? "type"
      : own.length > 0 ? "rules"
      : "unchanged";
    return { path, from: fromType, to: toType, shape, risk: risks[0] ?? null };
  });
}

function inTreeOrder(parents: Map<string, string>): string[] {
  const children = new Map<string, string[]>();
  for (const [path, parent] of parents) children.set(parent, [...(children.get(parent) ?? []), path]);
  const walk = (parent: string): string[] =>
    (children.get(parent) ?? []).flatMap((path) => [path, ...walk(path)]);
  return walk("");
}

export const byRisk = (diff: Change[]) => [...diff].sort((a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk]);

/** One change per field, its riskiest, riskiest fields first. */
export function riskiestPerField(diff: Change[]): Change[] {
  const seen = new Set<string>();
  return byRisk(diff).filter(({ path }) => !seen.has(path) && seen.add(path));
}

/** Text safe to put inside backticks in a Markdown table. */
const code = (text: string) => `\`${text.replace(/[`\r\n]/g, "").replace(/\|/g, "\\|")}\``;

/** Says what is wrong by field and kind. Never includes a value from a document. */
function reportReason({ errors, dropped, changed }: DocResult): string {
  const list = (paths: string[]) =>
    paths.slice(0, 3).map(code).join(", ") + (paths.length > 3 ? ` and ${paths.length - 3} more` : "");
  return [
    ...(errors.length > 0
      ? [
          "fails " +
            errors.slice(0, 3).map(({ path, kind }) => `${code(path || "document")} (${kind})`).join(", ") +
            (errors.length > 3 ? ` and ${errors.length - 3} more` : ""),
        ]
      : []),
    ...(dropped.length > 0 ? [`drops ${list(dropped)}`] : []),
    ...(changed.length > 0 ? [`rewrites ${list(changed.map(({ path }) => path))}`] : []),
  ].join("; ");
}

export function markdownReport(result: RunResult, collectionName: string): string {
  const { diff, summary, verdict } = result;
  const affected = affectedIndexes(result);
  const lines = [
    `### RollSafe: ${VERDICT_LABEL[verdict].toUpperCase()} for ${code(collectionName)}`,
    "",
    reasonLine(summary),
    "",
    `- Documents sampled: ${summary.docs}`,
    `- Changed fields: ${changedFieldCount(diff)}`,
    `- Affected documents: ${affected.length}`,
  ];

  const fields = riskiestPerField(diff);
  if (fields.length > 0) {
    lines.push("", "**Schema changes**", "", "| Field | Change | Risk |", "| --- | --- | --- |");
    for (const { path, kind, risk } of fields.slice(0, 5)) {
      lines.push(`| ${code(path)} | ${CHANGE_LABEL[kind]} | ${risk} |`);
    }
    if (fields.length > 5) lines.push("", `…and ${fields.length - 5} more.`);
  }

  if (affected.length > 0) {
    lines.push("", "**Affected documents**", "");
    for (const index of affected.slice(0, 3)) {
      const reasons = (["forward", "rollback"] as const).flatMap((direction) => {
        const doc = result[direction].find((item) => item.index === index);
        return doc && hasFindings(doc) ? [`${direction}: ${reportReason(doc)}`] : [];
      });
      lines.push(`- Document #${index + 1}. ${reasons.join(". ")}`);
    }
    if (affected.length > 3) lines.push(`- …and ${affected.length - 3} more.`);
  }
  return `${lines.join("\n")}\n`;
}
