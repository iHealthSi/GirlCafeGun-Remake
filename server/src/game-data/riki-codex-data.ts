/**
 * The codex (UI_RikiMain, "Collection"): which entries are unlocked.
 *
 * What the client reads: Riki.lua UpdateUnLockInfo marks an entry unlocked when
 * its Id is in `me:GetAllRikiState()` or the row has IsIgnoreLock. That list is
 * filled only by two server pushes (0.1.3 client, Game.Player
 * OnRikiListSyncRsp / OnRikiDataSyncRsp, gsproto CMD_RIKI_LIST_RSP = 1112 and
 * CMD_RIKI_DATA_RSP = 1114): RikiList holds every unlocked Id, RikiData one new
 * Id. The client does not read task values for it. Without the pushes the
 * Character, Weapon and Posture tiles show 0 and the CG and music tiles only
 * their IsIgnoreLock rows.
 *
 * Where this server keeps the state: task 53/Id = 1, the layout that Riki.lua
 * describes (TaskGroup 53, `GetTaskValue(TaskGroup, Id) == 1` unlocked). An
 * entry stays unlocked when its card or weapon is used up later.
 *
 * Unlock rules:
 * - Rows whose GDPL the player holds: cards (type 1), weapons (2), CG (3),
 *   L2D cards (4), music (8). Type 1 is the rule of the earlier C# server
 *   (RikiCardTable.cs: Type 1, genre 1). The other types list the GDPL of the
 *   item in the same columns [INFER: same rule]. CG and music arrive as
 *   RikiItem AutoUse items, which auto-use-item-data.ts turns into the task at
 *   once; the GDPL rule covers a stack that stayed in the bag.
 * - Event stories (type 6 with P > 0 and L > 0) that the player unlocks with
 *   Riki coins: UI_RikiStory sends `BuyRikiStory {Id, Name}` after its own
 *   money check (MoneyLogic.eMoneyType_RikiRATDIS = 61) and the price is
 *   RatdisNum; S2C.RspBuyRikiStory then shows the story unlocked. Neither the
 *   client nor the C# server shows the server side [INFER: charge RatdisNum
 *   money 61, set the task, reply {Id}].
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { InventoryEntryState } from "../persistence/player-repository.js";
import { RIKI_TASK_GROUP } from "./auto-use-item-data.js";

/** MoneyDef.txt 61, MoneyLogic.eMoneyType_RikiRATDIS (Riki coins). */
export const RIKI_STORY_MONEY_ID = 61;

/** Riki.txt Type column (header of the table). */
const TYPE_STORY = 6;
const GDPL_TYPES = new Set([1, 2, 3, 4, 8]);

/**
 * Rows that the client table has and resources/cafe/riki.txt (the stock table)
 * does not: release/client/patch_card_display.py appends codex row 12701 for
 * the custom girl Neptune, card 1-27-1-1.
 */
const LOCAL_ROWS: readonly RikiRow[] = [
  {
    id: 12_701,
    type: 1,
    gdpl: [1, 27, 1, 1],
    storyCost: 0,
    eventStory: false,
    p: 1,
    l: 1,
    story: "",
  },
];

/**
 * P of the event stories of Dark Sphere Exploration (the club boss season
 * cartoons): L is the stage. They open with the main story like the stages
 * themselves (club-boss-data.ts CLUB_BOSS_STAGE_CHAPTERS).
 */
export const RIKI_DARK_SPHERE_GROUP = 301;

/**
 * Story gates of the Collection's event stories (house rule, card gcg2#163):
 * the story file (Riki.txt Extension1) by its longest prefix -> the main-story
 * stage [chapter, stage] (normal difficulty) that opens it. The same stages as
 * the event list (release/client/event_list.lua EventList.GATES) for the
 * events on it; the others from the same story research
 * (.local/event-gates/research). The client draws a locked story grey with a
 * padlock (release/client/riki_gates.lua, the same table); this server
 * refuses to sell one. A story without a prefix here is open.
 */
