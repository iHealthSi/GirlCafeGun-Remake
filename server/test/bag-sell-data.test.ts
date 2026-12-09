import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  BagSellError,
  bagSellErrorReply,
  bagSellReply,
  itemSellPriceCatalog,
  parseBagSellRequest,
  runeSellReward,
  stuffSellReward,
} from "../src/game-data/bag-sell-data.js";
import { runeProgressionCatalog } from "../src/game-data/rune-progression-data.js";

const costs = runeProgressionCatalog().data.costs;
const costOf = (rarity: number) => (level: number) => costs[level]?.[rarity - 1];

describe("bag sell requests", () => {
  it("reads the three client shapes from the LuaCall envelope", () => {
    expect(parseBagSellRequest(32, { sCmd: 32, tbParam: [7, 9] })).toEqual({
      command: 32,
      guids: [7, 9],
    });
    expect(
      parseBagSellRequest(26, { sCmd: 26, tbParam: [{ guid: 7, num: 3 }] }),
    ).toEqual({ command: 26, items: [{ guid: 7, count: 3 }] });
    expect(
      parseBagSellRequest(25, {
        sCmd: 25,
        tbParam: [
          [5, 1, 1, 2, 3],
          [5, 1, 1, 2, 1],
        ],
      }),
    ).toEqual({ command: 25, items: [{ gdpl: [5, 1, 1, 2], count: 4 }] });
  });

  it("rejects empty, oversized, duplicate and malformed requests", () => {
    expect(parseBagSellRequest(32, { tbParam: {} })).toBeNull();
    expect(parseBagSellRequest(32, { tbParam: [] })).toBeNull();
    expect(parseBagSellRequest(32, { tbParam: [1, 1] })).toBeNull();
    expect(
      parseBagSellRequest(32, { tbParam: Array.from({ length: 41 }, (_, i) => i + 1) }),
    ).toBeNull();
    expect(parseBagSellRequest(32, { tbParam: [1.5] })).toBeNull();
    expect(
      parseBagSellRequest(26, {
        tbParam: [
          { guid: 7, num: 1 },
          { guid: 7, num: 1 },
        ],
      }),
    ).toBeNull();
    expect(parseBagSellRequest(26, { tbParam: [{ guid: 7, num: 0 }] })).toBeNull();
    expect(parseBagSellRequest(25, { tbParam: [[5, 1, 1, 2]] })).toBeNull();
    expect(parseBagSellRequest(349, { tbParam: { tbGuid: [1] } })).toBeNull();
  });
});

describe("bag sell rewards", () => {
  it("pays a module what UI_Warehouse previews", () => {
    // Rarity 1, level 1: Param3 [0.3,500], DisItem3 chance 0.
    expect(runeSellReward(1, 1, 0, costOf(1))).toEqual({ gold: 500, items: [] });
    // Rarity 4, level 4: 2500 + 0.3 * (2500 + 3500 + 5000).
    expect(runeSellReward(4, 4, 0, costOf(4))).toEqual({
      gold: 5800,
      items: [[15, 20, 1, 1, 250]],
    });
    // Rarity 2, level 16 after one breakthrough: one break_module01 back.
    let spent = 0;
    for (let level = 1; level < 16; level += 1) spent += costs[level]![1]!;
    expect(runeSellReward(2, 16, 1, costOf(2))).toEqual({
      gold: Math.ceil(1000 + 0.3 * spent),
      items: [
        [15, 20, 1, 1, 5],
        [7, 8, 1, 4, 1],
      ],
    });
    expect(runeSellReward(5, 1, 0, costOf(1))).toBeNull();
    expect(runeSellReward(1, 0, 0, costOf(1))).toBeNull();
    expect(runeSellReward(1, 31, 0, costOf(1))).toBeNull();
  });

  it("pays Stuff-tab items by their level and refuses anything else", () => {
    expect(stuffSellReward([7, 2, 1, 1])).toEqual({ gold: 0, recycleStuff: 1 });
    expect(stuffSellReward([7, 2, 3, 2])).toEqual({ gold: 0, recycleStuff: 5 });
    expect(stuffSellReward([7, 2, 6, 3])).toEqual({ gold: 0, recycleStuff: 25 });
    expect(stuffSellReward([7, 5, 2, 4])).toEqual({ gold: 0, recycleStuff: 250 });
    expect(stuffSellReward([7, 2, 7, 5])).toEqual({ gold: 25, recycleStuff: 0 });
    // break_module01 is ShowType 3 (Other tab), not Stuff.
    expect(stuffSellReward([7, 8, 1, 4])).toBeNull();
    expect(stuffSellReward([5, 1, 1, 2])).toBeNull();
  });

  it("keeps the ItemList sell price projection as recorded", () => {
    const root = path.resolve(process.cwd(), "resources/item");
    const provenance = JSON.parse(
      readFileSync(path.join(root, "provenance.json"), "utf8"),
    ) as { files: Record<string, { sha256: string; bytes: number }> };
    const expected = provenance.files["sellprice.txt"]!;
    const bytes = readFileSync(path.join(root, "sellprice.txt"));
    expect(bytes.length).toBe(expected.bytes);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(expected.sha256);
    const prices = itemSellPriceCatalog();
    expect(prices.size).toBe(859);
    expect(prices.price([5, 1, 1, 2])).toBe(900);
    expect(prices.price([7, 2, 1, 4])).toBe(2300);
    expect(prices.price([15, 1, 1, 1])).toBeUndefined();
  });
});

describe("bag sell replies", () => {
  it("uses the fields each client handler reads", () => {
    expect(bagSellReply(25, 120, [])).toEqual({ Gold: 120 });
    expect(bagSellReply(26, 0, [[15, 38, 1, 1, 5]])).toEqual([0, [[15, 38, 1, 1, 5]]]);
    expect(bagSellReply(32, 500, [])).toEqual({ Gold: 500, items: [] });
    const locked = new BagSellError("item_locked", 3);
    expect(bagSellErrorReply(32, locked)).toEqual({ nError: 20015 });
    expect(bagSellErrorReply(26, locked)).toEqual({
      nError: 20015,
      sMsg: "Locked items cannot be broken down.",
    });
    expect(bagSellErrorReply(25, new BagSellError("not_enough", 0))).toMatchObject({
      nError: 20009,
    });
    expect(bagSellErrorReply(32, new BagSellError("item_not_owned", 4))).toEqual({
      nError: 20017,
    });
    expect(bagSellErrorReply(32, new BagSellError("invalid_request", 0))).toEqual({
      nError: 1,
    });
  });
});
