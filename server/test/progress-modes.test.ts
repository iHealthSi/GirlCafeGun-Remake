import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { BaseAward } from "../src/game-data/chapter-config.js";
import { GiftPackCatalog, type GiftPack } from "../src/game-data/gift-pack-data.js";
import {
  FreeIBItemCatalog,
  makeIBShopTaskId,
  makeMonthCardTaskId,
  MONTH_CARD_DAYS,
} from "../src/game-data/ib-shop-data.js";
import {
  dueAllowanceDates,
  whalePrice,
  type ProgressMode,
} from "../src/game-data/progress-mode-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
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

const MODE_TASK = String((42 << 16) | 900);
const MONEY_COINS = 3;
const MONEY_YEN = 95;
const NOW = new Date("2026-12-10T12:00:00+08:00").getTime();
const DAY = 86_400_000;

interface Options {
  mode: ProgressMode | null;
  yen?: number;
  coins?: number;
  now?: number;
}

async function createRepository({
  mode,
  yen = 100_000,
  coins = 1_000_000,
  now = NOW,
}: Options) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-progress-modes-"));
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
  await repository.getOrCreate("tester", now);
  if (mode) await repository.setProgressMode("tester", mode, now);
  await store.update((state) => {
    const player = state.players.tester!;
    for (const [id, count] of [
      [MONEY_YEN, yen],
      [MONEY_COINS, coins],
    ] as const) {
      const wallet = player.money.find((entry) => entry.id === id);
      if (wallet) wallet.count = count;
      else player.money.push({ id, count });
    }
  });
  return { repository, store };
}

const money = (repository: PlayerRepository, id: number): number =>
  repository.get("tester")!.money.find((entry) => entry.id === id)?.count ?? 0;
const taskValue = (
  repository: PlayerRepository,
  id: number | string,
): number | undefined => repository.get("tester")!.taskValues[String(id)];
const snapshotOf = (store: JsonStore<ReturnType<typeof makeInitialState>>) =>
  structuredClone(store.snapshot().players.tester!);
const budgetMails = (repository: PlayerRepository) =>
  (repository.get("tester")!.mail?.messages ?? []).filter(
    ({ title }) => title === "Monthly Budget",
  );
const catalog = GiftPackCatalog.loadDefault();
const items = FreeIBItemCatalog.loadDefault();

describe("dueAllowanceDates", () => {
  it("pays on the last day of a shorter month", () => {
    expect(dueAllowanceDates("2026-01-31", undefined, "2026-03-31")).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
    ]);
  });

  it("pays on 29 February in a leap year", () => {
    expect(dueAllowanceDates("2028-01-31", undefined, "2028-02-29")).toEqual([
      "2028-01-31",
      "2028-02-29",
    ]);
  });

  it("leaves out the dates that are paid already", () => {
    expect(dueAllowanceDates("2026-01-31", "2026-02-28", "2026-03-31")).toEqual([
      "2026-03-31",
    ]);
  });

  it("pays the pick day itself, once", () => {
    expect(dueAllowanceDates("2026-12-10", undefined, "2026-12-10")).toEqual([
      "2026-12-10",
    ]);
  });

  it("pays nothing before the pay day of the month", () => {
    expect(dueAllowanceDates("2026-01-20", "2026-01-20", "2026-02-10")).toEqual([]);
  });

  it("pays every missed month", () => {
    expect(dueAllowanceDates("2026-01-10", "2026-01-10", "2026-04-10")).toEqual([
      "2026-02-10",
      "2026-03-10",
      "2026-04-10",
    ]);
  });
});

