import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { getBountyLevel, rollBountyRun } from "../src/game-data/bounty-data.js";
import { dailyMissionOperationalDate } from "../src/game-data/daily-mission-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  makeLevelId,
  PlayerRepository,
  type PersistedState,
} from "../src/persistence/player-repository.js";
import { mkdtemp } from "./helpers/temp.js";

// Daily girl mission. Client 0.1.3 lua.u: MissionManager.lua:6-8 (girl in task
// (5, 20000), mission id in (5, 20001)), CheckInfoState (bit 0 claimed, bits
// 1-31 progress), GirlMissionManager.lua:15-16 (task (29, 100) = start cartoon
// seen today), LuaCall 173/174 (GirlMissionManager.lua:76-80, 272-305).
const key = (group: number, id: number): string => String((group << 16) | id);
const GIRL_KEY = key(5, 20_000);
const MISSION_KEY = key(5, 20_001);
const FIRST_VIEW_KEY = key(29, 100);
const MAIN_GIRL_KEY = key(2, 2);

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  );
});

async function createRepository(): Promise<{
  repository: PlayerRepository;
  store: JsonStore<PersistedState>;
}> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-girl-mission-"));
  directories.push(directory);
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
  return { repository, store };
}

type Saved = PersistedState["players"][string] & {
  girlMission?: { operationalDate: string };
};

/** Today's mission is forced, as if the daily pick had chosen it. */
async function forceMission(
  store: JsonStore<PersistedState>,
  girlId: number,
  missionId: number,
  progress = 0,
): Promise<void> {
  await store.update((state) => {
    const player = state.players.tester as Saved;
    player.girlMission = { operationalDate: dailyMissionOperationalDate() };
    player.taskValues[GIRL_KEY] = girlId;
    player.taskValues[MISSION_KEY] = missionId;
    player.taskValues[key(5, missionId)] = progress * 2;
  });
}

function taskValue(repository: PlayerRepository, id: string): number {
  return repository.get("tester")!.taskValues[id] ?? 0;
}

describe("daily girl mission pick", () => {
  it("picks an owned girl of 1-16 and a mission her stages unlock at login", async () => {
    const { repository } = await createRepository();
    await repository.markLogin("tester");
    const girlId = taskValue(repository, GIRL_KEY);
    const missionId = taskValue(repository, MISSION_KEY);
    // Starter roster: girls 7, 9, 2. No stage cleared: missions 2 (2-4-1),
    // 3 and 4 (2-1-1) stay locked (DailyMission.txt ChapterLimit).
    expect([7, 9, 2]).toContain(girlId);
    expect([1, 6, 7]).toContain(missionId);
    expect(taskValue(repository, FIRST_VIEW_KEY)).toBe(0);
    expect((repository.get("tester") as Saved).girlMission?.operationalDate).toBe(
      dailyMissionOperationalDate(),
    );
  });

  it("keeps the pick for the rest of the day", async () => {
    const { repository, store } = await createRepository();
    await repository.markLogin("tester");
    const girlId = taskValue(repository, GIRL_KEY);
    const missionId = taskValue(repository, MISSION_KEY);
    await store.update((state) => {
      state.players.tester!.taskValues[key(5, missionId)] = 3;
      state.players.tester!.taskValues[FIRST_VIEW_KEY] = 1;
    });
    await repository.markLogin("tester");
    expect(taskValue(repository, GIRL_KEY)).toBe(girlId);
    expect(taskValue(repository, MISSION_KEY)).toBe(missionId);
    expect(taskValue(repository, key(5, missionId))).toBe(3);
    expect(taskValue(repository, FIRST_VIEW_KEY)).toBe(1);
  });

  it("starts a new day: new pick, yesterday's progress and claim cleared", async () => {
    const { repository, store } = await createRepository();
    await store.update((state) => {
      const player = state.players.tester as Saved;
      player.girlMission = { operationalDate: "2000-01-01" };
      player.taskValues[GIRL_KEY] = 9;
      player.taskValues[MISSION_KEY] = 1;
      for (const id of [1, 2, 3, 4, 6, 7]) player.taskValues[key(5, id)] = 11;
      player.taskValues[FIRST_VIEW_KEY] = 1;
    });
    await repository.markLogin("tester");
    for (const id of [1, 2, 3, 4, 6, 7])
      expect(taskValue(repository, key(5, id))).toBe(0);
    expect(taskValue(repository, FIRST_VIEW_KEY)).toBe(0);
    expect([7, 9, 2]).toContain(taskValue(repository, GIRL_KEY));
  });

  it("never picks a girl without DailyMissionPlot rows (girls above 16)", async () => {
    const { repository, store } = await createRepository();
    await store.update((state) => {
      const player = state.players.tester as Saved;
      player.girls = player.girls.map((girl) => ({ ...girl, girlId: 27 })).slice(0, 1);
      player.girlMission = { operationalDate: "2000-01-01" };
      player.taskValues[GIRL_KEY] = 7;
      player.taskValues[MISSION_KEY] = 1;
    });
    await repository.markLogin("tester");
    expect(taskValue(repository, GIRL_KEY)).toBe(0);
    expect(taskValue(repository, MISSION_KEY)).toBe(0);
    // No girl to pick: the day stays open, so a girl gained later today is picked.
    await store.update((state) => {
      state.players.tester!.girls.push({
        ...state.players.tester!.girls[0]!,
        girlId: 5,
      });
    });
    await repository.markLogin("tester");
    expect(taskValue(repository, GIRL_KEY)).toBe(5);
  });

  it("offers the stage-locked missions once their stages are cleared", async () => {
    const { repository, store } = await createRepository();
    await store.update((state) => {
      const player = state.players.tester!;
      player.levels.push(
        { id: makeLevelId(2, 1, 1), star: (1 << 3) | 7 },
        { id: makeLevelId(2, 4, 1), star: (1 << 3) | 7 },
      );
    });
    const seen = new Set<number>();
    // One pick per day: walk 60 days through the reconcile of each login.
    const start = Date.parse("2026-01-01T00:00:00.000Z");
    for (let day = 0; day < 60; day++) {
      await repository.markLogin("tester", start + day * 86_400_000);
      seen.add(taskValue(repository, MISSION_KEY));
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 6, 7]);
  });

  it("does not ask to set the main girl who already is the main girl", async () => {
    const { repository, store } = await createRepository();
    await store.update((state) => {
      const player = state.players.tester!;
      player.girls = player.girls.filter((girl) => girl.girlId === 7);
      player.taskValues[MAIN_GIRL_KEY] = 7;
    });
    const start = Date.parse("2026-03-01T00:00:00.000Z");
    for (let day = 0; day < 40; day++) {
      await repository.markLogin("tester", start + day * 86_400_000);
      expect(taskValue(repository, MISSION_KEY)).not.toBe(6);
    }
  });
});

