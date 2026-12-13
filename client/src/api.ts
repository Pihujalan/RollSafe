// Every request to the API goes through this file.
import type { Spec } from "../../server/src/lib/spec";
import type { RunResult, RunSummary, Verdict } from "../../server/src/lib/types";

export type { Spec, FieldSpec } from "../../server/src/lib/spec";
export type * from "../../server/src/lib/types";

/** Empty by default, so requests go to /api on the same origin (the Vite dev proxy). */
const BASE_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

export interface CollectionSummary {
  _id: string;
  name: string;
  description?: string;
  count: number;
  createdAt: string;
  updatedAt: string;
}

export interface Collection {
  _id: string;
  name: string;
  description?: string;
  documents: Record<string, unknown>[];
  createdAt: string;
  updatedAt: string;
}

export interface RunListItem {
  _id: string;
  collectionId: string;
  verdict: Verdict;
  result: { summary: RunSummary };
  createdAt: string;
  updatedAt: string;
}

export interface Run {
  _id: string;
  collectionId: string;
  oldSpec: Spec;
  newSpec: Spec;
  result: RunResult;
  verdict: Verdict;
  createdAt: string;
  updatedAt: string;
}

export interface NewCollection {
  name: string;
  description?: string;
  documents: unknown[];
}

export interface NewRun {
  collectionId: string;
  oldSpec: unknown;
  newSpec: unknown;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init: { signal?: AbortSignal; body?: unknown } = {}): Promise<T> {
  const { signal, body } = init;
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/api${path}`, {
      signal,
      ...(body === undefined
        ? {}
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, "Could not reach the API. Is the server running?");
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (isErrorBody(payload)) throw new ApiError(response.status, payload.error, payload.details);
    throw new ApiError(response.status, `The API did not answer properly (HTTP ${response.status}). Is the server running?`);
  }
  if (payload === null) throw new ApiError(response.status, "The API sent a reply that is not JSON.");
  return payload as T;
}

function isErrorBody(value: unknown): value is { error: string; details: unknown } {
  return typeof value === "object" && value !== null && "error" in value && typeof value.error === "string";
}

const id = encodeURIComponent;

export const listCollections = (signal?: AbortSignal) =>
  request<CollectionSummary[]>("/collections", { signal });

export const getCollection = (collectionId: string, signal?: AbortSignal) =>
  request<Collection>(`/collections/${id(collectionId)}`, { signal });

export const createCollection = (body: NewCollection) =>
  request<Collection>("/collections", { body });

export const listRuns = (collectionId: string, signal?: AbortSignal) =>
  request<RunListItem[]>(`/runs?collectionId=${id(collectionId)}`, { signal });

export const getRun = (runId: string, signal?: AbortSignal) =>
  request<Run>(`/runs/${id(runId)}`, { signal });

export const createRun = (body: NewRun) => request<Run>("/runs", { body });
