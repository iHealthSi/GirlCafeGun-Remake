/**
 * Event page achievements: which activity lists which achievement, what a
 * claim pays and how far the player is.
 *
 * The activity-to-achievement map and the claim gate are adapted from
 * SssjServer ActivityAchieveTable/ActivityAchieveFeature (MIT, 2025 luoxiadesu)
 * as extended by the GCG2-Offline contributors (MIT). See
 * LICENSES/SssjServer-MIT.txt. Progress is projected from the v1 player state
 * inside the JsonStore transaction instead of upstream's counter store.
 *
 * Client contract (MissionManager.lua): achievements of Mission/Achievement.txt
 * use task group 6, those of Mission/AchievementOther.txt task group 18. Bit 0
 * of the task value is the claim mark, bits 1-31 the progress. The required
 * count is missionMax[assistparam[1]].
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type {
  ActivityHandler,
  ActivityPlayerState,
} from "../activities/activity-engine.js";
import type { DomainEvent, TowerClearedEvent } from "../activities/domain-events.js";
import { CafeCatalog } from "./cafe-catalog.js";
import {
  BIRTHDAY_BOARD_YEAR_INDEX,
  BIRTHDAY_BOARDS,
  SUDOKU_MARK_TASK_GROUP,
  birthdayBoard,
  birthdayBoardWindow,
} from "./birthday-board-data.js";
import { cafeComfort } from "./cafe-runtime.js";
import { CardBreakCatalog } from "./card-break-data.js";
import { CharacterCardCatalog } from "./character-card-template-data.js";
import type { BaseAward } from "./chapter-config.js";
import { missionDay } from "./event-mission-data.js";

export const ACHIEVEMENT_TASK_GROUP = 6;
export const ACTIVITY_ACHIEVEMENT_TASK_GROUP = 18;
export const ACTIVITY_ACHIEVEMENT_ACTIVITY_ID = "activity-achievements";
/** UI_NormalActivity:GetAchieveAward sends nType = 1 for an achievement claim. */
export const NORMAL_ACTIVITY_ACHIEVEMENT_AWARD_TYPE = 1;

const MAX_PROGRESS = 0x3fffffff;
const SECONDS_PER_DAY = 86_400;
/** The tables carry wall-clock dates of the original service (UTC+8). */
const TABLE_UTC_OFFSET_SECONDS = 8 * 3_600;

export interface AchievementConfig {
  group: number;
  id: number;
  previousId: number;
  type: number;
  counts: readonly number[];
  assist: readonly number[];
  /** null when a tuple of awardsList is not genre-detail-particular-level-count. */
  awards: readonly BaseAward[] | null;
}

export interface ActivityListEntry {
  id: number;
  template: number;
  sort: number;
  /** 0: BeginTime/EndTime are dates. 1: they are days after account creation. */
  timeMode: number;
  showBeginTime: number;
  endTime: number;
  minimumCreateTime: number;
}

export interface ActivityAchievementTables {
  achievement: string;
  achievementOther: string;
  activityList: string;
  /** Lower-case file name of a NormalActivity table to its text. */
  activityAchievements: Readonly<Record<string, string>>;
}

/**
 * The columns that hold achievement ids, per NormalActivity table, as the
 * NormalActivityConfig.lua loaders read them. ActivityTemplate5's
 * DailyAchievementTask holds task ids, so it is not listed.
 */
export const ACTIVITY_ACHIEVEMENT_COLUMNS: Readonly<Record<string, readonly string[]>> =
  {
    "activitytemplate2.txt": ["AchievementList"],
    "activitytemplate4.txt": ["AchievementList"],
    "activitytemplate5.txt": ["AchievementList", "DailyAchievementList"],
    "eightdayssignup.txt": [
      "RewardList1Achievements",
      "RewardList2Achievements",
      "RewardList3Achievements",
    ],
    "eightdayssignup2.txt": ["RewardList1Achievements", "RewardList2Achievements"],
    "sodukuactivity.txt": ["AchievementList"],
    "weaponmcgacha.txt": ["Achievements"],
  };

/**
 * The mission pages (ActivityList.txt ids) of the past events that the client's
 * event list keeps open at any date (release/client/event_list.lua, pages of
 * M.FAMILIES): an event screen's Mission button opens its page, and the list
 * moves the page's end date with the event. Their missions count at any date,
 * as the event shops of OPEN_EVENT_SHOPS sell at any date.
 */
export const OPEN_EVENT_PAGES: ReadonlySet<number> = new Set([
  // Tower.txt NormalActivityId of towers 1-21, then reruns 101-107 and 303
  // (201 reruns tower 1 and is not listed).
  27, 31, 33, 35, 39, 49, 44, 68, 73, 80, 118, 137, 157, 181, 194, 205, 210, 222, 224,
  239, 262, 85, 96, 128, 167, 186, 196, 217, 230,
  // MicroTower.txt ActivityId; CoopClientActivities.txt Param[1] of armed surveys
  // 1, 3, 4 and 7, 5, 8 (row 2 names page 104, which ActivityList.txt lacks).
  61, 94, 123, 141, 177, 260,
  // Pages the hub screens name: Concert 109, Anniversary 144, 2nd Anniversary 241
  // and 251, Railgun collab 270, joint events 160 and 175; War Chess 1 and 2.
  109, 144, 241, 251, 270, 160, 175, 276, 285,
  // OnlineActivities.txt Param[1] of the weekly online events (online-events-data.ts
  // ONLINE_EVENT_ROTATION 1, 3, 4, 9, 11): online_events.lua opens the week's page.
  42, 51, 77, 228, 265,
]);

/** One line of SodukuActivity.txt: Index 0 is the final gift, 1.. are the lines. */
export interface SudokuLine {
  index: number;
  achievementIds: readonly number[];
  awards: readonly BaseAward[] | null;
}

type Row = Record<string, string>;

/** LoadTabFile(path, 3): three header rows, the third holds the column names. */
function parseTable(text: string): Row[] {
  const lines = text.split(/\r?\n/);
  const columns = (lines[2] ?? "").split("\t");
  const rows: Row[] = [];
  for (const line of lines.slice(3)) {
    if (line.trim() === "") continue;
    const cells = line.split("\t");
    const row: Row = {};
    columns.forEach((column, index) => {
      if (column) row[column] = cells[index] ?? "";
    });
    rows.push(row);
  }
  return rows;
}

function integer(text: string | undefined): number {
  const value = Number((text ?? "").trim());
  return Number.isSafeInteger(value) ? value : 0;
}

function integers(text: string | undefined): number[] {
  return ((text ?? "").match(/\d+/g) ?? []).map(Number);
}

