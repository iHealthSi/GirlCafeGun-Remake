import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  FreeIBItemCatalog,
  IB_ITEM_MONTH_TASK_BASE,
  makeIBItemMonthTaskId,
  makeIBItemTaskId,
} from "../src/game-data/ib-shop-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  MONEY_DIAMOND,
  MONEY_PAY_DIAMOND,
  PlayerRepository,
} from "../src/persistence/player-repository.js";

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

const MONEY_HAIR_CLIP = 62;

async function createRepository(): Promise<PlayerRepository> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-ib-items-"));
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
    welcomeGifts: false,
  });
  await repository.getOrCreate("tester");
  await repository.setProgressMode("tester", "whale", NOW);
  await store.update((current) => {
    const player = current.players.tester!;
    player.money = player.money.filter(
      ({ id }) =>
        id !== MONEY_DIAMOND && id !== MONEY_PAY_DIAMOND && id !== MONEY_HAIR_CLIP,
    );
  });
  return repository;
}

const NOW = new Date("2026-12-02T12:00:00+08:00").getTime();
const NEXT_MONTH = new Date("2027-01-02T12:00:00+08:00").getTime();
const money = (repository: PlayerRepository, id: number): number =>
  repository.get("tester")!.money.find((entry) => entry.id === id)?.count ?? 0;
const task = (repository: PlayerRepository, id: number): number | undefined =>
  repository.get("tester")!.taskValues[String(id)];

describe("currency pack catalog", () => {
  it("lists the Earth Coin rows 2-7 and the hair clip rows 9-16, not the cards", () => {
    const catalog = FreeIBItemCatalog.loadDefault();
    expect(catalog.items().map(({ id }) => id)).toEqual([
      2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 16,
    ]);
    expect(catalog.item(4)).toEqual({
      id: 4,
      main: [14, 1, 2, 1, 980],
      firstBonus: [[15, 2, 1, 1, 980]],
      normalBonus: [[15, 2, 1, 1, 120]],
      cny: 98,
    });
    expect(catalog.item(2)?.normalBonus).toEqual([]);
    expect(catalog.item(9)).toMatchObject({ main: [15, 93, 1, 1, 6], firstBonus: [] });
    expect(catalog.item(1)).toBeUndefined(); // month card (Type 1)
    expect(catalog.item(8)).toBeUndefined(); // subscription (Type 2)
  });
});

