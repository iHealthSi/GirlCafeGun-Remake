import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

import { onlineClearIncrement } from "../src/game-data/activity-achievement-data.js";
import {
  CoopSoloCatalog,
  type CoopSoloPlayer,
} from "../src/game-data/coop-solo-data.js";
import {
  NamedTowerCatalog,
  parseNamedTowerCall,
} from "../src/game-data/named-tower-data.js";
import {
  COOP_EVENT_GROUP,
  COOP_EVENT_TASK,
  coopEventGoalReward,
  eventTask,
  ONLINE_EVENT_FIRST_WEEK,
  OnlineEventCatalog,
  onlineEventOf,
  onlineEventPass,
  onlineEventWeek,
  onlineEventWeekStart,
  RESCUE_GROUP,
  RESCUE_TASK,
  setEventTask,
} from "../src/game-data/online-events-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
  reconcileOnlineEvents,
} from "../src/persistence/player-repository.js";
import { mkdtemp } from "./helpers/temp.js";

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

/** Monday 2026-11-30 04:00 UTC+8, the first week of the rotation (row 1). */
const MONDAY = 1_795_982_400;
const WEEK = 7 * 86_400;
/** A time (ms) one hour into the week `k` weeks after MONDAY. */
const inWeek = (k: number): number => (MONDAY + k * WEEK + 3_600) * 1000;

const catalog = OnlineEventCatalog.loadDefault((id) =>
  CoopSoloCatalog.loadDefault().highestDifficulty(id),
);

async function withRepository(
  run: (context: {
    repository: PlayerRepository;
    edit: (change: (player: CoopSoloPlayer) => void) => Promise<unknown>;
    account: string;
  }) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-online-events-"));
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
        level: 34,
        exp: 0,
        fightPower: 0,
        serverZone: 8,
        firstLevelComplete: false,
      },
      logger,
    });
    const account = "online";
    await repository.getOrCreate(account);
    const edit = (change: (player: CoopSoloPlayer) => void) =>
      store.update((state) => change(state.players[account] as never));
    await edit((player) => {
      const vigour = player.money.find(({ id }) => id === 1);
      if (vigour) vigour.count = 1000;
      else player.money.push({ id: 1, count: 1000 });
    });
    await run({ repository, edit, account });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const story = (node: number) =>
  parseNamedTowerCall({ sCmd: 260, tbParam: { idx: node, bOnline: 1 } })!.request;
const mixStory = (node: number) =>
  parseNamedTowerCall({ sCmd: 260, tbParam: { idx: node } })!.request;

/** Task 68/1001: the mixed online event the client opens is 3P9C1 (row 2), the one with the Darwin story. */
const mixDarwin = (player: CoopSoloPlayer) => {
  player.taskValues[String((68 << 16) | 1001)] = 2;
};

it("rotates the co-op events weekly from Monday 04:00 UTC+8", () => {
  expect(onlineEventWeek(MONDAY)).toBe(ONLINE_EVENT_FIRST_WEEK);
  expect(onlineEventWeekStart(ONLINE_EVENT_FIRST_WEEK)).toBe(MONDAY);
  expect(onlineEventWeek(MONDAY - 1)).toBe(ONLINE_EVENT_FIRST_WEEK - 1);
  const ids = [-1, 0, 1, 2, 3, 4, 5].map((k) => onlineEventOf(inWeek(k)).id);
  expect(ids).toEqual([11, 1, 3, 4, 9, 11, 1]);
  expect(onlineEventOf((MONDAY + WEEK - 1) * 1000).id).toBe(1);
});

it("loads the five co-op events of OnlineActivities.txt", () => {
  const wzkc = catalog.events.get(1)!;
  expect(wzkc.type).toBe(1);
  expect(wzkc.coopNodes[0]).toMatchObject({
    id: 1,
    type: 1,
    story: "activity3p9c/darwin_opening.txt",
    award: [[15, 2, 1, 1, 20]],
  });
  expect(wzkc.coopNodes[1]!.level).toMatchObject({ id: 8, diff: 1 });
  expect(catalog.events.get(4)!.scoreItem).toEqual([15, 45, 1, 1]);
  expect(catalog.events.get(4)!.goals[0]).toMatchObject({ index: 1, point: 150 });
  expect(catalog.events.get(9)!.rescueNodes[0]).toMatchObject({
    node: 1,
    levelId: 19,
    diff: 1,
  });
  expect(catalog.events.get(2)!.type).toBe(2);
});

