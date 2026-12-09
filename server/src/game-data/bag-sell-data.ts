/**
 * Warehouse break-down ("sell") requests: LuaCall 25 Item_SellItem,
 * 26 Item_SellStuff and 32 Rune_Sell.
 *
 * Request and reply shapes follow SssjServer BagFeature (MIT, (c) 2025
 * luoxiadesu; see LICENSES/SssjServer-MIT.txt). The rewards do not: SssjServer
 * pays ItemList SellingPrice for every kind. Here 26 and 32 pay what the
 * client's own preview in UI_Warehouse:UpdateItemClicked shows before the
 * player confirms (ItemRarityItem.txt and ItemExp.txt of the 0.1.3 client).
 *
 * LuaCall 349 WeaponParts_Sell is not handled: weapon parts (genre 4) have no
 * grant path in this server and no part table to price them.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { Gdpl, Gdpln } from "./gacha-data.js";

export const LUA_COMMAND_ITEM_SELL_ITEM = 25;
export const LUA_COMMAND_ITEM_SELL_STUFF = 26;
export const LUA_COMMAND_RUNE_SELL = 32;
export const BAG_SELL_COMMANDS: ReadonlySet<number> = new Set([
  LUA_COMMAND_ITEM_SELL_ITEM,
  LUA_COMMAND_ITEM_SELL_STUFF,
  LUA_COMMAND_RUNE_SELL,
]);

/** UI_Warehouse.lua MAX_SELL_SELECT. */
export const MAX_SELL_SELECT = 40;

/**
 * MoneyLogic.eMoneyType_RecycleStuff (Dalton precursor). Its item form is
 * 15-38-1-1 (UI_Player.lua opens that item for money 22).
 */
export const MONEY_RECYCLE_STUFF = 22;
export const RECYCLE_STUFF_ITEM: Gdpl = [15, 38, 1, 1];
/** WeaponCommon.DecomposeItem: the equipment token, money 16. */
export const EQUIPMENT_TOKEN_ITEM: Gdpl = [15, 20, 1, 1];
/** RuneBreak.txt DisItem1..4: [7-8-1-4-1-10000] in all 20 rows. */
export const RUNE_BREAK_RETURN_ITEM: Gdpl = [7, 8, 1, 4];

const RUNE_MAX_BREAK_RETURN_LEVEL = 4;
const RUNE_MAX_LEVEL = 30;

/** ItemRarityItem.txt Param3[1] (the share of spent upgrade gold paid back). */
const RUNE_SELL_EXP_RATE = 0.3;

/**
 * ItemRarityItem.txt Param3[2] and DisItem3, by module rarity. DisItem3 of
 * rarity 1 is [15-20-1-1-1-0]: chance 0, so no token.
 */
const RUNE_SELL_BY_RARITY: ReadonlyMap<number, { baseGold: number; tokens: number }> =
  new Map([
    [1, { baseGold: 500, tokens: 0 }],
    [2, { baseGold: 1_000, tokens: 5 }],
    [3, { baseGold: 2_000, tokens: 25 }],
    [4, { baseGold: 2_500, tokens: 250 }],
  ]);

/**
 * ItemRarityItem.txt Param4[2] and DisItem4, keyed by the item's Level
 * (UI_Warehouse: GetItemRarityItem(tbInfo.L, 4)). DisItem4 of level 5 is
 * [15-38-1-1-1-0]: chance 0, so no precursor.
 */
const STUFF_SELL_BY_LEVEL: ReadonlyMap<number, { gold: number; recycleStuff: number }> =
  new Map([
    [1, { gold: 0, recycleStuff: 1 }],
    [2, { gold: 0, recycleStuff: 5 }],
    [3, { gold: 0, recycleStuff: 25 }],
    [4, { gold: 0, recycleStuff: 250 }],
    [5, { gold: 25, recycleStuff: 0 }],
  ]);

/**
 * The Stuff tab lists ItemList ShowType 0, 1, 2 and 4
 * (UI_Warehouse:GetItemList). In the 0.1.3 setting.u only these 26 rows have
 * one of those show types (all ShowType 2).
 */
const STUFF_TAB_ITEMS: ReadonlySet<string> = new Set(
  [
    ...[1, 2, 3, 5, 6].flatMap((particular) =>
      [1, 2, 3, 4].map((level) => [7, 2, particular, level]),
    ),
    [7, 2, 7, 3],
    [7, 2, 7, 4],
    [7, 2, 7, 5],
    [7, 2, 4, 4],
    [7, 5, 1, 4],
    [7, 5, 2, 4],
  ].map((gdpl) => gdpl.join(":")),
);