describe("setProgressMode", () => {
  it("saves the mode and the game day, and writes the mode code to task 42/900", async () => {
    for (const [mode, code] of [
      ["f2p", 1],
      ["monthly", 2],
      ["whale", 3],
    ] as const) {
      const { repository } = await createRepository({ mode: null });
      expect(taskValue(repository, MODE_TASK) ?? 0).toBe(0);
      // 03:30 UTC+8 is still the game day before: 04:00 flips it.
      const early = new Date("2026-12-10T03:30:00+08:00").getTime();
      const result = await repository.setProgressMode("tester", mode, early);
      expect(result.picked).toBe(true);
      expect(repository.get("tester")!.progress).toMatchObject({
        mode,
        since: "2026-12-09",
      });
      expect(taskValue(repository, MODE_TASK)).toBe(code);
    }
  });

  it("does not change the mode on a second pick", async () => {
    const { repository } = await createRepository({ mode: "whale" });
    const result = await repository.setProgressMode("tester", "f2p", NOW + DAY);
    expect(result.picked).toBe(false);
    expect(repository.get("tester")!.progress).toMatchObject({
      mode: "whale",
      since: "2026-12-10",
    });
    expect(taskValue(repository, MODE_TASK)).toBe(3);
  });

  it("mails the first monthly budget at once, and the yen arrives when it is claimed", async () => {
    const { repository } = await createRepository({ mode: "monthly", yen: 0 });
    const mails = budgetMails(repository);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.attachments).toEqual([[15, 200, 1, 1, 1000]]);
    expect(money(repository, MONEY_YEN)).toBe(0);
    const claimed = await repository.updateMailbox(
      "tester",
      { kind: "claim", ids: [mails[0]!.id], autoDelete: false },
      [],
      NOW,
    );
    expect(claimed.acceptedIds).toEqual([mails[0]!.id]);
    expect(money(repository, MONEY_YEN)).toBe(1000);
  });

  it("mails no budget in the other modes", async () => {
    for (const mode of ["f2p", "whale"] as const) {
      const { repository } = await createRepository({ mode });
      await repository.getOrCreate("tester", NOW + 40 * DAY);
      expect(budgetMails(repository)).toHaveLength(0);
    }
  });

  it("mails the next budget at the first login of the next month", async () => {
    const { repository } = await createRepository({ mode: "monthly" });
    await repository.getOrCreate("tester", NOW + 3 * DAY);
    expect(budgetMails(repository)).toHaveLength(1);
    await repository.getOrCreate(
      "tester",
      new Date("2027-01-10T12:00:00+08:00").getTime(),
    );
    expect(budgetMails(repository)).toHaveLength(2);
    // A second login on the same day adds nothing.
    await repository.getOrCreate(
      "tester",
      new Date("2027-01-10T15:00:00+08:00").getTime(),
    );
    expect(budgetMails(repository)).toHaveLength(2);
  });

  it("pays a save that was picked on the 31st on the last day of February", async () => {
    const pick = new Date("2026-01-31T12:00:00+08:00").getTime();
    const { repository } = await createRepository({ mode: "monthly", now: pick });
    expect(budgetMails(repository)).toHaveLength(1);
    await repository.getOrCreate(
      "tester",
      new Date("2026-02-27T12:00:00+08:00").getTime(),
    );
    expect(budgetMails(repository)).toHaveLength(1);
    await repository.getOrCreate(
      "tester",
      new Date("2026-02-28T12:00:00+08:00").getTime(),
    );
    expect(budgetMails(repository)).toHaveLength(2);
    expect(repository.get("tester")!.progress?.allowanceThrough).toBe("2026-02-28");
    await repository.getOrCreate(
      "tester",
      new Date("2026-03-31T12:00:00+08:00").getTime(),
    );
    expect(budgetMails(repository)).toHaveLength(3);
  });
});

describe("Free to play and a save with no mode", () => {
  for (const mode of ["f2p", null] as const) {
    it(`sells no real-money product (${mode ?? "no mode"})`, async () => {
      const { repository, store } = await createRepository({ mode });
      const before = snapshotOf(store);
      const refused = { reason: "not_in_mode", clientError: 20903 };
      await expect(repository.buyGiftPack("tester", 3, NOW)).rejects.toMatchObject(
        refused,
      );
      await expect(repository.buyFreeIBItem("tester", 7, NOW)).rejects.toMatchObject(
        refused,
      );
      await expect(repository.claimIBItemFree("tester", 1, NOW)).rejects.toMatchObject(
        refused,
      );
      await expect(repository.buyRecruitPlan("tester", 131, NOW)).rejects.toMatchObject(
        refused,
      );
      expect(snapshotOf(store)).toEqual(before);
    });
  }
});

