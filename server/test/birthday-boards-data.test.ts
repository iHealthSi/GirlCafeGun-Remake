import { describe, expect, it } from "vitest";

import {
  ACTIVITY_ACHIEVEMENT_TASK_GROUP,
  ActivityAchievementCatalog,
  achievementProgress,
  makeAchievementTaskId,
  makeAchievementTaskValue,
  reconcileBirthdayBoards,
  requiredAchievementCount,
  type ActivityAchievementPlayer,
} from "../src/game-data/activity-achievement-data.js";
import {
  SANDBOX_DEDUCTION_ACTIVITY_ID,
  claimSudokuBoard,
} from "../src/game-data/birthday-board-claims.js";
import {
  BIRTHDAY_BOARDS,
  BIRTHDAY_BOARD_YEAR_INDEX,
  SUDOKU_MARK_TASK_GROUP,
  birthdayBoard,
  birthdayBoardWindow,
  birthdayTime,
} from "../src/game-data/birthday-board-data.js";
import type { BaseAward } from "../src/game-data/chapter-config.js";
import { GIRL_BIRTHDAYS } from "../src/game-data/girl-birthday-data.js";
import { isGrantableAward } from "../src/persistence/player-repository.js";

const catalog = ActivityAchievementCatalog.loadDefault();

function player(): ActivityAchievementPlayer {
  return {
    taskValues: {},
    level: 1,
    registerTime: 0,
    levels: [],
    girls: [],
    inventory: [],
    eightDaySignUp: { cumulativeDays: 0 },
  };
}

const cellKey = (id: number): string =>
  String(makeAchievementTaskId(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id));
const markKey = (activityId: number, index: number): string =>
  String(makeAchievementTaskId(SUDOKU_MARK_TASK_GROUP, activityId * 10 + index));

function completeCells(
  target: ActivityAchievementPlayer,
  ids: readonly number[],
): void {
  for (const id of ids) {
    const config = catalog.achievement(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id)!;
    target.taskValues[cellKey(id)] = makeAchievementTaskValue(
      requiredAchievementCount(config),
      false,
    );
  }
}

function lineCells(activityId: number, index: number): readonly number[] {
  return catalog.sudokuLines(activityId).find((line) => line.index === index)!
    .achievementIds;
}

function lineAwards(activityId: number, index: number): BaseAward[] {
  return [
    ...catalog.sudokuLines(activityId).find((line) => line.index === index)!.awards!,
  ];
}

/** A player whose board is open and whose year task is set, so nothing is reset. */
function openBoard(nowMs: number): ActivityAchievementPlayer {
  const target = player();
  reconcileBirthdayBoards(target, catalog, nowMs);
  return target;
}

function claim(
  target: ActivityAchievementPlayer,
  request: { activityId: number; index: number | undefined; getAll: boolean },
  nowMs: number,
) {
  const granted: BaseAward[][] = [];
  const result = claimSudokuBoard(
    target,
    catalog,
    request,
    nowMs,
    (awards) => granted.push([...awards]),
    isGrantableAward,
  );
  return { result, granted };
}

