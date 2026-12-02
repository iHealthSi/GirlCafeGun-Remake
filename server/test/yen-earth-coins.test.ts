import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { makeIBItemTaskId } from "../src/game-data/ib-shop-data.js";
import {
  IB_SHOP_ERROR_NOT_ENOUGH_YEN,
  MONEY_YEN,
  YEN_COIN_PACKS,
} from "../src/game-data/yen-shop-data.js";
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

async function createRepository(yen: number): Promise<PlayerRepository> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-yen-coins-"));
  directories.push(directory);
  const state = makeInitialState();
  const store = new JsonStore({
    filePath: path.join(directory, "state.json"),
    initialState: state,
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
  await store.update((current) => {
    const player = current.players.tester!;
    player.money = player.money.filter(
      ({ id }) => id !== MONEY_YEN && id !== MONEY_DIAMOND && id !== MONEY_PAY_DIAMOND,
    );
    player.money.push({ id: MONEY_YEN, count: yen });
  });
  return repository;
}

const NOW = new Date("2026-12-02T12:00:00+08:00").getTime();
const money = (repository: PlayerRepository, id: number): number =>
  repository.get("tester")!.money.find((entry) => entry.id === id)?.count ?? 0;

describe("Earth Coin Pool for yen", () => {
  it("sells PurchaseIB rows 2-7 at their CNY price", () => {
    expect([...YEN_COIN_PACKS.keys()]).toEqual([2, 3, 4, 5, 6, 7]);
    expect(YEN_COIN_PACKS.get(4)).toEqual({
      id: 4,
      cost: 98,
      coins: 980,
      firstBonus: 980,
      laterBonus: 120,
    });
  });

  it("gives the coins and the first-purchase double, then the later bonus", async () => {
    const repository = await createRepository(1000);
    const first = await repository.buyYenEarthCoins("tester", 4, NOW);
    expect(first.earthCoins).toBe(1960);
    expect(first.yen).toBe(902);
    expect(money(repository, MONEY_PAY_DIAMOND)).toBe(980);
    expect(money(repository, MONEY_DIAMOND)).toBe(980);
    expect(first.player.taskValues[String(makeIBItemTaskId(4))]).toBe(1);
    expect(first.updatedMoney.map(({ id }) => id).sort((a, b) => a - b)).toEqual([
      MONEY_DIAMOND,
      MONEY_PAY_DIAMOND,
      MONEY_YEN,
    ]);

    const second = await repository.buyYenEarthCoins("tester", 4, NOW);
    expect(second.earthCoins).toBe(1100);
    expect(second.yen).toBe(804);
    expect(money(repository, MONEY_PAY_DIAMOND)).toBe(1960);
    expect(money(repository, MONEY_DIAMOND)).toBe(1100);
    expect(second.purchaseCount).toBe(2);
  });

  it("refuses when the wallet is short, and takes nothing", async () => {
    const repository = await createRepository(97);
    await expect(repository.buyYenEarthCoins("tester", 4, NOW)).rejects.toMatchObject({
      reason: "not_enough_yen",
      clientError: IB_SHOP_ERROR_NOT_ENOUGH_YEN,
    });
    expect(money(repository, MONEY_YEN)).toBe(97);
    expect(money(repository, MONEY_PAY_DIAMOND)).toBe(0);
    expect(repository.get("tester")!.taskValues[String(makeIBItemTaskId(4))] ?? 0).toBe(
      0,
    );
  });

  it("refuses a row that is not in the pool", async () => {
    const repository = await createRepository(1000);
    await expect(repository.buyYenEarthCoins("tester", 1, NOW)).rejects.toMatchObject({
      reason: "unknown_item",
    });
    expect(money(repository, MONEY_YEN)).toBe(1000);
  });
});
