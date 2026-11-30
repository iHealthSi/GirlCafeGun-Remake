import type { BaseAward } from "./chapter-config.js";

/**
 * Café random event (LuaCall 170, `Cafe_GetRandomEvent`; completes with 171).
 *
 * The stock client asks for a random event with LuaCall 170 and shows a girl
 * with a speech bubble; a tap plays the short cartoon (the event object's
 * `Plot`), sends 171, and shows the reward from `GDPLN`
 * (`randomevent.lua:71-80, 123-188, 289-350`).
 */
export const LUA_COMMAND_RANDOM_EVENT_COMPLETE = 171;
export const RANDOM_EVENT_COOLDOWN_MS = 30 * 60_000;

export interface RandomEventRow {
  id: number;
  girlId: number;
  talkIndex: number;
  kind: number;
  amount: number;
  probability: number;
}

// Rows of girl/randomevent.txt (setting.u of the Remake 0.1.3 client):
// [Id, GirlID, TalkIndex, Award kind, Award amount, Probability].
// Award kind: 1 diamonds, 2 gold, 3 affection (the table's own comment).
// ItemAward and PRI are empty in every row.
const ROWS: readonly (readonly [number, number, number, number, number, number])[] = [
  [1, 1, 2, 3, 200, 860],
  [2, 1, 3, 2, 2500, 1075],
  [3, 1, 4, 2, 2500, 1075],
  [4, 1, 5, 2, 2500, 1075],
  [5, 1, 6, 3, 200, 860],
  [6, 1, 7, 3, 200, 860],
  [7, 1, 8, 3, 200, 860],
  [8, 1, 9, 3, 200, 860],
  [9, 1, 10, 1, 50, 700],
  [10, 1, 11, 2, 2500, 1075],
  [11, 1, 2, 1, 50, 700],
  [12, 2, 3, 1, 50, 700],
  [13, 2, 4, 2, 2500, 1075],
  [14, 2, 5, 2, 2500, 1075],
  [15, 2, 6, 2, 2500, 1075],
  [16, 2, 7, 3, 200, 860],
  [17, 2, 8, 1, 50, 700],
  [18, 2, 9, 3, 200, 860],
  [19, 2, 10, 2, 2500, 1075],
  [20, 2, 11, 3, 200, 860],
  [21, 2, 2, 3, 200, 860],
  [22, 2, 3, 3, 200, 860],
  [23, 3, 4, 1, 50, 700],
  [24, 3, 5, 2, 2500, 1075],
  [25, 3, 6, 2, 2500, 1075],
  [26, 3, 7, 2, 2500, 1075],
  [27, 3, 8, 3, 200, 860],
  [28, 3, 9, 3, 200, 860],
  [29, 3, 10, 1, 50, 700],
  [30, 3, 11, 3, 200, 860],
  [31, 3, 2, 2, 2500, 1075],
  [32, 3, 3, 3, 200, 860],
  [33, 3, 4, 3, 200, 860],
  [34, 4, 5, 1, 50, 700],
  [35, 4, 6, 2, 2500, 1075],
  [36, 4, 7, 2, 2500, 1075],
  [37, 4, 8, 2, 2500, 1075],
  [38, 4, 9, 3, 200, 860],
  [39, 4, 10, 3, 200, 860],
  [40, 4, 11, 1, 50, 700],
  [41, 4, 2, 3, 200, 860],
  [42, 4, 3, 3, 200, 860],
  [43, 4, 4, 2, 2500, 1075],
  [44, 4, 5, 3, 200, 860],
  [45, 5, 6, 1, 50, 700],
  [46, 5, 7, 2, 2500, 1075],
  [47, 5, 8, 2, 2500, 1075],
  [48, 5, 9, 2, 2500, 1075],
  [49, 5, 10, 3, 200, 860],
  [50, 5, 11, 3, 200, 860],
  [51, 5, 2, 3, 200, 860],
  [52, 5, 3, 3, 200, 860],
  [53, 5, 4, 1, 50, 700],
  [54, 5, 5, 2, 2500, 1075],
  [55, 5, 6, 3, 200, 860],
  [56, 6, 7, 1, 50, 700],
  [57, 6, 8, 2, 2500, 1075],
  [58, 6, 9, 2, 2500, 1075],
  [59, 6, 10, 2, 2500, 1075],
  [60, 6, 11, 3, 200, 860],
  [61, 6, 11, 1, 50, 700],
  [62, 6, 2, 2, 2500, 1075],
  [63, 6, 3, 3, 200, 860],
  [64, 6, 4, 3, 200, 860],
  [65, 6, 5, 3, 200, 860],
  [66, 6, 6, 3, 200, 860],
  [67, 7, 2, 3, 200, 860],
  [68, 7, 3, 2, 2500, 1075],
  [69, 7, 4, 2, 2500, 1075],
  [70, 7, 5, 2, 2500, 1075],
  [71, 7, 6, 3, 200, 860],
  [72, 7, 7, 3, 200, 860],
  [73, 7, 8, 3, 200, 860],
  [74, 7, 9, 3, 200, 860],
  [75, 7, 10, 1, 50, 700],
  [76, 7, 11, 2, 2500, 1075],
  [77, 7, 2, 1, 50, 700],
  [78, 8, 3, 1, 50, 700],
  [79, 8, 4, 2, 2500, 1075],
  [80, 8, 5, 2, 2500, 1075],
  [81, 8, 6, 2, 2500, 1075],
  [82, 8, 7, 3, 200, 860],
  [83, 8, 8, 1, 50, 700],
  [84, 8, 9, 3, 200, 860],
  [85, 8, 10, 2, 2500, 1075],
  [86, 8, 11, 3, 200, 860],
  [87, 8, 2, 3, 200, 860],
  [88, 8, 3, 3, 200, 860],
  [89, 9, 4, 1, 50, 700],
  [90, 9, 5, 2, 2500, 1075],
  [91, 9, 6, 2, 2500, 1075],
  [92, 9, 7, 2, 2500, 1075],
  [93, 9, 8, 3, 200, 860],
  [94, 9, 9, 3, 200, 860],
  [95, 9, 10, 1, 50, 700],
  [96, 9, 11, 3, 200, 860],
  [97, 9, 2, 2, 2500, 1075],
  [98, 9, 3, 3, 200, 860],
  [99, 9, 4, 3, 200, 860],
  [100, 10, 5, 1, 50, 700],
  [101, 10, 6, 2, 2500, 1075],
  [102, 10, 7, 2, 2500, 1075],
  [103, 10, 8, 2, 2500, 1075],
  [104, 10, 9, 3, 200, 860],
  [105, 10, 10, 3, 200, 860],
  [106, 10, 11, 1, 50, 700],
  [107, 10, 2, 3, 200, 860],
  [108, 10, 3, 3, 200, 860],
  [109, 10, 4, 2, 2500, 1075],
  [110, 10, 5, 3, 200, 860],
  [111, 11, 6, 1, 50, 700],
  [112, 11, 7, 2, 2500, 1075],
  [113, 11, 8, 2, 2500, 1075],
  [114, 11, 9, 2, 2500, 1075],
  [115, 11, 10, 3, 200, 860],
  [116, 11, 11, 3, 200, 860],
  [117, 11, 2, 3, 200, 860],
  [118, 11, 3, 3, 200, 860],
  [119, 11, 4, 1, 50, 700],
  [120, 11, 5, 2, 2500, 1075],
  [121, 11, 6, 3, 200, 860],
  [122, 12, 7, 1, 50, 700],
  [123, 12, 8, 2, 2500, 1075],
  [124, 12, 9, 2, 2500, 1075],
  [125, 12, 10, 2, 2500, 1075],
  [126, 12, 11, 3, 200, 860],
  [127, 12, 11, 1, 50, 700],
  [128, 12, 2, 2, 2500, 1075],
  [129, 12, 3, 3, 200, 860],
  [130, 12, 4, 3, 200, 860],
  [131, 12, 5, 3, 200, 860],
  [132, 12, 6, 3, 200, 860],
];

