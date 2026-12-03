import { describe, expect, it } from "vitest";

import type { Logger, LogFields } from "../src/logger.js";
import { stopServer } from "../src/server-stop.js";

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