describe("daily girl mission progress", () => {
  it("counts head pats of the day's girl only (mission 1)", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 7, 1);
    await repository.headpatGirl("tester", 9, 0);
    expect(taskValue(repository, key(5, 1))).toBe(0);
    for (let pat = 0; pat < 4; pat++) await repository.headpatGirl("tester", 7, 0);
    expect(taskValue(repository, key(5, 1))).toBe(8);
  });

  it("counts a finished training of the day's girl (mission 2)", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 7, 2);
    const now = Date.now();
    await repository.startGirlTraining("tester", 7, 11, now - 2 * 3_600_000);
    expect(taskValue(repository, key(5, 2))).toBe(0);
    await repository.endGirlTraining("tester", 7, now);
    expect(taskValue(repository, key(5, 2))).toBe(2);
  });

  it("counts a gift to the day's girl (mission 3) and flags the task sync", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 7, 3);
    await store.update((state) => {
      state.players.tester!.inventory.push({
        guid: 900_001,
        genre: 5,
        detail: 2,
        particular: 1,
        templateLevel: 1,
        count: 10,
        createTime: 0,
        enhanceLevel: 0,
        enhanceExp: 0,
        breakLevel: 0,
        lockOn: 0,
      });
    });
    await repository.sendGirlGift("tester", 9, [5, 2, 1, 1], 1);
    expect(taskValue(repository, key(5, 3))).toBe(0);
    const result = await repository.sendGirlGift("tester", 7, [5, 2, 1, 1], 1);
    expect(taskValue(repository, key(5, 3))).toBe(2);
    expect(result).toMatchObject({ girlMissionChanged: true });
  });

  it("counts a won stage with the day's girl in the team (mission 4)", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 7, 4);
    const fight = (runId: string, cardGuids: number[]) => ({
      kind: "chapter" as const,
      runId,
      formationId: 1,
      cardGuids,
      chapter: 1,
      index: 1,
      difficulty: 1,
    });
    // Card 10002 is girl 9's, 10001 girl 7's (starter roster).
    await repository.settleLevel("tester", 1, 1, 1, 7, 0, [], 0, fight("a", [10_002]));
    expect(taskValue(repository, key(5, 4))).toBe(0);
    await repository.settleLevel("tester", 1, 1, 1, 0, 0, [], 0, fight("b", [10_001]));
    expect(taskValue(repository, key(5, 4))).toBe(0);
    await repository.settleLevel("tester", 1, 1, 1, 7, 0, [], 0, fight("c", [10_001]));
    expect(taskValue(repository, key(5, 4))).toBe(2);
  });

  it("counts setting the day's girl as main girl (mission 6)", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 9, 6);
    await repository.setMainGirl("tester", 7);
    expect(taskValue(repository, key(5, 6))).toBe(0);
    await repository.setMainGirl("tester", 9);
    expect(taskValue(repository, key(5, 6))).toBe(2);
  });

  it("counts placing the day's girl as a café waitress (mission 7)", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 9, 7);
    // ncafelevels.txt: level 1 has RestUnlockNum 0; level 7 has rest seats.
    await store.update((state) => {
      state.players.tester!.cafe.level = 7;
    });
    await repository.handleCafeRequest("tester", 113, [[], [[9, 1]], []]);
    expect(taskValue(repository, key(5, 7))).toBe(0);
    const result = await repository.handleCafeRequest("tester", 113, [
      [[9, 1]],
      [],
      [],
    ]);
    expect(taskValue(repository, key(5, 7))).toBe(2);
    expect(result.taskValuesChanged).toBe(true);
  });

  it("does not count an action of another mission kind", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 7, 6);
    await repository.headpatGirl("tester", 7, 0);
    expect(taskValue(repository, key(5, 6))).toBe(0);
  });
});

