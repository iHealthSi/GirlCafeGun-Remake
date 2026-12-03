import { describe, expect, it } from "vitest";

import type { Logger, LogFields } from "../src/logger.js";
import {
  createSignalShutdown,
  stopServer,
  type StopOutcome,
} from "../src/server-stop.js";

function recordingLogger() {
  const entries: { level: string; event: string; fields?: LogFields | undefined }[] =
    [];
  const logger: Logger = {
    debug: (event, fields) => entries.push({ level: "debug", event, fields }),
    info: (event, fields) => entries.push({ level: "info", event, fields }),
    warn: (event, fields) => entries.push({ level: "warn", event, fields }),
    error: (event, fields) => entries.push({ level: "error", event, fields }),
    close: async () => {},
  };
  return { logger, entries };
}

describe("stopServer", () => {
  it("flushes the save after the listeners close", async () => {
    const { logger, entries } = recordingLogger();
    const steps: string[] = [];

    const outcome = await stopServer({
      closeListeners: async () => {
        steps.push("closed");
      },
      flushStore: async () => {
        steps.push("flushed");
      },
      logger,
      graceMs: 1_000,
    });

    expect(outcome).toBe("closed");
    expect(steps).toEqual(["closed", "flushed"]);
    expect(entries).toEqual([]);
  });

  // server.log 2026-11-22T14:33:59Z: "server.stopping" after SIGTERM and no
  // "server.stopped" (1 of 54 stops on the phone). A listener that waits for a
  // connection that never ends must not keep the process alive.
  it("flushes the save and returns when a listener never closes", async () => {
    const { logger, entries } = recordingLogger();
    let flushed = false;

    const outcome = await stopServer({
      closeListeners: () => new Promise(() => {}),
      flushStore: async () => {
        flushed = true;
      },
      logger,
      graceMs: 20,
    });

    expect(outcome).toBe("grace_expired");
    expect(flushed).toBe(true);
    expect(entries).toEqual([
      { level: "warn", event: "server.stop_grace_expired", fields: { graceMs: 20 } },
    ]);
  });

  it("flushes the save when closing throws at once", async () => {
    const { logger } = recordingLogger();
    let flushed = false;

    const outcome = await stopServer({
      closeListeners: () => {
        throw new Error("ERR_SOCKET_DGRAM_NOT_RUNNING");
      },
      flushStore: async () => {
        flushed = true;
      },
      logger,
      graceMs: 1_000,
    });

    expect(outcome).toBe("close_failed");
    expect(flushed).toBe(true);
  });

  it("flushes the save even when the log cannot be written", async () => {
    const { logger } = recordingLogger();
    logger.warn = () => {
      throw new Error("ENOSPC: no space left on device");
    };
    let flushed = false;

    await expect(
      stopServer({
        closeListeners: () => new Promise(() => {}),
        flushStore: async () => {
          flushed = true;
        },
        logger,
        graceMs: 20,
      }),
    ).rejects.toThrow("ENOSPC");
    expect(flushed).toBe(true);
  });

  it("flushes the save when a listener fails to close", async () => {
    const { logger, entries } = recordingLogger();
    let flushed = false;

    const outcome = await stopServer({
      closeListeners: async () => {
        throw new Error("Server is not running.");
      },
      flushStore: async () => {
        flushed = true;
      },
      logger,
      graceMs: 1_000,
    });

    expect(outcome).toBe("close_failed");
    expect(flushed).toBe(true);
    expect(entries).toEqual([
      {
        level: "error",
        event: "server.stop_close_failed",
        fields: { reason: "Server is not running." },
      },
    ]);
  });
});

describe("createSignalShutdown", () => {
  it("lets a second signal wait for the first shutdown so the save flush runs before exit", async () => {
    const steps: string[] = [];
    let finishRun: (outcome: StopOutcome) => void = () => {};
    const handler = createSignalShutdown(
      async () => {
        steps.push("run");
        const outcome = await new Promise<StopOutcome>((resolve) => {
          finishRun = resolve;
        });
        steps.push("flushed");
        return outcome;
      },
      (code) => steps.push(`exit ${code}`),
    );

    const first = handler("SIGTERM");
    const second = handler("SIGINT");
    await Promise.resolve();
    expect(steps).toEqual(["run"]);

    finishRun("closed");
    await Promise.all([first, second]);
    expect(steps).toEqual(["run", "flushed", "exit 0"]);
  });

  it("exits 1 after a failed close and after a thrown shutdown", async () => {
    const codes: number[] = [];
    await createSignalShutdown(
      async () => "close_failed",
      (code) => codes.push(code),
    )("SIGTERM");
    await createSignalShutdown(
      () => Promise.reject(new Error("boom")),
      (code) => codes.push(code),
      () => {},
    )("SIGTERM");
    expect(codes).toEqual([1, 1]);
  });
});
