import type { Logger } from "./logger.js";

export interface StopServerOptions {
  /** Stops the listeners; resolves when their open connections have ended. */
  closeListeners: () => Promise<unknown>;
  /** Waits until every queued save write is on disk. */
  flushStore: () => Promise<void>;
  logger: Logger;
  /** How long the open connections may keep the listeners from closing. */
  graceMs: number;
}

export type StopOutcome = "closed" | "grace_expired" | "close_failed";

/**
 * The shutdown after SIGTERM. Android sends SIGTERM when the game process is
 * gone, and a Node runtime cannot start twice in one process: a shutdown that
 * never ends leaves a process that can host no server on the next start.
 * A listener that waits for a connection that never closes therefore gets
 * `graceMs`, and the save is flushed whether the listeners closed, failed to
 * close, or ran out of time.
 */
export async function stopServer({
  closeListeners,
  flushStore,
  logger,
  graceMs,
}: StopServerOptions): Promise<StopOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const graceExpired = new Promise<StopOutcome>((resolve) => {
      timer = setTimeout(() => resolve("grace_expired"), graceMs);
    });
    // Also a close that throws at once ends as "close_failed".
    const closed = Promise.resolve()
      .then(closeListeners)
      .then(
        (): StopOutcome => "closed",
        (error: unknown): StopOutcome => {
          logger.error("server.stop_close_failed", {
            reason: error instanceof Error ? error.message : String(error),
          });
          return "close_failed";
        },
      );
    const outcome = await Promise.race([closed, graceExpired]);
    if (outcome === "grace_expired") {
      logger.warn("server.stop_grace_expired", { graceMs });
    }
    return outcome;
  } finally {
    clearTimeout(timer);
    // Also when a log write throws (disk full): the save comes first.
    await flushStore();
  }
}

/**
 * One signal handler for SIGINT and SIGTERM. The first signal starts `run` and
 * keeps its promise. A second signal while it runs waits for the same promise
 * and starts nothing: exiting on it would skip the save flush in `stopServer`.
 */
export function createSignalShutdown(
  run: (signal: NodeJS.Signals) => Promise<StopOutcome>,
  exit: (code: number) => void,
  reportError: (error: unknown) => void = console.error,
): (signal: NodeJS.Signals) => Promise<void> {
  let pending: Promise<void> | undefined;
  return (signal) => {
    pending ??= run(signal).then(
      (outcome) => exit(outcome === "close_failed" ? 1 : 0),
      (error: unknown) => {
        reportError(error);
        exit(1);
      },
    );
    return pending;
  };
}
