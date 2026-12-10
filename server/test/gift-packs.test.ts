import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { AutoUseItemCatalog } from "../src/game-data/auto-use-item-data.js";
import {
  CYCLE_GIFT_ACTIVE,
  CycleGiftCatalog,
  cycleGiftDayNumber,
  makeCycleGiftTaskId,
} from "../src/game-data/cycle-gift-data.js";
import { GiftPackCatalog } from "../src/game-data/gift-pack-data.js";
import { makeIBShopTaskId } from "../src/game-data/ib-shop-data.js";
import { itemBoxCatalog } from "../src/game-data/item-box-data.js";
import type { ProgressMode } from "../src/game-data/progress-mode-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  IBShopError,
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

async function createRepository(
  welcomeGifts = true,
  mode: ProgressMode | null = "whale",
) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-gift-packs-"));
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
    welcomeGifts,
  });
  await repository.getOrCreate("tester");
  if (mode) {
    await repository.setProgressMode("tester", mode, NOW);
    await store.update((state) => {
      const player = state.players.tester!;
      for (const id of [3, 95]) {
        const wallet = player.money.find((entry) => entry.id === id);
        if (wallet) wallet.count = 1_000_000;
        else player.money.push({ id, count: 1_000_000 });
      }
    });
  }
  return { repository, store };
}

const NOW = new Date("2026-11-17T12:00:00+08:00").getTime();
const DAY = 86_400_000;
const money = (repository: PlayerRepository, id: number): number =>
  repository.get("tester")!.money.find((entry) => entry.id === id)?.count ?? 0;
const taskValue = (repository: PlayerRepository, id: number): number | undefined =>
  repository.get("tester")!.taskValues[String(id)];
const cycleMails = (repository: PlayerRepository) =>
  (repository.get("tester")!.mail?.messages ?? []).filter(({ title }) =>
    title.startsWith("Cycle Gift"),
  );

describe("gift pack catalog", () => {
  const catalog = GiftPackCatalog.loadDefault();

  it("lists every real-money pack, and marks the ones with an end time as ended", () => {
    const all = catalog.packs();
    const ids = all.filter(({ ended }) => !ended).map(({ id }) => id);
    expect(ids).toHaveLength(22);
    expect(ids).toContain(3);
    expect(ids).toContain(181);
    expect(all).toHaveLength(299);
    expect(all.find(({ id }) => id === 182)?.ended).toBe(true);
    const everyId = all.map(({ id }) => id);
    expect(everyId).not.toContain(12); // free daily pack: Currency -2
    expect(everyId).not.toContain(1001); // dress shop
  });

  it("opens the gift box into its items", () => {
    expect(catalog.pack(3)).toMatchObject({
      limitType: 4,
      limitTimes: 1,
      contents: [
        [9, 13, 1, 1, 1],
        [7, 10, 1, 4, 1],
      ],
    });
  });

  it("sells a cycle gift pack as the Day 0 award of its cycle", () => {
    expect(catalog.pack(181)).toMatchObject({
      cycleId: 1,
      limitType: 2,
      limitTimes: 1,
      contents: [
        [15, 2, 1, 1, 80],
        [15, 1, 1, 1, 200000],
      ],
    });
    // Pack 182 sells cycle 2 but has an EndTime: only Monthly budget sells it.
    expect(catalog.pack(182)).toMatchObject({ cycleId: 2, ended: true });
  });

  it("does not sell what this server cannot grant", () => {
    const blocked = catalog
      .packs()
      .filter(({ contents, ended }) => contents === null && !ended)
      .map(({ id }) => id)
      .sort((a, b) => a - b);
    expect(blocked).toEqual([131]);
    expect(catalog.pack(131)?.blocked).toMatch(/BuyRecruitAuto/);
    const boxes = itemBoxCatalog();
    for (const id of [1, 89, 172, 173]) {
      expect(
        catalog
          .pack(id)
          ?.contents?.some(
            ([g, d, p, l]) => g === 8 && boxes.boxId([g, d, p, l]) !== null,
          ),
        `${id}: sells an openable bag box`,
      ).toBe(true);
    }
  });
});

