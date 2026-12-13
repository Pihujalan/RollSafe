import { useEffect, useState } from "react";

export type Loaded<T> =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "ready"; data: T };

/** Runs `load` when `key` changes, and again on reload(). A stale request is aborted. */
export function useLoad<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; state: Loaded<T> }>();
  const wanted = `${attempt}:${key}`;

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key: wanted, state: { status: "ready", data } });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ key: wanted, state: { status: "error", error } });
      },
    );
    return () => controller.abort();
    // `load` is a new function on every render; `key` says when it means something new.
  }, [wanted]);

  const state: Loaded<T> = result?.key === wanted ? result.state : { status: "loading" };
  return { ...state, reload: () => setAttempt((n) => n + 1) };
}