export const RANDOM_EVENT_ROWS: readonly RandomEventRow[] = Object.freeze(
  ROWS.map(([id, girlId, talkIndex, kind, amount, probability]) =>
    Object.freeze({ id, girlId, talkIndex, kind, amount, probability }),
  ),
);

export function randomEventRow(id: number): RandomEventRow | undefined {
  return RANDOM_EVENT_ROWS.find((row) => row.id === id);
}

/**
 * The row's award: diamonds (1) and gold (2) as money items, affection (3) as
 * three of the girl's gift items.
 * [INFER] house rule, not in the table: the client shows the reward from GDPLN
 * and no item stands for affection points, so a kind 3 row (200 affection) pays
 * three of the girl's gift items (60 affection exp each, 75 as her favourite:
 * girl-gift-data.ts) instead of raw points
 * (`5-1-<girlId>-2-<count>`, like the birthday present).
 */
export function randomEventAward(row: RandomEventRow): BaseAward {
  if (row.kind === 1) return Object.freeze([15, 2, 1, 1, row.amount]) as BaseAward;
  if (row.kind === 2) return Object.freeze([15, 1, 1, 1, row.amount]) as BaseAward;
  if (row.kind === 3) return Object.freeze([5, 1, row.girlId, 2, 3]) as BaseAward;
  throw new Error(`Unknown random event award kind ${row.kind}`);
}

/**
 * The cartoon the client plays.
 * [INFER] the table's own cartoons are not in the 0.1.3 client; the girl's
 * line cartoon of that number is used instead (`girlNN/girlNN_lineTT`).
 */
export function randomEventPlot(row: RandomEventRow): string {
  const girl = String(row.girlId).padStart(2, "0");
  const line = String(row.talkIndex).padStart(2, "0");
  return `girl${girl}/girl${girl}_line${line}`;
}

export function randomEventMessage(row: RandomEventRow): {
  ID: number;
  Type: number;
  Detail: number;
  Plot: string;
  GDPLN: string;
} {
  return {
    ID: row.id,
    Type: 1,
    Detail: row.girlId,
    Plot: randomEventPlot(row),
    GDPLN: randomEventAward(row).join("-"),
  };
}

export function pickRandomEvent(
  ownedGirlIds: readonly number[],
  random: () => number,
): RandomEventRow | null {
  const girls = [...new Set(ownedGirlIds)]
    .filter((id) => RANDOM_EVENT_ROWS.some((row) => row.girlId === id))
    .sort((a, b) => a - b);
  if (girls.length === 0) return null;
  const girl = girls[Math.min(girls.length - 1, Math.floor(random() * girls.length))]!;
  const rows = RANDOM_EVENT_ROWS.filter((row) => row.girlId === girl);
  const total = rows.reduce((sum, row) => sum + row.probability, 0);
  let r = random() * total;
  for (const row of rows) {
    if (r < row.probability) return row;
    r -= row.probability;
  }
  return rows[rows.length - 1]!;
}