describe("birthday board windows", () => {
  it("opens board 252 from 2026-11-21 04:00 to 2026-12-07 04:00 UTC+8", () => {
    const board = birthdayBoard(252)!;
    const window = birthdayBoardWindow(board, Date.parse("2026-12-02T10:00:00Z"));
    expect(window.active).toBe(true);
    expect(window.year).toBe(2026);
    expect(window.birthday).toBe(Date.UTC(2026, 11, 1, 16) / 1_000);
    expect(window.begin).toBe(Date.UTC(2026, 10, 20, 20) / 1_000);
    expect(window.end).toBe(Date.UTC(2026, 11, 6, 20) / 1_000);
    expect(birthdayBoardWindow(board, Date.parse("2026-12-06T19:59:59Z")).active).toBe(
      true,
    );
    expect(birthdayBoardWindow(board, Date.parse("2026-12-06T20:00:00Z")).active).toBe(
      false,
    );
  });

  it("keeps board 258 (girl 2) in the year of its birthday after New Year", () => {
    const window = birthdayBoardWindow(
      birthdayBoard(258)!,
      Date.parse("2027-01-05T00:00:00Z"),
    );
    expect(window.year).toBe(2026);
    expect(window.active).toBe(true);
  });

  it("matches ActivityList.txt and girlbirthday.txt for all 15 boards", () => {
    expect(BIRTHDAY_BOARDS).toHaveLength(15);
    for (const board of BIRTHDAY_BOARDS) {
      const entry = catalog.activity(board.activityId)!;
      expect(entry.template, `activity ${board.activityId}`).toBe(6);
      const years = [2019, 2020, 2021, 2022].filter(
        (year) =>
          birthdayTime(board, year) + board.beginOffset === entry.showBeginTime &&
          birthdayTime(board, year) + board.endOffset === entry.endTime,
      );
      expect(years, `activity ${board.activityId}`).toHaveLength(1);
      const birthday = GIRL_BIRTHDAYS.find((row) => row.girlId === board.girlId)!;
      expect([board.month, board.day]).toEqual([birthday.month, birthday.day]);
      const lines = catalog.sudokuLines(board.activityId).filter((l) => l.index >= 1);
      expect(lines).toHaveLength(board.lines);
    }
  });

  it("shows a board in the progress projection only inside its window", () => {
    const inside = Date.parse("2026-12-02T10:00:00Z");
    expect(catalog.shownActivityIds(inside, 0)).toContain(252);
    expect(
      catalog.shownActivityIds(Date.parse("2026-08-01T00:00:00Z"), 0),
    ).not.toContain(252);
  });
});

describe("birthday board yearly reset", () => {
  it("clears marks and cell progress of the old year once, then keeps them", () => {
    const now = Date.parse("2026-12-02T10:00:00Z");
    const target = player();
    const yearKey = markKey(252, BIRTHDAY_BOARD_YEAR_INDEX);
    target.taskValues[yearKey] = 2025;
    for (let index = 0; index <= 6; index += 1)
      target.taskValues[markKey(252, index)] = 1;
    completeCells(target, lineCells(252, 0));
    const other = cellKey(4170 + 1_000_000);
    target.taskValues[other] = 7;

    reconcileBirthdayBoards(target, catalog, now);
    expect(target.taskValues[yearKey]).toBe(2026);
    for (let index = 0; index <= 6; index += 1)
      expect(target.taskValues[markKey(252, index)] ?? 0).toBe(0);
    for (const id of lineCells(252, 0))
      expect(target.taskValues[cellKey(id)] ?? 0).toBe(0);
    expect(target.taskValues[other]).toBe(7);

    target.taskValues[markKey(252, 1)] = 1;
    completeCells(target, lineCells(252, 1));
    reconcileBirthdayBoards(target, catalog, now);
    expect(target.taskValues[markKey(252, 1)]).toBe(1);
    expect(
      achievementProgress(target.taskValues[cellKey(lineCells(252, 1)[0]!)] ?? 0),
    ).toBeGreaterThan(0);
  });

  it("clears only the board's own cells, not ActivityTemplate5 missions under the same id (277)", () => {
    // ActivityTemplate5.txt has a stray row with id 277 that lists the Darwin
    // Test missions 2701-2720; board 277 (girl 3) opens 2027-03-16 04:00 UTC+8.
    const now = Date.parse("2027-03-20T10:00:00Z");
    const target = player();
    target.taskValues[cellKey(2701)] = 7;
    completeCells(target, lineCells(277, 0));
    reconcileBirthdayBoards(target, catalog, now);
    expect(target.taskValues[cellKey(2701)]).toBe(7);
    for (const id of lineCells(277, 0))
      expect(target.taskValues[cellKey(id)] ?? 0).toBe(0);
  });
});