export const RIKI_STORY_GATES: Readonly<Record<string, readonly [number, number]>> = {
  "activitytower/": [4, 5],
  "activitytower2/": [4, 9],
  "activitytower3/": [4, 12],
  "activitytower4/": [5, 2],
  "activitytower5/": [5, 5],
  "activitytower6/": [6, 11],
  "activitytower7/": [7, 6],
  "activitytower8/": [5, 12],
  "activitytower9/": [14, 3],
  "activitytower10/": [8, 12],
  "activitytower11/": [11, 5],
  "activitytower12/": [14, 8],
  "activitytower13/": [15, 1],
  "activitytower14/": [15, 6],
  "activitytower15/": [14, 1],
  "activitytower16/": [15, 8],
  "activitytower17/": [15, 11],
  "activitytower18/": [16, 1],
  "activitytower19/": [16, 4],
  "activitytower20/": [16, 7],
  "activitytower22/": [16, 12],
  "activityhypercafewars/": [16, 12],
  "activityanniversary/": [14, 11],
  "activityguess/guess_": [14, 11],
  "activityguess/guess2_": [16, 12],
  "activitytowerconcert/": [14, 6],
  "activitytowerchristmas2020/": [13, 12],
  "activitytowerwinterholiday21/": [15, 3],
  "activitytwinsbirthday/": [16, 12],
  "activityanniversary2nd/": [16, 12],
  "activityrailgun/": [16, 11],
  "activitydaily/guild_blackreach_opening01": [5, 12],
  "activitydaily/guild_blackreach_opening02": [14, 12],
  "activitydaily/guild_blackreach_opening03": [14, 12],
  "activitydaily/guild_blackreach_opening04": [14, 12],
  "activitydaily/guild_blackreach_opening05": [14, 12],
  "activitydaily/guild_blackreach_opening06": [14, 12],
  "activitydaily/guild_blackreach_opening07": [16, 12],
  "activitydaily/guild_blackreach_opening08": [16, 12],
  "activitydaily/guild_blackreach_opening09": [16, 12],
  "activitydaily/guild_blackreach_opening10": [16, 12],
  // Collection only (events not on the event list), research slice D: a group prefix holds
  // its strictest scene, longer scene prefixes open the earlier scenes.
  "activitymidautumn2020/": [15, 6],
  "activitymidautumn2020/midautumn2020_opening": [1, 6],
  "activitymidautumn2020/midautumn2020_personal0112": [1, 6],
  "activitymidautumn2020/midautumn2020_personal0203": [2, 4],
  "activitymidautumn2020/midautumn2020_personal0410": [4, 5],
  "activitymidautumn2020/midautumn2020_personal0506": [4, 5],
  "activitymidautumn2020/midautumn2020_personal0709": [1, 4],
  "activitymidautumn2020/midautumn2020_personal0811": [3, 3],
  "activitymidautumn2020/midautumn2020_personal1415": [14, 3],
  "activitydaily/pettime_opening": [1, 1],
  "1stanniversaryblessing/": [14, 3],
  "1stanniversaryblessing/anniversary_girl01": [1, 6],
  "1stanniversaryblessing/anniversary_girl05": [4, 5],
  "1stanniversaryblessing/anniversary_girl07": [1, 1],
  "1stanniversaryblessing/anniversary_girl09": [1, 4],
  "activitytwinsbirthday/yuki0": [2, 4],
  "activitytwinsbirthday/yuki09": [14, 2],
  "activitytwinsbirthday/yukied": [2, 4],
  "activityspringfes2021/": [16, 12],
  "activityspringfes2021/springfes2021_opening": [6, 9],
  "activityspringfes2021/springfes2021_personal01": [1, 6],
  "activityspringfes2021/springfes2021_personal02": [1, 3],
  "activityspringfes2021/springfes2021_personal03": [2, 4],
  "activityspringfes2021/springfes2021_personal04": [4, 5],
  "activityspringfes2021/springfes2021_personal05": [4, 5],
  "activityspringfes2021/springfes2021_personal06": [2, 4],
  "activityspringfes2021/springfes2021_personal07": [1, 1],
  "activityspringfes2021/springfes2021_personal08": [3, 3],
  "activityspringfes2021/springfes2021_personal09": [1, 4],
  "activityspringfes2021/springfes2021_personal10": [3, 1],
  "activityspringfes2021/springfes2021_personal11": [3, 1],
  "activityspringfes2021/springfes2021_personal12": [1, 6],
  "activityspringfes2021/springfes2021_personal13": [14, 2],
  "activityspringfes2021/springfes2021_personal14": [14, 1],
  "activityspringfes2021/springfes2021_personal15": [14, 3],
  "activityspringfes2021/springfes2021_personal16": [16, 12],
  "activityspringfes2022/": [16, 12],
  "activityspringfes2022/springfes2022_opening": [6, 9],
  "activityspringfes2022/springfes2022_personal01": [1, 6],
  "activityspringfes2022/springfes2022_personal02": [1, 3],
  "activityspringfes2022/springfes2022_personal03": [2, 4],
  "activityspringfes2022/springfes2022_personal04": [4, 5],
  "activityspringfes2022/springfes2022_personal05": [4, 5],
  "activityspringfes2022/springfes2022_personal06": [2, 4],
  "activityspringfes2022/springfes2022_personal07": [1, 1],
  "activityspringfes2022/springfes2022_personal08": [3, 3],
  "activityspringfes2022/springfes2022_personal09": [1, 4],
  "activityspringfes2022/springfes2022_personal10": [3, 1],
  "activityspringfes2022/springfes2022_personal11": [3, 1],
  "activityspringfes2022/springfes2022_personal12": [1, 6],
  "activityspringfes2022/springfes2022_personal13": [14, 2],
  "activityspringfes2022/springfes2022_personal14": [14, 1],
  "activityspringfes2022/springfes2022_personal15": [14, 3],
  "activityspringfes2022/springfes2022_personal16": [16, 12],
  "girl02/girl02_bi2019": [1, 3],
  "girl07/girl07_bi2020": [1, 1],
  "girl05/girl05_bi2020": [4, 5],
  "girl03/girl03_bi2020": [2, 4],
  "girl09/girl09_bi2020": [1, 6],
  "girl01/girl01_bi2020": [2, 6],
  "girl08/girl08_bi2020": [3, 3],
  "girl11/girl11_bi2020": [3, 1],
  "girl06/girl06_bi2020": [2, 4],
  "girl14/girl14_bi2020": [14, 3],
  "girl04/girl04_bi2020": [4, 5],
  "girl12/girl12_bi2020": [3, 1],
  "girl10/girl10_bi2020": [3, 1],
  "girl02/girl02_bi2020": [1, 3],
  "girl05/girl05_bi2021": [14, 3],
  "girl15/girl15_bi2021": [14, 3],
  "girl03/girl03_bi2021": [2, 4],
  "girl09/girl09_bi2021": [3, 1],
  "girl13/girl13_bi2021": [14, 2],
  "girl01/girl01_bi2021": [15, 12],
  "girl07/girl07_bi2021": [14, 1],
  "girl08/girl08_bi2021": [3, 3],
  "girl14/girl14_bi2021": [14, 2],
  "girl11/girl11_bi2021": [3, 1],
  "girl04/girl04_bi2021": [4, 5],
  "girl12/girl12_bi2021": [1, 6],
  "girl10/girl10_bi2021": [3, 1],
  "girl02/girl02_bi2021": [14, 3],
  "girl05/girl05_bi2022": [4, 5],
  "girl15/girl15_bi2022": [14, 3],
  "girl03/girl03_bi2022": [2, 4],
  "girl07/girl07_bi2022": [1, 6],
  "girl09/girl09_bi2022": [1, 4],
};