function parseAwards(text: string | undefined): BaseAward[] | null {
  const body = (text ?? "").trim().replace(/^\[/, "").replace(/\]$/, "");
  if (body === "") return [];
  const awards: BaseAward[] = [];
  for (const item of body.split(",")) {
    const parts = item.split("-").map((part) => Number(part.trim()));
    if (
      parts.length !== 5 ||
      !parts.every((part) => Number.isSafeInteger(part) && part >= 0)
    ) {
      return null;
    }
    awards.push(parts as BaseAward);
  }
  return awards;
}

function parseAchievements(
  text: string,
  group: number,
): Map<number, AchievementConfig> {
  const achievements = new Map<number, AchievementConfig>();
  for (const row of parseTable(text)) {
    const id = integer(row.missionId);
    if (id <= 0 || id > 0xffff) continue;
    if (achievements.has(id)) throw new Error(`Duplicate achievement ${group}/${id}`);
    achievements.set(id, {
      group,
      id,
      previousId: integer(row.preMissionId),
      type: integer(row.achieveType),
      counts: integers(row.missionMax),
      assist: integers(row.assistparam),
      awards: parseAwards(row.awardsList),
    });
  }
  return achievements;
}

/** Lib.lua GetDate2Time: yyyymmdd plus optional hh, mm and ss, optionally in braces. */
export function parseActivityDate(text: string | undefined): number {
  const digits = (text ?? "").replace(/[{}\-\s]/g, "");
  if (!/^\d+$/.test(digits) || ![8, 10, 12, 14].includes(digits.length)) return 0;
  const part = (start: number, length: number): number =>
    Number(digits.slice(start, start + length) || 0);
  const seconds =
    Date.UTC(
      part(0, 4),
      part(4, 2) - 1,
      part(6, 2),
      part(8, 2),
      part(10, 2),
      part(12, 2),
    ) / 1_000;
  return Number.isFinite(seconds) ? seconds - TABLE_UTC_OFFSET_SECONDS : 0;
}

function parseActivityList(text: string): Map<number, ActivityListEntry> {
  const activities = new Map<number, ActivityListEntry>();
  for (const row of parseTable(text)) {
    const id = integer(row.Id);
    if (id <= 0) continue;
    const timeMode = integer(row.TimeMode);
    activities.set(id, {
      id,
      template: integer(row.Template),
      sort: integer(row.Sort),
      timeMode,
      showBeginTime: parseActivityDate(row.ShowBeginTime),
      endTime:
        timeMode === 1
          ? integer(row.EndTime) * SECONDS_PER_DAY
          : parseActivityDate(row.EndTime),
      minimumCreateTime: parseActivityDate(row.MinimumCreateTime),
    });
  }
  return activities;
}

/** EightDaysSignUp2 SpIcon: "[x,y,scale,achievementId,day];..." */
function specialIconAchievements(text: string | undefined): number[] {
  const ids: number[] = [];
  for (const icon of (text ?? "").split(";")) {
    const parts = icon
      .trim()
      .replace(/^\[/, "")
      .replace(/\]$/, "")
      .split(",")
      .map((part) => Number(part.trim()));
    const id = parts[3];
    if (parts.length >= 4 && id !== undefined && Number.isSafeInteger(id) && id > 0) {
      ids.push(id);
    }
  }
  return ids;
}

function parseActivityAchievements(
  tables: Readonly<Record<string, string>>,
): Map<number, number[]> {
  const byActivity = new Map<number, number[]>();
  for (const [file, columns] of Object.entries(ACTIVITY_ACHIEVEMENT_COLUMNS)) {
    const text = tables[file];
    if (text === undefined) continue;
    for (const row of parseTable(text)) {
      const activityId = integer(row.Id);
      if (activityId <= 0) continue;
      const ids = columns.flatMap((column) => integers(row[column]));
      ids.push(...specialIconAchievements(row.SpIcon));
      if (ids.length === 0) continue;
      const known = byActivity.get(activityId) ?? [];
      for (const id of ids) if (!known.includes(id)) known.push(id);
      byActivity.set(activityId, known);
    }
  }
  return byActivity;
}

function parseSudokuLines(text: string | undefined): Map<number, SudokuLine[]> {
  const byActivity = new Map<number, SudokuLine[]>();
  if (text === undefined) return byActivity;
  for (const row of parseTable(text)) {
    const activityId = integer(row.Id);
    if (activityId <= 0) continue;
    const lines = byActivity.get(activityId) ?? [];
    lines.push({
      index: integer(row.Index),
      achievementIds: integers(row.AchievementList),
      awards: parseAwards(row.Reward),
    });
    byActivity.set(activityId, lines);
  }
  return byActivity;
}

export class ActivityAchievementCatalog {
  static #default: ActivityAchievementCatalog | undefined;

  readonly #achievements: ReadonlyMap<number, ReadonlyMap<number, AchievementConfig>>;
  readonly #activities: ReadonlyMap<number, ActivityListEntry>;
  readonly #byActivity: ReadonlyMap<number, readonly number[]>;
  readonly #sudoku: ReadonlyMap<number, readonly SudokuLine[]>;
  readonly #daily: ReadonlySet<number>;

