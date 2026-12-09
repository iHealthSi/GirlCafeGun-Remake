import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { DomainEvent } from "../src/activities/domain-events.js";
import {
  ActivityAchievementCatalog,
  makeAchievementTaskId,
} from "../src/game-data/activity-achievement-data.js";
import { getBountyLevel } from "../src/game-data/bounty-data.js";
import {
  cardRefitGateActivity,
  CardRefitCatalog,
  CardRefitError,
  parseCardRefitRequest,
  refitCollectionTask,
  refitPower,
  syncState,
} from "../src/game-data/card-refit-data.js";
import { maximumFormationPower } from "../src/game-data/formation-power-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  MONEY_GOLD,
  MONEY_VIGOUR,
  PlayerRepository,
  type InventoryEntryState,
  type Player,
} from "../src/persistence/player-repository.js";
import { makeItemUpdateNotification } from "../src/protocol/messages.js";
import { decodeFields, firstBytes, firstNumber } from "../src/protocol/protobuf.js";
import { mkdtemp } from "./helpers/temp.js";

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};
const account = "refit-tester";
const directories: string[] = [];

afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});

function entry(
  guid: number,
  [genre, detail, particular, templateLevel]: readonly [number, number, number, number],
  count = 1,
  overrides: Partial<InventoryEntryState> = {},
): InventoryEntryState {
  return {
    guid,
    genre,
    detail,
    particular,
    templateLevel,
    count,
    createTime: 1,
    enhanceLevel: genre === 1 ? 1 : 0,
    enhanceExp: 0,
    breakLevel: 0,
    lockOn: 0,
    ...overrides,
  };
}

/** Girl 2, P 1, L 3 (first CardRefit.txt row): cost type 1, gate missions 2294-2297. */
const REFIT_CARD = [1, 2, 1, 3] as const;
const card = (overrides: Partial<InventoryEntryState> = {}) =>
  entry(100, REFIT_CARD, 1, overrides);
const chips = (count: number) => entry(140, [7, 2, 7, 3], count);
const bigChips = (count: number) => entry(141, [7, 2, 7, 4], count);

const gateTask = (id: number) => String(makeAchievementTaskId(18, id));
const progress = (player: Player, id: number) =>
  (player.taskValues[gateTask(id)] ?? 0) >>> 1;

async function fixture({
  inventory,
  gold = 1_000_000,
  girlLevel = 40,
  vigour = 0,
  level = 60,
}: {
  inventory: InventoryEntryState[];
  gold?: number;
  girlLevel?: number;
  vigour?: number;
  level?: number;
}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-card-refit-"));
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
  await repository.getOrCreate(account);
  await store.update((state) => {
    const player = state.players[account]!;
    player.inventory = inventory;
    player.formations = [];
    player.money = [
      { id: MONEY_GOLD, count: gold },
      { id: MONEY_VIGOUR, count: vigour },
    ];
    player.level = level;
    player.nextItemGuid = 1_000;
    const girl = player.girls.find(({ girlId }) => girlId === 2);
    if (girl) girl.level = girlLevel;
    else
      player.girls.push({
        girlId: 2,
        level: girlLevel,
        exp: 0,
        modelId: 0,
        moodValue: 0,
        vigor: 0,
        flag: 0,
      });
  });
  return { store, repository };
}

function owned(repository: PlayerRepository, guid: number) {
  return repository.get(account)!.inventory.find((item) => item.guid === guid);
}

