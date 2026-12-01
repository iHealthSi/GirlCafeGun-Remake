/**
 * Day-by-day recruit plans of the event page: the plan is bought once, then
 * every login day opens one more day's reward. The original game sold each
 * plan as a real-money gift pack; offline the plan costs Earth Coins.
 *
 * Client (0.1.3 lua.u): RecruitKRLogic.lua, UI_RecruitKR.lua, UI_RecruitCommon.lua.
 * - Table NormalActivity/TenDaysRecruit.txt, one row per day: Id (event page
 *   activity), Day, Reward, GiftId (PurchaseIBShop pack) and the task ids in
 *   group 73 (RecruitKRLogic.Group): BuyFlagTask, BuyTimeTask, AwardFlagTask.
 * - Bought: task (73, BuyFlagTask) is not 0 (RecruitKRLogic:GetBuyFlag).
 * - Day state (RecruitKRLogic:GetAwardFlag): 0 locked, 1 claimable (the screen
 *   shows Collect), 2 claimed (UI_RecruitKR:UpdateRewards). From AwardFlagTask
 *   220 (RecruitKRLogic.nTaskLastOpTime) up, one task holds two bits per day:
 *   LoadBits(value, (day - 1) % 16 * 2, (day - 1) % 16 * 2 + 1). Below 220
 *   each day has its own task, AwardFlagTask + day - 1.
 * - Claim: LuaCall 386 RecruitActivity_Award {nId, nIdx, bGetAll}; the reply
 *   (RecruitKRLogic:OnServerAward) reads Error, tbAward and nIdx.
 * - The reply to LuaCall 387 RecruitActivity_Buy (RecruitKRLogic:OnServerBuy)
 *   redraws an open plan screen; the server sends it after a purchase.
 *
 * Day rule [INFER]: no client file holds it. The plan text says "log in for a
 * total of 15 days", so the purchase opens day 1 and every later game day
 * (04:00 UTC+8, dailySignUpOperationalDate) on which the player logs in opens
 * the next day.
 *
 * Price: the Earth Coin Pool (Purchase/PurchaseIB.txt rows 2-7) sells 10 Earth
 * Coins per CNY: 6, 30, 98, 198, 328, 648 CNY give ServerItem1
 * 14-1-2-1 (IBAndroidDiamondAuto) x 60, 300, 980, 1980, 3280, 6480. Its
 * first-purchase double and later bonus are not counted. A plan costs its pack's
 * CNY price (PurchaseIBShop Cost) times 10, paid with free Earth Coins first
 * (money 3, then 12), as the shop does. The client recipe
 * release/client/patch_escort_plan.py writes the same price into the pack row.
 *
 * resources/activity/tendaysrecruit.txt is a byte-exact copy of the 0.1.3
 * release table (resources/activity/provenance.json).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { BaseAward } from "./chapter-config.js";

export const RECRUIT_PLAN_TASK_GROUP = 73;
/** RecruitKRLogic.nTaskLastOpTime: from this AwardFlagTask up, two bits per day. */
export const RECRUIT_PLAN_BIT_FLAGS_FROM = 220;
export const LUA_COMMAND_RECRUIT_PLAN_AWARD = 386;
export const LUA_COMMAND_RECRUIT_PLAN_BUY = 387;

/** Earth Coins per CNY in the Earth Coin Pool (see the file comment). */
export const EARTH_COINS_PER_YEN = 10;

/**
 * Plans on sale: PurchaseIBShop pack id -> its Cost in CNY. Pack 131 (新人招募计划,
 * the "Escort Plan" tab, activity 149) is the only plan pack without an
 * EndTime; the packs of activities 233, 244 and 268 (244, 258, 284) ended.
 */
export const RECRUIT_PLAN_PACK_YEN: ReadonlyMap<number, number> = new Map([[131, 128]]);

export type RecruitDayFlag = 0 | 1 | 2;

export interface RecruitPlanDay {
  readonly day: number;
  readonly awards: readonly BaseAward[];
}

export interface RecruitPlan {
  /** Event page activity id (TenDaysRecruit Id). */
  readonly id: number;
  readonly packId: number;
  /** Earth Coins. */
  readonly cost: number;
  readonly buyFlagTask: number;
  readonly buyTimeTask: number;
  readonly awardFlagTask: number;
  /** In Day order. */
  readonly days: readonly RecruitPlanDay[];
}

function rows(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/);
  const header = (lines[2] ?? "").split("\t");
  return lines
    .slice(3)
    .map((line) => line.split("\t"))
    .filter((fields) => /^\d+$/.test(fields[0] ?? ""))
    .map((fields) =>
      Object.fromEntries(header.map((name, i) => [name, fields[i] ?? ""])),
    );
}