it("parses LuaCall 260 with bOnline as the online story and without it as the mix cartoon", () => {
  expect(story(1)).toMatchObject({ kind: "onlineStory", node: 1 });
  expect(mixStory(1)).toMatchObject({ kind: "mixCartoon", node: 1 });
  expect(parseNamedTowerCall({ sCmd: 261, tbParam: { id: 4 } })!.request.kind).toBe(
    "coopEventReward",
  );
});

it("names this week's event in task 1 of its group", () => {
  const player = { taskValues: {} as Record<string, number> };
  expect(reconcileOnlineEvents(player as never, inWeek(0))).toBe(true);
  expect(player.taskValues[String((COOP_EVENT_GROUP << 16) | 1)]).toBe(1);
  expect(reconcileOnlineEvents(player as never, inWeek(0))).toBe(false);
  reconcileOnlineEvents(player as never, inWeek(3));
  expect(player.taskValues[String((RESCUE_GROUP << 16) | 1)]).toBe(9);
  // Week 2 (3P9C row 4): the progress of row 1 no longer counts.
  setEventTask(player, COOP_EVENT_GROUP, 1, COOP_EVENT_TASK.node, 3);
  reconcileOnlineEvents(player as never, inWeek(2));
  expect(eventTask(player, COOP_EVENT_GROUP, 1, COOP_EVENT_TASK.node)).toBe(0);
});

it("plays the story node once, opens the next node and pays the shared Darwin story once", async () => {
  await withRepository(async ({ repository, edit, account }) => {
    await edit(mixDarwin);
    const now = inWeek(0);
    const first = await repository.handleNamedTowerRequest(account, story(1), { now });
    expect(first.response).toEqual([[15, 2, 1, 1, 20]]);
    const tasks = first.player.taskValues;
    expect(
      eventTask({ taskValues: tasks }, COOP_EVENT_GROUP, 1, COOP_EVENT_TASK.node),
    ).toBe(2);
    const again = await repository.handleNamedTowerRequest(account, story(1), { now });
    expect(again.response).toEqual([]);
    // The mixed online event plays the same story file: no second payment.
    const mixCatalog = NamedTowerCatalog.loadDefault();
    expect(mixCatalog.mixCartoonStory.get("2:1")).toBe(
      "activity3p9c/darwin_opening.txt",
    );
    const mix = await repository.handleNamedTowerRequest(account, mixStory(1), { now });
    expect(mix.response).toEqual([]);
  });
});

it("pays the online story nothing when the mix cartoon paid it first", async () => {
  await withRepository(async ({ repository, edit, account }) => {
    await edit(mixDarwin);
    const now = inWeek(0);
    const mix = await repository.handleNamedTowerRequest(account, mixStory(1), { now });
    expect((mix.response as unknown[]).length).toBeGreaterThan(0);
    const online = await repository.handleNamedTowerRequest(account, story(1), { now });
    expect(online.response).toEqual([]);
    // The node still opens the next one.
    expect(eventTask(online.player, COOP_EVENT_GROUP, 1, COOP_EVENT_TASK.node)).toBe(2);
  });
});

it("moves the 3P9C event on with a solo pass of the current node's stage", async () => {
  await withRepository(async ({ repository, account }) => {
    const now = inWeek(0);
    await repository.handleNamedTowerRequest(account, story(1), { now });
    await repository.enterCoopSolo(account, 8, 1, 1, now);
    const passed = await repository.passCoopSolo(account, 8, 1, 1, () => 0.5, now);
    expect(passed.error).toBe(0);
    const node = eventTask(passed.player, COOP_EVENT_GROUP, 1, COOP_EVENT_TASK.node);
    expect(node).toBe(3);
    const passKey = COOP_EVENT_TASK.pass + (8 | (1 << 9));
    expect(eventTask(passed.player, COOP_EVENT_GROUP, 1, passKey)).toBe(1);
  });
});