  constructor(tables: ActivityAchievementTables) {
    this.#achievements = new Map([
      [
        ACHIEVEMENT_TASK_GROUP,
        parseAchievements(tables.achievement, ACHIEVEMENT_TASK_GROUP),
      ],
      [
        ACTIVITY_ACHIEVEMENT_TASK_GROUP,
        parseAchievements(tables.achievementOther, ACTIVITY_ACHIEVEMENT_TASK_GROUP),
      ],
    ]);
    this.#activities = parseActivityList(tables.activityList);
    this.#byActivity = parseActivityAchievements(tables.activityAchievements);
    this.#sudoku = parseSudokuLines(tables.activityAchievements["sodukuactivity.txt"]);
    this.#daily = new Set(
      parseTable(tables.activityAchievements["activitytemplate5.txt"] ?? "").flatMap(
        (row) => integers(row.DailyAchievementList),
      ),
    );
  }

  static loadDefault(): ActivityAchievementCatalog {
    if (ActivityAchievementCatalog.#default) return ActivityAchievementCatalog.#default;
    const read = (name: string): string =>
      readFileSync(path.resolve(process.cwd(), "resources/activity", name), "utf8");
    ActivityAchievementCatalog.#default = new ActivityAchievementCatalog({
      achievement: read("achievement.txt"),
      achievementOther: read("achievementother.txt"),
      activityList: read("activitylist.txt"),
      activityAchievements: Object.fromEntries(
        Object.keys(ACTIVITY_ACHIEVEMENT_COLUMNS).map((name) => [name, read(name)]),
      ),
    });
    return ActivityAchievementCatalog.#default;
  }

  achievement(group: number, id: number): AchievementConfig | null {
    return this.#achievements.get(group)?.get(id) ?? null;
  }

  achievements(group: number): readonly AchievementConfig[] {
    return [...(this.#achievements.get(group)?.values() ?? [])];
  }

  activity(activityId: number): ActivityListEntry | null {
    return this.#activities.get(activityId) ?? null;
  }

  /** Every activity that lists achievements, shown now or not. */
  activityIds(): number[] {
    return [...this.#byActivity.keys()];
  }

  activityAchievementIds(activityId: number): readonly number[] {
    return this.#byActivity.get(activityId) ?? [];
  }

  /** The lines of a sudoku board (SodukuActivity.txt), index 0 = final gift. */
  sudokuLines(activityId: number): readonly SudokuLine[] {
    return this.#sudoku.get(activityId) ?? [];
  }

  /** The daily missions of the event pages (ActivityTemplate5 DailyAchievementList, task group 18). */
  dailyAchievementIds(): ReadonlySet<number> {
    return this.#daily;
  }

  hasActivityAchievement(activityId: number, achievementId: number): boolean {
    return this.activityAchievementIds(activityId).includes(achievementId);
  }

  /**
   * The activities with an achievement list that the client shows at this
   * time: NormalActivityConfig:CheckTime with the show time, and Sort not 0.
   * A birthday board counts as shown inside its yearly window (see
   * birthday-board-data.ts), whatever the table dates say, and so does a past
   * event's page of OPEN_EVENT_PAGES.
   */
  shownActivityIds(now: number, registerTime: number): number[] {
    const time = Math.floor(now / 1_000);
    const shown: number[] = [];
    for (const activityId of this.#byActivity.keys()) {
      const board = birthdayBoard(activityId);
      if (board) {
        if (birthdayBoardWindow(board, now).active) shown.push(activityId);
        continue;
      }
      const entry = this.#activities.get(activityId);
      if (!entry || entry.sort === 0) continue;
      if (OPEN_EVENT_PAGES.has(activityId)) {
        shown.push(activityId);
        continue;
      }
      if (time < entry.showBeginTime) continue;
      if (entry.timeMode !== 0 && entry.timeMode !== 1) continue;
      const end =
        entry.endTime === 0 || entry.timeMode === 0
          ? entry.endTime
          : Math.max(registerTime, entry.minimumCreateTime) + entry.endTime;
      if (end === 0 || time < end) shown.push(activityId);
    }
    return shown.sort((left, right) => left - right);
  }
}

export function makeAchievementTaskId(group: number, achievementId: number): number {
  return (group << 16) | achievementId;
}

export function achievementProgress(taskValue: number): number {
  return taskValue >>> 1;
}

export function hasClaimedAchievement(taskValue: number): boolean {
  return (taskValue & 1) === 1;
}

export function makeAchievementTaskValue(progress: number, claimed: boolean): number {
  const safeProgress = Math.max(0, Math.min(MAX_PROGRESS, Math.trunc(progress)));
  return safeProgress * 2 + (claimed ? 1 : 0);
}

/** MissionManager:CheckInfoState: progress must reach missionMax[assistparam[1]]. */
export function requiredAchievementCount(config: AchievementConfig): number {
  const key =
    config.assist[0] !== undefined && config.assist[0] >= 1 ? config.assist[0] : 1;
  return config.counts[key - 1] ?? Number.POSITIVE_INFINITY;
}

export interface ActivityAchievementPlayer extends ActivityPlayerState {
  level: number;
  registerTime: number;
  levels: readonly { id: number; star: number }[];
  girls: readonly { girlId: number; level: number }[];
  inventory: readonly {
    genre: number;
    detail: number;
    enhanceLevel: number;
    breakLevel: number;
    particular?: number;
    templateLevel?: number;
    count?: number;
  }[];
  /**
   * Lifetime counters that a mission reads as state (type 45: items gained,
   * key from itemGainKey). Written by recordItemGain.
   */
  missionCounters?: Record<string, number>;
  /** missionDay of the last reset of the event pages' daily missions. */
  eventPageDailyDay?: number;
  /** The best team power (type 102). */
  fightPower?: number;
  /** The node towers' partners (tower-pet-data.ts; template = PetConfig Id, Tower.txt PetId). */
  towerPets?: readonly { template: number; level: number }[];
  eightDaySignUp: { cumulativeDays: number };
  cafe?: {
    level?: number;
    furniture?: readonly { roomId: number; templateId: number }[];
  };
  formations?: readonly {
    id?: number;
    fightCards: readonly {
      mainCardGuid: number;
      usedCardGuid: number;
      secondaryCardGuids?: readonly number[];
    }[];
  }[];
  /** Set once the player has created a club (offline clubs). */
  clubEverJoined?: boolean;
}

const CARD_GENRE = 1;
const WEAPON_GENRE = 2;
/** Modules are runes (rune-data.ts). */
const RUNE_GENRE = 3;

/**
 * Values that need a table besides the player state. A missing source leaves
 * the stored progress of its type alone.
 */
export interface AchievementSources {
  /** Comfort of the placed furniture, as cafeComfort reports it to the client. */
  cafeComfort?: () => number;
  /** True when an achievement (either group, by id) reached its count (type 9). */
  achievementDone?: (achievementId: number) => boolean;
  /** Character cards of this rarity at their last limit break step (type 198). */
  fullyBrokenCards?: (rarity: number) => number;
}

/** Cards, weapons and the other one-per-entry genres: a mission names them without their level. */
const INSTANCE_GENRES: ReadonlySet<number> = new Set([1, 2, 3, 4]);

/** missionCounters key of the items of one kind gained (type 45 [count, genre, detail, particular, level]). */
export function itemGainKey(
  genre: number,
  detail: number,
  particular: number,
  level: number,
): string {
  return INSTANCE_GENRES.has(genre)
    ? `45:${genre}-${detail}-${particular}`
    : `45:${genre}-${detail}-${particular}-${level}`;
}

/**
 * Counts items that entered the bag, a wallet or an event task value, for the
 * "obtain N items" missions (type 45): spending them in an event shop must not
 * take the progress back.
 */
export function recordItemGain(
  player: { missionCounters?: Record<string, number> },
  genre: number,
  detail: number,
  particular: number,
  level: number,
  count: number,
): void {
  if (!(count > 0) || !Number.isSafeInteger(count)) return;
  const counters = (player.missionCounters ??= {});
  const key = itemGainKey(genre, detail, particular, level);
  counters[key] = Math.min(MAX_PROGRESS, (counters[key] ?? 0) + count);
}

function heldItems(
  player: ActivityAchievementPlayer,
  genre: number,
  detail: number,
  particular: number,
  level: number,
): number {
  const instance = INSTANCE_GENRES.has(genre);
  return player.inventory
    .filter(
      (item) =>
        item.genre === genre &&
        item.detail === detail &&
        item.particular === particular &&
        (instance || item.templateLevel === level),
    )
    .reduce((sum, item) => sum + Math.max(0, item.count ?? 1), 0);
}

/** Reads the comfort once per run, and only when a type 75 row asks for it. */
export function playerAchievementSources(
  player: ActivityAchievementPlayer,
  catalog: () => CafeCatalog = () => CafeCatalog.loadDefault(),
): AchievementSources {
  let comfort: number | undefined;
  return {
    cafeComfort: () => {
      const cafe = player.cafe;
      comfort ??= cafe ? cafeComfort({ cafe }, catalog()) : 0;
      return comfort;
    },
    fullyBrokenCards: (rarity) => {
      const templates = CharacterCardCatalog.loadDefault();
      const breaks = CardBreakCatalog.loadDefault();
      return player.inventory.filter((card) => {
        if (card.genre !== CARD_GENRE || (card.count ?? 1) <= 0) return false;
        const template = templates.get({
          genre: card.genre,
          detail: card.detail,
          particular: card.particular ?? 0,
          templateLevel: card.templateLevel ?? 0,
        });
        return (
          template !== null &&
          template.rarity === rarity &&
          breaks.row(template.breakType) !== null &&
          breaks.stage(template.breakType, card.breakLevel + 1) === null
        );
      }).length;
    },
    achievementDone: (achievementId) => {
      const achievements = ActivityAchievementCatalog.loadDefault();
      for (const group of [ACTIVITY_ACHIEVEMENT_TASK_GROUP, ACHIEVEMENT_TASK_GROUP]) {
        const config = achievements.achievement(group, achievementId);
        if (!config) continue;
        const value =
          player.taskValues[String(makeAchievementTaskId(group, achievementId))] ?? 0;
        return achievementProgress(value) >= requiredAchievementCount(config);
      }
      return false;
    },
  };
}

/**
 * The conditions of Mission/AchieveType.txt that the v1 player state answers
 * without a counter. Returns null for every other type: its stored progress is
 * left alone.
 *
 * - 1 commander level [level]
 * - 2 clear a stage [chapter, section, difficulty, times]
 * - 37 highest girl affection level [level]
 * - 39 highest character card level [level]
 * - 43 login days [days, paid sign-in activity]
 * - 54 character cards with limit break N [cards, break level]
 * - 59 secondary cards equipped in team 1 [cards]
 * - 71 weapons at level N [weapons, level]
 * - 75 cafe comfort [comfort], from sources.cafeComfort
 * - 79 cafe level [level]
 * - 83 highest card level of one girl [level, girl]
 * - 85 girls at affection level N [girls, level]
 * - 135 affection level of one girl [level, girl]
 * - 172 cards of one girl at level N [girl, level, cards] (a card refit gate)
 *
 * Types 83 and 135 follow the GCG2-Offline C# build (EventMissionProgress.Derive,
 * MissionFeature.DerivedProgress); a card's detail is its girl id.
 */
export function derivedAchievementProgress(
  player: ActivityAchievementPlayer,
  config: AchievementConfig,
  sources: AchievementSources = {},
): number | null {
  const counts = config.counts;
  const second = counts[1];
  switch (config.type) {
    case 1:
      return player.level;
    case 2: {
      const [chapter, index, difficulty] = counts;
      if (chapter === undefined || index === undefined || difficulty === undefined) {
        return null;
      }
      const levelId = (chapter << 16) | (index << 8) | difficulty;
      const level = player.levels.find(({ id }) => id === levelId);
      return level ? level.star >>> 3 : 0;
    }
    case 37:
      return Math.max(0, ...player.girls.map(({ level }) => level));
    case 39:
      return Math.max(
        0,
        ...player.inventory
          .filter(({ genre }) => genre === CARD_GENRE)
          .map(({ enhanceLevel }) => enhanceLevel),
      );
    case 43:
      return player.eightDaySignUp.cumulativeDays;
    case 54:
      if (second === undefined) return null;
      return player.inventory.filter(
        ({ genre, breakLevel }) => genre === CARD_GENRE && breakLevel >= second,
      ).length;
    case 59: {
      // 队伍1中装配的副卡: the sub cards equipped in team 1 (FightCard field 2,
      // secondaryCardGuids). usedCardGuid is the card a slot shows, not a sub card.
      const formations = player.formations ?? [];
      const team = formations.find(({ id }) => id === 1) ?? formations[0];
      return (team?.fightCards ?? []).reduce(
        (total, card) =>
          total +
          (card.secondaryCardGuids ?? []).filter(
            (guid) => guid !== 0 && guid !== card.mainCardGuid,
          ).length,
        0,
      );
    }
    case 71:
      if (second === undefined) return null;
      return player.inventory.filter(
        ({ genre, enhanceLevel }) => genre === WEAPON_GENRE && enhanceLevel >= second,
      ).length;
    case 75:
      return sources.cafeComfort ? sources.cafeComfort() : null;
    case 79:
      return player.cafe?.level ?? 1;
    case 83:
      if (second === undefined) return null;
      return Math.max(
        0,
        ...player.inventory
          .filter(({ genre, detail }) => genre === CARD_GENRE && detail === second)
          .map(({ enhanceLevel }) => enhanceLevel),
      );
    case 85:
      if (second === undefined) return null;
      return player.girls.filter(({ level }) => level >= second).length;
    case 106:
      return player.clubEverJoined ? 1 : 0;
    case 21:
      // Girls met [count].
      return player.girls.length;
    case 111:
      // A node tower partner's level [pet, level] (No.7 = 1; towers 3, 7, 11 = pets 1, 2, 3).
      if (counts[0] === undefined || !player.towerPets) return null;
      return (
        player.towerPets.find(({ template }) => template === counts[0])?.level ?? 0
      );
    case 33:
      // Best kill streak of one fight [count], kept by recordBattleStats.
      return player.missionCounters?.["33"] ?? 0;
    case 102:
      // Team power [power]: the best power the client reported.
      return player.fightPower ?? null;
    case 160:
      // The highest module (rune) level [level].
      return Math.max(
        0,
        ...player.inventory
          .filter(({ genre, count }) => genre === RUNE_GENRE && (count ?? 1) > 0)
          .map(({ enhanceLevel }) => enhanceLevel),
      );
    case 199:
      // Modules at level N or above [count, level].
      if (second === undefined) return null;
      return player.inventory.filter(
        ({ genre, count, enhanceLevel }) =>
          genre === RUNE_GENRE && (count ?? 1) > 0 && enhanceLevel >= second,
      ).length;
    case 198:
      // Cards of a rarity fully limit-broken ("fully awakened") [count, rarity].
      if (second === undefined || !sources.fullyBrokenCards) return null;
      return sources.fullyBrokenCards(second);
    case 9: {
      // [count, achievement ids...]: the listed achievements that reached their count.
      const done = sources.achievementDone;
      if (!done) return null;
      return counts.slice(1).filter((id) => done(id)).length;
    }
    case 45: {
      // [count, genre, detail, particular, level]: the most held at once or gained since counting began.
      const [, genre, detail, particular, level] = counts;
      if (
        genre === undefined ||
        detail === undefined ||
        particular === undefined ||
        level === undefined
      )
        return null;
      return Math.max(
        heldItems(player, genre, detail, particular, level),
        player.missionCounters?.[itemGainKey(genre, detail, particular, level)] ?? 0,
      );
    }
    case 135:
      if (second === undefined) return null;
      return player.girls.find(({ girlId }) => girlId === second)?.level ?? 0;
    case 172: {
      // [girl, level, cards]: owned cards of the girl at that level or higher
      // (SssjServer MissionFeature.DerivedProgress counts the stack sizes).
      const girl = counts[0];
      if (girl === undefined || second === undefined) return null;
      return player.inventory
        .filter(
          (item) =>
            item.genre === CARD_GENRE &&
            item.detail === girl &&
            item.enhanceLevel >= second &&
            (item.count ?? 1) > 0,
        )
        .reduce((total, item) => total + (item.count ?? 1), 0);
    }
    default:
      return null;
  }
}

/**
 * The counted types that AchieveType.txt marks "counts only after the
 * prerequisite achievement is done" (174 trainings of a girl, 175 head pats of
 * a girl).
 */
export const PREREQUISITE_COUNTED_TYPES: ReadonlySet<number> = new Set([174, 175]);

/** False while a PREREQUISITE_COUNTED_TYPES mission's preMissionId is not done. */
export function prerequisiteMet(
  player: ActivityAchievementPlayer,
  catalog: ActivityAchievementCatalog,
  config: AchievementConfig,
): boolean {
  if (!PREREQUISITE_COUNTED_TYPES.has(config.type) || config.previousId <= 0)
    return true;
  const previous = catalog.achievement(config.group, config.previousId);
  if (!previous) return false;
  const stored = achievementProgress(
    player.taskValues[String(makeAchievementTaskId(previous.group, previous.id))] ?? 0,
  );
  const derived = derivedAchievementProgress(player, previous) ?? 0;
  return Math.max(stored, derived) >= requiredAchievementCount(previous);
}

/**
 * Raises the stored progress of one achievement to what the player state
 * shows. Never lowers progress and never touches the claim mark.
 */
export function projectAchievementProgress(
  player: ActivityAchievementPlayer,
  config: AchievementConfig,
  sources: AchievementSources = {},
): number {
  const taskId = String(makeAchievementTaskId(config.group, config.id));
  const current = player.taskValues[taskId] ?? 0;
  const derived = derivedAchievementProgress(player, config, sources) ?? 0;
  const next = makeAchievementTaskValue(
    Math.max(achievementProgress(current), derived),
    hasClaimedAchievement(current),
  );
  if (next !== current) player.taskValues[taskId] = next;
  return next;
}

/**
 * A birthday board whose window is open for a new year starts clean: its claim
 * marks (task group 25) and the progress of its cells (group 18) go back to 0,
 * and the year task records the window. Runs before every projection and count.
 */
export function reconcileBirthdayBoards(
  player: ActivityPlayerState,
  catalog: ActivityAchievementCatalog,
  nowMs: number,
): void {
  for (const board of BIRTHDAY_BOARDS) {
    const window = birthdayBoardWindow(board, nowMs);
    if (!window.active) continue;
    const markBase = board.activityId * 10;
    const yearKey = String(
      makeAchievementTaskId(
        SUDOKU_MARK_TASK_GROUP,
        markBase + BIRTHDAY_BOARD_YEAR_INDEX,
      ),
    );
    if (player.taskValues[yearKey] === window.year) continue;
    const clear = (key: string): void => {
      if (player.taskValues[key]) player.taskValues[key] = 0;
    };
    for (let index = 0; index <= board.lines; index += 1) {
      clear(String(makeAchievementTaskId(SUDOKU_MARK_TASK_GROUP, markBase + index)));
    }
    // Only the board's own cells (its SodukuActivity rows): ActivityTemplate5 has a
    // stray row with id 277 (Darwin Test missions 2701-2720) that must not reset.
    const cells = new Set(
      catalog.sudokuLines(board.activityId).flatMap((line) => line.achievementIds),
    );
    for (const achievementId of cells) {
      clear(
        String(makeAchievementTaskId(ACTIVITY_ACHIEVEMENT_TASK_GROUP, achievementId)),
      );
    }
    player.taskValues[yearKey] = window.year;
  }
}

/**
 * The daily missions of every event page (ActivityTemplate5 DailyAchievementList)
 * start again at 04:00 Shanghai time: progress and claim mark go back to 0. The
 * first sight of a save only marks the day.
 */
export function reconcileEventPageDailies(
  player: ActivityAchievementPlayer,
  catalog: ActivityAchievementCatalog,
  now: number,
): void {
  const today = missionDay(now);
  if (player.eventPageDailyDay === today) return;
  if (player.eventPageDailyDay !== undefined) {
    for (const id of catalog.dailyAchievementIds()) {
      const key = String(makeAchievementTaskId(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id));
      if (player.taskValues[key]) player.taskValues[key] = 0;
    }
  }
  player.eventPageDailyDay = today;
}

/**
 * Projects progress for the achievement panel (task group 6) and for the
 * achievements of every event page the client shows now. The panel reads
 * only the stored task values, so a value never written stays at 0 there.
 */
export function reconcileActivityAchievements(
  player: ActivityAchievementPlayer,
  catalog: ActivityAchievementCatalog,
  now: number,
  sources: AchievementSources = {},
): void {
  reconcileBirthdayBoards(player, catalog, now);
  reconcileEventPageDailies(player, catalog, now);
  for (const config of catalog.achievements(ACHIEVEMENT_TASK_GROUP)) {
    projectAchievementProgress(player, config, sources);
  }
  for (const activityId of catalog.shownActivityIds(now, player.registerTime)) {
    for (const achievementId of catalog.activityAchievementIds(activityId)) {
      const config = catalog.achievement(
        ACTIVITY_ACHIEVEMENT_TASK_GROUP,
        achievementId,
      );
      if (config) projectAchievementProgress(player, config, sources);
    }
  }
}

/**
 * The conditions of Mission/AchieveType.txt that only a counter answers, and
 * how much one event adds. The rules follow the GCG2-Offline C# build
 * (MissionCountersFeature, ChapterCombatProgress, GirlActionAchievements).
 *
 * - 18 gifts given [total]: one per gift item
 * - 22 stage clears [times, difficulty]: one per won fight at that difficulty
 * - 24 vigour spent [total]
 * - 29 girl trainings [total]: one per finished training
 * - 40 weapon limit breaks [total]
 * - 42 bounty clears [total]
 * - 76 coffees sold [total]
 * - 109 stage clears with a helper [times]: any helper counts, no friend needed (offline)
 * - 137 furniture bought [total]: one per piece bought in the furniture shop
 *
 * Added for the birthday boards (sources: the GCG2-Offline C# build,
 * GirlActionAchievements.cs, ChapterCombatProgress.cs, EventMissionProgress.cs:75-170):
 * - 51 head pats [count, girl]: one per head pat of that girl, also at the affection cap
 * - 68 gifts to one girl [girl, gift level, count]: any gift level counts (C# `68:{nId}`)
 * - 103 stage clears [count]: a fight of a chapter, a bounty or an event tower, not a story
 * - 105 event tower clears [count, activity type]: that activity type, or type 6.
 *   [INFER] House rule: type 6 is the Challenge (ranking) tower, which this server
 *   does not serve (event-tower-data.ts:52), so any served event-tower stage counts
 *   for it; the birthday boards ask for 9 such clears.
 * - 147 fights with one girl [count, girl]: her card led the team in a counted clear
 * - 148 trainings of one girl [girl, training, count]: training 4 is the 8-hour
 *   training (girl-training-data.ts type 4, 28,800 s)
 * - 149 diamonds spent [total]: free 3 and paid 12 (C# `spent:FreeDiamond + spent:PayDiamond`).
 *   A gacha pull paid with a ticket counts the diamond price it replaced (the
 *   board's help text, lang key activity.birthdayparty_help)
 *
 * Not counted: co-op solo, Girl Trial and club boss fights (types 103 and 147).
 *
 * Added for the card refit gates (card-refit-data.ts; AchieveType.txt):
 * - 173 bounty clears with one card at a refit step [clears, 2, difficulty,
 *   refit step, G, D, P, L]
 * - 174 trainings of one girl [count, girl] and 175 head pats of one girl
 *   [count, girl]: both count only after the previous mission is done
 *   (prerequisiteMet)
 */
/**
 * The counter of a "mission.counted" event that one mission reads, from its
 * Mission/AchieveType.txt parameters; null when the type has no such counter.
 * The keys follow the GCG2-Offline C# build (EventMissionProgress.Derive).
 *
 * - 23 boss shields broken, 96 / 97 / 98 enemies / elites / bosses killed in
 *   stages and bounties (LevelManager:PackKillMonster)
 * - 20 weapons forged, 28 card limit breaks, 41 card skill upgrades, 104 co-op
 *   clears, 107 club missions, 114 card tower rounds, 140 3P9C revives, 161/162
 *   module calibrations/breakthroughs, 171 card syncs, 195/196/197 part rewire/
 *   activation/upgrade, 217 Christmas tower comments: [count]
 * - 55 cards or weapons decomposed [count, 1 card / 2 weapon]
 * - 99 SP evaluation points [points, activity type]; 108 tower points [activity
 *   type, points] (7 swimsuit score, 4 node ACT points, 9 card tower score)
 * - 112 card tower rounds with N box cards [N, rounds]; 115 rounds with at most
 *   N draws [N, rounds]; 113 card tower rounds of a difficulty [rounds, difficulty]
 * - 138 card tower kills [kills, period]; 146 micro tower points [points, period]
 * - 127 3P9C event points [points]
 * - 202 enemies defeated / 203 boss damage in one Armed Survey [amount, period]
 * - 218 Christmas tower secret stage clears [count]
 * - 231 sixteenth tower: a boss beaten on an SP level [boss, level, count]
 * - 232 a stage cleared in less than N seconds [period, type, level, N, count] and
 *   233 all SP stages within N seconds in total [N, count]: one key per mission,
 *   filled by missionLimitCounts
 * - 261 war chess boards won [board, difficulty, count]
 */
export function missionCounterKey(config: AchievementConfig): string | null {
  const [first, second] = config.counts;
  switch (config.type) {
    case 20:
    case 23:
    case 28:
    case 41:
    case 96:
    case 97:
    case 98:
    case 104:
    case 107:
    case 114:
    case 127:
    case 140:
    case 161:
    case 162:
    case 171:
    case 195:
    case 196:
    case 197:
    case 217:
    case 218:
      return String(config.type);
    case 231:
    case 261:
      return first === undefined || second === undefined
        ? null
        : `${config.type}:${first}:${second}`;
    case 232:
      return config.counts.length < 5
        ? null
        : `232:${config.counts.slice(0, 4).join(":")}`;
    case 233:
      return first === undefined ? null : `233:${first}`;
    case 202:
    case 203:
    case 55:
    case 99:
    case 113:
    case 138:
    case 146:
      return second === undefined ? null : `${config.type}:${second}`;
    case 108:
    case 112:
    case 115:
      return first === undefined ? null : `${config.type}:${first}`;
    default:
      return null;
  }
}

/**
 * The event tower missions that one won stage answers (parameters from
 * Mission/AchieveType.txt; "period" is the event's 期数). Null for the other
 * types. A level id of 0 names any stage of the kind.
 * - 65 small tower (activity type 2) Act clears [count]
 * - 101 clears of one Act stage [period, level, count]
 * - 110 Act clears of an activity type [count, type]
 * - 181 / 192 SP / Act clears of one event [period, type, count]
 * - 219 clears of one stage [period, type, level, count]
 * - 222 a stage cleared with fewer than N girls fainted [period, type, level, N, count]
 * - 223 an SP stage cleared with fewer than N dashes [period, type, level, N, count]
 * - 200 an Armed Survey stage cleared within N seconds [count, N, stage, kind]
 * - 138 enemies killed in one event [kills, period]
 */
export function towerClearIncrement(
  config: AchievementConfig,
  event: TowerClearedEvent,
): number | null {
  const [first, second, third, fourth] = config.counts;
  const act = event.sp === false;
  const isStage = (period?: number, type?: number, level?: number): boolean =>
    period !== undefined &&
    event.period === period &&
    (type === undefined || event.activityType === type) &&
    (level === undefined || level === 0 || event.levelId === level);
  const below = (value: number | undefined, limit: number | undefined): boolean =>
    value !== undefined && limit !== undefined && value < limit;
  switch (config.type) {
    case 65:
      return event.activityType === 2 && act ? 1 : 0;
    case 101:
      // "通过指定Act关卡(小塔)": a small tower (activity type 2) stage.
      return act && event.activityType === 2 && isStage(first, undefined, second)
        ? 1
        : 0;
    case 110:
      return act && event.activityType === second ? 1 : 0;
    case 181:
      return event.sp === true && isStage(first, second) ? 1 : 0;
    case 192:
      return act && isStage(first, second) ? 1 : 0;
    case 219:
      return isStage(first, second, third) ? 1 : 0;
    case 222:
      return isStage(first, second, third) && below(event.fainted, fourth) ? 1 : 0;
    case 223:
      return event.sp === true &&
        isStage(first, second, third) &&
        below(event.dashes, fourth)
        ? 1
        : 0;
    case 200: {
      // Armed Survey (activity type 17) cleared within N seconds [count, N, stage, kind].
      // [INFER] Kind 2 names one SP stage by LevelId - 1 (page 177: 4, 5, 6 = SP1-3,
      // levels 5-7); kind 1 ("Hard or above") counts any stage, the survey has no difficulty.
      if (event.activityType !== 17 || event.seconds === undefined) return 0;
      if (second === undefined || event.seconds > second) return 0;
      if (fourth === 2)
        return event.sp === true && third !== undefined && event.levelId === third + 1
          ? 1
          : 0;
      return 1;
    }
    case 138:
      return second !== undefined && event.period === second ? (event.kills ?? 0) : 0;
    default:
      return null;
  }
}

/**
 * The "mission.counted" counts for missions whose own parameters hold a limit
 * (types 232, 233): one count for each mission of the type whose parameters
 * the result meets, under its missionCounterKey.
 */
export function missionLimitCounts(
  type: number,
  meets: (counts: readonly number[]) => boolean,
  catalog: ActivityAchievementCatalog = ActivityAchievementCatalog.loadDefault(),
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const group of [ACTIVITY_ACHIEVEMENT_TASK_GROUP, ACHIEVEMENT_TASK_GROUP])
    for (const config of catalog.achievements(group)) {
      if (config.type !== type || !meets(config.counts)) continue;
      const key = missionCounterKey(config);
      if (key !== null) counts[key] = 1;
    }
  return counts;
}

/**
 * The tower mission types that name the event only by its activity type or by
 * nothing (the original game ran one event of a type at a time). An event that
 * names its page counts them on that page only.
 */
export const PAGE_BOUND_TYPES: ReadonlySet<number> = new Set([
  65, 99, 101, 108, 110, 112, 113, 114, 115, 138, 181, 192, 219, 222, 223, 231, 232,
  233, 261,
]);

export function countedAchievementIncrement(
  config: AchievementConfig,
  event: DomainEvent,
): number {
  if (event.type === "mission.counted") {
    const key = missionCounterKey(config);
    const amount = key === null ? 0 : (event.counts[key] ?? 0);
    return Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
  }
  if (event.type === "tower.cleared") {
    const counted = towerClearIncrement(config, event);
    if (counted !== null) return counted;
  }
  switch (config.type) {
    case 18:
      return event.type === "girl.gift_sent" ? event.count : 0;
    case 22:
      return event.type === "level.cleared" &&
        !event.story &&
        config.counts.length === 2 &&
        config.counts[1] === event.difficulty
        ? 1
        : 0;
    case 24:
      return event.type === "vigour.spent" ? event.amount : 0;
    case 29:
      return event.type === "girl.training_finished" ? 1 : 0;
    case 40:
      return event.type === "weapon.broken" ? 1 : 0;
    case 42:
      return event.type === "bounty.cleared" ? 1 : 0;
    case 76:
      return event.type === "coffee.sold" ? event.count : 0;
    case 109:
      return event.type === "level.cleared" && !event.story && event.assisted ? 1 : 0;
    case 137:
      return event.type === "cafe.furniture_bought" ? event.count : 0;
    case 15:
      return event.type === "girl.head_patted" ? 1 : 0;
    case 90:
      // Coins and paid diamonds spent; unlike 149, a ticket pull is not a spend here.
      return event.type === "diamonds.spent" && !event.ticket ? event.amount : 0;
    case 51:
      return event.type === "girl.head_patted" && config.counts[1] === event.girlId
        ? 1
        : 0;
    case 68:
      return event.type === "girl.gift_sent" && config.counts[0] === event.girlId
        ? event.count
        : 0;
    case 103:
      return (event.type === "level.cleared" && !event.story) ||
        event.type === "bounty.cleared" ||
        event.type === "tower.cleared"
        ? 1
        : 0;
    case 105:
      return event.type === "tower.cleared" &&
        (config.counts[1] === event.activityType || config.counts[1] === 6)
        ? 1
        : 0;
    case 147: {
      const girlId = config.counts[1];
      return girlId !== undefined &&
        ((event.type === "level.cleared" && !event.story) ||
          event.type === "bounty.cleared" ||
          event.type === "tower.cleared") &&
        event.girlIds?.includes(girlId)
        ? 1
        : 0;
    }
    case 148:
      return event.type === "girl.training_finished" &&
        config.counts[0] === event.girlId &&
        config.counts[1] === event.trainingId
        ? 1
        : 0;
    case 149:
      return event.type === "diamonds.spent" ? event.amount : 0;
    case 173: {
      // [clears, level type, difficulty, refit step, G, D, P, L]: a clear with
      // that card at that refit step or higher. [INFER] Level type: every row
      // has 2 and says "bounty" (悬赏) in its text, though AchieveType.txt names
      // tbLogic.ActivityType, where Bounty is 1; SssjServer
      // ChapterCombatProgress.RecordBounty reads 2 as a bounty too.
      const [, kind, difficulty, refit, genre, detail, particular, level] =
        config.counts;
      if (
        event.type !== "bounty.cleared" ||
        kind !== 2 ||
        difficulty !== event.difficulty
      )
        return 0;
      return event.cards?.some(
        (card) =>
          card.refitNum >= (refit ?? 0) &&
          card.genre === genre &&
          card.detail === detail &&
          card.particular === particular &&
          card.templateLevel === level,
      )
        ? 1
        : 0;
    }
    case 174:
      // [trainings, girl]
      return event.type === "girl.training_finished" &&
        config.counts[1] === event.girlId
        ? 1
        : 0;
    case 175:
      // [head pats, girl]
      return event.type === "girl.head_patted" && config.counts[1] === event.girlId
        ? 1
        : 0;
    default:
      return 0;
  }
}

/**
 * Adds one event to the counted achievements of the achievement panel and of
 * every event page the client shows now. A page that opens later starts from
 * zero, as an event does.
 */
export function countActivityAchievements(
  player: ActivityAchievementPlayer,
  catalog: ActivityAchievementCatalog,
  event: DomainEvent,
  now: number,
): void {
  reconcileBirthdayBoards(player, catalog, now);
  reconcileEventPageDailies(player, catalog, now);
  for (const config of catalog.achievements(ACHIEVEMENT_TASK_GROUP)) {
    if (!prerequisiteMet(player, catalog, config)) continue;
    addAchievementCount(player, config, countedAchievementIncrement(config, event));
  }
  const counted = new Set<number>();
  const page =
    event.type === "mission.counted" || event.type === "tower.cleared"
      ? event.page
      : undefined;
  for (const activityId of catalog.shownActivityIds(now, player.registerTime)) {
    for (const achievementId of catalog.activityAchievementIds(activityId)) {
      if (counted.has(achievementId)) continue;
      const config = catalog.achievement(
        ACTIVITY_ACHIEVEMENT_TASK_GROUP,
        achievementId,
      );
      if (!config) continue;
      // Every past event page stays open, and many share an activity type: a
      // tower's missions count on its own page only.
      if (
        page !== undefined &&
        page !== activityId &&
        PAGE_BOUND_TYPES.has(config.type)
      )
        continue;
      counted.add(achievementId);
      if (!prerequisiteMet(player, catalog, config)) continue;
      addAchievementCount(player, config, countedAchievementIncrement(config, event));
    }
  }
}

/**
 * A won stage of this week's online event, as a solo Coordinated Attack run
 * reports it (LuaCall 9602 sends the play time, the kill counts and the
 * LevelAchieve counters of PackKillMonster).
 */
export interface OnlineEventClear {
  /** Pvp/Levels.txt Diff of the stage: 1 Easy, 2 Normal, 3 Hard, 4 Challenge. */
  difficulty: number;
  seconds: number;
  /** totalkillMonster: every enemy killed in the run. */
  kills: number;
  /** playerDeath: times a girl fainted. */
  fainted: number;
  /** breakDown: times the team was knocked down. */
  knockedDown: number;
  /** moveSkillCount: dashes used. */
  dashes: number;
  /** Free revives the run used (LuaCall 9602 nRevive; at most 1 in solo). */
  revives: number;
  /** The Rescue Operation node cleared (RescueOperationLevels.txt NodeId and Type), else null. */
  rescue: { node: number; type: number } | null;
  /** The 3P9C event's score after this clear (COOP_EVENT_TASK.score), for type 127. */
  points?: number;
}

/**
 * How much one solo clear adds to a mission of the online event pages (text of
 * eventmission.missionId.N; parameters from the table's missionMax, read as
 * [count, ...]). Each qualifying clear adds 1; the mission needs counts[0].
 * - 125, 258 daily "clear any stage" and 134 "team up with a clan member or a
 *   friend": any clear. [INFER] House rule for 134: nobody joins offline.
 * - 130 no knock down and 131 no girl fainted: [count, lowest difficulty, 1]
 * - 132 within a time: [count, seconds, lowest difficulty, 1]
 * - 164 without Dash: [count, 0, lowest difficulty, 2] [INFER] 0 = dashes allowed
 * - 139 enemies killed in the event: adds the run's kills
 * - 921 revive and clear: a clear that used the run's free revive (the original spent Earth Coins; solo
 *   revives are free, Alex 2026-12-08)
 * - 254 clear node N, 256 clear a node of type T N times: Rescue Operation
 * - 255 clear node N with strangers, 257 clear a node of type T with strangers:
 *   [INFER] house rule as for 134, nobody joins offline, so each clear counts 1
 * - 140 spend Earth Coin to revive and clear: as 921, the free solo revive
 * - 165 no shield broken: [count, lowest difficulty, 1]; breakDown is the shield
 *   break count (LevelManager:PackKillMonster; the C# build counts it as type 23)
 * - 127 event points: raised to the event's score (countOnlineEventMissions)
 * Not countable alone: 126 (other players), 128, 129, 133, 141, 144, 163 (need
 * stats the client does not send).
 */
export function onlineClearIncrement(
  config: AchievementConfig,
  clear: OnlineEventClear,
): number {
  const [, second = 0, third = 0] = config.counts;
  switch (config.type) {
    case 125:
    case 134:
    case 258:
      return 1;
    case 130:
      return clear.knockedDown === 0 && clear.difficulty >= second ? 1 : 0;
    case 131:
      return clear.fainted === 0 && clear.difficulty >= second ? 1 : 0;
    case 132:
      return clear.seconds <= second && clear.difficulty >= third ? 1 : 0;
    case 164:
      return clear.dashes <= second && clear.difficulty >= third ? 1 : 0;
    case 139:
      return clear.kills;
    case 140:
    case 921:
      return clear.revives > 0 ? 1 : 0;
    case 165:
      return clear.knockedDown === 0 && clear.difficulty >= second ? 1 : 0;
    case 254:
    case 255:
      return clear.rescue?.node === second ? 1 : 0;
    case 256:
    case 257:
      return clear.rescue?.type === second ? 1 : 0;
    default:
      return 0;
  }
}

/** Adds one solo clear to the missions of the event page of this week's online event. */
export function countOnlineEventMissions(
  player: ActivityAchievementPlayer,
  catalog: ActivityAchievementCatalog,
  page: number,
  clear: OnlineEventClear,
): void {
  for (const achievementId of catalog.activityAchievementIds(page)) {
    const config = catalog.achievement(ACTIVITY_ACHIEVEMENT_TASK_GROUP, achievementId);
    if (!config) continue;
    if (config.type === 127) {
      raiseAchievementProgress(player, config, clear.points ?? 0);
      continue;
    }
    addAchievementCount(player, config, onlineClearIncrement(config, clear));
  }
}

/** Raises the stored progress to a value (never lowers it), keeping the claim mark. */
function raiseAchievementProgress(
  player: ActivityAchievementPlayer,
  config: AchievementConfig,
  value: number,
): void {
  if (!(value > 0) || !Number.isSafeInteger(value)) return;
  const taskId = String(makeAchievementTaskId(config.group, config.id));
  const current = player.taskValues[taskId] ?? 0;
  if (achievementProgress(current) >= value) return;
  player.taskValues[taskId] = makeAchievementTaskValue(
    value,
    hasClaimedAchievement(current),
  );
}

/** Adds to the stored progress; keeps the claim mark. */
export function addAchievementCount(
  player: ActivityAchievementPlayer,
  config: AchievementConfig,
  increment: number,
): void {
  if (!(increment > 0) || !Number.isSafeInteger(increment)) return;
  const taskId = String(makeAchievementTaskId(config.group, config.id));
  const current = player.taskValues[taskId] ?? 0;
  const next = makeAchievementTaskValue(
    achievementProgress(current) + increment,
    hasClaimedAchievement(current),
  );
  if (next !== current) player.taskValues[taskId] = next;
}

export const activityAchievementActivity: ActivityHandler<ActivityAchievementPlayer> = {
  id: ACTIVITY_ACHIEVEMENT_ACTIVITY_ID,
  revision: 1,
  subscriptions: [
    "level.cleared",
    "weapon.enhanced",
    "player.level_changed",
    "card.progressed",
    "girl.affection_changed",
    "girl.gift_sent",
    "girl.training_finished",
    "vigour.spent",
    "bounty.cleared",
    "coffee.sold",
    "weapon.broken",
    "cafe.level_changed",
    "cafe.comfort_changed",
    "cafe.furniture_bought",
    "formation.updated",
    "girl.head_patted",
    "tower.cleared",
    "diamonds.spent",
    "mission.counted",
  ],
  reconcile(player, context) {
    reconcileActivityAchievements(
      player,
      ActivityAchievementCatalog.loadDefault(),
      context.now,
      playerAchievementSources(player),
    );
  },
  onEvent(player, event, context) {
    const catalog = ActivityAchievementCatalog.loadDefault();
    countActivityAchievements(player, catalog, event, context.now);
    reconcileActivityAchievements(
      player,
      catalog,
      context.now,
      playerAchievementSources(player),
    );
  },
};
