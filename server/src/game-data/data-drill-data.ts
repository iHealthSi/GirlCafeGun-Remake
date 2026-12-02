import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Data Drill, the client's Challenge tower (`ActivitiesLogic.ActivityType.Challenge`
 * = 6, screen `UI_ChallengeTower`). Tables: `resources/challenge/` (see its
 * provenance.json). The rules follow the C# build (`ChallengeTowerFeature.cs`,
 * `ChallengeRuns.cs`, `ChallengeScores.cs`, `ChallengeDaily.cs`); the original
 * server is gone, so every rule the client does not show is marked `[INFER]`.
 *
 * Calendar (the client recipe `patch_data_drill.py` uses the same numbers):
 * the 349 week rows of `ChallengeTower.txt` end on 2026-06-29, so offline the
 * rows repeat. Week w starts at ANCHOR + (w - 1) * WEEK; the content row is
 * ((w - 1) mod rows) + 1. There is no respite: the original closed Monday 04:00
 * to Tuesday 04:00, offline it is open all week.
 */

export const LUA_COMMAND_GET_TOWER = 53;
export const LUA_COMMAND_ENTER_TOWER = 54;
export const LUA_COMMAND_PASS_TOWER = 55;
export const LUA_COMMAND_FAIL_TOWER = 56;
export const LUA_COMMAND_CHALLENGE_AWARD_SOME = 206;
export const LUA_COMMAND_CHALLENGE_EXIT_SAVE = 207;
/** ActivitiesLogic.ActivityType.Challenge (ActivitiesLogic.lua:32). */
export const DATA_DRILL_ACTIVITY_TYPE = 6;

/** 2019-10-22 04:00 UTC+8, the first Tuesday of the original schedule. */
export const DATA_DRILL_ANCHOR = 1_571_688_000;
export const DATA_DRILL_WEEK = 604_800;

export const DATA_DRILL_TASK_GROUP = 9;
export const DATA_DRILL_TRIES_TASK = 45_900;
export const DATA_DRILL_TOTAL_TASK = 45_901;
export const DATA_DRILL_CLAIMED_TASK = 45_906;
export const DATA_DRILL_PROGRESS_BASE = 45_000;
export const DATA_DRILL_SCORE_BASE = 46_000;
export const DATA_DRILL_DETAIL_BASE = 47_000;

/** ActivitiesLogic.tbErrorCode. */
export const DATA_DRILL_ERROR_LOCK = 1;
export const DATA_DRILL_ERROR_INVALID = 2;
export const DATA_DRILL_ERROR_NOT_OPEN = 3;
export const DATA_DRILL_ERROR_FORMATION = 10;
export const DATA_DRILL_ERROR_EXHAUST = 11;

export const NO_NEXT_GOAL = 9_999_999_999;

export type DataDrillAward = [number, number, number, number, number];

export function dataDrillTaskId(task: number): number {
  return (DATA_DRILL_TASK_GROUP << 16) | task;
}

export interface DataDrillSeason {
  /** Cycle number w, 1 for the week that began at ANCHOR. */
  week: number;
  /** Content row r of ChallengeTower.txt; the tower id the client sends. */
  row: number;
  begin: number;
  end: number;
}

/** Season of the unix second `now`. Never before week 1. */
export function dataDrillSeason(now: number, rowCount: number): DataDrillSeason {
  const week = Math.max(1, Math.floor((now - DATA_DRILL_ANCHOR) / DATA_DRILL_WEEK) + 1);
  const begin = DATA_DRILL_ANCHOR + (week - 1) * DATA_DRILL_WEEK;
  return {
    week,
    row: ((week - 1) % rowCount) + 1,
    begin,
    end: begin + DATA_DRILL_WEEK,
  };
}

/** Game day index; the day turns at 04:00 UTC+8 (C# ChallengeDaily.Day). */
export function dataDrillDay(now: number): number {
  return Math.floor((now + 4 * 3600) / 86_400);
}

// ---------------------------------------------------------------- tables

interface Table {
  rows: Record<string, string>[];
}

function readTable(file: string): Table {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const header = (lines[2] ?? "").split("\t");
  const rows: Record<string, string>[] = [];
  for (const line of lines.slice(3)) {
    const cells = line.split("\t");
    if (!/^\d+$/.test(cells[0] ?? "")) continue;
    const row: Record<string, string> = {};
    header.forEach((name, index) => {
      if (name) row[name] = cells[index] ?? "";
    });
    rows.push(row);
  }
  return { rows };
}