export type BagSellRequest =
  | {
      command: typeof LUA_COMMAND_ITEM_SELL_ITEM;
      items: { gdpl: Gdpl; count: number }[];
    }
  | {
      command: typeof LUA_COMMAND_ITEM_SELL_STUFF;
      items: { guid: number; count: number }[];
    }
  | { command: typeof LUA_COMMAND_RUNE_SELL; guids: number[] };

export type BagSellErrorReason =
  | "invalid_request"
  | "item_not_owned"
  | "item_locked"
  | "item_equipped"
  | "not_sellable"
  | "not_enough";

/**
 * Client text keys: Error.20015 "Locked", Error.20016 "Equipped" (the
 * UI_Warehouse pre-checks use these two), Error.20017 "This module doesn't
 * exist", Error.20009 "Insufficient materials". Error.1 has no English text.
 */
const CLIENT_ERROR: Partial<Record<BagSellErrorReason, number>> = {
  item_locked: 20015,
  item_equipped: 20016,
  item_not_owned: 20017,
  not_sellable: 20017,
  not_enough: 20009,
};

/** 25 and 26 show sMsg as it is (Game.MessageBox.Simple(tbParam.sMsg)). */
const CLIENT_MESSAGE: Record<BagSellErrorReason, string> = {
  invalid_request: "Nothing to break down.",
  item_not_owned: "That item is no longer in the warehouse.",
  item_locked: "Locked items cannot be broken down.",
  item_equipped: "Equipped items cannot be broken down.",
  not_sellable: "That item cannot be broken down.",
  not_enough: "Not enough of that item to break down.",
};

export class BagSellError extends Error {
  constructor(
    readonly reason: BagSellErrorReason,
    readonly guid: number,
  ) {
    super(`Bag sell error: ${reason} (${guid})`);
    this.name = "BagSellError";
  }

  get clientError(): number {
    return CLIENT_ERROR[this.reason] ?? 1;
  }
}

const positive = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

/**
 * Client senders: UI_Warehouse:DoSure (25 tbGDPLItem [[G,D,P,L,n],...],
 * 26 tbGuidNum [{guid,num},...], 32 tbGuid [guid,...]), UI_Store:ConfirmFJ (25),
 * UI_GeneMain and UI_WeaponBox (32).
 */
export function parseBagSellRequest(
  command: number,
  parameters: unknown,
): BagSellRequest | null {
  if (typeof parameters !== "object" || parameters === null) return null;
  const rows = (parameters as Record<string, unknown>).tbParam;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_SELL_SELECT) {
    return null;
  }

  if (command === LUA_COMMAND_RUNE_SELL) {
    if (!rows.every(positive) || new Set(rows).size !== rows.length) return null;
    return { command, guids: [...rows] };
  }

  if (command === LUA_COMMAND_ITEM_SELL_STUFF) {
    const items: { guid: number; count: number }[] = [];
    for (const row of rows) {
      if (typeof row !== "object" || row === null || Array.isArray(row)) return null;
      const { guid, num } = row as Record<string, unknown>;
      if (!positive(guid) || !positive(num)) return null;
      if (items.some((item) => item.guid === guid)) return null;
      items.push({ guid, count: num });
    }
    return { command, items };
  }

  if (command === LUA_COMMAND_ITEM_SELL_ITEM) {
    const merged = new Map<string, { gdpl: Gdpl; count: number }>();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 5) return null;
      const values = row.slice(0, 5);
      if (!values.every(positive)) return null;
      const [genre, detail, particular, level, count] = values as number[];
      const gdpl: Gdpl = [genre!, detail!, particular!, level!];
      const key = gdpl.join(":");
      const entry = merged.get(key) ?? { gdpl, count: 0 };
      entry.count += count!;
      merged.set(key, entry);
    }
    return { command, items: [...merged.values()] };
  }

  return null;
}

export interface BagSellReward {
  gold: number;
  items: Gdpln[];
}