/** Parse2ItemList: "[g-d-p-l-n,g-d-p-l-n]". */
function parseRewards(text: string): BaseAward[] {
  return text
    .replace(/^\[|\]$/g, "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "")
    .map((entry) => {
      const values = entry.split("-").map(Number);
      if (values.length !== 5 || !values.every(Number.isSafeInteger))
        throw new Error(`Bad TenDaysRecruit reward: ${entry}`);
      return values as unknown as BaseAward;
    });
}

function integer(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed !== 0 ? parsed : fallback;
}

export function makeRecruitPlanTaskId(taskId: number): number {
  return (RECRUIT_PLAN_TASK_GROUP << 16) | taskId;
}

export class RecruitPlanCatalog {
  static #default: RecruitPlanCatalog | undefined;
  readonly #plans = new Map<number, RecruitPlan>();
  readonly #byPack = new Map<number, RecruitPlan>();

  /** @param tenDaysRecruit text of NormalActivity/TenDaysRecruit.txt */
  constructor(tenDaysRecruit: string) {
    const grouped = new Map<number, Record<string, string>[]>();
    for (const row of rows(tenDaysRecruit)) {
      const id = Number(row.Id);
      grouped.set(id, [...(grouped.get(id) ?? []), row]);
    }
    for (const [id, dayRows] of grouped) {
      // RecruitKRLogic:LoadConfig keeps the last non-zero value of each column
      // (BuyFlagTask defaults to 200, BuyTimeTask to 220, AwardFlagTask to 201).
      let packId = 0;
      let buyFlagTask = 200;
      let buyTimeTask = 220;
      for (const row of dayRows) {
        packId = integer(row.GiftId, packId);
        buyFlagTask = integer(row.BuyFlagTask, buyFlagTask);
        buyTimeTask = integer(row.BuyTimeTask, buyTimeTask);
      }
      const yen = RECRUIT_PLAN_PACK_YEN.get(packId);
      if (yen === undefined) continue;
      const days = dayRows
        .map((row) => ({
          day: Number(row.Day),
          awards: parseRewards(row.Reward ?? ""),
          awardFlagTask: integer(row.AwardFlagTask, 201),
        }))
        .sort((a, b) => a.day - b.day);
      const awardFlagTasks = new Set(days.map((day) => day.awardFlagTask));
      // One award task for the whole plan: the two-bit form holds 16 days.
      if (awardFlagTasks.size !== 1)
        throw new Error(`Recruit plan ${id}: more than one AwardFlagTask`);
      const awardFlagTask = days[0]!.awardFlagTask;
      if (
        awardFlagTask >= RECRUIT_PLAN_BIT_FLAGS_FROM &&
        days.some(({ day }) => day < 1 || day > 16)
      )
        throw new Error(`Recruit plan ${id}: a day outside 1-16`);
      const plan: RecruitPlan = {
        id,
        packId,
        cost: yen * EARTH_COINS_PER_YEN,
        buyFlagTask,
        buyTimeTask,
        awardFlagTask,
        days: days.map(({ day, awards }) => ({ day, awards })),
      };
      this.#plans.set(id, plan);
      this.#byPack.set(packId, plan);
    }
  }

  static loadDefault(): RecruitPlanCatalog {
    RecruitPlanCatalog.#default ??= new RecruitPlanCatalog(
      readFileSync(
        path.resolve(process.cwd(), "resources", "activity", "tendaysrecruit.txt"),
        "utf8",
      ),
    );
    return RecruitPlanCatalog.#default;
  }

  plan(activityId: number): RecruitPlan | undefined {
    return this.#plans.get(activityId);
  }

  planForPack(packId: number): RecruitPlan | undefined {
    return this.#byPack.get(packId);
  }

  plans(): RecruitPlan[] {
    return [...this.#plans.values()];
  }
}

export function recruitPlanBought(
  taskValues: Readonly<Record<string, number>>,
  plan: RecruitPlan,
): boolean {
  return (taskValues[String(makeRecruitPlanTaskId(plan.buyFlagTask))] ?? 0) !== 0;
}

function dayFlagSlot(
  plan: RecruitPlan,
  day: number,
): { taskId: string; shift: number } {
  const offset = day - 1;
  if (plan.awardFlagTask < RECRUIT_PLAN_BIT_FLAGS_FROM)
    return {
      taskId: String(makeRecruitPlanTaskId(plan.awardFlagTask + offset)),
      shift: -1,
    };
  return {
    taskId: String(makeRecruitPlanTaskId(plan.awardFlagTask)),
    shift: (offset % 16) * 2,
  };
}

export function recruitDayFlag(
  taskValues: Readonly<Record<string, number>>,
  plan: RecruitPlan,
  day: number,
): RecruitDayFlag {
  const { taskId, shift } = dayFlagSlot(plan, day);
  const value = taskValues[taskId] ?? 0;
  const flag = shift < 0 ? value : (value >>> shift) & 3;
  return (flag === 1 || flag === 2 ? flag : 0) as RecruitDayFlag;
}

export function setRecruitDayFlag(
  taskValues: Record<string, number>,
  plan: RecruitPlan,
  day: number,
  flag: RecruitDayFlag,
): void {
  const { taskId, shift } = dayFlagSlot(plan, day);
  if (shift < 0) {
    taskValues[taskId] = flag;
    return;
  }
  const value = taskValues[taskId] ?? 0;
  taskValues[taskId] = ((value & ~(3 << shift)) | (flag << shift)) >>> 0;
}

/** Task ids the server owns for a plan (the client may not write them). */
export function recruitPlanServerTasks(plan: RecruitPlan): number[] {
  const award =
    plan.awardFlagTask < RECRUIT_PLAN_BIT_FLAGS_FROM
      ? plan.days.map(({ day }) => plan.awardFlagTask + day - 1)
      : [plan.awardFlagTask];
  return [plan.buyFlagTask, plan.buyTimeTask, ...award];
}
