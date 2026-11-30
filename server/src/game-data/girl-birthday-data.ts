import type { BaseAward } from "./chapter-config.js";

/**
 * Girl birthday present (LuaCall 136, `Cafe_GetBirthDayReward`).
 *
 * On a girl's birthday the café shows a present; a tap plays the birthday plot and
 * then sends `{ girlId }` (`GirlCommon.PlayBirthdayPlot`, girlcommon.lua:1390-1404;
 * `NCafeNet.ReqGetBirthdayPresent`, ncafenet.lua:432-437). The client asks only when
 * task (58, girlId) is below the current year (`GirlCommon:IsGetBirthDayAward`,
 * girlcommon.lua:1440-1447; `GirlConfig.nBirthDayGroup = 58`, girlconfig.lua:70).
 * It shows the row's own Award list after `{ nRet = 0 }` (ncafenet.lua:440-447).
 */
export const GIRL_BIRTHDAY_TASK_GROUP = 58;
export const LUA_COMMAND_GIRL_BIRTHDAY = 136;

export interface GirlBirthday {
  girlId: number;
  month: number;
  day: number;
  awards: readonly BaseAward[];
}

// Rows of `girl/girlbirthday.txt` in the setting.u of the Remake 0.1.3 client
// (Id, Month, Day, Award), copied as they are. Girl 6's row also pays girl 16
// (the twins' birthday). The C# build reads the same table (GirlBirthday.txt).
const ROWS: readonly (readonly [number, number, number, string])[] = [
  [7, 1, 18, "[15-2-1-1-20,15-1-1-1-5000,5-1-7-2-5,5-1-7-4-2,10-1-1-3-3]"],
  [5, 2, 12, "[15-2-1-1-20,15-1-1-1-5000,5-1-5-2-5,5-1-5-4-2,10-1-1-3-3]"],
  [15, 2, 24, "[15-2-1-1-20,15-1-1-1-5000,5-1-15-2-5,5-1-15-4-2,10-1-1-3-3]"],
  [3, 4, 1, "[15-2-1-1-20,15-1-1-1-5000,5-1-3-2-5,5-1-3-4-2,10-1-1-3-3]"],
  [9, 5, 14, "[15-2-1-1-20,15-1-1-1-5000,5-1-9-2-5,5-1-9-4-2,10-1-1-3-3]"],
  [13, 5, 25, "[15-2-1-1-20,15-1-1-1-5000,5-1-13-2-5,5-1-13-4-2,10-1-1-3-3]"],
  [1, 6, 14, "[15-2-1-1-20,15-1-1-1-5000,5-1-1-2-5,5-1-1-4-2,10-1-1-3-3]"],
  [8, 7, 6, "[15-2-1-1-20,15-1-1-1-5000,5-1-8-2-5,5-1-8-4-2,10-1-1-3-3]"],
  [11, 7, 30, "[15-2-1-1-20,15-1-1-1-5000,5-1-11-2-5,5-1-11-4-2,10-1-1-3-3]"],
  [
    6,
    8,
    30,
    "[15-2-1-1-40,15-1-1-1-10000,5-1-6-2-5,5-1-6-4-2,5-1-16-2-5,5-1-16-4-2,10-1-1-3-6]",
  ],
  [14, 9, 12, "[15-2-1-1-20,15-1-1-1-5000,5-1-14-2-5,5-1-14-4-2,10-1-1-3-3]"],
  [4, 10, 10, "[15-2-1-1-20,15-1-1-1-5000,5-1-4-2-5,5-1-4-4-2,10-1-1-3-3]"],
  [12, 11, 13, "[15-2-1-1-20,15-1-1-1-5000,5-1-12-2-5,5-1-12-4-2,10-1-1-3-3]"],
  [10, 12, 2, "[15-2-1-1-20,15-1-1-1-5000,5-1-10-2-5,5-1-10-4-2,10-1-1-3-3]"],
  [2, 12, 28, "[15-2-1-1-20,15-1-1-1-5000,5-1-2-2-5,5-1-2-4-2,10-1-1-3-3]"],
];

function parseAwards(text: string): readonly BaseAward[] {
  return Object.freeze(
    text
      .replace(/^\[|\]$/g, "")
      .split(",")
      .map((part) => {
        const award = part.split("-").map(Number);
        if (award.length !== 5 || award.some((n) => !Number.isSafeInteger(n) || n < 0))
          throw new Error(`Invalid birthday award ${part}`);
        return Object.freeze(award) as unknown as BaseAward;
      }),
  );
}

export const GIRL_BIRTHDAYS: readonly GirlBirthday[] = Object.freeze(
  ROWS.map(([girlId, month, day, awards]) =>
    Object.freeze({ girlId, month, day, awards: parseAwards(awards) }),
  ),
);

export function girlBirthdayTaskKey(girlId: number): string {
  return String((GIRL_BIRTHDAY_TASK_GROUP << 16) | girlId);
}

/**
 * The calendar date the birthday check uses: the game day, which turns at 04:00
 * UTC+8 (`GetLocalDay4AM`, lib.lua:1705-1710, with ServerStatus.Zone 8).
 * [INFER] The client itself compares the phone's local date (`os.date` in
 * `GirlCommon.IsGirlBirthday`, girlcommon.lua:1427-1438; year from `Time2Date`,
 * lib.lua:1748-1752); the server cannot see the phone's zone. The game day equals
 * the local date of a phone at UTC+4.
 */
export function girlBirthdayDate(nowMs: number): {
  year: number;
  month: number;
  day: number;
} {
  const shifted = new Date(nowMs + 4 * 3_600_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

export type GirlBirthdayRefusal =
  "invalid_girl" | "not_birthday" | "girl_not_owned" | "already_claimed";

export interface GirlBirthdayPlayer {
  girls: readonly { girlId: number }[];
  taskValues: Record<string, number>;
}

/**
 * Pays the birthday present once a year. Returns the refusal reason, or the row
 * that was paid; `grant` receives the row's awards.
 */
export function claimGirlBirthday(
  player: GirlBirthdayPlayer,
  girlId: unknown,
  nowMs: number,
  grant: (awards: readonly BaseAward[]) => void,
): GirlBirthday | GirlBirthdayRefusal {
  if (typeof girlId !== "number" || !Number.isSafeInteger(girlId) || girlId <= 0)
    return "invalid_girl";
  const today = girlBirthdayDate(nowMs);
  const row = GIRL_BIRTHDAYS.find(
    (entry) =>
      entry.girlId === girlId && entry.month === today.month && entry.day === today.day,
  );
  if (!row) return "not_birthday";
  if (!player.girls.some((girl) => girl.girlId === girlId)) return "girl_not_owned";
  const key = girlBirthdayTaskKey(girlId);
  if ((player.taskValues[key] ?? 0) >= today.year) return "already_claimed";
  grant(row.awards);
  player.taskValues[key] = today.year;
  return row;
}
