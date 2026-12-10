import { readFileSync } from "node:fs";
import path from "node:path";

import type { BaseAward } from "./chapter-config.js";

// 出处：客户端 LuaCall.lua LuaCall.DoRecharge = 10000；
// IBLogic.lua GROUP=42 / IBSHOP_TASKID=10000 / TYPE_IBSHOP=1。
export const LUA_COMMAND_DO_RECHARGE = 10000;
// LuaCall.lua LuaCall.Pay_Result_Success = 450（支付成功后服务器通知，仅埋点）。
export const LUA_COMMAND_PAY_RESULT_SUCCESS = 450;
export const IB_SHOP_TASK_GROUP = 42;
export const IB_SHOP_TASKID_BASE = 10000;

// Purchase/PurchaseIBShop.txt Id=12「每日少女暖心礼包」：
// tbGDPL=[14,3,5,1,1]，Currency=-2（钻石），Cost=0，LimitType=1（日限购），
// LimitTimes=1。当前仅支持这一个免费礼包。
export const FREE_GIFT_PACK_ID = 12;
export const FREE_GIFT_PACK_AWARD: BaseAward = [14, 3, 5, 1, 1];
export const FREE_GIFT_PACK_DAILY_LIMIT = 1;

// Purchase/PurchaseIB.txt Id=1「月卡」（IBItem，客户端 Type=2）：
// ServerItem1=[14,1,2,1,300]（IBAndroidDiamondAuto，ItemList 中 ExtParam1=1，
// 即每件自动兑换 1 钻石 → 300 钻石）；FirstCharge/NormalCharge=[14,2,1,1,1]
// （IBMonthCardAuto，ExtParam1=30 天）。离线服直接免费发放。
export const MONTH_CARD_ITEM_ID = 1;
export const MONTH_CARD_DIAMONDS = 300;
/** PurchaseIB.txt Id 1 Cost: 30 CNY (yen in Monthly budget). */
export const MONTH_CARD_CNY = 30;
export const MONTH_CARD_DAYS = 30;
// IBLogic.MONTH_GROUP/MONTH_TASKID/MONTH_LIMIT：任务组 1 task 36 存月卡到期
// 时间（unix 秒），上限 330 天。
export const MONTH_CARD_TASK_GROUP = 1;
export const MONTH_CARD_TASK_ID = 36;
export const MONTH_CARD_LIMIT_DAYS = 330;

// Task group 42, id 1000 + PurchaseIB Id: the game month (yyyyMM, e.g. 202612) of the
// last free claim of a currency pack. The client Lua compares it with the current
// game month to show "sold out". The id lies between the PurchaseIB ids (1..16) and
// the shop ids (10000 + Id).
export const IB_ITEM_MONTH_TASK_BASE = 1000;

// 客户端 IBLogic:ResponseTradeNo 读取的错误码（ui.Error.<code>）。
export const IB_SHOP_ERROR_UNKNOWN_ITEM = 20074;
export const IB_SHOP_ERROR_LIMIT_REACHED = 20075;
// ui.Error.20021 "You can buy no more of this": the text UI_Charge.lua shows when
// the month card cannot be bought (there: 330 days left). The free month card
// of this offline build is refused while any days are left.
export const IB_SHOP_ERROR_MONTH_CARD_ACTIVE = 20021;

export function makeIBShopTaskId(shopId: number): number {
  return (IB_SHOP_TASK_GROUP << 16) | (IB_SHOP_TASKID_BASE + shopId);
}

// IBItem（Type=2）购买计数：group 42，taskId 直接用商品 Id（GetIBTask 的
// TYPE_IBITEM 分支）。
export function makeIBItemTaskId(itemId: number): number {
  return (IB_SHOP_TASK_GROUP << 16) | itemId;
}

export function makeMonthCardTaskId(): number {
  return (MONTH_CARD_TASK_GROUP << 16) | MONTH_CARD_TASK_ID;
}

export function makeIBItemMonthTaskId(itemId: number): number {
  return (IB_SHOP_TASK_GROUP << 16) | (IB_ITEM_MONTH_TASK_BASE + itemId);
}

/**
 * A "currency pack" of Purchase/PurchaseIB.txt (Type 0, not hidden): Earth Coin
 * rows (ServerItem1 14-1-2-1, paid Earth Coins) and hair clip rows (15-93-1-1).
 * They were sold for real money; here each is free once per game month
 * (sssj-new LocalPurchaseService.cs, MIT, (c) 2025 luoxiadesu, gave them free
 * without a limit). Bonus: FirstCharge while the lifetime count (task 42/Id) is
 * 0, else NormalCharge. Either may be empty.
 */
export interface FreeIBItem {
  readonly id: number;
  /** ServerItem1, the Android column. */
  readonly main: BaseAward;
  readonly firstBonus: readonly BaseAward[];
  readonly normalBonus: readonly BaseAward[];
  /** Cost column: the original price in CNY (yen in Monthly budget). */
  readonly cny: number;
}

/** ItemList 14-1-2-1 (IBAndroidDiamondAuto): ExtParam1 1 paid Earth Coin each. */
export function isPaidEarthCoinItem([g, d, p, l]: readonly number[]): boolean {
  return g === 14 && d === 1 && p === 2 && l === 1;
}

function parseIBAwards(text: string): BaseAward[] {
  return [...text.matchAll(/\[(\d+),(\d+),(\d+),(\d+),(\d+)\]/g)].map(
    (match) => match.slice(1, 6).map(Number) as unknown as BaseAward,
  );
}

export class FreeIBItemCatalog {
  static #default: FreeIBItemCatalog | undefined;
  readonly #items = new Map<number, FreeIBItem>();

  constructor(purchaseIb: string) {
    // Columns (header row 3): 0 Id, 6 Type, 8 Cost, 10 ServerItem1, 12 FirstCharge,
    // 13 NormalCharge, 28 IsHide.
    for (const line of purchaseIb.split(/\r?\n/).slice(3)) {
      const fields = line.split("\t");
      if (!/^\d+$/.test(fields[0] ?? "")) continue;
      if ((fields[6] ?? "") !== "0" || (fields[28] ?? "").trim() === "1") continue;
      const [main] = parseIBAwards(fields[10] ?? "");
      if (!main) continue;
      const id = Number(fields[0]);
      this.#items.set(id, {
        id,
        main,
        firstBonus: parseIBAwards(fields[12] ?? ""),
        normalBonus: parseIBAwards(fields[13] ?? ""),
        cny: Number.parseInt(fields[8] ?? "", 10) || 0,
      });
    }
  }

  static loadDefault(): FreeIBItemCatalog {
    FreeIBItemCatalog.#default ??= new FreeIBItemCatalog(
      readFileSync(
        path.resolve(process.cwd(), "resources", "shop/purchaseib.txt"),
        "utf8",
      ),
    );
    return FreeIBItemCatalog.#default;
  }

  item(id: number): FreeIBItem | undefined {
    return this.#items.get(id);
  }

  items(): FreeIBItem[] {
    return [...this.#items.values()];
  }
}