/**
 * UI_Warehouse:UpdateItemClicked for a module:
 * gold = ceil(Param3[2] + Param3[1] * ItemLogic:GetItemSumExp(Level-1, 5, Rarity)),
 * tokens = ceil(DisItem3 count * chance / 10000), and after a breakthrough the
 * first RuneBreak DisItem<breakLevel> (always one 7-8-1-4-1).
 * `upgradeCost(level)` is ItemExp.txt NeedExp5_<rarity> of that level (the
 * gold one level-up costs, as RuneProgressionCatalog `costs` holds it).
 */
export function runeSellReward(
  rarity: number,
  enhanceLevel: number,
  breakLevel: number,
  upgradeCost: (level: number) => number | undefined,
): BagSellReward | null {
  const row = RUNE_SELL_BY_RARITY.get(rarity);
  if (
    !row ||
    !Number.isSafeInteger(enhanceLevel) ||
    enhanceLevel < 1 ||
    enhanceLevel > RUNE_MAX_LEVEL ||
    !Number.isSafeInteger(breakLevel) ||
    breakLevel < 0
  ) {
    return null;
  }
  let spent = 0;
  for (let level = 1; level < enhanceLevel; level += 1) {
    const cost = upgradeCost(level);
    if (cost === undefined) return null;
    spent += cost;
  }
  const items: Gdpln[] = [];
  if (row.tokens > 0) items.push([...EQUIPMENT_TOKEN_ITEM, row.tokens]);
  if (breakLevel >= 1 && breakLevel <= RUNE_MAX_BREAK_RETURN_LEVEL) {
    items.push([...RUNE_BREAK_RETURN_ITEM, 1]);
  }
  return { gold: Math.ceil(row.baseGold + RUNE_SELL_EXP_RATE * spent), items };
}

/** Per-item reward of a Stuff-tab item, or null when the Stuff tab cannot list it. */
export function stuffSellReward(
  gdpl: Gdpl,
): { gold: number; recycleStuff: number } | null {
  if (!STUFF_TAB_ITEMS.has(gdpl.join(":"))) return null;
  return STUFF_SELL_BY_LEVEL.get(gdpl[3]) ?? null;
}

/** Projection of ItemList SellingPrice (rows with a price) from the 0.1.3 setting.u. */
export class ItemSellPriceCatalog {
  readonly #prices = new Map<string, number>();

  private constructor() {}

  static loadDefault(): ItemSellPriceCatalog {
    const file = path.resolve(process.cwd(), "resources/item/sellprice.txt");
    return ItemSellPriceCatalog.load(readFileSync(file, "utf8"));
  }

  static load(contents: string): ItemSellPriceCatalog {
    const catalog = new ItemSellPriceCatalog();
    for (const line of contents.split(/\r?\n/).slice(3)) {
      if (!line.trim()) continue;
      const values = line.split("\t").map(Number);
      if (values.length !== 5 || !values.every(positive)) {
        throw new Error(`Malformed sell price row: ${line}`);
      }
      const [genre, detail, particular, level, price] = values;
      const key = [genre, detail, particular, level].join(":");
      if (catalog.#prices.has(key))
        throw new Error(`Duplicate sell price row: ${line}`);
      catalog.#prices.set(key, price!);
    }
    return catalog;
  }

  get size(): number {
    return this.#prices.size;
  }

  price(gdpl: Gdpl): number | undefined {
    return this.#prices.get(gdpl.join(":"));
  }
}

let cachedPrices: ItemSellPriceCatalog | undefined;
export function itemSellPriceCatalog(): ItemSellPriceCatalog {
  return (cachedPrices ??= ItemSellPriceCatalog.loadDefault());
}

/**
 * Success tbParam, as UI_Warehouse reads it: OnSellItem {Gold}, OnSellStuff
 * [gold, [[G,D,P,L,N],...]] by index, OnSellRune {Gold, items}. A success
 * reply never carries nError: the client tests it for truth.
 */
export function bagSellReply(
  command: number,
  gold: number,
  items: readonly Gdpln[],
): unknown {
  if (command === LUA_COMMAND_ITEM_SELL_STUFF) return [gold, items];
  if (command === LUA_COMMAND_RUNE_SELL) return { Gold: gold, items };
  return { Gold: gold };
}

/** OnSellRune shows UIText('Error', nError); OnSellItem and OnSellStuff show sMsg. */
export function bagSellErrorReply(command: number, error: BagSellError): unknown {
  if (command === LUA_COMMAND_RUNE_SELL) return { nError: error.clientError };
  return { nError: error.clientError, sMsg: CLIENT_MESSAGE[error.reason] };
}
