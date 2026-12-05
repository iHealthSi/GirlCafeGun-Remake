import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { PromiseCatalog } from "../src/game-data/girl-promise-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
  type InventoryEntryState,
  type PersistedState,
} from "../src/persistence/player-repository.js";
import { mkdtemp } from "./helpers/temp.js";

// Solo co-op clears (LuaCall 9601/9602, docs/modules/26-coop-solo.md) count for
// the Oath tasks of type PvpFight: "clear Coordinated Attack N times with her
// Oath outfit in a main (主战) slot of the team" (resources/pledge/tasks.txt).

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};
const NOW = Date.UTC(2026, 10, 6, 12);
const TEAM = 6;
const STAGE = { id: 3, diff: 1 };
const catalog = PromiseCatalog.loadDefault();
const directories: string[] = [];

/** Every PvpFight row of resources/pledge/tasks.txt: task id, girl, count. */
const PVP_FIGHT_ROWS = [
  { taskId: 232, girlId: 2, count: 30 },
  { taskId: 831, girlId: 8, count: 10 },
  { taskId: 832, girlId: 8, count: 10 },
  { taskId: 833, girlId: 8, count: 50 },
  { taskId: 632, girlId: 6, count: 30 },
  { taskId: 1132, girlId: 11, count: 30 },
  { taskId: 332, girlId: 3, count: 30 },
  { taskId: 1032, girlId: 10, count: 30 },
] as const;

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

function card(guid: number, girlId: number, particular: number): InventoryEntryState {
  return {
    guid,
    genre: 1,
    detail: girlId,
    particular,
    templateLevel: 3,
    count: 1,
    createTime: 0,
    enhanceLevel: 1,
    enhanceExp: 0,
    breakLevel: 0,
    lockOn: 0,
  };
}

function slot(mainCardGuid: number) {
  return {
    mainCardGuid,
    secondaryCardGuids: [],
    usedCardGuid: mainCardGuid,
    weaponGuid: 0,
    runeItemGuids: [],
  };
}

/** A player with the Oath open (6-12 cleared, as in girl-promise-persistence.test.ts),
 * the girl at the Oath step that holds the task, and team 6 = `leads` in slot 1. */
async function fixture(girlId: number, taskId: number, leads: number[]) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-coop-oath-"));
  directories.push(directory);
  const filePath = path.join(directory, "state.json");
  const store = new JsonStore({ filePath, initialState: makeInitialState(), logger });
  await store.initialize();
  const repository = new PlayerRepository({
    store,
    defaults: {
      name: "",
      level: 34,
      exp: 0,
      fightPower: 0,
      serverZone: 8,
      firstLevelComplete: false,
    },
    logger,
  });
  await repository.getOrCreate("tester");
  await store.update((state) => {
    const p = state.players.tester!;
    p.levels.push({ id: (6 << 16) | (12 << 8) | 1, star: 15 });
    p.nextItemGuid = 2_000_000;
    if (!p.girls.some((g) => g.girlId === girlId))
      p.girls.push({
        girlId,
        level: 100,
        exp: 0,
        modelId: 1,
        moodValue: 100,
        vigor: 100,
        flag: 0,
      });
    // Her Oath outfit, her plain card, and a card of girl 1 for a second slot.
    p.inventory.push(
      card(900100, girlId, 17),
      card(900101, girlId, 2),
      card(900103, 1, 2),
    );
    // The Oath start (command 233) takes the girl's activation item.
    const cost = catalog.activationCost(girlId)!;
    p.inventory.push({
      ...card(900102, 0, 0),
      genre: cost[0]!,
      detail: cost[1]!,
      particular: cost[2]!,
      templateLevel: cost[3]!,
      count: cost[4]!,
      enhanceLevel: 0,
    });
    p.formations.push({
      id: TEAM,
      title: "Team 6",
      fightCards: [slot(leads[0] ?? 0), slot(leads[1] ?? 0), slot(leads[2] ?? 0)],
    });
    const vigour = p.money.find(({ id }) => id === 1);
    if (vigour) vigour.count = 500;
    else p.money.push({ id: 1, count: 500 });
  });
  const step = catalog.getSteps(girlId).find((s) => s.tasklist.includes(taskId))!.step;
  await repository.handlePromiseRequest("tester", 233, { girlid: girlId }, NOW);
  await store.update((state) => {
    const g = state.players.tester!.promise!.girls[String(girlId)]!;
    g.step = step;
    g.rewardstep = step - 1;
    g.rewardlist = [0];
    g.enteredAtMs = NOW;
    g.timeCarryMs = {};
    state.players.tester!.promise!.clockMs = NOW;
    g.taskdatas = catalog
      .getStep(girlId, step)!
      .tasklist.map((id) => ({ id, count: 0, status: 0 }));
  });
  const task = () =>
    store
      .snapshot()
      .players.tester!.promise!.girls[String(girlId)]!.taskdatas.find(
        (t) => t.id === taskId,
      )!;
  const clear = async (at = NOW) => {
    expect(
      (await repository.enterCoopSolo("tester", STAGE.id, STAGE.diff, TEAM, at)).error,
    ).toBe(0);
    return repository.passCoopSolo(
      "tester",
      STAGE.id,
      STAGE.diff,
      TEAM,
      () => 0.5,
      at + 60_000,
    );
  };
  return { repository, store, filePath, task, clear };
}