const numbers = (value: string): number[] =>
  [...value.matchAll(/\d+/g)].map((match) => Number(match[0]));

function awardTuples(value: string): DataDrillAward[] {
  const result: DataDrillAward[] = [];
  for (const match of value.matchAll(/(\d+)-(\d+)-(\d+)-(\d+)-(\d+)/g)) {
    const tuple = match.slice(1, 6).map(Number) as DataDrillAward;
    if (tuple.every((entry) => entry > 0)) result.push(tuple);
  }
  return result;
}

export interface DataDrillLevel {
  id: number;
  extend: number;
  previous: number[];
  firstAward: DataDrillAward[];
  maxScore: number;
  time: number;
  offset: number;
}

export interface DataDrillNode {
  id: number;
  zone: number;
  levels: number[];
}

export interface DataDrillReward {
  goal: number;
  awards: DataDrillAward[];
}

const DAMAGE_COLUMNS = [
  "PassDamage",
  "Damage60",
  "Damage80",
  "Damage90",
  "Damage95",
  "MaxDamage",
] as const;

export class DataDrillCatalog {
  attackTimes = 3;
  /** ChallengeTower.txt: row id -> its three node ids. */
  rows = new Map<number, number[]>();
  nodes = new Map<number, DataDrillNode>();
  levels = new Map<number, DataDrillLevel>();
  /** Column -> one list per ExtendParam type -> one value per level position. */
  damage = new Map<string, number[][]>();
  rewards: DataDrillReward[] = [];

  static #default: DataDrillCatalog | undefined;

  static loadDefault(): DataDrillCatalog {
    DataDrillCatalog.#default ??= DataDrillCatalog.load(
      path.resolve(process.cwd(), "resources/challenge"),
    );
    return DataDrillCatalog.#default;
  }

  static load(root: string): DataDrillCatalog {
    const catalog = new DataDrillCatalog();
    const read = (name: string): Table => readTable(path.join(root, name));
    catalog.attackTimes =
      Number(read("challengetowertotal.txt").rows[0]?.AttackTimes) || 3;
    for (const row of read("challengetower.txt").rows) {
      catalog.rows.set(Number(row.ID), [
        Number(row.NodeID1),
        Number(row.NodeID2),
        Number(row.NodeID3),
      ]);
    }
    for (let id = 1; id <= catalog.rows.size; id++) {
      if (!catalog.rows.has(id))
        throw new Error(`Data Drill week row ${id} is missing`);
    }
    if (catalog.rows.size === 0) throw new Error("Data Drill has no week rows");
    for (const row of read("challengetowernode.txt").rows) {
      catalog.nodes.set(Number(row.ChallengeTowerId), {
        id: Number(row.ChallengeTowerId),
        zone: Number(row.WarZone),
        levels: numbers(row.ContainLevel ?? ""),
      });
    }
    for (const row of read("challengetowerlevel.txt").rows) {
      catalog.levels.set(Number(row.LevelId), {
        id: Number(row.LevelId),
        extend: Number(row.ExtendParam) || 1,
        previous: numbers(row.PreLevelId ?? "").filter((entry) => entry > 0),
        firstAward: awardTuples(row.FirstAward ?? ""),
        maxScore: Number(row.MaxScore) || 0,
        time: Number(row.LevelTime) || 0,
        offset: Number(row.CalcScoreTime) || 0,
      });
    }
    const zone = read("challengetowerwarzone.txt").rows.find(
      (row) => Number(row.Id) === 3,
    );
    if (zone) {
      for (const column of DAMAGE_COLUMNS) {
        catalog.damage.set(
          column,
          (zone[column] ?? "").split(";").map((group) => numbers(group)),
        );
      }
    }
    catalog.rewards = read("challengepointreward.txt")
      .rows.map((row) => ({
        goal: Number(row.Goal),
        awards: awardTuples(row.Rewards ?? ""),
      }))
      .sort((a, b) => a.goal - b.goal);
    return catalog;
  }

  get rowCount(): number {
    return this.rows.size;
  }

  /** Task offset of a level: slot of its node in the week row (1..3) * 100 + position (1-based). */
  levelIndex(row: number, nodeId: number, levelId: number): number | null {
    const nodes = this.rows.get(row);
    const slot = nodes?.indexOf(nodeId) ?? -1;
    const position = this.nodes.get(nodeId)?.levels.indexOf(levelId) ?? -1;
    return slot < 0 || position < 0 ? null : (slot + 1) * 100 + position + 1;
  }

  nextGoal(total: number): number {
    return this.rewards.find((reward) => reward.goal > total)?.goal ?? NO_NEXT_GOAL;
  }
}