describe("cycle gift table", () => {
  it("reads the five cycles: Day 0 pays at once, the next days by mail", () => {
    const cycles = CycleGiftCatalog.loadDefault();
    expect(cycles.cycles().map(({ id }) => id)).toEqual([1, 2, 3, 4, 5]);
    expect(cycles.cycle(1)).toMatchObject({
      giftItem: [14, 3, 1, 184],
      maxDay: 5,
      purchase: [
        [15, 2, 1, 1, 80],
        [15, 1, 1, 1, 200000],
      ],
    });
    expect(cycles.cycle(2)?.maxDay).toBe(4);
    expect(cycles.forGiftItem([14, 3, 1, 185, 1])?.id).toBe(2);
  });

  it("flips the day number at 04:00 UTC+8", () => {
    const before = new Date("2026-11-17T03:59:59+08:00").getTime();
    const after = new Date("2026-11-17T04:00:00+08:00").getTime();
    expect(cycleGiftDayNumber(after)).toBe(cycleGiftDayNumber(before) + 1);
  });
});

describe("gift pack purchase", () => {
  it("charges the Whale price, grants the items and counts the purchase", async () => {
    const { repository } = await createRepository();
    const before = money(repository, 3);
    const result = await repository.buyGiftPack("tester", 3, NOW);
    expect(result.contents).toEqual([
      [9, 13, 1, 1, 1],
      [7, 10, 1, 4, 1],
    ]);
    expect(result.updatedItems.length).toBeGreaterThan(0);
    expect(result.player.taskValues[String(makeIBShopTaskId(3))]).toBe(1);
    expect(result.purchaseCount).toBe(1);
    // Pack 3 costs 128 CNY and holds no Earth Coins: 1280 Earth Coins.
    expect(money(repository, 3)).toBe(before - 1280);
  });

  it("refuses a second buy of a once-per-account pack", async () => {
    const { repository } = await createRepository();
    await repository.buyGiftPack("tester", 3, NOW);
    await expect(repository.buyGiftPack("tester", 3, NOW)).rejects.toMatchObject({
      reason: "limit_reached",
      clientError: 20075,
    });
  });

  it("refuses a pack this server cannot grant with the stock code 20074", async () => {
    const { repository } = await createRepository();
    await expect(repository.buyGiftPack("tester", 131, NOW)).rejects.toMatchObject({
      reason: "pack_offline",
      clientError: 20074,
    });
    await expect(repository.buyGiftPack("tester", 99_999, NOW)).rejects.toBeInstanceOf(
      IBShopError,
    );
  });

  it("resets a monthly limit in the next month", async () => {
    const { repository } = await createRepository();
    await repository.buyGiftPack("tester", 7, NOW);
    await expect(repository.buyGiftPack("tester", 7, NOW)).rejects.toMatchObject({
      reason: "limit_reached",
    });
    const nextMonth = new Date("2026-12-02T12:00:00+08:00").getTime();
    // The client checks the count before it sends a purchase: the login resets it.
    const relogged = await repository.getOrCreate("tester", nextMonth);
    expect(relogged.taskValues[String(makeIBShopTaskId(7))]).toBe(0);
    const result = await repository.buyGiftPack("tester", 7, nextMonth);
    expect(result.purchaseCount).toBe(1);
  });

  it("resets a weekly limit at the first login of the next week", async () => {
    const { repository } = await createRepository();
    await repository.buyGiftPack("tester", 88, NOW);
    const sameWeek = new Date("2026-11-19T12:00:00+08:00").getTime();
    expect(
      (await repository.getOrCreate("tester", sameWeek)).taskValues[
        String(makeIBShopTaskId(88))
      ],
    ).toBe(1);
    const nextWeek = new Date("2026-11-24T12:00:00+08:00").getTime();
    expect(
      (await repository.getOrCreate("tester", nextWeek)).taskValues[
        String(makeIBShopTaskId(88))
      ],
    ).toBe(0);
  });

  it("keeps the weekly limit after a free daily gift pack claim on a new day", async () => {
    const { repository } = await createRepository();
    await repository.claimIBShopFreePack("tester", NOW);
    await repository.buyGiftPack("tester", 88, NOW);
    const nextDay = new Date("2026-11-18T12:00:00+08:00").getTime();
    await repository.claimIBShopFreePack("tester", nextDay);
    expect(repository.get("tester")!.ibShop?.packPeriods?.["88"]).toBeDefined();
    const nextWeek = new Date("2026-11-24T12:00:00+08:00").getTime();
    expect(
      (await repository.getOrCreate("tester", nextWeek)).taskValues[
        String(makeIBShopTaskId(88))
      ],
    ).toBe(0);
  });

  it("puts every item of a sellable pack in a wallet, the bag or an AutoUse rule", () => {
    const rules = AutoUseItemCatalog.loadDefault();
    const boxes = itemBoxCatalog();
    for (const pack of GiftPackCatalog.loadDefault().packs()) {
      if (pack.cycleId !== undefined) continue;
      for (const [g, d, p, l] of pack.contents ?? []) {
        const effect = rules.effect(g, d, p, l);
        if (g === 8 && effect === null) {
          expect(
            boxes.boxId([g, d, p, l]),
            `${pack.id}: bag box ${g}-${d}-${p}-${l}`,
          ).not.toBeNull();
          continue;
        }
        if (g === 15 && [1, 2, 4, 10, 11, 20].includes(d)) continue;
        expect(effect?.kind, `${pack.id}: ${g}-${d}-${p}-${l}`).not.toBe("none");
      }
    }
  });

  it("grants every sellable pack with no item left unhandled", async () => {
    const catalog = GiftPackCatalog.loadDefault();
    for (const pack of catalog.packs()) {
      if (!pack.contents || pack.ended) continue;
      const { repository } = await createRepository();
      const result = await repository.buyGiftPack("tester", pack.id, NOW);
      expect(result.purchaseCount, `pack ${pack.id}`).toBe(1);
    }
  });
});

