import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  assertLoadableState,
  makeInitialState,
  PlayerRepository,
} from "../src/persistence/player-repository.js";
import { mkdtemp } from "./helpers/temp.js";

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

function savedPlayer(roleId: number, guids: number[], nextItemGuid?: unknown) {
  return {
    account: `old${roleId}`,
    roleId,
    money: [],
    inventory: guids.map((guid) => ({ guid })),
    girls: [],
    formations: [],
    levels: [],
    taskValues: {},
    nextItemGuid,
  };
}

function load(document: Record<string, unknown>): Record<string, unknown> {
  assertLoadableState(document);
  return document;
}

it("repairs a missing or lagging id counter to the largest id in the save plus one", () => {
  const missing = load({
    players: { a: savedPlayer(7, [20_050, 20_049]) },
  }) as unknown as {
    nextRoleId: number;
    players: { a: { nextItemGuid: number } };
  };
  expect(missing.nextRoleId).toBe(8);
  expect(missing.players.a.nextItemGuid).toBe(20_051);

  const lagging = load({
    nextRoleId: 3,
    players: { a: savedPlayer(7, [20_050], 20_010) },
  }) as unknown as {
    nextRoleId: number;
    players: { a: { nextItemGuid: number } };
  };
  expect(lagging.nextRoleId).toBe(8);
  expect(lagging.players.a.nextItemGuid).toBe(20_051);

  const broken = load({
    nextRoleId: "x",
    players: { a: savedPlayer(2, [], Number.POSITIVE_INFINITY) },
  }) as unknown as {
    nextRoleId: number;
    players: { a: { nextItemGuid: number } };
  };
  expect(broken.nextRoleId).toBe(3);
  expect(broken.players.a.nextItemGuid).toBe(20_001);

  const healthy = load({
    nextRoleId: 50,
    players: { a: savedPlayer(7, [20_050], 30_000) },
  }) as unknown as {
    nextRoleId: number;
    players: { a: { nextItemGuid: number } };
  };
  expect(healthy.nextRoleId).toBe(50);
  expect(healthy.players.a.nextItemGuid).toBe(30_000);
});

it("gives a new player a unique role id after loading a save with a missing counter", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-counter-"));
  await mkdir(directory, { recursive: true });
  const filePath = path.join(directory, "state.json");
  await writeFile(
    filePath,
    JSON.stringify({
      schemaVersion: 1,
      updatedAt: null,
      players: { old: savedPlayer(9, [20_005]) },
    }),
  );
  const store = new JsonStore({
    filePath,
    initialState: makeInitialState(),
    logger,
    validate: assertLoadableState,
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
  const created = await repository.getOrCreate("fresh");
  expect(created.roleId).toBe(10);
  expect(created.nextItemGuid).toBe(20_001);
});