/** The stage that opens a Collection story, by the longest prefix of its file. */
export function rikiStoryGate(story: string): readonly [number, number] | null {
  const name = story.trim().toLowerCase().replace(/\\/g, "/");
  let best: string | null = null;
  for (const prefix of Object.keys(RIKI_STORY_GATES)) {
    if (name.startsWith(prefix) && (best === null || prefix.length > best.length))
      best = prefix;
  }
  return best === null ? null : RIKI_STORY_GATES[best]!;
}

/** Stage chapter-stage on normal difficulty cleared (pass count bits of `star`, as club-boss-data.ts). */
export function isStageCleared(
  levels: readonly { id: number; star: number }[] | undefined,
  chapter: number,
  stage: number,
): boolean {
  const id = (chapter << 16) | (stage << 8) | 1;
  return levels?.some((level) => level.id === id && level.star >>> 3 > 0) ?? false;
}

export interface RikiRow {
  id: number;
  type: number;
  /** Null when the row has no item (stories, comics). */
  gdpl: readonly [number, number, number, number] | null;
  /** RatdisNum: Riki coins that unlock an event story (0 = not for sale). */
  storyCost: number;
  /** Type 6 with P > 0 and L > 0 (Riki.lua InitChapterStory). */
  eventStory: boolean;
  /** P and L: for an event story its event and its place in it (0 when not a number). */
  p: number;
  l: number;
  /** Extension1: for a story, its file (activitytower/masterstroke_1_101); "" when none. */
  story: string;
}