describe("solo Coordinated Attack clears count for the Oath (PvpFight)", () => {
  it("reads the eight PvpFight rows as Oath outfit, any stage and difficulty", () => {
    for (const row of PVP_FIGHT_ROWS) {
      const config = catalog.task(row.taskId)!;
      expect(config).toMatchObject({
        strtype: "PvpFight",
        girlid: row.girlId,
        count: row.count,
        infight: 2,
      });
      expect(config.lvpara).toEqual([-1, -1]);
    }
  });

  it.each(PVP_FIGHT_ROWS)(
    "task $taskId (girl $girlId): a solo clear with her Oath outfit leading counts once",
    async ({ girlId, taskId }) => {
      const { task, clear } = await fixture(girlId, taskId, [900100]);
      const result = await clear();
      expect(result.error).toBe(0);
      expect(result.settlement).toBeDefined();
      expect(task()).toMatchObject({ count: 1, status: 0 });
    },
  );

  it("counts every run, also two runs of the same stage", async () => {
    const { task, clear } = await fixture(8, 831, [900100]);
    expect((await clear(NOW)).error).toBe(0);
    expect((await clear(NOW + 120_000)).error).toBe(0);
    expect(task().count).toBe(2);
  });

  it("makes the task ready on the last clear it needs", async () => {
    const { store, task, clear } = await fixture(10, 1032, [900100]);
    await store.update((state) => {
      state.players.tester!.promise!.girls["10"]!.taskdatas.find(
        (t) => t.id === 1032,
      )!.count = 29;
    });
    expect((await clear()).error).toBe(0);
    expect(task()).toMatchObject({ count: 30, status: 1 });
  });

  it("needs the Oath outfit (infight 2) in a main slot of the team", async () => {
    const plain = await fixture(10, 1032, [900101]);
    expect((await plain.clear()).error).toBe(0);
    expect(plain.task().count).toBe(0);

    // The Oath outfit as a support card of the lead slot is not a main slot.
    const support = await fixture(10, 1032, [900101]);
    await support.store.update((state) => {
      state.players.tester!.formations.find(
        (f) => f.id === TEAM,
      )!.fightCards[0]!.secondaryCardGuids = [900100];
    });
    expect((await support.clear()).error).toBe(0);
    expect(support.task().count).toBe(0);

    // In the second main slot it counts, as for chapter and bounty clears.
    const second = await fixture(10, 1032, [900103, 900100]);
    expect((await second.clear()).error).toBe(0);
    expect(second.task().count).toBe(1);
  });

  it("counts the team captured at Enter and pays a replayed pass nothing", async () => {
    const { repository, store, task } = await fixture(10, 1032, [900100]);
    expect(
      (await repository.enterCoopSolo("tester", STAGE.id, STAGE.diff, TEAM, NOW)).error,
    ).toBe(0);
    // A team edit during the run does not undo the clear.
    await store.update((state) => {
      state.players.tester!.formations.find((f) => f.id === TEAM)!.fightCards[0] =
        slot(900101);
    });
    const first = await repository.passCoopSolo(
      "tester",
      STAGE.id,
      STAGE.diff,
      TEAM,
      () => 0.5,
      NOW + 60_000,
    );
    expect(first.error).toBe(0);
    expect(task().count).toBe(1);
    const replay = await repository.passCoopSolo(
      "tester",
      STAGE.id,
      STAGE.diff,
      TEAM,
      () => 0.5,
      NOW + 61_000,
    );
    expect(replay.settlement).toBeUndefined();
    expect(task().count).toBe(1);
  });

  it("keeps the captured team across a server restart", async () => {
    const { repository, filePath } = await fixture(10, 1032, [900100]);
    expect(
      (await repository.enterCoopSolo("tester", STAGE.id, STAGE.diff, TEAM, NOW)).error,
    ).toBe(0);
    const reopened = new JsonStore({
      filePath,
      initialState: makeInitialState(),
      logger,
    });
    await reopened.initialize();
    const loaded = new PlayerRepository({
      store: reopened,
      defaults: {
        name: "",
        level: 34,
        exp: 0,
        fightPower: 0,
        serverZone: 8,
        firstLevelComplete: false,
      },
      logger,
    });
    expect(
      (
        await loaded.passCoopSolo(
          "tester",
          STAGE.id,
          STAGE.diff,
          TEAM,
          () => 0.5,
          NOW + 60_000,
        )
      ).error,
    ).toBe(0);
    expect(
      (reopened.snapshot() as PersistedState).players.tester!.promise!.girls[
        "10"
      ]!.taskdatas.find((t) => t.id === 1032)!.count,
    ).toBe(1);
  });

  it("still pays a clear whose team card is gone, without Oath progress", async () => {
    const { repository, store, task } = await fixture(10, 1032, [900100]);
    expect(
      (await repository.enterCoopSolo("tester", STAGE.id, STAGE.diff, TEAM, NOW)).error,
    ).toBe(0);
    await store.update((state) => {
      state.players.tester!.inventory.find((i) => i.guid === 900100)!.count = 0;
    });
    const result = await repository.passCoopSolo(
      "tester",
      STAGE.id,
      STAGE.diff,
      TEAM,
      () => 0.5,
      NOW + 60_000,
    );
    expect(result.error).toBe(0);
    expect(result.settlement).toBeDefined();
    expect(task().count).toBe(0);
  });

  it("pays a run stored before this change (no captured team) without Oath progress", async () => {
    const { repository, store, task } = await fixture(10, 1032, [900100]);
    expect(
      (await repository.enterCoopSolo("tester", STAGE.id, STAGE.diff, TEAM, NOW)).error,
    ).toBe(0);
    await store.update((state) => {
      const p = state.players.tester!;
      p.coopSolo!.run = {
        id: STAGE.id,
        diff: STAGE.diff,
        formationId: TEAM,
        startedAt: NOW,
      };
    });
    const result = await repository.passCoopSolo(
      "tester",
      STAGE.id,
      STAGE.diff,
      TEAM,
      () => 0.5,
      NOW + 60_000,
    );
    expect(result.error).toBe(0);
    expect(task().count).toBe(0);
  });
});