describe("daily girl mission reward (LuaCall 174)", () => {
  it("pays 20 diamonds, item 9-16-1-1, 300 affection and marks the claim", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 7, 1, 5);
    const before = repository.get("tester")!;
    const diamonds = before.money.find(({ id }) => id === 3)?.count ?? 0;
    const girl = before.girls.find(({ girlId }) => girlId === 7)!;

    const result = await repository.claimGirlMissionReward("tester", 1);

    expect(result.response).toEqual({
      reward: "15-2-1-1-20;9-16-1-1-1",
      love: {
        girlID: 7,
        nOldLevel: girl.level,
        nOldExp: girl.exp,
        nNewLevel: result.updatedGirls[0]!.level,
        nNewExp: result.updatedGirls[0]!.exp,
        nAdd: 300,
      },
    });
    const after = repository.get("tester")!;
    expect(after.taskValues[key(5, 1)]).toBe(11);
    expect(after.money.find(({ id }) => id === 3)?.count).toBe(diamonds + 20);
    expect(
      after.inventory.find(
        (item) =>
          item.genre === 9 &&
          item.detail === 16 &&
          item.particular === 1 &&
          item.templateLevel === 1,
      )?.count,
    ).toBe(1);
    expect(result.updatedGirls.map(({ girlId }) => girlId)).toEqual([7]);
    expect(result.updatedMoney.map(({ id }) => id)).toContain(3);
    expect(result.updatedItems.length).toBe(1);
  });

  it("refuses a second claim, an unfinished mission and another mission id", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 7, 1, 4);
    await expect(repository.claimGirlMissionReward("tester", 1)).rejects.toThrow();
    await forceMission(store, 7, 1, 5);
    await expect(repository.claimGirlMissionReward("tester", 6)).rejects.toThrow();
    await repository.claimGirlMissionReward("tester", 1);
    await expect(repository.claimGirlMissionReward("tester", 1)).rejects.toThrow();
    expect(taskValue(repository, key(5, 1))).toBe(11);
  });
});

describe("daily girl mission edges", () => {
  it("never asks a new save to set her main girl as main girl", async () => {
    const { repository } = await createRepository();
    // A new save gets girls[0] (girl 7) as main girl after the pick ran.
    for (let index = 0; index < 60; index++) {
      const player = await repository.getOrCreate(`fresh-${index}`);
      const mainGirl = player.taskValues[MAIN_GIRL_KEY];
      if (player.taskValues[MISSION_KEY] === 6)
        expect(player.taskValues[GIRL_KEY]).not.toBe(mainGirl);
    }
  });

  it("starts the new day in the mail refresh of a running session", async () => {
    const { repository, store } = await createRepository();
    await store.update((state) => {
      const player = state.players.tester as Saved;
      player.girlMission = { operationalDate: "2000-01-01" };
      player.taskValues[GIRL_KEY] = 0;
      player.taskValues[MISSION_KEY] = 0;
    });
    const result = await repository.updateMailbox("tester", { kind: "list" }, []);
    expect(result.taskValuesChanged).toBe(true);
    expect([7, 9, 2]).toContain(result.player.taskValues[GIRL_KEY]);
    expect((result.player as Saved).girlMission?.operationalDate).toBe(
      dailyMissionOperationalDate(),
    );
  });

  it("refuses yesterday's claim after the day change and keeps the new day", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 7, 1, 5);
    const tomorrow = Date.now() + 86_400_000;
    await expect(
      repository.claimGirlMissionReward("tester", 1, tomorrow),
    ).rejects.toThrow();
    const player = repository.get("tester") as Saved;
    expect(player.girlMission?.operationalDate).toBe(
      dailyMissionOperationalDate(tomorrow),
    );
    expect(player.taskValues[key(5, 1)]).toBe(0);
  });

  it("counts a bounty win with the day's girl in the team (mission 4)", async () => {
    const { repository, store } = await createRepository();
    await forceMission(store, 7, 4);
    const level = getBountyLevel(1, 1)!;
    const run = rollBountyRun(level, "girl-mission", 2);
    const fight = {
      kind: "bounty" as const,
      runId: "bounty-run",
      formationId: 1,
      cardGuids: [10_001],
      activityId: 1,
      eventType: level.eventType,
      difficulty: 1,
      mapId: level.mapId,
    };
    await repository.settleBounty(
      "tester",
      level,
      run.awards,
      run.dailyBonusApplied,
      null,
      fight,
    );
    expect(taskValue(repository, key(5, 4))).toBe(2);
  });
});