function parseRows(text: string): RikiRow[] {
  const lines = text.split(/\r?\n/);
  const columns = (lines[2] ?? "").split("\t");
  const column = (name: string) => columns.indexOf(name);
  const [type, id, g, d, p, l, cost] = [
    "Type",
    "Id",
    "G",
    "D",
    "P",
    "L",
    "RatdisNum",
  ].map(column);
  const story = column("Extension1");
  if ([type, id, g, d, p, l].some((index) => index! < 0))
    throw new Error("Unrecognized Riki.txt header");
  const rows: RikiRow[] = [];
  for (const line of lines.slice(3)) {
    if (line.trim() === "") continue;
    const cells = line.split("\t");
    const number = (index: number | undefined) => {
      const text = (
        index === undefined || index < 0 ? "" : (cells[index] ?? "")
      ).trim();
      const value = Number(text);
      return text !== "" && Number.isSafeInteger(value) ? value : null;
    };
    const rowId = number(id);
    const rowType = number(type);
    if (rowId === null || rowType === null || rowId <= 0 || rowId > 0xffff) continue;
    const parts = [number(g), number(d), number(p), number(l)];
    const gdpl = parts.every((part) => part !== null && part > 0)
      ? (parts as [number, number, number, number])
      : null;
    rows.push({
      id: rowId,
      type: rowType,
      gdpl,
      storyCost: Math.max(0, number(cost) ?? 0),
      eventStory: rowType === TYPE_STORY && (parts[2] ?? 0) > 0 && (parts[3] ?? 0) > 0,
      p: parts[2] ?? 0,
      l: parts[3] ?? 0,
      story: story >= 0 ? (cells[story] ?? "").trim() : "",
    });
  }
  return rows;
}

function gdplKey(genre: number, detail: number, particular: number, level: number) {
  return `${genre}-${detail}-${particular}-${level}`;
}

export function rikiTaskKey(id: number): string {
  return String((RIKI_TASK_GROUP << 16) | id);
}

export class RikiCodexCatalog {
  static #default: RikiCodexCatalog | undefined;

  readonly #rows = new Map<number, RikiRow>();
  readonly #idsByGdpl = new Map<string, number[]>();