describe("card refit tables", () => {
  const catalog = CardRefitCatalog.loadDefault();

  it("reads the 16 refit cards and their four steps", () => {
    expect(catalog.rows()).toHaveLength(16);
    const row = catalog.row({ genre: 1, detail: 2, particular: 1, templateLevel: 3 })!;
    expect(row).toMatchObject({
      vigourToSync: 25,
      syncThresholds: [25_000, 50_000, 75_000, 100_000],
    });
    // CardRefitCost.txt type 1 fills four steps (GetMaxRefitNum = 4).
    expect(row.steps.map((step) => [step.missionId, step.requiredSync])).toEqual([
      [2294, 25_000],
      [2295, 50_000],
      [2296, 75_000],
      [2297, 100_000],
    ]);
    expect(row.steps[1]).toMatchObject({
      items: [
        { genre: 7, detail: 2, particular: 7, templateLevel: 3, count: 3 },
        { genre: 7, detail: 2, particular: 7, templateLevel: 4, count: 1 },
      ],
      currencyId: 2,
      currencyCount: 60_000,
    });
    expect(
      catalog.row({ genre: 1, detail: 1, particular: 1, templateLevel: 1 }),
    ).toBeNull();
  });

  it("knows no refit before a row's UnlockTime", () => {
    // Maid Lida: UnlockTime 2022-11-04-0400 (UTC+8) = 2022-11-03T20:00Z.
    const lida = { genre: 1, detail: 11, particular: 4, templateLevel: 3 };
    const unlock = Date.UTC(2022, 10, 3, 20) / 1_000;
    expect(catalog.row(lida, unlock - 1)).toBeNull();
    expect(catalog.row(lida, unlock)).not.toBeNull();
  });

  it("names every gate mission in AchievementOther.txt", () => {
    const achievements = ActivityAchievementCatalog.loadDefault();
    const ids = catalog.missionIds();
    expect(ids).toHaveLength(64);
    for (const id of ids) expect(achievements.achievement(18, id)).not.toBeNull();
  });

  it("counts sync states and the power bonus of FormationCommon", () => {
    const row = catalog.row({ genre: 1, detail: 2, particular: 1, templateLevel: 3 })!;
    expect(
      [0, 24_999, 25_000, 99_999, 100_000].map((sync) => syncState(row, sync)),
    ).toEqual([0, 0, 1, 3, 4]);
    expect(refitPower({ ...card({ refitNum: 2, syncRate: 50_000 }) })).toBe(
      55 * 2 + 25 * 2,
    );
  });

  it("marks the album bit CardCommon:HasRefitMax reads", () => {
    // id = 2*10000 + 1*10 + 3 = 20013: task 20013 / 30 = 667, bit 20013 % 30 = 3.
    expect(refitCollectionTask(card())).toEqual({
      taskId: String((71 << 16) | 667),
      mask: 8,
    });
    expect(
      refitCollectionTask({ genre: 1, detail: 203, particular: 1, templateLevel: 4 }),
    ).toEqual({ taskId: String((94 << 16) | 1000), mask: 2 ** 14 });
  });

  it("reads the LuaCall 8 request", () => {
    expect(parseCardRefitRequest({ guid: 100, refitNum: 1 })).toEqual({
      guid: 100,
      step: 1,
    });
    expect(parseCardRefitRequest({ tbParam: { guid: "7", refitNum: 4 } })).toEqual({
      guid: 7,
      step: 4,
    });
    expect(parseCardRefitRequest({ guid: 100, refitNum: 6 })).toBeNull();
    expect(parseCardRefitRequest({ guid: 0, refitNum: 1 })).toBeNull();
  });
});

describe("item info", () => {
  it("sends sync rate as field 18 and refit steps as field 19", () => {
    const payload = makeItemUpdateNotification([
      card({ syncRate: 50_000, refitNum: 2 }),
    ]);
    const info = decodeFields(firstBytes(decodeFields(payload), 1)!);
    expect(firstNumber(info, 18)).toBe(50_000);
    expect(firstNumber(info, 19)).toBe(2);
    const plain = decodeFields(
      firstBytes(decodeFields(makeItemUpdateNotification([card()])), 1)!,
    );
    expect(plain.some(({ fieldNumber }) => fieldNumber >= 18)).toBe(false);
  });
});

describe("card refit (LuaCall 8)", () => {
  it("takes the step's items and gold and raises the refit step", async () => {
    const { repository } = await fixture({
      inventory: [card({ syncRate: 25_000 }), chips(5)],
      gold: 100_000,
    });

    const result = await repository.refitCard(account, 100, 1);

    expect(result.card).toMatchObject({ guid: 100, refitNum: 1, syncRate: 25_000 });
    expect(result.coinCost).toBe(30_000);
    expect(result.updatedMoney).toEqual([{ id: MONEY_GOLD, count: 70_000 }]);
    expect(result.consumedItems).toMatchObject([{ guid: 140, count: 3 }]);
    expect(owned(repository, 100)!.refitNum).toBe(1);
    // The gate mission keeps the affection level the client checks.
    expect(progress(result.player, 2294)).toBe(40);
  });

  it("marks the album bit after the last step", async () => {
    const { repository } = await fixture({
      inventory: [
        card({ refitNum: 3, syncRate: 100_000, enhanceLevel: 70 }),
        entry(101, [1, 2, 2, 3], 1, { enhanceLevel: 70 }),
        entry(102, [1, 2, 3, 3], 1, { enhanceLevel: 70 }),
        chips(10),
        bigChips(5),
      ],
    });

    const result = await repository.refitCard(account, 100, 4);

    expect(result.card.refitNum).toBe(4);
    // 2297: three cards of girl 2 at level 70 (type 172).
    expect(progress(result.player, 2297)).toBe(3);
    expect(result.player.taskValues[String((71 << 16) | 667)]! & 8).toBe(8);
  });

  it("changes nothing when a check fails", async () => {
    for (const [options, step, reason] of [
      [{ inventory: [card({ syncRate: 25_000 }), chips(5)] }, 2, "wrong_step"],
      [{ inventory: [card({ syncRate: 24_999 }), chips(5)] }, 1, "insufficient_sync"],
      [
        { inventory: [card({ syncRate: 25_000 }), chips(5)], girlLevel: 39 },
        1,
        "mission_not_done",
      ],
      [{ inventory: [card({ syncRate: 25_000 }), chips(1)] }, 1, "insufficient_items"],
      [
        { inventory: [card({ syncRate: 25_000 }), chips(5)], gold: 29_999 },
        1,
        "insufficient_money",
      ],
      [
        { inventory: [card({ syncRate: 100_000, refitNum: 4 }), chips(50)] },
        5,
        "maximum_refit",
      ],
      [{ inventory: [entry(100, [1, 1, 1, 1]), chips(5)] }, 1, "not_refittable"],
      [{ inventory: [chips(5)] }, 1, "card_not_owned"],
    ] as const) {
      const { store, repository } = await fixture({
        ...options,
        inventory: [...options.inventory],
      });
      const before = store.snapshot();
      const error = await repository.refitCard(account, 100, step).catch((e) => e);
      expect(error).toBeInstanceOf(CardRefitError);
      expect(error).toMatchObject({ reason });
      expect(store.snapshot()).toEqual(before);
    }
  });
});

