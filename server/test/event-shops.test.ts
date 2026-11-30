import { describe, expect, it } from "vitest";

import {
  OPEN_EVENT_SHOPS,
  ShopCatalog,
  goodsOpenNow,
  isGoodsInWindow,
  isShopOpen,
  shopEndTime,
  shopOpenNow,
} from "../src/game-data/shop-data.js";
import { account, current, fixture, money } from "./helpers/named-fixture.js";

const catalog = ShopCatalog.loadDefault();
// Diamonds (3 free, 12 paid, 18 iOS paid) and gold (2, 17): what an event shop must never ask for.
const COMMON_MONEY = new Set([2, 3, 12, 17, 18]);
const NOW = new Date("2026-11-21T12:00:00+08:00").getTime();
const NOW_SECONDS = Math.floor(NOW / 1_000);

describe("event shops kept open (OPEN_EVENT_SHOPS)", () => {
  it("are event shops whose goods all cost tokens, except the Concert ticket packs", () => {
    expect(OPEN_EVENT_SHOPS.size).toBe(41);
    for (const shopId of OPEN_EVENT_SHOPS) {
      const tab = catalog.getTab(shopId);
      expect(tab, `tab ${shopId}`).not.toBeNull();
      expect(Math.floor(shopId / 10_000)).toBe(3);
      expect(tab!.onOff).toBe(1);
      const goods = catalog.goodsForShop(shopId);
      expect(goods.length, `goods of ${shopId}`).toBeGreaterThan(0);
      for (const config of goods) {
        // The Concert ticket packs: 20 support tickets for 10 diamonds, the original price.
        if (config.goodsId === 31_301 || config.goodsId === 31_401) {
          expect([config.moneyType, config.sellingPrice]).toEqual([3, [10]]);
          continue;
        }
        expect(COMMON_MONEY.has(config.moneyType), `goods ${config.goodsId}`).toBe(
          false,
        );
        expect(config.sellingPrice.length).toBeGreaterThan(0);
        expect(
          Math.min(...config.sellingPrice),
          `goods ${config.goodsId}`,
        ).toBeGreaterThan(0);
        // Price2, a second currency the goods costs too.
        if (config.moneyType2 !== undefined) {
          expect(COMMON_MONEY.has(config.moneyType2), `goods ${config.goodsId}`).toBe(
            false,
          );
          expect(Math.min(...(config.sellingPrice2 ?? [0]))).toBeGreaterThan(0);
        }
      }
    }
  });

  it("opens the Concert shops: one goods of each costs 10 diamonds", () => {
    for (const shopId of [30_013, 30_014]) {
      expect(OPEN_EVENT_SHOPS.has(shopId)).toBe(true);
      const diamond = catalog
        .goodsForShop(shopId)
        .filter(({ moneyType }) => moneyType === 3);
      expect(
        diamond.map(({ goodsId, sellingPrice }) => [goodsId, sellingPrice]),
      ).toEqual([[shopId === 30_013 ? 31_301 : 31_401, [10]]]);
      expect(shopOpenNow(catalog.getTab(shopId)!, NOW_SECONDS)).toBe(true);
    }
    // The diamond and gold shop of the Lida supply activity stays closed too.
    expect(shopOpenNow(catalog.getTab(30_007)!, NOW_SECONDS)).toBe(false);
  });

  it("opens a past event shop and its dated goods, and runs its countdown 30 days ahead", () => {
    const tab = catalog.getTab(30_001)!;
    expect(isShopOpen(tab, NOW_SECONDS)).toBe(false);
    expect(shopOpenNow(tab, NOW_SECONDS)).toBe(true);
    expect(shopEndTime(tab, NOW_SECONDS)).toBe(NOW_SECONDS + 30 * 86_400);
    // Armed survey row 2: its tab starts in 2030.
    expect(shopOpenNow(catalog.getTab(30_012)!, NOW_SECONDS)).toBe(true);
    // First Anniversary goods with dates of their own.
    const dated = catalog.getGoods(32_017)!;
    expect(dated.shopId).toBe(30_020);
    expect(isGoodsInWindow(dated, NOW_SECONDS)).toBe(false);
    expect(goodsOpenNow(dated, NOW_SECONDS)).toBe(true);
    // Other shops keep their dates.
    const permanent = catalog.getTab(20_001)!;
    expect(shopEndTime(permanent, NOW_SECONDS)).toBe(permanent.end ?? 0);
  });

  it("sells every goods of every open event shop once (buy out), for its tokens only", async () => {
    const tokens = new Set<number>();
    for (const shopId of OPEN_EVENT_SHOPS)
      for (const { moneyType, moneyType2 } of catalog.goodsForShop(shopId)) {
        tokens.add(moneyType);
        if (moneyType2 !== undefined) tokens.add(moneyType2);
      }
    const { repository } = await fixture({
      money: Object.fromEntries([...tokens].map((id) => [id, 10_000_000])),
    });
    const common = () => [2, 3, 12, 17].map((id) => money(current(repository), id));
    const commonBefore = common();
    const canonicalFurniture = new Map([
      ["30003/30310", 4022],
      ["30031/33132", 4112],
      ["30023/32231", 2084],
      ["30025/32518", 2014],
    ]);
    const failures: string[] = [];
    let bought = 0;
    for (const shopId of OPEN_EVENT_SHOPS) {
      const list = await repository.getShopGoodsList(account, catalog, shopId, NOW);
      if (list.goodsList.length !== catalog.goodsForShop(shopId).length)
        failures.push(`${shopId}: lists ${list.goodsList.length}`);
      for (const config of catalog.goodsForShop(shopId)) {
        const before = money(current(repository), config.moneyType);
        const before2 =
          config.moneyType2 === undefined
            ? 0
            : money(current(repository), config.moneyType2);
        try {
          const purchase = await repository.buyShopGoods(
            account,
            catalog,
            shopId,
            config.goodsId,
            1,
            NOW,
          );
          bought += 1;
          const templateId = canonicalFurniture.get(`${shopId}/${config.goodsId}`);
          if (
            templateId !== undefined &&
            !purchase.updatedFurniture.some((row) => row.templateId === templateId)
          )
            failures.push(`${shopId}/${config.goodsId}: furniture ${templateId}`);
          if (money(current(repository), config.moneyType) >= before)
            failures.push(`${config.goodsId}: not charged`);
          if (
            config.moneyType2 !== undefined &&
            money(current(repository), config.moneyType2) >= before2
          )
            failures.push(`${config.goodsId}: Price2 not charged`);
        } catch (error) {
          failures.push(`${shopId}/${config.goodsId}: ${String(error)}`);
        }
      }
    }
    expect(failures).toEqual([]);
    expect(bought).toBe(
      [...OPEN_EVENT_SHOPS].reduce(
        (sum, id) => sum + catalog.goodsForShop(id).length,
        0,
      ),
    );
    // Diamonds and gold were never spent (some goods give them).
    common().forEach((count, index) =>
      expect(count).toBeGreaterThanOrEqual(commonBefore[index]!),
    );
  }, 300_000);

  it("charges Price2 too, and refuses a goods when the second currency is short", async () => {
    // Goods 30101 of shop 30001: 60 of money 5 and 20 of money 6 at the first price step.
    const goods = catalog.getGoods(30_101)!;
    expect([
      goods.moneyType,
      goods.sellingPrice[0],
      goods.moneyType2,
      goods.sellingPrice2?.[0],
    ]).toEqual([5, 60, 6, 20]);
    const short = await fixture({ money: { 5: 1_000 } });
    await expect(
      short.repository.buyShopGoods(account, catalog, 30_001, 30_101, 1, NOW),
    ).rejects.toThrow(/insufficient_funds/);
    expect(money(current(short.repository), 5)).toBe(1_000);
    const { repository } = await fixture({ money: { 5: 1_000, 6: 1_000 } });
    await repository.buyShopGoods(account, catalog, 30_001, 30_101, 1, NOW);
    expect([money(current(repository), 5), money(current(repository), 6)]).toEqual([
      940, 980,
    ]);
  });

  it("lists and sells an event shop's goods for its token, and the Concert ticket pack for diamonds", async () => {
    const { repository } = await fixture({ money: { 3: 100, 5: 1_000, 6: 1_000 } });
    const list = await repository.getShopGoodsList(account, catalog, 30_001, NOW);
    expect(list.isOpen).toBe(true);
    expect(list.goodsList).toHaveLength(catalog.goodsForShop(30_001).length);
    expect(list.endTime).toBe(NOW_SECONDS + 30 * 86_400);
    const anniversary = await repository.getShopGoodsList(
      account,
      catalog,
      30_020,
      NOW,
    );
    expect(anniversary.goodsList.map(({ goodsid }) => goodsid)).toContain(32_017);

    const goods = catalog
      .goodsForShop(30_001)
      .find(({ moneyType }) => moneyType === 5)!;
    const before = money(current(repository), 5);
    const bought = await repository.buyShopGoods(
      account,
      catalog,
      30_001,
      goods.goodsId,
      1,
      NOW,
    );
    expect(bought.result.isOpen).toBe(true);
    expect(money(current(repository), 5)).toBeLessThan(before);

    const concert = await repository.getShopGoodsList(account, catalog, 30_013, NOW);
    expect(concert.isOpen).toBe(true);
    expect(concert.goodsList).toHaveLength(catalog.goodsForShop(30_013).length);
    const diamonds = money(current(repository), 3);
    const tickets = money(current(repository), 36);
    await repository.buyShopGoods(account, catalog, 30_013, 31_301, 1, NOW);
    expect(money(current(repository), 3)).toBe(diamonds - 10);
    expect(money(current(repository), 36)).toBe(tickets + 20);
  });
});