  /** @param rikiTable Guide/Riki.txt (resources/cafe/riki.txt) */
  constructor(rikiTable: string, localRows: readonly RikiRow[] = LOCAL_ROWS) {
    for (const row of [...parseRows(rikiTable), ...localRows]) {
      if (this.#rows.has(row.id)) continue;
      this.#rows.set(row.id, row);
      if (!row.gdpl || !GDPL_TYPES.has(row.type)) continue;
      const key = gdplKey(...row.gdpl);
      const ids = this.#idsByGdpl.get(key) ?? [];
      ids.push(row.id);
      this.#idsByGdpl.set(key, ids);
    }
  }

  static loadDefault(): RikiCodexCatalog {
    if (RikiCodexCatalog.#default) return RikiCodexCatalog.#default;
    RikiCodexCatalog.#default = new RikiCodexCatalog(
      readFileSync(
        path.resolve(process.cwd(), "resources", "cafe", "riki.txt"),
        "utf8",
      ),
    );
    return RikiCodexCatalog.#default;
  }

  row(id: number): RikiRow | null {
    return this.#rows.get(id) ?? null;
  }

  /** Codex ids of the rows whose item is in the bag, ascending. */
  heldIds(inventory: readonly InventoryEntryState[]): number[] {
    const ids = new Set<number>();
    for (const item of inventory) {
      if (item.count <= 0) continue;
      const key = gdplKey(item.genre, item.detail, item.particular, item.templateLevel);
      for (const id of this.#idsByGdpl.get(key) ?? []) ids.add(id);
    }
    return [...ids].sort((left, right) => left - right);
  }

  /** Codex ids of one item GDPL (empty when no row lists it). */
  idsOf(
    genre: number,
    detail: number,
    particular: number,
    level: number,
  ): readonly number[] {
    return this.#idsByGdpl.get(gdplKey(genre, detail, particular, level)) ?? [];
  }
}

/** Sets task 53/Id for the codex rows of an item that enters the bag; returns the ids it set. */
export function markRikiCodex(
  taskValues: Record<string, number>,
  genre: number,
  detail: number,
  particular: number,
  level: number,
  catalog = RikiCodexCatalog.loadDefault(),
): number[] {
  const added: number[] = [];
  for (const id of catalog.idsOf(genre, detail, particular, level)) {
    if ((taskValues[rikiTaskKey(id)] ?? 0) > 0) continue;
    taskValues[rikiTaskKey(id)] = 1;
    added.push(id);
  }
  return added;
}

interface CodexPlayer {
  inventory: readonly InventoryEntryState[];
  taskValues: Record<string, number>;
}

/** Held entries whose task 53/Id is not set yet. */
export function pendingRikiCodexIds(
  player: CodexPlayer,
  catalog = RikiCodexCatalog.loadDefault(),
): number[] {
  return catalog
    .heldIds(player.inventory)
    .filter((id) => (player.taskValues[rikiTaskKey(id)] ?? 0) <= 0);
}

/** Sets task 53/Id for every held entry; returns the ids it set. */
export function reconcileRikiCodex(
  player: CodexPlayer,
  catalog = RikiCodexCatalog.loadDefault(),
): number[] {
  const added = pendingRikiCodexIds(player, catalog);
  for (const id of added) player.taskValues[rikiTaskKey(id)] = 1;
  return added;
}

/** Every unlocked codex id (task 53/Id above 0, or held now), ascending. */
export function unlockedRikiIds(
  player: CodexPlayer,
  catalog = RikiCodexCatalog.loadDefault(),
): number[] {
  const ids = new Set(catalog.heldIds(player.inventory));
  for (const [key, value] of Object.entries(player.taskValues)) {
    const taskId = Number(key);
    if (value > 0 && taskId >>> 16 === RIKI_TASK_GROUP && (taskId & 0xffff) > 0)
      ids.add(taskId & 0xffff);
  }
  return [...ids].sort((left, right) => left - right);
}