// ---------------------------------------------------------------- score

export type ScoreStatus = "unavailable" | "invalid" | "available";

export interface DataDrillScore {
  status: ScoreStatus;
  score: number;
  detail: number;
}

const RATES = [0, 0.5, 0.6, 0.8, 0.9, 0.95, 1];

const round = (value: number): number => Math.floor(value + 0.5);

function stat(stats: Record<string, unknown>, key: string): number | null {
  const value = stats[key];
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

/**
 * Port of C# ChallengeScores.Evaluate, all five branches, rounding floor(x + 0.5).
 * `stats` is the client's tbExtraParam (ActivitiesLogic:CalculationChallengeScore;
 * `enemyMaxHp` is added by patch_data_drill.py).
 */
export function evaluateDataDrillScore(
  catalog: DataDrillCatalog,
  nodeId: number,
  levelId: number,
  stats: Record<string, unknown>,
  passed: boolean,
  teamSize: number,
): DataDrillScore {
  const none = (status: ScoreStatus): DataDrillScore => ({
    status,
    score: 0,
    detail: 0,
  });
  const level = catalog.levels.get(levelId);
  const node = catalog.nodes.get(nodeId);
  if (!level || level.maxScore <= 0 || level.time <= 0 || !node)
    return none("unavailable");
  const position = node.levels.indexOf(levelId);
  if (position < 0) return none("invalid");
  const has = (key: string): boolean => Object.hasOwn(stats, key);

  if (node.zone === 3) {
    const damage = stat(stats, "nDamage");
    if (damage === null) return none("invalid");
    const points = [0];
    for (const column of DAMAGE_COLUMNS) {
      const value = catalog.damage.get(column)?.[level.extend - 1]?.[position];
      if (
        value === undefined ||
        level.extend < 1 ||
        value <= points[points.length - 1]!
      ) {
        return none("unavailable");
      }
      points.push(value);
    }
    let rate = 1;
    for (let i = 1; i < points.length; i++) {
      if (damage < points[i]!) {
        rate =
          RATES[i - 1]! +
          ((damage - points[i - 1]!) / (points[i]! - points[i - 1]!)) *
            (RATES[i]! - RATES[i - 1]!);
        break;
      }
    }
    return {
      status: "available",
      score: round(level.maxScore * rate),
      detail: Math.min(Math.trunc(damage), 2_147_483_647),
    };
  }
  if (node.zone === 1 && passed && level.offset === 0) {
    if (!has("leftTime")) return none("unavailable");
    const left = stat(stats, "leftTime");
    if (left === null || left > level.time) return none("invalid");
    return {
      status: "available",
      score: round(level.maxScore * (0.5 + left / level.time / 2)),
      detail: Math.ceil(level.time - left),
    };
  }
  if (node.zone === 1 && !passed && level.offset === 0) {
    // The client overwrites maxHp with the TEAM's HP; enemyMaxHp carries the enemy's.
    if (!has("enemyMaxHp") || !has("nDamage")) return none("unavailable");
    const maximum = stat(stats, "enemyMaxHp");
    const damage = stat(stats, "nDamage");
    if (maximum === null || maximum <= 0 || damage === null) return none("invalid");
    return {
      status: "available",
      score: round((level.maxScore * (Math.min(damage, maximum) / maximum)) / 2),
      detail: 0,
    };
  }
  if (node.zone === 2 && level.extend === 4 && level.offset === 0) {
    // EX level: kill points, already halved by the client on a loss.
    if (!has("monPoint")) return none("unavailable");
    const points = stat(stats, "monPoint");
    if (
      points === null ||
      points > (passed ? level.maxScore : level.maxScore / 2) ||
      (passed ? points : points * 2) % 1 !== 0
    ) {
      return none("invalid");
    }
    return { status: "available", score: round(points), detail: 0 };
  }
  if (node.zone === 2 && level.extend !== 4 && level.offset === 0) {
    const keys = ["leftTime", "leftHp", "leftShd", "maxHp", "mxShd"];
    if (keys.some((key) => !has(key)) || teamSize < 1 || teamSize > 3) {
      return none("unavailable");
    }
    const left = stat(stats, "leftTime");
    const hp = stat(stats, "leftHp");
    const shield = stat(stats, "leftShd");
    const maxHp = stat(stats, "maxHp");
    const maxShield = stat(stats, "mxShd");
    if (
      left === null ||
      left > level.time ||
      hp === null ||
      shield === null ||
      maxHp === null ||
      maxShield === null ||
      maxHp + maxShield <= 0
    ) {
      return none("invalid");
    }
    const state = Math.min(hp + shield, maxHp + maxShield) / (maxHp + maxShield);
    const elapsed = (level.time - left) / level.time;
    return {
      status: "available",
      score: round((((level.maxScore * (elapsed + state)) / 2) * teamSize) / 3),
      detail: round(state * 1000),
    };
  }
  return none("unavailable");
}

// ---------------------------------------------------------------- state

export interface DataDrillPending {
  index: number;
  score: number;
  detail: number;
}

export interface DataDrillRun {
  row: number;
  node: number;
  level: number;
  formation: number;
  teamSize: number;
  /** Set when 55 was settled: a resent 55 gets `reply` again and pays nothing. */
  reply?: Record<string, unknown>;
  pending?: DataDrillPending;
}

export interface DataDrillState {
  /** Cycle number w the scores belong to. */
  cycle: number;
  /** Game day index the tries belong to. */
  day: number;
  run?: DataDrillRun;
}

export interface DataDrillPlayer {
  taskValues: Record<string, number>;
  formations: { id: number; fightCards: { mainCardGuid: number }[] }[];
  dataDrill?: DataDrillState;
}

const isInt = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value);

