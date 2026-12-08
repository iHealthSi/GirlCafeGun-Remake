import { describe, expect, it } from "vitest";

import type { DomainEvent } from "../src/activities/domain-events.js";
import {
  ACTIVITY_ACHIEVEMENT_TASK_GROUP,
  ActivityAchievementCatalog,
  achievementProgress,
  countActivityAchievements,
  countOnlineEventMissions,
  derivedAchievementProgress,
  hasClaimedAchievement,
  makeAchievementTaskId,
  makeAchievementTaskValue,
  missionCounterKey,
  missionLimitCounts,
  reconcileActivityAchievements,
  recordItemGain,
  type AchievementConfig,
  type ActivityAchievementPlayer,
  type OnlineEventClear,
} from "../src/game-data/activity-achievement-data.js";
import { missionDay } from "../src/game-data/event-mission-data.js";

const catalog = ActivityAchievementCatalog.loadDefault();
const NOW = Date.UTC(2026, 11, 9, 12);

function player(
  overrides: Partial<ActivityAchievementPlayer> = {},
): ActivityAchievementPlayer {
  return {
    taskValues: {},
    level: 1,
    registerTime: Math.floor(NOW / 1000) - 86_400,
    levels: [],
    girls: [],
    inventory: [],
    eightDaySignUp: { cumulativeDays: 0 },
    ...overrides,
  };
}

function config(id: number): AchievementConfig {
  const row = catalog.achievement(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id);
  if (!row) throw new Error(`no mission ${id}`);
  return row;
}

function key(id: number): string {
  return String(makeAchievementTaskId(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id));
}

function progress(state: ActivityAchievementPlayer, id: number): number {
  return achievementProgress(state.taskValues[key(id)] ?? 0);
}

function count(state: ActivityAchievementPlayer, ...events: DomainEvent[]): void {
  for (const event of events) countActivityAchievements(state, catalog, event, NOW);
}

const counted = (counts: Record<string, number>): DomainEvent => ({
  type: "mission.counted",
  counts,
});

