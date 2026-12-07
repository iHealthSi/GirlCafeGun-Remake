import { readFileSync } from "node:fs";
import path from "node:path";

import { baseAward, integer, type BaseAward } from "./chapter-config.js";
import { dailySignUpOperationalDate } from "./daily-sign-up-data.js";

// Co-op stages (Pvp/Levels.txt) played alone. The client sends these as
// LuaCall sCmd values; the numbers are ours, no client file fixes them. [INFER]
export const LUA_COMMAND_COOP_ENTER = 9601;
export const LUA_COMMAND_COOP_PASS = 9602;
export const LUA_COMMAND_COOP_FAIL = 9603;

/** Client task group 38 (PvpCommon, pvpcommon.lua). */
export const COOP_TASK_GROUP = 38;

export const COOP_ERROR_UNKNOWN_STAGE = 1;
export const COOP_ERROR_LOCKED = 2;
export const COOP_ERROR_VIGOUR = 3;
export const COOP_ERROR_NO_RUN = 4;

export interface CoopSoloLevel {
  id: number;
  diff: number;
  type: number;
  vigour: number;
  masterExp: number;
  cardExp: number;
  /** Bonus runs a day (the screen shows `Times - used`). */
  times: number;
  randDropNum: number;
  firstAwards: BaseAward[];
  fixedAwards: Array<{ award: BaseAward; rate: number }>;
  randomAwards: Array<{ award: BaseAward; weight: number }>;
  dailyAwards: BaseAward[];
}

export interface CoopSoloRun {
  id: number;
  diff: number;
  formationId: number;
  startedAt: number;
  /**
   * Main cards of the team at Enter: the pass counts as one Coordinated Attack
   * clear for the Oath (PvpFight tasks). A run saved before this field existed
   * counts for nothing there.
   */
  cardGuids?: number[];
}

export interface CoopSoloState {
  /** 04:00 Asia/Shanghai day of the last bonus-run reset. */
  day: string;
  run: CoopSoloRun | null;
}

export interface CoopSoloPlayer {
  taskValues: Record<string, number>;
  money: Array<{ id: number; count: number }>;
  coopSolo?: CoopSoloState;
}

const VIGOUR_MONEY_ID = 1;

export function coopTaskId(taskId: number): string {
  return String((COOP_TASK_GROUP << 16) | taskId);
}
export const coopDifficultyTaskId = (id: number): string => coopTaskId(1 + id);
export const coopBonusTaskId = (id: number): string => coopTaskId(101 + id);
/** pvpcommon.lua: SetBits(0, Id, 0, 8) then SetBits(id, Diff, 9, 15). */
export const coopPassTaskId = (id: number, diff: number): string =>
  coopTaskId(1000 + ((id & 0xff) | (diff << 9)));

/**
 * Award lists of Pvp/Levels.txt put every item inside one bracket pair,
 * `[g-d-p-l-n-...,g-d-p-l-n-...]` (map/chapter.txt uses one pair per item).
 */
function parseItems(value: string | undefined): number[][] {
  return [...(value ?? "").matchAll(/\d+(?:-\d+){4,}/g)].map((match) =>
    match[0].split("-").map(Number),
  );
}

export class CoopSoloCatalog {
  readonly #levels = new Map<string, CoopSoloLevel>();
  readonly #highest = new Map<number, number>();

  constructor(contents: string) {
    const lines = contents.split(/\r?\n/);
    const headers = lines[2]?.split("\t") ?? [];
    for (const line of lines.slice(3)) {
      if (!line.trim()) continue;
      const values = line.split("\t");
      const row = Object.fromEntries(
        headers.map((header, index) => [header, values[index] ?? ""]),
      );
      const id = integer(row.Id);
      const diff = integer(row.Diff);
      if (id <= 0 || diff <= 0) continue;
      this.#levels.set(`${id}:${diff}`, {
        id,
        diff,
        type: integer(row.Type),
        vigour: integer(row.Vigour),
        masterExp: integer(row.MasterExp),
        cardExp: integer(row.CardExp),
        times: integer(row.Times),
        randDropNum: integer(row.RandDropNum),
        firstAwards: parseItems(row.FirstAward).map(baseAward),
        fixedAwards: parseItems(row.FixAward).map((award) => ({
          award: baseAward(award),
          rate: award[5] ?? 10_000,
        })),
        randomAwards: parseItems(row.RandomAward).map((award) => ({
          award: baseAward(award),
          weight: award[5] ?? 0,
        })),
        dailyAwards: parseItems(row.DailyFixAward).map(baseAward),
      });
      this.#highest.set(id, Math.max(this.#highest.get(id) ?? 0, diff));
    }
  }

  static #default: CoopSoloCatalog | undefined;

  static loadDefault(): CoopSoloCatalog {
    CoopSoloCatalog.#default ??= new CoopSoloCatalog(
      readFileSync(path.resolve(process.cwd(), "resources/pvp/levels.txt"), "utf8"),
    );
    return CoopSoloCatalog.#default;
  }

  get(id: number, diff: number): CoopSoloLevel | null {
    return this.#levels.get(`${id}:${diff}`) ?? null;
  }

  highestDifficulty(id: number): number {
    return this.#highest.get(id) ?? 0;
  }

  get size(): number {
    return this.#levels.size;
  }
}

