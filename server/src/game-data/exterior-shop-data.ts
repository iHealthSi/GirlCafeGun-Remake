/**
 * Backyard exterior packs that this build sells for Earth Coins (Diamonds).
 *
 * Source: the client tables of the 0.1.3 release (setting.u), copied in resources/:
 * - Purchase/PurchaseIBShop.txt Id 10 (夏日外景搭建, Summer Island) and Id 20 (冬日外景搭建, Winter Resort and
 *   Christmas Resort): Currency -2 (Diamonds), LabelIdx 2 (the "Ext. Setup" tab of UI_Charge), LimitType 4 and
 *   LimitTimes 1 (once per account), no EndTime. The client lists both rows, but they were launch offers (the
 *   discount window of 2019-12 is over) and no server rule answered a buy: nothing else grants these three
 *   exteriors (resources/item/itemboxinfo.txt; the only other mention is the first award 1-11-19-3-1 of
 *   tower/fifteenthtower level 18, which is no item of the 11-19 family: [INFER] a typo of 11-19-3-1-1).
 * - Cost is the list price of the row (860 and 1500); the discount prices 600 and 1050 ended with their window.
 * - Item/ItemBoxInfo.txt boxes 1005 and 1014 (the gift items 14-3-1-5 and 14-3-1-14, IBGiftAuto), every
 *   entry Fix. The exteriors are the items 11-19-1-1, 11-19-2-1 and 11-19-3-1 (CafeItemAuto, ExtParam1 = the
 *   ncafeitems.txt template 1000, 1100, 1200). Server test exterior-shop.test.ts compares this table with them.
 *
 * The seven other exterior packs (rows 52, 86, 115, 136, 164, 206, 257) are real-money packs that the free gift pack shop
 * gives away (gift-pack-data.ts).
 */
import type { BaseAward } from "./chapter-config.js";

/** Detail of the items 11-19-N-1: the backyard exteriors (ncafeitems.txt Type 72, ThemeType rows 1000..1900). */
export const EXTERIOR_ITEM_DETAIL = 19;

export interface ExteriorPackConfig {
  /** PurchaseIBShop Id; the client sends it as DoRecharge Type 1 Id. */
  readonly id: number;
  /** Diamonds. */
  readonly cost: number;
  /** The opened box [g, d, p, l, n], granted in this order. */
  readonly contents: readonly BaseAward[];
}

// One row per line: server/test/exterior-shop.test.ts reads this table.
// prettier-ignore
export const EXTERIOR_PACKS: readonly ExteriorPackConfig[] = Object.freeze([
  // 夏日外景搭建: box 1005
  { id: 10, cost: 860, contents: [[11, 19, 1, 1, 1], [11, 2, 45, 3, 1], [11, 2, 46, 3, 1], [11, 3, 29, 3, 1], [11, 4, 8, 3, 1], [17, 3, 2, 1, 1]] },
  // 冬日外景搭建: box 1014
  { id: 20, cost: 1500, contents: [[11, 19, 2, 1, 1], [11, 19, 3, 1, 1], [17, 3, 3, 1, 1], [17, 3, 4, 1, 1]] },
]);

const BY_ID = new Map(EXTERIOR_PACKS.map((pack) => [pack.id, pack]));

export function exteriorPack(id: number): ExteriorPackConfig | undefined {
  return BY_ID.get(id);
}