it("counts a Rescue Operation node pass in its week only", async () => {
  await withRepository(async ({ repository, account }) => {
    const rescueWeek = inWeek(3);
    await repository.enterCoopSolo(account, 19, 1, 1, rescueWeek);
    const passed = await repository.passCoopSolo(
      account,
      19,
      1,
      1,
      () => 0.5,
      rescueWeek,
    );
    expect(passed.error).toBe(0);
    const key = RESCUE_TASK.level + 1;
    expect(eventTask(passed.player, RESCUE_GROUP, 9, key)).toBe(1);
  });
});

it("adds the ScoreItem of the stage awards and pays each score goal once", () => {
  const event = catalog.events.get(4)!;
  const player = { taskValues: {} as Record<string, number> };
  const level = event.coopNodes.find((node) => node.level)!.level!;
  onlineEventPass(player, event, level.id, level.diff, [[15, 45, 1, 1, 160]]);
  expect(eventTask(player, COOP_EVENT_GROUP, 4, COOP_EVENT_TASK.score)).toBe(160);
  const paid = coopEventGoalReward(player, event);
  expect(paid).toEqual(
    event.goals.filter((goal) => goal.point <= 160).flatMap((g) => g.awards),
  );
  expect(coopEventGoalReward(player, event)).toEqual([]);
});

/** Progress of an event page mission (task group 18; bit 0 is the claim mark). */
const missionProgress = (player: CoopSoloPlayer, id: number): number =>
  (player.taskValues[String((18 << 16) | id)] ?? 0) >>> 1;

const clearStats = {
  useTime: 150,
  kills: 40,
  fainted: 0,
  knockedDown: 0,
  dashes: 0,
  revives: 0,
};

it("counts a Rescue Operation clear for the missions of its page", async () => {
  await withRepository(async ({ repository, account }) => {
    const week = inWeek(3);
    await repository.enterCoopSolo(account, 19, 1, 1, week);
    const passed = await repository.passCoopSolo(
      account,
      19,
      1,
      1,
      () => 0.5,
      week,
      clearStats,
    );
    expect(passed.error).toBe(0);
    // Page 228: 4335 daily clear, 4320 clear node 1, 4326 clear a node of type 2 (20 times).
    expect(missionProgress(passed.player, 4335)).toBe(1);
    expect(missionProgress(passed.player, 4320)).toBe(1);
    expect(missionProgress(passed.player, 4321)).toBe(0);
    expect(missionProgress(passed.player, 4326)).toBe(1);
    expect(missionProgress(passed.player, 4327)).toBe(0);
    // The other event's page does not count it.
    expect(missionProgress(passed.player, 4435)).toBe(0);
    expect(missionProgress(passed.player, 4420)).toBe(0);
  });
});

it("counts a 3P9C clear for the clan-friend and kill missions", async () => {
  await withRepository(async ({ repository, account }) => {
    const week = inWeek(1);
    const stage = catalog.events.get(3)!.coopNodes.find(({ level }) => level)!.level!;
    const run = async (stats: typeof clearStats, diff = 1) => {
      await repository.enterCoopSolo(account, stage.id, diff, 1, week);
      return repository.passCoopSolo(
        account,
        stage.id,
        diff,
        1,
        () => 0.5,
        week,
        stats,
      );
    };
    const first = await run({ ...clearStats, kills: 120 });
    expect(first.error).toBe(0);
    // Page 51: 911 daily clear, 920 any clear (type 134), 922 kill 300 targets (type 139).
    expect(missionProgress(first.player, 911)).toBe(1);
    expect(missionProgress(first.player, 920)).toBe(1);
    expect(missionProgress(first.player, 922)).toBe(120);
    // 927 needs a state the client does not report: never counted.
    expect(missionProgress(first.player, 927)).toBe(0);
    const second = await run({ ...clearStats, kills: 200 });
    expect(missionProgress(second.player, 922)).toBe(320);
    expect(missionProgress(second.player, 920)).toBe(2);
  });
});