function validRun(run: unknown): boolean {
  if (typeof run !== "object" || run === null) return false;
  const record = run as Record<string, unknown>;
  return ["row", "node", "level", "formation", "teamSize"].every((key) =>
    isInt(record[key]),
  );
}

/** Drops a malformed state read from disk; the next refresh makes a new one. */
export function reconcileDataDrill(player: DataDrillPlayer): void {
  const state = player.dataDrill as unknown;
  if (state === undefined) return;
  const record = state as Record<string, unknown> | null;
  if (
    typeof record !== "object" ||
    record === null ||
    !isInt(record.cycle) ||
    !isInt(record.day)
  ) {
    delete player.dataDrill;
    return;
  }
  if (record.run !== undefined && !validRun(record.run)) delete record.run;
}

const task = (player: DataDrillPlayer, id: number): number =>
  player.taskValues[String(dataDrillTaskId(id))] ?? 0;

function setTask(player: DataDrillPlayer, id: number, value: number): void {
  player.taskValues[String(dataDrillTaskId(id))] = value;
}

/**
 * Daily and weekly refresh. A new game day (04:00 UTC+8) gives the tries back;
 * a new week clears the level progress (45000+), best scores (46000+), best
 * details (47000+), the total score (45901) and the claimed goal (45906), gives
 * the tries back and drops a pending run. Only forward in time.
 */
export function refreshDataDrill(
  player: DataDrillPlayer,
  nowMs: number,
  catalog: DataDrillCatalog,
): void {
  const now = Math.floor(nowMs / 1000);
  const season = dataDrillSeason(now, catalog.rowCount);
  const day = dataDrillDay(now);
  const state = player.dataDrill;
  if (!state || season.week > state.cycle) {
    for (const [key, value] of Object.entries(player.taskValues)) {
      const id = Number(key);
      const offset = id & 0xffff;
      if (
        id >>> 16 === DATA_DRILL_TASK_GROUP &&
        offset >= DATA_DRILL_PROGRESS_BASE &&
        offset < 48_000 &&
        offset !== DATA_DRILL_TRIES_TASK &&
        value !== 0
      ) {
        player.taskValues[key] = 0;
      }
    }
    setTask(player, DATA_DRILL_TRIES_TASK, catalog.attackTimes);
    player.dataDrill = { cycle: season.week, day: Math.max(day, state?.day ?? 0) };
    return;
  }
  if (day > state.day) {
    setTask(player, DATA_DRILL_TRIES_TASK, catalog.attackTimes);
    state.day = day;
  }
}

// ---------------------------------------------------------------- calls

/** The client sends position arrays; a hole (the nil at 7 of 55) may arrive as an object. */
export function positionalArguments(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (typeof value !== "object" || value === null) return null;
  const result: unknown[] = [];
  for (const [key, entry] of Object.entries(value)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 1 || index > 64) return null;
    result[index - 1] = entry;
  }
  return result;
}

function int(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : -1;
}

