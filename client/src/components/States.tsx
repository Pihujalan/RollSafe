import type { ReactNode } from "react";
import { ApiError } from "../api";

export function Loading({ what }: { what: string }) {
  return (
    <div className="state" role="status">
      Loading {what}…
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="state">{children}</div>;
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <>
      <ErrorMessage error={error} />
      <button className="secondary more" onClick={onRetry}>
        Try again
      </button>
    </>
  );
}

/** An error with whatever details the API gave. */
export function ErrorMessage({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : "Something went wrong.";
  const details = error instanceof ApiError ? detailLines(error.details) : [];
  return (
    <div className="alert" role="alert">
      <strong>{message}</strong>
      {details.length > 0 && (
        <ul>
          {details.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function detailLines(details: unknown): string[] {
  if (details === null || details === undefined) return [];
  if (Array.isArray(details)) return details.map(detailLine);
  if (typeof details === "object") {
    return Object.entries(details).map(([key, value]) => `${key}: ${text(value)}`);
  }
  return [String(details)];
}

function detailLine(detail: unknown): string {
  if (typeof detail === "object" && detail !== null && "message" in detail) {
    const path = "path" in detail ? String(detail.path) : "";
    return path ? `${path}: ${String(detail.message)}` : String(detail.message);
  }
  return text(detail);
}

const text = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));