it("counts a no-faint, no-knockdown, time-limit or no-dash clear only when its stats and difficulty allow", () => {
  const config = (type: number, counts: number[]) => ({
    group: 18,
    id: 1,
    previousId: 0,
    type,
    counts,
    assist: [1],
    awards: null,
  });
  const clear = {
    difficulty: 3,
    seconds: 150,
    kills: 0,
    fainted: 0,
    knockedDown: 0,
    dashes: 0,
    revives: 0,
    rescue: null,
  };
  expect(onlineClearIncrement(config(131, [1, 3, 1]), clear)).toBe(1);
  expect(onlineClearIncrement(config(131, [1, 3, 1]), { ...clear, fainted: 1 })).toBe(
    0,
  );
  expect(onlineClearIncrement(config(131, [1, 4, 1]), clear)).toBe(0);
  expect(
    onlineClearIncrement(config(130, [1, 2, 1]), { ...clear, knockedDown: 2 }),
  ).toBe(0);
  expect(onlineClearIncrement(config(130, [1, 2, 1]), clear)).toBe(1);
  expect(onlineClearIncrement(config(132, [1, 200, 3, 1]), clear)).toBe(1);
  expect(
    onlineClearIncrement(config(132, [1, 180, 3, 1]), { ...clear, seconds: 181 }),
  ).toBe(0);
  expect(onlineClearIncrement(config(132, [1, 200, 4, 1]), clear)).toBe(0);
  expect(
    onlineClearIncrement(config(164, [1, 0, 4, 2]), { ...clear, difficulty: 4 }),
  ).toBe(1);
  expect(
    onlineClearIncrement(config(164, [1, 0, 4, 2]), {
      ...clear,
      difficulty: 4,
      dashes: 3,
    }),
  ).toBe(0);
  expect(onlineClearIncrement(config(921, [1]), clear)).toBe(0);
  expect(onlineClearIncrement(config(921, [1]), { ...clear, revives: 1 })).toBe(1);
  // 140 is the Earth Coin revive: the free solo revive stands in, as for 921.
  expect(onlineClearIncrement(config(140, [1]), clear)).toBe(0);
  expect(onlineClearIncrement(config(140, [1]), { ...clear, revives: 1 })).toBe(1);
  // 165 no shield broken (breakDown) on that difficulty or above.
  expect(onlineClearIncrement(config(165, [1, 3, 1]), clear)).toBe(1);
  expect(
    onlineClearIncrement(config(165, [1, 3, 1]), { ...clear, knockedDown: 1 }),
  ).toBe(0);
  expect(onlineClearIncrement(config(165, [1, 4, 1]), clear)).toBe(0);
  // 255 / 257 "with N non-friend players": every clear of the node or node type (house rule).
  const rescued = { ...clear, rescue: { node: 4, type: 3 } };
  expect(onlineClearIncrement(config(255, [5, 4]), rescued)).toBe(1);
  expect(onlineClearIncrement(config(255, [5, 5]), rescued)).toBe(0);
  expect(onlineClearIncrement(config(257, [5, 3]), rescued)).toBe(1);
  expect(onlineClearIncrement(config(257, [5, 2]), rescued)).toBe(0);
  // 127 (event points) is raised to the score by countOnlineEventMissions, not counted per clear.
  for (const type of [126, 127, 128, 129, 133, 141, 144, 163]) {
    expect(onlineClearIncrement(config(type, [1, 2, 1]), clear)).toBe(0);
  }
});

it("sets the daily online event missions back to 0 on a new day", async () => {
  await withRepository(async ({ repository, edit, account }) => {
    const week = inWeek(1);
    const stage = catalog.events.get(3)!.coopNodes.find(({ level }) => level)!.level!;
    await repository.enterCoopSolo(account, stage.id, 1, 1, week);
    const passed = await repository.passCoopSolo(
      account,
      stage.id,
      1,
      1,
      () => 0.5,
      week,
      clearStats,
    );
    expect(missionProgress(passed.player, 911)).toBe(1);
    // A claimed daily mission loses its claim mark too.
    await edit((player) => {
      player.taskValues[String((18 << 16) | 911)] = 3;
    });
    const nextDay = week + 86_400_000;
    const entered = await repository.enterCoopSolo(account, stage.id, 1, 1, nextDay);
    expect(entered.player.taskValues[String((18 << 16) | 911)]).toBe(0);
    // Missions that are not daily keep their progress.
    expect(missionProgress(entered.player, 920)).toBe(1);
  });
});