interface Target {
  row: number;
  node: number;
  level: number;
  formation: number;
}

function parseTarget(args: unknown[] | null): Target | null {
  if (!args || int(args[0]) !== DATA_DRILL_ACTIVITY_TYPE) return null;
  return {
    row: int(args[1]),
    node: int(args[2]),
    level: int(args[3]),
    formation: int(args[4]),
  };
}

export type DataDrillOutcome =
  { ok: true; reply: Record<string, unknown> } | { ok: false; error: number };

const fail = (error: number): DataDrillOutcome => ({ ok: false, error });

function currentTarget(
  target: Target,
  nowMs: number,
  catalog: DataDrillCatalog,
): { index: number } | { error: number } {
  const season = dataDrillSeason(Math.floor(nowMs / 1000), catalog.rowCount);
  if (target.row !== season.row) return { error: DATA_DRILL_ERROR_NOT_OPEN };
  const index = catalog.levelIndex(target.row, target.node, target.level);
  if (index === null || !catalog.levels.has(target.level)) {
    return { error: DATA_DRILL_ERROR_INVALID };
  }
  return { index };
}

function teamSize(player: DataDrillPlayer, formationId: number): number {
  const formation = player.formations.find((entry) => entry.id === formationId);
  const size = new Set(
    (formation?.fightCards ?? [])
      .map((card) => card.mainCardGuid)
      .filter((guid) => guid > 0),
  ).size;
  return size >= 1 && size <= 3 ? size : 3;
}

/** LuaCall 54. Reply `{tbData: [6, row, node, level]}`. Starts a run; a pending score of an earlier run is dropped. */
export function enterDataDrill(
  player: DataDrillPlayer,
  args: unknown[] | null,
  nowMs: number,
  catalog: DataDrillCatalog,
): DataDrillOutcome {
  refreshDataDrill(player, nowMs, catalog);
  const target = parseTarget(args);
  if (!target) return fail(DATA_DRILL_ERROR_INVALID);
  const found = currentTarget(target, nowMs, catalog);
  if ("error" in found) return fail(found.error);
  const story = args![5] === true;
  if (!story && !player.formations.some((entry) => entry.id === target.formation)) {
    return fail(DATA_DRILL_ERROR_FORMATION);
  }
  const level = catalog.levels.get(target.level)!;
  const node = catalog.nodes.get(target.node)!;
  for (const previous of level.previous) {
    const slot = node.levels.indexOf(previous);
    if (
      slot < 0 ||
      task(
        player,
        DATA_DRILL_PROGRESS_BASE + Math.floor(found.index / 100) * 100 + slot + 1,
      ) <= 0
    ) {
      return fail(DATA_DRILL_ERROR_LOCK);
    }
  }
  if (task(player, DATA_DRILL_TRIES_TASK) <= 0) return fail(DATA_DRILL_ERROR_EXHAUST);
  player.dataDrill!.run = {
    ...target,
    teamSize: teamSize(player, target.formation),
  };
  return {
    ok: true,
    reply: {
      tbData: [DATA_DRILL_ACTIVITY_TYPE, target.row, target.node, target.level],
    },
  };
}

/**
 * LuaCall 55, the result of a win or a loss. `grant` pays the first-clear awards
 * (the caller collects the changed items and money). Reply
 * `{tbData, isPass, SingleScore, isBest, nGetScore, TotalScore, NextGoal}`.
 */