describe("card sync rate", () => {
  it("a won chapter fight adds the vigour it cost times Vigour2Sync", async () => {
    const { repository } = await fixture({
      inventory: [card({ syncRate: 99_900 }), entry(101, [1, 1, 1, 1])],
      vigour: 100,
    });
    const settlement = await repository.settleLevel(account, 1, 1, 1, 7, 10, [], 0, {
      kind: "chapter",
      runId: "refit-run",
      formationId: 1,
      cardGuids: [100, 101],
    });

    // 10 vigour x 25 = 250, capped at 100% (100,000).
    expect(owned(repository, 100)!.syncRate).toBe(100_000);
    expect(owned(repository, 101)!.syncRate).toBeUndefined();
    expect(settlement.updatedItems.map(({ guid }) => guid)).toContain(100);
  });

  it("a won bounty adds sync and counts the card's Purgatory clears (type 173)", async () => {
    const { repository } = await fixture({
      inventory: [card({ syncRate: 0, refitNum: 2 })],
      vigour: 1_000,
    });
    // 173 counts at once: AchieveType.txt makes only 174 and 175 wait for the previous mission.
    const settlement = await repository.settleBounty(
      account,
      getBountyLevel(1, 6)!,
      [],
      false,
      null,
      { kind: "bounty", runId: "refit-bounty", formationId: 1, cardGuids: [100] },
    );

    expect(owned(repository, 100)!.syncRate).toBe(settlement.energyCost * 25);
    expect(progress(settlement.player, 2296)).toBe(1);
    const easy = await repository.settleBounty(
      account,
      getBountyLevel(1, 1)!,
      [],
      false,
      null,
      { kind: "bounty", runId: "refit-bounty-2", formationId: 1, cardGuids: [100] },
    );
    expect(progress(easy.player, 2296)).toBe(1);
  });
});

describe("refit gate missions", () => {
  function player(girlLevel: number): Player {
    return {
      level: 60,
      registerTime: 0,
      levels: [],
      girls: [{ girlId: 2, level: girlLevel }],
      inventory: [],
      taskValues: {},
      eightDaySignUp: { cumulativeDays: 0 },
    } as unknown as Player;
  }

  const context = { now: Date.now(), emit() {} };
  const send = (target: Player, event: DomainEvent) =>
    cardRefitGateActivity.onEvent!(target as never, event, context);

  it("counts trainings (174) and head pats (175) only after the previous mission", () => {
    const before = player(39);
    send(before, { type: "girl.training_finished", girlId: 2, trainingId: 1 });
    expect(progress(before, 2295)).toBe(0);

    const after = player(40);
    send(after, { type: "girl.training_finished", girlId: 2, trainingId: 1 });
    send(after, { type: "girl.training_finished", girlId: 3, trainingId: 1 });
    expect(progress(after, 2294)).toBe(40);
    expect(progress(after, 2295)).toBe(1);

    // 2299: head pats of girl 9 once her affection reached 40 (2298).
    const other = player(40);
    (other.girls as { girlId: number; level: number }[]).push({ girlId: 9, level: 40 });
    send(other, { type: "girl.head_patted", girlId: 9 });
    expect(progress(other, 2299)).toBe(1);
  });

  it("are on no event page, where they would count twice", () => {
    const achievements = ActivityAchievementCatalog.loadDefault();
    const gates = new Set(CardRefitCatalog.loadDefault().missionIds());
    const onPages = achievements
      .activityIds()
      .flatMap((activityId) => achievements.activityAchievementIds(activityId))
      .filter((id) => gates.has(id));
    expect(onPages).toEqual([]);
  });
});

describe("formation power", () => {
  it("adds 55 per refit step and 25 per sync state of the main card", () => {
    const base = card({ enhanceLevel: 70 });
    const formation = {
      fightCards: [
        { mainCardGuid: 100, secondaryCardGuids: [], weaponGuid: 0, runeItemGuids: [] },
      ],
    };
    const plain = maximumFormationPower({ inventory: [base], formations: [formation] });
    const refitted = maximumFormationPower({
      inventory: [{ ...base, refitNum: 3, syncRate: 75_000 }],
      formations: [formation],
    });
    expect(refitted - plain).toBe(55 * 3 + 25 * 3);
  });
});