describe("Earth Coin rows, free once per game month in Whale", () => {
  it("gives the coins and the first-purchase double, then the later bonus", async () => {
    const repository = await createRepository();
    const first = await repository.buyFreeIBItem("tester", 4, NOW);
    expect(first.awards).toEqual([[15, 2, 1, 1, 1960]]);
    expect(money(repository, MONEY_PAY_DIAMOND)).toBe(980);
    expect(money(repository, MONEY_DIAMOND)).toBe(980);
    expect(first.player.taskValues[String(makeIBItemTaskId(4))]).toBe(1);
    expect(first.updatedMoney.map(({ id }) => id).sort((a, b) => a - b)).toEqual([
      MONEY_DIAMOND,
      MONEY_PAY_DIAMOND,
    ]);

    const second = await repository.buyFreeIBItem("tester", 4, NEXT_MONTH);
    expect(second.awards).toEqual([[15, 2, 1, 1, 1100]]);
    expect(money(repository, MONEY_PAY_DIAMOND)).toBe(1960);
    expect(money(repository, MONEY_DIAMOND)).toBe(1100);
    expect(second.purchaseCount).toBe(2);
  });

  it("gives only the coins when the row has no bonus for later buys", async () => {
    const repository = await createRepository();
    await repository.buyFreeIBItem("tester", 2, NOW);
    const later = await repository.buyFreeIBItem("tester", 2, NEXT_MONTH);
    expect(later.awards).toEqual([[15, 2, 1, 1, 60]]);
    expect(money(repository, MONEY_PAY_DIAMOND)).toBe(120);
    // First buy: 60 paid + 60 free; later buy: 60 paid and no bonus (NormalCharge empty).
    expect(money(repository, MONEY_DIAMOND)).toBe(60);
  });

  it("refuses a second claim in the same month and changes nothing", async () => {
    const repository = await createRepository();
    await repository.buyFreeIBItem("tester", 4, NOW);
    const later = new Date("2026-12-20T12:00:00+08:00").getTime();
    await expect(repository.buyFreeIBItem("tester", 4, later)).rejects.toMatchObject({
      reason: "limit_reached",
      clientError: 20075,
    });
    expect(money(repository, MONEY_PAY_DIAMOND)).toBe(980);
    expect(task(repository, makeIBItemTaskId(4))).toBe(1);
  });

  it("lets another row be claimed in the same month", async () => {
    const repository = await createRepository();
    await repository.buyFreeIBItem("tester", 4, NOW);
    await expect(repository.buyFreeIBItem("tester", 5, NOW)).resolves.toBeDefined();
  });

  it("writes the month of the claim to task 42/(1000 + Id) as yyyyMM", async () => {
    const repository = await createRepository();
    expect(makeIBItemMonthTaskId(4)).toBe((42 << 16) | (IB_ITEM_MONTH_TASK_BASE + 4));
    const claim = await repository.buyFreeIBItem("tester", 4, NOW);
    expect(claim.month).toBe(202612);
    expect(task(repository, makeIBItemMonthTaskId(4))).toBe(202612);
    expect(repository.get("tester")!.ibShop?.monthlyItems).toEqual({ "4": "2026-12" });
    await repository.buyFreeIBItem("tester", 4, NEXT_MONTH);
    expect(task(repository, makeIBItemMonthTaskId(4))).toBe(202701);
    // The lifetime count is a different task and keeps counting.
    expect(task(repository, makeIBItemTaskId(4))).toBe(2);
  });

  it("flips the game month at 04:00 UTC+8", async () => {
    const repository = await createRepository();
    await repository.buyFreeIBItem(
      "tester",
      4,
      new Date("2026-12-31T23:30:00+08:00").getTime(),
    );
    // 01:00 on 1 January is still December in the game: refused.
    await expect(
      repository.buyFreeIBItem(
        "tester",
        4,
        new Date("2027-01-01T01:00:00+08:00").getTime(),
      ),
    ).rejects.toMatchObject({ reason: "limit_reached" });
    await expect(
      repository.buyFreeIBItem(
        "tester",
        4,
        new Date("2027-01-01T04:30:00+08:00").getTime(),
      ),
    ).resolves.toBeDefined();
  });

  it("refuses a row that is not a currency pack", async () => {
    const repository = await createRepository();
    for (const id of [1, 8, 99]) {
      await expect(repository.buyFreeIBItem("tester", id, NOW)).rejects.toMatchObject({
        reason: "unknown_item",
        clientError: 20074,
      });
    }
  });
});

describe("hair clip rows, free once per game month in Whale", () => {
  it("raises money 62 and lists the clips in the reply", async () => {
    const repository = await createRepository();
    expect(money(repository, MONEY_HAIR_CLIP)).toBe(0);
    const result = await repository.buyFreeIBItem("tester", 12, NOW);
    expect(result.awards).toEqual([[15, 93, 1, 1, 128]]);
    expect(money(repository, MONEY_HAIR_CLIP)).toBe(128);
    expect(result.updatedMoney.map(({ id }) => id)).toContain(MONEY_HAIR_CLIP);
    expect(money(repository, MONEY_PAY_DIAMOND)).toBe(0);
    expect(task(repository, makeIBItemMonthTaskId(12))).toBe(202612);
  });

  it("refuses the same row twice in a month and pays it again in the next", async () => {
    const repository = await createRepository();
    await repository.buyFreeIBItem("tester", 9, NOW);
    await expect(repository.buyFreeIBItem("tester", 9, NOW)).rejects.toMatchObject({
      reason: "limit_reached",
    });
    expect(money(repository, MONEY_HAIR_CLIP)).toBe(6);
    await repository.buyFreeIBItem("tester", 9, NEXT_MONTH);
    expect(money(repository, MONEY_HAIR_CLIP)).toBe(12);
  });
});
