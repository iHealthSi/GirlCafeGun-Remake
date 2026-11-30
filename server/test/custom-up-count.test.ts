import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeGachaTaskId,
  makeInitialState,
  PlayerRepository,
} from "../src/persistence/player-repository.js";

// Runbook B-01 (2026-11-30): setGachaCustomUp / setWeaponGachaCustomUp read the
// old change count with get() before their store update was queued, so two
// calls that reach the repository before the first write both stored 1.

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

async function withRepository(run: (repository: PlayerRepository) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-custom-up-"));
  try {
    const store = new JsonStore({
      filePath: path.join(directory, "state.json"),
      initialState: makeInitialState(),
      logger,
    });
    await store.initialize();
    const repository = new PlayerRepository({
      store,
      defaults: {
        name: "",
        level: 1,
        exp: 0,
        fightPower: 0,
        serverZone: 8,
        firstLevelComplete: false,
      },
      logger,
    });
    await repository.getOrCreate("tester");
    await run(repository);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

it("counts both of two card custom-UP changes sent back to back", async () => {
  await withRepository(async (repository) => {
    await Promise.all([
      repository.setGachaCustomUp("tester", 30, [101, 102]),
      repository.setGachaCustomUp("tester", 30, [103, 104]),
    ]);
    const values = repository.get("tester")!.taskValues;
    expect(values[String(makeGachaTaskId(7001 + 30))]).toBe(2);
    expect(values[String(makeGachaTaskId(6001 + 30))]).toBe(103 | (104 << 16));
  });
});

it("counts both of two weapon custom-UP changes sent back to back", async () => {
  await withRepository(async (repository) => {
    await Promise.all([
      repository.setWeaponGachaCustomUp("tester", 700, [201, 202]),
      repository.setWeaponGachaCustomUp("tester", 700, [203, 204]),
    ]);
    const values = repository.get("tester")!.taskValues;
    expect(values[String(makeGachaTaskId(5001 + 700))]).toBe(2);
    expect(values[String(makeGachaTaskId(4001 + 700))]).toBe(203 | (204 << 16));
  });
});

it("still counts one change and returns the stored values", async () => {
  await withRepository(async (repository) => {
    const player = await repository.setGachaCustomUp("tester", 30, [0xffff, 0xffff]);
    expect(player.taskValues[String(makeGachaTaskId(7001 + 30))]).toBe(1);
    expect(player.taskValues[String(makeGachaTaskId(6001 + 30))]).toBe(0xffffffff);
    await expect(repository.setGachaCustomUp("nobody", 30, [1, 2])).rejects.toThrow(
      "Unknown player account: nobody",
    );
  });
});