describe("Monthly budget", () => {
  it("charges the CNY price in yen and gives the whole pack, Earth Coins included", async () => {
    const { repository } = await createRepository({ mode: "monthly" });
    const pack = catalog.pack(181)!;
    expect(pack).toMatchObject({ cny: 12, earthCoins: 80 });
    const coins = money(repository, MONEY_COINS);
    const gold = money(repository, 2);
    const result = await repository.buyGiftPack("tester", 181, NOW);
    expect(result.contents).toEqual(pack.contents);
    expect(money(repository, MONEY_YEN)).toBe(100_000 - 12);
    expect(money(repository, MONEY_COINS)).toBe(coins + 80);
    expect(money(repository, 2)).toBe(gold + 200_000);
  });

  it("charges pack 3 at 128 yen and keeps the shop limit of the table", async () => {
    const { repository } = await createRepository({ mode: "monthly" });
    await repository.buyGiftPack("tester", 3, NOW);
    expect(money(repository, MONEY_YEN)).toBe(100_000 - 128);
    await expect(repository.buyGiftPack("tester", 3, NOW)).rejects.toMatchObject({
      reason: "limit_reached",
    });
    expect(money(repository, MONEY_YEN)).toBe(100_000 - 128);
  });

  it("refuses a buy without enough yen with 20901 and changes nothing", async () => {
    const { repository, store } = await createRepository({ mode: "monthly", yen: 20 });
    const before = snapshotOf(store);
    await expect(repository.buyGiftPack("tester", 3, NOW)).rejects.toMatchObject({
      reason: "not_enough_yen",
      clientError: 20901,
    });
    await expect(repository.buyFreeIBItem("tester", 7, NOW)).rejects.toMatchObject({
      reason: "not_enough_yen",
      clientError: 20901,
    });
    await expect(repository.claimIBItemFree("tester", 1, NOW)).rejects.toMatchObject({
      reason: "not_enough_yen",
      clientError: 20901,
    });
    await expect(repository.buyRecruitPlan("tester", 131, NOW)).rejects.toMatchObject({
      reason: "not_enough_yen",
      clientError: 20901,
    });
    expect(snapshotOf(store)).toEqual(before);
  });

  it("sells an ended pack in Monthly budget and refuses it in Whale", async () => {
    const ended = catalog
      .packs()
      .find(
        (pack) =>
          pack.ended &&
          pack.contents &&
          pack.level <= 1 &&
          pack.cycleId === undefined &&
          pack.limitType !== 0,
      )!;
    expect(ended).toBeDefined();
    const monthly = await createRepository({ mode: "monthly" });
    const result = await monthly.repository.buyGiftPack("tester", ended.id, NOW);
    expect(result.contents).toEqual(ended.contents);
    expect(money(monthly.repository, MONEY_YEN)).toBe(100_000 - ended.cny);
    expect(taskValue(monthly.repository, makeIBShopTaskId(ended.id))).toBe(1);

    const whale = await createRepository({ mode: "whale" });
    const before = snapshotOf(whale.store);
    await expect(
      whale.repository.buyGiftPack("tester", ended.id, NOW),
    ).rejects.toMatchObject({ reason: "not_in_mode", clientError: 20903 });
    expect(snapshotOf(whale.store)).toEqual(before);
  });

  it("sells the Earth Coin row 7 for 648 yen, as often as the player wants", async () => {
    const { repository } = await createRepository({ mode: "monthly" });
    const row = items.item(7)!;
    expect(row.cny).toBe(648);
    const coins = money(repository, MONEY_COINS);
    const first = await repository.buyFreeIBItem("tester", 7, NOW);
    // The first buy of a row also gives its first-purchase bonus.
    expect(first.awards).toEqual([[15, 2, 1, 1, row.main[4] + row.firstBonus[0]![4]]]);
    expect(money(repository, MONEY_YEN)).toBe(100_000 - 648);
    // The bought coins are money 12 (paid), the bonus is money 3 (free).
    expect(money(repository, MONEY_COINS)).toBe(coins + row.firstBonus[0]![4]);
    expect(money(repository, 12)).toBe(row.main[4]);
    const second = await repository.buyFreeIBItem("tester", 7, NOW + 3_600_000);
    expect(second.awards).toEqual([
      [15, 2, 1, 1, row.main[4] + row.normalBonus[0]![4]],
    ]);
    expect(second.purchaseCount).toBe(2);
    expect(money(repository, MONEY_YEN)).toBe(100_000 - 2 * 648);
  });

  it("sells the month card for 30 yen and adds the days up", async () => {
    const { repository } = await createRepository({ mode: "monthly" });
    const nowSeconds = Math.floor(NOW / 1000);
    await repository.claimIBItemFree("tester", 1, NOW);
    expect(money(repository, MONEY_YEN)).toBe(100_000 - 30);
    expect(taskValue(repository, makeMonthCardTaskId())).toBe(
      nowSeconds + MONTH_CARD_DAYS * 86_400,
    );
    await repository.claimIBItemFree("tester", 1, NOW);
    expect(money(repository, MONEY_YEN)).toBe(100_000 - 60);
    expect(taskValue(repository, makeMonthCardTaskId())).toBe(
      nowSeconds + 2 * MONTH_CARD_DAYS * 86_400,
    );
  });

  it("sells the Escort Plan for 128 yen", async () => {
    const { repository } = await createRepository({ mode: "monthly" });
    await repository.buyRecruitPlan("tester", 131, NOW);
    expect(money(repository, MONEY_YEN)).toBe(100_000 - 128);
  });
});

