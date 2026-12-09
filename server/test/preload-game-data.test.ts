import { describe, expect, it } from "vitest";

import { CafeCatalog } from "../src/game-data/cafe-catalog.js";
import type { Logger } from "../src/logger.js";
import * as preload from "../src/game-data/preload.js";

// Runbook P-05 (2026-11-30): game-data catalogs read their tables on the first
// request that needs them. preloadGameData loads them once at server start; a
// broken table is logged and skipped, never fatal.

interface Logged {
  level: string;
  event: string;
  fields: Record<string, unknown> | undefined;
}

function recordingLogger(): { logger: Logger; logged: Logged[] } {
  const logged: Logged[] = [];
  const entry = (level: string) => (event: string, fields?: Record<string, unknown>) =>
    logged.push({ level, event, fields });
  return {
    logged,
    logger: {
      debug: entry("debug"),
      info: entry("info"),
      warn: entry("warn"),
      error: entry("error"),
      async close() {},
    },
  };
}

describe("preloadGameData", () => {
  it("lists the 18 lazy catalogs by name", () => {
    expect(preload.GAME_DATA_LOADERS.map(({ name }) => name)).toEqual([
      "activity-achievement",
      "anniversary",
      "auto-use-item",
      "cafe",
      "cafe-pet",
      "card-break",
      "character-card",
      "event-mission",
      "event-tower",
      "girl-fetter",
      "girl-promise",
      "item-box",
      "named-tower",
      "riki-codex",
      "rune",
      "weapon-breakthrough",
      "weapon-skill",
      "gift-pack",
    ]);
  });

  it("loads every catalog from the server's resources and logs one summary", () => {
    const { logger, logged } = recordingLogger();
    const result = preload.preloadGameData(logger);
    expect(result.failed).toEqual([]);
    expect(result.loaded).toEqual(preload.GAME_DATA_LOADERS.map(({ name }) => name));
    expect(logged.map(({ level, event }) => `${level} ${event}`)).toEqual([
      "info game_data.preloaded",
    ]);
    expect(logged[0]!.fields).toMatchObject({ loaded: 18, failed: 0 });
    // The loaders cache: the same instance comes back afterwards.
    expect(CafeCatalog.loadDefault()).toBe(CafeCatalog.loadDefault());
  });

  it("logs a failing loader and goes on with the next one", () => {
    const { logger, logged } = recordingLogger();
    const calls: string[] = [];
    const result = preload.preloadGameData(logger, [
      { name: "first", load: () => calls.push("first") },
      {
        name: "broken",
        load: () => {
          throw new Error("ENOENT: resources/club/clubboss.txt");
        },
      },
      { name: "last", load: () => calls.push("last") },
    ]);
    expect(calls).toEqual(["first", "last"]);
    expect(result.loaded).toEqual(["first", "last"]);
    expect(result.failed).toEqual([
      { name: "broken", reason: "ENOENT: resources/club/clubboss.txt" },
    ]);
    expect(
      logged.map(({ level, event, fields }) => [level, event, fields?.name]),
    ).toEqual([
      ["error", "game_data.preload_failed", "broken"],
      ["info", "game_data.preloaded", undefined],
    ]);
    expect(logged[1]!.fields).toMatchObject({ loaded: 2, failed: 1 });
  });
});