export function coopOperationalDate(now = Date.now()): string {
  return dailySignUpOperationalDate(now);
}

/**
 * Bonus runs (task 101+Id, shown as `Times - value`) reset at the 04:00
 * Asia/Shanghai boundary. [INFER] The client shows the value but sends no
 * reset call, and no official server is left to copy.
 * Returns true when a task value changed.
 */
export function reconcileCoopSoloDay(
  player: CoopSoloPlayer,
  now = Date.now(),
): boolean {
  const today = coopOperationalDate(now);
  const state = (player.coopSolo ??= { day: today, run: null });
  if (state.day === today) return false;
  state.day = today;
  let changed = false;
  // PvpCommon.TaskTimeIds = {101, 200}: the client reads 101 + Id only inside that range.
  for (let id = 0; id <= 99; id++) {
    const key = coopBonusTaskId(id);
    if ((player.taskValues[key] ?? 0) !== 0) {
      player.taskValues[key] = 0;
      changed = true;
    }
  }
  // The daily "clear any stage" missions of the online event pages (type 125 or 258,
  // DailyAchievementList of ActivityTemplate5; task group 18 = ACTIVITY_ACHIEVEMENT_TASK_GROUP):
  // progress and claim mark go back to 0 at the same boundary.
  for (const id of ONLINE_EVENT_DAILY_MISSIONS) {
    const key = String((18 << 16) | id);
    if ((player.taskValues[key] ?? 0) !== 0) {
      player.taskValues[key] = 0;
      changed = true;
    }
  }
  return changed;
}

/** Page 42, 51, 77, 228 and 265: missions 801, 911, 1420, 4335 and 4435. */
export const ONLINE_EVENT_DAILY_MISSIONS: readonly number[] = [
  801, 911, 1420, 4335, 4435,
];

export function coopOpenDifficulty(player: CoopSoloPlayer, id: number): number {
  return Math.max(1, player.taskValues[coopDifficultyTaskId(id)] ?? 0);
}

export function coopVigour(player: CoopSoloPlayer): number {
  return player.money.find(({ id }) => id === VIGOUR_MONEY_ID)?.count ?? 0;
}

/**
 * Enter checks. [INFER] No open-day check: the client checks the week day with
 * the phone clock (card gcg2#76), the server only logs it.
 */
export function checkCoopEnter(
  catalog: CoopSoloCatalog,
  player: CoopSoloPlayer,
  id: number,
  diff: number,
): { level: CoopSoloLevel } | { error: number } {
  const level = catalog.get(id, diff);
  if (!level || (level.type !== 1 && level.type !== 2)) {
    return { error: COOP_ERROR_UNKNOWN_STAGE };
  }
  if (diff > coopOpenDifficulty(player, id)) return { error: COOP_ERROR_LOCKED };
  if (coopVigour(player) < level.vigour) return { error: COOP_ERROR_VIGOUR };
  return { level };
}

export interface CoopSoloRoll {
  awards: BaseAward[];
  firstClear: boolean;
  dailyApplied: boolean;
}

/** Awards of one pass. `random` returns a number in [0, 1). */
export function rollCoopAwards(
  level: CoopSoloLevel,
  player: CoopSoloPlayer,
  random: () => number = Math.random,
): CoopSoloRoll {
  const awards: BaseAward[] = [];
  const firstClear =
    (player.taskValues[coopPassTaskId(level.id, level.diff)] ?? 0) === 0;
  if (firstClear) awards.push(...level.firstAwards.map((a) => [...a] as BaseAward));
  for (const { award, rate } of level.fixedAwards) {
    if (rate >= 10_000 || random() * 10_000 < rate) awards.push([...award]);
  }
  const total = level.randomAwards.reduce(
    (sum, { weight }) => sum + Math.max(0, weight),
    0,
  );
  for (let draw = 0; draw < level.randDropNum && total > 0; draw++) {
    let roll = random() * total;
    for (const { award, weight } of level.randomAwards) {
      roll -= Math.max(0, weight);
      if (roll < 0) {
        awards.push([...award]);
        break;
      }
    }
  }
  const dailyApplied =
    (player.taskValues[coopBonusTaskId(level.id)] ?? 0) < level.times;
  if (dailyApplied) awards.push(...level.dailyAwards.map((a) => [...a] as BaseAward));
  return { awards, firstClear, dailyApplied };
}

/** Sum awards that share genre, detail, particular and level. */
export function mergeAwards(awards: readonly BaseAward[]): BaseAward[] {
  const merged = new Map<string, BaseAward>();
  for (const award of awards) {
    const key = award.slice(0, 4).join(":");
    const existing = merged.get(key);
    if (existing) existing[4] += award[4];
    else merged.set(key, [...award]);
  }
  return [...merged.values()];
}
