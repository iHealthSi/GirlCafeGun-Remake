/**
 * Progress modes: how the products that the original game sold for real money
 * are paid for. The player picks one mode per save, once (LuaCall 9610 from the
 * patched client, release/client/patch_progress_mode.py); only the save editor
 * changes it later (tools/remake/save_edit.py).
 *
 * - f2p (Free to play): no real-money product is sold.
 * - monthly (Monthly budget): a real-money product costs its CNY price in yen
 *   (money 95). The server mails ¥1000 on the pick day of every month (the
 *   last day of a shorter month). Ended limited packs are sold too.
 * - whale (Whale): a real-money product costs WHALE_COINS_PER_CNY Earth Coins
 *   per CNY, less the Earth Coins inside it, which it then does not give. A
 *   pack whose price comes out at 0 or less is free. Packs that the original
 *   game sold without a limit are once per game month.
 *
 * The client reads the mode from task 42/PROGRESS_MODE_TASK_ID (1, 2 or 3;
 * 0 = not picked: the client opens the picker and blocks play).
 */
import type { BaseAward } from "./chapter-config.js";
import { dailySignUpOperationalDate } from "./daily-sign-up-data.js";

export type ProgressMode = "f2p" | "monthly" | "whale";

export const PROGRESS_MODES: readonly ProgressMode[] = ["f2p", "monthly", "whale"];
export const PROGRESS_MODE_CODE: Readonly<Record<ProgressMode, number>> = {
  f2p: 1,
  monthly: 2,
  whale: 3,
};

/** LuaCall of the patched client's mode picker: tbParam { nMode } -> { nRet, nMode }. */
export const LUA_COMMAND_PROGRESS_MODE = 9610;

/** Task group 42 (IBLogic's group), id 900: the mode code for the client. */
export const PROGRESS_MODE_TASK_GROUP = 42;
export const PROGRESS_MODE_TASK_ID = 900;
export function makeProgressModeTaskId(): number {
  return (PROGRESS_MODE_TASK_GROUP << 16) | PROGRESS_MODE_TASK_ID;
}

export interface ProgressState {
  mode: ProgressMode;
  /** Game day (04:00 UTC+8) the mode was picked; its day of month is the yen pay day. */
  since: string;
  /** Monthly: the last pay date mailed (yyyy-mm-dd). */
  allowanceThrough?: string;
}

// ---------------------------------------------------------------- yen (Monthly budget)

/** Money id of the yen wallet (MoneyDef row 95 that the client recipe adds). */
export const MONEY_YEN = 95;
/** ItemList row 15-200-1-1 (ItemNormalCoinAuto, ExtParam2 95) carries yen in mail. */
export const YEN_ITEM_DETAIL = 200;
export const YEN_ALLOWANCE = 1000;
export const YEN_ALLOWANCE_AWARD: BaseAward = [
  15,
  YEN_ITEM_DETAIL,
  1,
  1,
  YEN_ALLOWANCE,
];

/** ui.Error keys that the client recipe adds: not enough yen, not sold in this mode. */
export const IB_SHOP_ERROR_NOT_ENOUGH_YEN = 20901;
export const IB_SHOP_ERROR_NOT_IN_MODE = 20903;

// ---------------------------------------------------------------- Earth Coins (Whale)

/**
 * Earth Coins per CNY: the largest Earth Coin pack (Purchase/PurchaseIB.txt Id 7)
 * sells 6480 coins for 648 CNY; its first-buy and repeat bonuses are left out.
 */
export const WHALE_COINS_PER_CNY = 10;

/** AutoUse classes that pay Earth Coins (ExtParam1 coins each; item/autouse.txt). */
export const EARTH_COIN_CLASSES: ReadonlySet<string> = new Set([
  "ItemFreeDiamondAuto",
  "ItemPayDiamondAuto",
  "IBAndroidDiamondAuto",
  "IBIosDiamondAuto",
]);

/** Whale price of a product: CNY x 10 less the Earth Coins it holds, never below 0. */
export function whalePrice(cny: number, earthCoins: number): number {
  return Math.max(0, cny * WHALE_COINS_PER_CNY - earthCoins);
}

// ---------------------------------------------------------------- monthly allowance

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * The yen pay dates due: one per month on the day of month of `since` (the last
 * day of a shorter month), from `since` itself up to `today`, after `through`.
 */
export function dueAllowanceDates(
  since: string,
  through: string | undefined,
  today: string,
): string[] {
  const [startYear, startMonth, payDay] = since.split("-").map(Number);
  const [endYear, endMonth] = today.split("-").map(Number);
  if (!startYear || !startMonth || !payDay || !endYear || !endMonth) return [];
  const dates: string[] = [];
  let year = startYear;
  let month = startMonth;
  while (year < endYear || (year === endYear && month <= endMonth)) {
    const day = Math.min(payDay, lastDayOfMonth(year, month));
    const date = `${year}-${pad(month)}-${pad(day)}`;
    if (date >= since && date <= today && (!through || date > through))
      dates.push(date);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return dates;
}

export function progressModeOf(value: unknown): ProgressMode | null {
  return PROGRESS_MODES.includes(value as ProgressMode)
    ? (value as ProgressMode)
    : null;
}

export function progressModeFromCode(code: unknown): ProgressMode | null {
  const entry = Object.entries(PROGRESS_MODE_CODE).find(([, value]) => value === code);
  return entry ? (entry[0] as ProgressMode) : null;
}

export function progressToday(now: number): string {
  return dailySignUpOperationalDate(now);
}