export function settleDataDrill(
  player: DataDrillPlayer,
  args: unknown[] | null,
  nowMs: number,
  catalog: DataDrillCatalog,
  grant: (awards: DataDrillAward[]) => void,
): DataDrillOutcome {
  refreshDataDrill(player, nowMs, catalog);
  const target = parseTarget(args);
  const run = player.dataDrill?.run;
  if (
    !target ||
    !run ||
    run.row !== target.row ||
    run.node !== target.node ||
    run.level !== target.level ||
    run.formation !== target.formation
  ) {
    return fail(DATA_DRILL_ERROR_INVALID);
  }
  if (run.reply) return { ok: true, reply: structuredClone(run.reply) };
  const found = currentTarget(target, nowMs, catalog);
  if ("error" in found) return fail(found.error);

  const level = catalog.levels.get(target.level)!;
  const node = catalog.nodes.get(target.node)!;
  const raw = args![5];
  const story = raw === true;
  const extra =
    typeof raw === "object" && raw !== null && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;
  if (!story && !extra) return fail(DATA_DRILL_ERROR_INVALID);
  if (extra && typeof extra.isPass !== "boolean") return fail(DATA_DRILL_ERROR_INVALID);
  const passed = story ? true : (extra!.isPass as boolean);

  let cleared = passed;
  if (!story && node.zone === 3) {
    const damage = stat(extra!, "nDamage");
    if (damage === null) return fail(DATA_DRILL_ERROR_INVALID);
    const position = node.levels.indexOf(target.level);
    const threshold = catalog.damage.get("PassDamage")?.[level.extend - 1]?.[position];
    if (threshold !== undefined && threshold > 0) cleared = damage >= threshold;
  }

  const progressTask = DATA_DRILL_PROGRESS_BASE + found.index;
  const rewards: DataDrillAward[] = [];
  if (cleared && task(player, progressTask) <= 0) {
    rewards.push(...level.firstAward.map((award) => [...award] as DataDrillAward));
    grant(rewards);
    setTask(player, progressTask, 1);
  }

  const previous = task(player, DATA_DRILL_SCORE_BASE + found.index);
  const total = task(player, DATA_DRILL_TOTAL_TASK);
  const score = story
    ? null
    : evaluateDataDrillScore(
        catalog,
        target.node,
        target.level,
        extra!,
        passed,
        run.teamSize,
      );
  const available = score?.status === "available";
  const isBest = available && score.score > previous;
  const reply: Record<string, unknown> = {
    tbData: rewards,
    isPass: passed,
    SingleScore: available ? score.score : 0,
    isBest,
    nGetScore: previous,
    TotalScore: total,
    NextGoal: catalog.nextGoal(total),
  };
  run.reply = structuredClone(reply);
  if (isBest) {
    run.pending = { index: found.index, score: score.score, detail: score.detail };
  }
  return { ok: true, reply };
}

/**
 * LuaCall 207, keep or drop the better score of the last result. The client
 * sends a bare boolean (UI_MissionSuccess.lua:2042, 2047). Keeping spends one
 * try ([INFER]: the C# build charges it here; the original server is gone).
 */
export function exitSaveDataDrill(
  player: DataDrillPlayer,
  keep: boolean,
  nowMs: number,
  catalog: DataDrillCatalog,
): void {
  refreshDataDrill(player, nowMs, catalog);
  const run = player.dataDrill?.run;
  const pending = run?.pending;
  if (!run || !pending) return;
  delete run.pending;
  const tries = task(player, DATA_DRILL_TRIES_TASK);
  if (!keep || tries <= 0) return;
  const old = task(player, DATA_DRILL_SCORE_BASE + pending.index);
  if (pending.score <= old) return;
  setTask(player, DATA_DRILL_SCORE_BASE + pending.index, pending.score);
  setTask(player, DATA_DRILL_DETAIL_BASE + pending.index, pending.detail);
  setTask(
    player,
    DATA_DRILL_TOTAL_TASK,
    task(player, DATA_DRILL_TOTAL_TASK) + pending.score - old,
  );
  setTask(player, DATA_DRILL_TRIES_TASK, tries - 1);
}

/**
 * LuaCall 206, one-tap claim of every score goal reached and not yet claimed.
 * The stored value is the highest Goal claimed, not a bit mask
 * (UI_TowerScoreInfo.lua:142). Returns the paid awards, or null when none.
 */
export function claimDataDrillRewards(
  player: DataDrillPlayer,
  nowMs: number,
  catalog: DataDrillCatalog,
  grant: (awards: DataDrillAward[]) => void,
): DataDrillAward[] | null {
  refreshDataDrill(player, nowMs, catalog);
  const total = task(player, DATA_DRILL_TOTAL_TASK);
  const claimed = task(player, DATA_DRILL_CLAIMED_TASK);
  const due = catalog.rewards.filter(
    (reward) => reward.goal > claimed && reward.goal <= total,
  );
  if (due.length === 0) return null;
  const merged = new Map<string, DataDrillAward>();
  for (const reward of due) {
    for (const award of reward.awards) {
      const key = award.slice(0, 4).join("-");
      const entry = merged.get(key);
      if (entry) entry[4] += award[4];
      else merged.set(key, [...award]);
    }
  }
  const awards = [...merged.values()];
  grant(awards);
  setTask(
    player,
    DATA_DRILL_CLAIMED_TASK,
    Math.max(...due.map((reward) => reward.goal)),
  );
  return awards;
}

export { int as dataDrillInt };