describe("cycle gift pack", () => {
  it("pays the Day 0 award and starts the cycle", async () => {
    const { repository } = await createRepository();
    const gold = money(repository, 2);
    const diamonds = money(repository, 3);
    const result = await repository.buyGiftPack("tester", 181, NOW);
    // Whale: 12 CNY x 10 less the 80 Earth Coins inside, which the pack then does not give.
    expect(result.contents).toEqual([[15, 1, 1, 1, 200000]]);
    expect(money(repository, 2)).toBe(gold + 200000);
    expect(money(repository, 3)).toBe(diamonds - 40);
    expect(repository.get("tester")!.ibShop?.cycles).toEqual({
      "1": { start: cycleGiftDayNumber(NOW), sent: 0 },
    });
    // Bits 0-15: day mailed (0). Bits 16-30: active count (1).
    expect(taskValue(repository, makeCycleGiftTaskId(1))).toBe(1 << 16);
    expect(cycleMails(repository)).toHaveLength(0);
  });

  it("mails each due day once, then ends after the last day", async () => {
    const { repository } = await createRepository();
    await repository.buyGiftPack("tester", 181, NOW);

    await repository.getOrCreate("tester", NOW + 3 * DAY);
    expect(
      cycleMails(repository)
        .map(({ title }) => title)
        .sort(),
    ).toEqual(["Cycle Gift: Day 1", "Cycle Gift: Day 2", "Cycle Gift: Day 3"]);
    for (const mail of cycleMails(repository)) {
      expect(mail.sender).toBe("Cafe Staff");
      expect(mail.attachments).toEqual([[15, 1, 1, 1, 200000]]);
    }
    expect(taskValue(repository, makeCycleGiftTaskId(1))).toBe(CYCLE_GIFT_ACTIVE | 3);
    expect(repository.get("tester")!.ibShop?.cycles?.["1"]?.sent).toBe(3);

    // A second login on the same day adds nothing.
    await repository.getOrCreate("tester", NOW + 3 * DAY + 3_600_000);
    expect(cycleMails(repository)).toHaveLength(3);

    // Day 5 is the last: five mails, no active bit, the cycle is gone.
    await repository.getOrCreate("tester", NOW + 6 * DAY);
    expect(cycleMails(repository)).toHaveLength(5);
    expect(taskValue(repository, makeCycleGiftTaskId(1))).toBe(5);
    expect(repository.get("tester")!.ibShop?.cycles?.["1"]).toBeUndefined();
    await repository.getOrCreate("tester", NOW + 9 * DAY);
    expect(cycleMails(repository)).toHaveLength(5);
  });

  it("refuses a second purchase while the cycle is active", async () => {
    const { repository, store } = await createRepository();
    await repository.buyGiftPack("tester", 181, NOW);
    // The weekly limit also says no; clear it to see the cycle check alone.
    await store.update((state) => {
      const player = state.players.tester!;
      player.taskValues[String(makeIBShopTaskId(181))] = 0;
    });
    await expect(repository.buyGiftPack("tester", 181, NOW)).rejects.toMatchObject({
      reason: "limit_reached",
      clientError: 20075,
    });
  });

  it("can be bought again after the cycle ended and the week turned", async () => {
    const { repository } = await createRepository();
    await repository.buyGiftPack("tester", 181, NOW);
    const nextWeek = new Date("2026-11-24T12:00:00+08:00").getTime();
    await repository.getOrCreate("tester", nextWeek);
    expect(taskValue(repository, makeCycleGiftTaskId(1))).toBe(5);
    const again = await repository.buyGiftPack("tester", 181, nextWeek);
    expect(again.purchaseCount).toBe(1);
    expect(taskValue(repository, makeCycleGiftTaskId(1))).toBe(1 << 16);
  });
});