describe("Whale", () => {
  it("charges CNY x 10 less the Earth Coins inside, and gives no coins", async () => {
    const { repository } = await createRepository({ mode: "whale" });
    const pack = catalog.pack(181)!;
    expect(whalePrice(pack.cny, pack.earthCoins)).toBe(40);
    const coins = money(repository, MONEY_COINS);
    const gold = money(repository, 2);
    const result = await repository.buyGiftPack("tester", 181, NOW);
    expect(result.contents).toEqual(pack.whaleContents);
    expect(result.contents).toEqual([[15, 1, 1, 1, 200_000]]);
    expect(money(repository, MONEY_COINS)).toBe(coins - 40);
    expect(money(repository, 2)).toBe(gold + 200_000);
    expect(money(repository, MONEY_YEN)).toBe(100_000);
  });

  it("refuses a buy without enough Earth Coins and changes nothing", async () => {
    const { repository, store } = await createRepository({
      mode: "whale",
      coins: 1_000,
    });
    const before = snapshotOf(store);
    await expect(repository.buyGiftPack("tester", 3, NOW)).rejects.toMatchObject({
      reason: "insufficient_diamonds",
      clientError: 20013,
    });
    expect(snapshotOf(store)).toEqual(before);
  });

  it("gives a pack whose Earth Coins cover its price for free", async () => {
    const { repository } = await createRepository({ mode: "whale", coins: 0 });
    const pack = catalog.pack(88)!;
    expect(whalePrice(pack.cny, pack.earthCoins)).toBe(0);
    const result = await repository.buyGiftPack("tester", 88, NOW);
    expect(result.contents).toEqual(pack.whaleContents);
    expect(money(repository, MONEY_COINS)).toBe(0);
    expect(result.purchaseCount).toBe(1);
  });

  it("sells a pack with no limit once per game month", async () => {
    const { repository } = await createRepository({ mode: "whale" });
    const base = catalog.pack(3)!;
    const unlimited: GiftPack = { ...base, limitType: 0, limitTimes: 0 };
    const stub = { pack: () => unlimited } as unknown as GiftPackCatalog;
    await repository.buyGiftPack("tester", 3, NOW, stub);
    await expect(
      repository.buyGiftPack("tester", 3, NOW + 3_600_000, stub),
    ).rejects.toMatchObject({ reason: "limit_reached", clientError: 20075 });
    const nextMonth = new Date("2027-01-02T12:00:00+08:00").getTime();
    const again = await repository.buyGiftPack("tester", 3, nextMonth, stub);
    expect(again.purchaseCount).toBe(1);
    expect(money(repository, MONEY_COINS)).toBe(1_000_000 - 2 * 1280);
  });

  it("gives the month card free, and refuses it while it runs and in the month it ran out", async () => {
    const { repository } = await createRepository({ mode: "whale" });
    const nowSeconds = Math.floor(NOW / 1000);
    await repository.claimIBItemFree("tester", 1, NOW);
    expect(money(repository, MONEY_YEN)).toBe(100_000);
    expect(taskValue(repository, makeMonthCardTaskId())).toBe(
      nowSeconds + MONTH_CARD_DAYS * 86_400,
    );
    await expect(
      repository.claimIBItemFree("tester", 1, NOW + DAY),
    ).rejects.toMatchObject({ reason: "month_card_active", clientError: 20021 });
    // The card has run out, but it is still the same game month.
    await repository.setTaskValues("tester", [
      { id: makeMonthCardTaskId(), value: nowSeconds - 100 },
    ]);
    await expect(
      repository.claimIBItemFree("tester", 1, NOW + 2 * DAY),
    ).rejects.toMatchObject({ reason: "month_card_active", clientError: 20021 });
    const nextMonth = new Date("2027-01-02T12:00:00+08:00").getTime();
    await expect(
      repository.claimIBItemFree("tester", 1, nextMonth),
    ).resolves.toBeDefined();
  });

  it("sells the Escort Plan for 1280 Earth Coins", async () => {
    const { repository } = await createRepository({ mode: "whale" });
    await repository.buyRecruitPlan("tester", 131, NOW);
    expect(money(repository, MONEY_COINS)).toBe(1_000_000 - 1280);
  });
});

describe("daily draw mail", () => {
  it("is not sent at the 04:00 refresh in any mode", async () => {
    const awards: BaseAward[] = [
      [9, 13, 1, 1, 2],
      [7, 10, 1, 4, 2],
    ];
    for (const mode of ["f2p", "monthly", "whale", null] as const) {
      const { repository } = await createRepository({ mode });
      for (const at of [NOW, NOW + DAY, NOW + 5 * DAY]) {
        const { player } = await repository.updateMailbox(
          "tester",
          { kind: "list" },
          awards,
          at,
        );
        const others = (player.mail?.messages ?? []).filter(
          ({ title }) => title !== "Monthly Budget",
        );
        expect(others, `${mode}: mails at ${at}`).toEqual([]);
      }
    }
  });
});
