import { isDeepStrictEqual } from "node:util";
import type { FieldSpec, Spec } from "./spec.js";

export type ChangeKind =
  | "added"
  | "removed"
  | "typeChanged"
  | "requiredAdded"
  | "requiredRemoved"
  | "enumNarrowed"
  | "enumWidened"
  | "limitTightened"
  | "limitLoosened"
  | "defaultChanged";

export type Risk = "safe" | "warn" | "danger";

export interface Change {
  path: string;
  kind: ChangeKind;
  risk: Risk;
}

const RISK: Record<Exclude<ChangeKind, "requiredAdded">, Risk> = {
  added: "safe",
  removed: "danger",
  typeChanged: "danger",
  requiredRemoved: "warn",
  enumNarrowed: "danger",
  enumWidened: "warn",
  limitTightened: "danger",
  limitLoosened: "warn",
  defaultChanged: "warn",
};

type Fields = Record<string, FieldSpec>;

export function diffSpecs(oldSpec: Spec, newSpec: Spec): Change[] {
  return diffFields(oldSpec.fields, newSpec.fields, "");
}

function diffFields(before: Fields, after: Fields, prefix: string): Change[] {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...names].flatMap((name) => {
    const path = prefix + name;
    if (!Object.hasOwn(before, name)) return addedField(after[name]!, path);
    if (!Object.hasOwn(after, name)) return [change(path, "removed")];
    return diffField(before[name]!, after[name]!, path);
  });
}

function addedField(field: FieldSpec, path: string): Change[] {
  const added = change(path, "added");
  return field.required ? [added, requiredAdded(field, path)] : [added];
}

function diffField(before: FieldSpec, after: FieldSpec, path: string): Change[] {
  if (before.type !== after.type) return [change(path, "typeChanged")];
  return [
    ...diffRequired(before, after, path),
    ...diffEnum(before, after, path),
    ...diffLimits(before, after, path),
    ...(isDeepStrictEqual(before.default, after.default) ? [] : [change(path, "defaultChanged")]),
    ...diffChildren(before, after, path),
  ];
}

function diffChildren(before: FieldSpec, after: FieldSpec, path: string): Change[] {
  if (before.of && after.of) return diffField(before.of, after.of, `${path}[]`);
  if (before.fields && after.fields) return diffFields(before.fields, after.fields, `${path}.`);
  return [];
}

function diffRequired(before: FieldSpec, after: FieldSpec, path: string): Change[] {
  if (Boolean(before.required) === Boolean(after.required)) return [];
  return [after.required ? requiredAdded(after, path) : change(path, "requiredRemoved")];
}

function diffEnum(before: FieldSpec, after: FieldSpec, path: string): Change[] {
  const narrowed = lacksSome(after.enum, before.enum);
  const widened = lacksSome(before.enum, after.enum);
  return [
    ...(narrowed ? [change(path, "enumNarrowed")] : []),
    ...(widened ? [change(path, "enumWidened")] : []),
  ];
}

/** True when `allowed` rejects a value that `other` accepts. No enum accepts everything. */
function lacksSome(allowed: FieldSpec["enum"], other: FieldSpec["enum"]): boolean {
  if (allowed === undefined) return false;
  return other === undefined || other.some((value) => !allowed.includes(value));
}

function diffLimits(before: FieldSpec, after: FieldSpec, path: string): Change[] {
  const lower = ["min", "minLength"] as const;
  const upper = ["max", "maxLength"] as const;
  const tightened =
    lower.some((key) => isStricter(after[key], before[key], 1)) ||
    upper.some((key) => isStricter(after[key], before[key], -1));
  const loosened =
    lower.some((key) => isStricter(before[key], after[key], 1)) ||
    upper.some((key) => isStricter(before[key], after[key], -1));
  return [
    ...(tightened ? [change(path, "limitTightened")] : []),
    ...(loosened ? [change(path, "limitLoosened")] : []),
  ];
}

/** `direction` is 1 for a lower limit (higher is stricter) and -1 for an upper limit. */
function isStricter(
  limit: string | number | undefined,
  than: string | number | undefined,
  direction: 1 | -1,
): boolean {
  if (limit === undefined) return false;
  if (than === undefined) return true;
  return (toNumber(limit) - toNumber(than)) * direction > 0;
}

function toNumber(value: string | number): number {
  return typeof value === "number" ? value : Date.parse(value);
}

function requiredAdded(field: FieldSpec, path: string): Change {
  const risk = field.default === undefined || field.default === null ? "danger" : "warn";
  return { path, kind: "requiredAdded", risk };
}

function change(path: string, kind: keyof typeof RISK): Change {
  return { path, kind, risk: RISK[kind] };
}