describe("yen wallet in a save", () => {
  it("is kept at login: money 95 and an unclaimed 15-200-1-1 mail stay, yenPeriods is renamed", async () => {
    const { repository, store } = await createRepository(true, null);
    await store.update((state) => {
      const player = state.players.tester!;
      player.money.push({ id: 95, count: 1000 });
      const mailbox = player.mail!;
      const base = {
        operationalDate: "2026-11-17",
        receivedAt: 1,
        read: false,
        sender: "Cafe Staff",
        content: "",
      };
      mailbox.messages.push(
        { ...base, id: 901, title: "only yen", attachments: [[15, 200, 1, 1, 1000]] },
        {
          ...base,
          id: 902,
          title: "yen and gold",
          attachments: [
            [15, 200, 1, 1, 5],
            [15, 1, 1, 1, 7],
          ],
        },
        { ...base, id: 903, title: "no attachment", attachments: [] },
      );
      player.ibShop = { operationalDate: "2026-11-17", yenPeriods: { "7": "2026-11" } };
    });

    const player = await repository.getOrCreate("tester", NOW);
    expect(player.money.find(({ id }) => id === 95)?.count).toBe(1000);
    const mails = new Map(player.mail!.messages.map((mail) => [mail.id, mail]));
    expect(mails.get(901)?.attachments).toEqual([[15, 200, 1, 1, 1000]]);
    expect(mails.get(902)?.attachments).toEqual([
      [15, 200, 1, 1, 5],
      [15, 1, 1, 1, 7],
    ]);
    expect(mails.has(903)).toBe(true);
    expect(player.ibShop?.packPeriods).toEqual({ "7": "2026-11" });
    expect(player.ibShop).not.toHaveProperty("yenPeriods");
  });

  it("sends no starting wallet mail to a new save", async () => {
    const { repository } = await createRepository(true, null);
    const mails = repository.get("tester")!.mail?.messages ?? [];
    expect(
      mails.some(({ attachments }) =>
        attachments.some(([g, d]) => g === 15 && d === 200),
      ),
    ).toBe(false);
    expect(repository.get("tester")!.money.some(({ id }) => id === 95)).toBe(false);
  });
});