describe("sudoku board claims", () => {
  const now = Date.parse("2026-11-25T04:00:00Z");

  it("pays get-all only for complete lines and refuses a second get-all", () => {
    const target = openBoard(now);
    completeCells(target, lineCells(252, 1));
    const first = claim(target, { activityId: 252, index: -1, getAll: true }, now);
    expect(first.result).toEqual({
      ok: true,
      indices: [1],
      awards: lineAwards(252, 1),
    });
    expect(first.granted).toEqual([lineAwards(252, 1)]);
    expect(target.taskValues[markKey(252, 1)]).toBe(1);
    expect(
      claim(target, { activityId: 252, index: -1, getAll: true }, now).result,
    ).toEqual({
      ok: false,
      reason: "nothing_ready",
    });
    completeCells(target, lineCells(252, 0));
    const rest = claim(target, { activityId: 252, index: -1, getAll: true }, now);
    expect(rest.result).toMatchObject({ ok: true, indices: [2, 3, 4, 5, 6] });
  });

  it("pays the final gift only with every line claimed and after the birthday time", () => {
    const early = Date.parse("2026-11-25T04:00:00Z");
    const birthday = Date.UTC(2026, 11, 1, 16);
    const target = openBoard(early);
    expect(
      claim(target, { activityId: 252, index: 0, getAll: false }, birthday).result,
    ).toEqual({
      ok: false,
      reason: "final_not_ready",
    });
    completeCells(target, lineCells(252, 0));
    claim(target, { activityId: 252, index: -1, getAll: true }, early);
    // Every line is marked, the birthday is not here yet.
    expect(
      claim(target, { activityId: 252, index: 0, getAll: false }, early).result,
    ).toEqual({
      ok: false,
      reason: "final_not_ready",
    });
    const paid = claim(target, { activityId: 252, index: 0, getAll: false }, birthday);
    expect(paid.result).toEqual({ ok: true, indices: [0], awards: lineAwards(252, 0) });
    expect(
      claim(target, { activityId: 252, index: 0, getAll: false }, birthday).result,
    ).toEqual({
      ok: false,
      reason: "already_claimed",
    });
  });

  it("claims one line of the box board 116 by index", () => {
    const at = Date.parse("2026-08-31T04:00:00Z");
    const target = openBoard(at);
    expect(birthdayBoard(116)!.lines).toBe(7);
    expect(
      claim(target, { activityId: 116, index: 3, getAll: false }, at).result,
    ).toEqual({
      ok: false,
      reason: "line_not_ready",
    });
    completeCells(target, lineCells(116, 3));
    expect(
      claim(target, { activityId: 116, index: 3, getAll: false }, at).result,
    ).toEqual({
      ok: true,
      indices: [3],
      awards: lineAwards(116, 3),
    });
  });

  it("claims a line and the final gift of activity 20 (no birthday)", () => {
    const at = Date.parse("2026-12-02T04:00:00Z");
    const target = player();
    completeCells(target, lineCells(SANDBOX_DEDUCTION_ACTIVITY_ID, 2));
    expect(
      claim(target, { activityId: 20, index: 2, getAll: false }, at).result,
    ).toMatchObject({ ok: true, indices: [2] });
    expect(
      claim(target, { activityId: 20, index: 0, getAll: false }, at).result,
    ).toEqual({
      ok: false,
      reason: "final_not_ready",
    });
    completeCells(target, lineCells(20, 0));
    expect(
      claim(target, { activityId: 20, index: 0, getAll: false }, at).result,
    ).toMatchObject({
      ok: true,
      indices: [0],
    });
  });

  it("refuses a closed birthday board and an unknown activity", () => {
    const at = Date.parse("2026-08-01T00:00:00Z");
    expect(
      claim(player(), { activityId: 252, index: -1, getAll: true }, at).result,
    ).toEqual({
      ok: false,
      reason: "board_closed",
    });
    expect(
      claim(player(), { activityId: 59, index: 1, getAll: false }, at).result,
    ).toEqual({
      ok: false,
      reason: "unknown_activity",
    });
  });

  it("every award of the 16 boards can be granted", () => {
    for (const activityId of [
      20,
      ...BIRTHDAY_BOARDS.map((board) => board.activityId),
    ]) {
      const lines = catalog.sudokuLines(activityId);
      expect(lines.length, `activity ${activityId}`).toBeGreaterThan(1);
      for (const line of lines) {
        expect(line.awards, `${activityId}/${line.index}`).not.toBeNull();
        expect(
          line.awards!.every(isGrantableAward),
          `${activityId}/${line.index}`,
        ).toBe(true);
      }
    }
  });
});