describe("event page missions fed by mission counters", () => {
  it("names the counters with the parameters of Mission/AchieveType.txt", () => {
    expect(missionCounterKey(config(411))).toBe("108:7"); // For Alice: 1,000 Pt. [7, 1000]
    expect(missionCounterKey(config(191))).toBe("99:2"); // Coastal Surveillance: SP Stage Pt. [100, 2]
    expect(missionCounterKey(config(234))).toBe("104"); // Battlefield Flower: co-op battles
    expect(missionCounterKey(config(94))).toBe("107"); // Sandbox Deduction: clan mission
    expect(missionCounterKey(config(301))).toBe("41"); // Level Reward: awaken a card
    expect(missionCounterKey(config(521))).toBe("112:2"); // 2 box cards in one round
    expect(missionCounterKey(config(546))).toBe("115:3"); // a round within 3 draws
    expect(missionCounterKey(config(531))).toBe("113:1");
    expect(missionCounterKey(config(1764))).toBe("203:7");
    expect(missionCounterKey(config(3111))).toBe("232:16:26:5:120");
    expect(missionCounterKey(config(3115))).toBe("233:480");
    expect(missionCounterKey(config(3117))).toBe("231:2:8");
    expect(missionCounterKey(config(5815))).toBe("261:1:1");
  });

  it("counts the always-open pages the player reported (Battlefield Flower, Sandbox Deduction, Level Reward)", () => {
    const state = player();
    count(state, counted({ "104": 1 }), counted({ "107": 1 }), counted({ "41": 1 }));
    expect(progress(state, 234)).toBe(1); // Complete any Co-op battle 5 times
    expect(progress(state, 94)).toBe(1); // Complete 1 clan mission
    expect(progress(state, 301)).toBe(1); // Awaken any character card 1 time
  });

  it("counts For Alice: the daily Act clear and the swimsuit score", () => {
    const state = player();
    count(
      state,
      { type: "tower.cleared", activityType: 7, period: 2, levelId: 3, sp: false },
      counted({ "108:7": 1200 }),
    );
    expect(progress(state, 401)).toBe(1); // Clear any ACT stage in [For Alice] 1 time
    expect(progress(state, 411)).toBe(1200); // Accumulate a total of 1,000 Pt.
    // An SP stage is not an Act clear.
    const sp = player();
    count(sp, {
      type: "tower.cleared",
      activityType: 7,
      period: 2,
      levelId: 9,
      sp: true,
    });
    expect(progress(sp, 401)).toBe(0);
  });

  it("counts Coastal Surveillance: Act 9, any small tower Act, SP points and HD Intel", () => {
    const state = player();
    count(
      state,
      { type: "tower.cleared", activityType: 2, period: 1, levelId: 14, sp: false },
      counted({ "99:2": 150 }),
    );
    expect(progress(state, 221)).toBe(1); // Clear Act 9 [1, 14, 1]
    expect(progress(state, 222)).toBe(0); // Clear Act 15 [1, 24, 1]
    expect(progress(state, 141)).toBe(1); // Clear any ACT stage (type 65)
    expect(progress(state, 191)).toBe(150); // 100 SP Stage Pt.
    // Type 45: what was gained counts, also after the event shop took it.
    recordItemGain(state, 15, 7, 1, 1, 40);
    reconcileActivityAchievements(state, catalog, NOW);
    expect(progress(state, 161)).toBe(40); // Obtain 30 HD Intel
  });

  it("holds the most of an item held for type 45 and names cards without their level", () => {
    const state = player({
      inventory: [
        {
          genre: 1,
          detail: 4,
          particular: 8,
          templateLevel: 5,
          count: 1,
          enhanceLevel: 1,
          breakLevel: 0,
        },
      ],
    });
    expect(derivedAchievementProgress(state, config(423))).toBe(1); // card [Swimsuit - Moon]
  });

  it("counts the conditions of a tower clear: deaths, dashes, time, kills, stage", () => {
    const state = player();
    const shopping = (levelId: number, extra: Partial<DomainEvent> = {}): DomainEvent =>
      ({
        type: "tower.cleared",
        activityType: 17,
        period: 5,
        levelId,
        sp: true,
        ...extra,
      }) as DomainEvent;
    count(
      state,
      shopping(5, { fainted: 0, dashes: 2, seconds: 50 } as Partial<DomainEvent>),
      shopping(6, { fainted: 1, dashes: 0, seconds: 61 } as Partial<DomainEvent>),
    );
    expect(progress(state, 1939)).toBe(1); // SP1 (level 5) with no character defeated
    expect(progress(state, 1938)).toBe(1); // any SP stage without Dodge: only the second
    expect(progress(state, 1935)).toBe(1); // SP on Easy (level 5) within 60 seconds
    expect(progress(state, 1936)).toBe(0); // SP on Standard (level 6): 61 s is too slow
    count(state, {
      type: "tower.cleared",
      activityType: 9,
      period: 4,
      levelId: 2,
      sp: false,
      kills: 30,
    });
    expect(progress(state, 526)).toBe(30); // Kill 50 targets [50, 4]
  });

  it("counts a tower's missions on its own page only, as every past event stays open", () => {
    const state = player();
    // Coastal Surveillance (page 27) and the ninth tower (page 73) are both activity type 2.
    count(state, { type: "mission.counted", counts: { "99:2": 150 }, page: 27 });
    expect(progress(state, 191)).toBe(150);
    expect(progress(state, 1387)).toBe(0);
    // War Chess 1 (page 276) and 2 (page 285) have the same boards.
    count(state, { type: "mission.counted", counts: { "261:1:1": 1 }, page: 276 });
    expect(progress(state, 5815)).toBe(1);
    expect(progress(state, 5866)).toBe(0);
    // A key that is not page-bound still counts everywhere (co-op battles).
    count(state, { type: "mission.counted", counts: { "104": 1 }, page: 27 });
    expect(progress(state, 234)).toBe(1);
  });

  it("finds the limits a result meets for types 232 and 233", () => {
    expect(
      missionLimitCounts(
        232,
        ([period, , level, limit]) =>
          period === 16 && level === 5 && limit !== undefined && 100 < limit,
      ),
    ).toMatchObject({ "232:16:26:5:120": 1 });
    expect(
      missionLimitCounts(233, ([limit]) => limit !== undefined && 400 <= limit),
    ).toMatchObject({ "233:480": 1 });
  });

  it("starts the daily missions of every event page again at 04:00", () => {
    const state = player({ eventPageDailyDay: missionDay(NOW) - 1 });
    state.taskValues[key(401)] = makeAchievementTaskValue(1, true);
    state.taskValues[key(411)] = makeAchievementTaskValue(1200, false);
    reconcileActivityAchievements(state, catalog, NOW);
    expect(state.taskValues[key(401)] ?? 0).toBe(0);
    expect(progress(state, 411)).toBe(1200); // not a daily mission
    expect(state.eventPageDailyDay).toBe(missionDay(NOW));
    // The first sight of a save only marks the day.
    const fresh = player();
    fresh.taskValues[key(401)] = makeAchievementTaskValue(1, true);
    reconcileActivityAchievements(fresh, catalog, NOW);
    expect(hasClaimedAchievement(fresh.taskValues[key(401)] ?? 0)).toBe(true);
  });

  it("derives the node tower partner level (type 111)", () => {
    const state = player({ towerPets: [{ template: 1, level: 23 }] });
    expect(derivedAchievementProgress(state, config(481))).toBe(23); // No.7 reaches Lv.20
    expect(derivedAchievementProgress(player(), config(481))).toBeNull();
  });

  it("derives the module and listed-achievement types", () => {
    const rune = (enhanceLevel: number) => ({
      genre: 3,
      detail: 1,
      particular: 1,
      templateLevel: 1,
      count: 1,
      enhanceLevel,
      breakLevel: 0,
    });
    const state = player({ inventory: [rune(30), rune(12)] });
    expect(derivedAchievementProgress(state, config(1705))).toBe(1); // 1 module at Lv.30
    const done = new Set([920, 921]);
    expect(
      derivedAchievementProgress(state, config(940), {
        achievementDone: (id) => done.has(id),
      }),
    ).toBe(2);
  });
});

describe("online event missions answered by a solo clear", () => {
  const clear: OnlineEventClear = {
    difficulty: 3,
    seconds: 90,
    kills: 10,
    fainted: 0,
    knockedDown: 0,
    dashes: 1,
    revives: 1,
    rescue: { node: 4, type: 3 },
    points: 5000,
  };

  it("counts the Rescue Operation stranger missions as every clear (house rule)", () => {
    const state = player();
    countOnlineEventMissions(state, catalog, 228, clear);
    expect(progress(state, 4332)).toBe(1); // T-STO1 (node 4) with 5 strangers
    expect(progress(state, 4328)).toBe(0); // any STO (type 2): this was a T-STO
  });

  it("raises the 3P9C point missions to the event score", () => {
    const state = player();
    const points = catalog
      .activityAchievementIds(42)
      .map((id) => config(id))
      .find((row) => row.type === 127)!;
    countOnlineEventMissions(state, catalog, 42, clear);
    expect(progress(state, points.id)).toBe(5000);
    countOnlineEventMissions(state, catalog, 42, { ...clear, points: 3000 });
    expect(progress(state, points.id)).toBe(5000);
  });
});
