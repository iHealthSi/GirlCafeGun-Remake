/**
 * Girl birthday boards (ActivityList Template 6 with a SodukuActivityBirth row).
 *
 * House rule (Alex, 2026-12-02): each girl's last birthday board comes back every
 * year around her birthday, with the original window length; older boards of the
 * same girl stay closed. The client recipe `release/client/birthday_boards.lua`
 * uses the same numbers.
 *
 * Offsets are seconds from the girl's birthday 00:00 UTC+8, computed from the
 * ShowBeginTime and EndTime of `activity/activitylist.txt` and the birthday rows
 * of `girl-birthday-data.ts`. The client shifts os.time to the server zone 8
 * after login (preload.lua:246-282), so table dates are UTC+8 wall clock.
 */
export interface BirthdayBoard {
  activityId: number;
  girlId: number;
  month: number;
  day: number;
  beginOffset: number;
  endOffset: number;
  /** Line indices 1..lines; index 0 is the final gift. */
  lines: number;
}

// [activityId, girlId, month, day, beginOffset, endOffset, lines]
const ROWS: readonly (readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
])[] = [
  [401, 1, 6, 14, -489600, 1310400, 6],
  [258, 2, 12, 28, -403200, 1137600, 6],
  [277, 3, 4, 1, -1353600, 446400, 6],
  [235, 4, 10, 10, -921600, 792000, 6],
  [271, 5, 2, 12, -1440000, 964800, 6],
  [116, 6, 8, 30, -144000, 1051200, 7],
  [264, 7, 1, 18, -1008000, 705600, 6],
  [208, 8, 7, 6, -1267200, 532800, 6],
  [283, 9, 5, 14, -1440000, 360000, 6],
  [252, 10, 12, 2, -936000, 446400, 6],
  [213, 11, 7, 30, 0, 1051200, 6],
  [242, 12, 11, 13, -1008000, 705600, 6],
  [286, 13, 5, 25, -576000, 1224000, 6],
  [227, 14, 9, 12, -259200, 1483200, 6],
  [274, 15, 2, 24, -57600, 1742400, 6],
];

export const BIRTHDAY_BOARDS: readonly BirthdayBoard[] = Object.freeze(
  ROWS.map(([activityId, girlId, month, day, beginOffset, endOffset, lines]) =>
    Object.freeze({ activityId, girlId, month, day, beginOffset, endOffset, lines }),
  ),
);

const BOARD_BY_ACTIVITY: ReadonlyMap<number, BirthdayBoard> = new Map(
  BIRTHDAY_BOARDS.map((board) => [board.activityId, board]),
);

export function birthdayBoard(activityId: number): BirthdayBoard | undefined {
  return BOARD_BY_ACTIVITY.get(activityId);
}

/** Task group 25: claim marks of the sudoku boards, task id = activityId * 10 + index. */
export const SUDOKU_MARK_TASK_GROUP = 25;
/**
 * Task (25, activityId * 10 + 9) holds the year of the window that the board's
 * progress belongs to. The client never reads index 9.
 */
export const BIRTHDAY_BOARD_YEAR_INDEX = 9;

const UTC8_SECONDS = 8 * 3_600;

/** The birthday 00:00 UTC+8 of the year, unix seconds. */
export function birthdayTime(board: BirthdayBoard, year: number): number {
  return Date.UTC(year, board.month - 1, board.day) / 1_000 - UTC8_SECONDS;
}

export interface BirthdayBoardWindow {
  year: number;
  begin: number;
  end: number;
  birthday: number;
  active: boolean;
}

/**
 * The window of the board that is open now, or the next one to open: the first
 * year of [Y-1, Y, Y+1] (Y = the UTC+8 calendar year) whose window has not ended.
 */
export function birthdayBoardWindow(
  board: BirthdayBoard,
  nowMs: number,
): BirthdayBoardWindow {
  const now = Math.floor(nowMs / 1_000);
  const currentYear = new Date(nowMs + UTC8_SECONDS * 1_000).getUTCFullYear();
  let found: BirthdayBoardWindow | undefined;
  for (const year of [currentYear - 1, currentYear, currentYear + 1]) {
    const birthday = birthdayTime(board, year);
    const begin = birthday + board.beginOffset;
    const end = birthday + board.endOffset;
    found = { year, begin, end, birthday, active: begin <= now && now < end };
    if (now < end) break;
  }
  return found as BirthdayBoardWindow;
}
