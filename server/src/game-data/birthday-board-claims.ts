/**
 * Claims on the sudoku boards: the 15 girl birthday boards (birthday-board-data.ts)
 * and "Sandbox Deduction" (activity 20). NormalActivityGetAward with `nIndex`:
 * UI_BirthSudokuSp (nIndex -1 with bGetAll, or 0 for the final gift),
 * UI_BirthSudokuBoxType and UI_Sudoku (one line k >= 1, or 0).
 *
 * A cell is an AchievementOther row (task group 18) with no award of its own. A
 * line is a row of SodukuActivity.txt: its award is paid once, and the claim mark
 * is task (25, activityId * 10 + index) = 1. The final gift (index 0) of a
 * birthday board needs every line marked and the birthday time reached
 * (ui_birthsudokusp.lua:232-242); the final gift of activity 20 needs its cells
 * complete.
 */
import type { BaseAward } from "./chapter-config.js";
import {
  ACTIVITY_ACHIEVEMENT_TASK_GROUP,
  type ActivityAchievementCatalog,
  type ActivityAchievementPlayer,
  achievementProgress,
  makeAchievementTaskId,
  playerAchievementSources,
  projectAchievementProgress,
  reconcileBirthdayBoards,
  requiredAchievementCount,
  type SudokuLine,
} from "./activity-achievement-data.js";
import {
  SUDOKU_MARK_TASK_GROUP,
  birthdayBoard,
  birthdayBoardWindow,
} from "./birthday-board-data.js";

/** "Sandbox Deduction": a sudoku board with no birthday. */
export const SANDBOX_DEDUCTION_ACTIVITY_ID = 20;

export interface SudokuClaimRequest {
  activityId: number;
  /** nIndex: -1 with `getAll`, 0 for the final gift, k >= 1 for one line. */
  index: number | undefined;
  getAll: boolean;
}

export type SudokuClaimRefusal =
  | "unknown_activity"
  | "board_closed"
  | "invalid_index"
  | "nothing_ready"
  | "line_not_ready"
  | "already_claimed"
  | "final_not_ready"
  | "unsupported_award";

export type SudokuClaimResult =
  | { ok: true; indices: number[]; awards: BaseAward[] }
  | { ok: false; reason: SudokuClaimRefusal };

export function isSudokuBoardActivity(activityId: number): boolean {
  return (
    activityId === SANDBOX_DEDUCTION_ACTIVITY_ID ||
    birthdayBoard(activityId) !== undefined
  );
}

function markKey(activityId: number, index: number): string {
  return String(makeAchievementTaskId(SUDOKU_MARK_TASK_GROUP, activityId * 10 + index));
}

export function claimSudokuBoard(
  player: ActivityAchievementPlayer,
  catalog: ActivityAchievementCatalog,
  request: SudokuClaimRequest,
  nowMs: number,
  grant: (awards: readonly BaseAward[]) => void,
  isGrantable: (award: BaseAward) => boolean,
): SudokuClaimResult {
  const { activityId } = request;
  const board = birthdayBoard(activityId);
  const lines = catalog.sudokuLines(activityId);
  if ((!board && activityId !== SANDBOX_DEDUCTION_ACTIVITY_ID) || lines.length === 0) {
    return { ok: false, reason: "unknown_activity" };
  }
  reconcileBirthdayBoards(player, catalog, nowMs);
  const window = board ? birthdayBoardWindow(board, nowMs) : undefined;
  if (window && !window.active) return { ok: false, reason: "board_closed" };

  const sources = playerAchievementSources(player);
  const claimed = (index: number): boolean =>
    (player.taskValues[markKey(activityId, index)] ?? 0) === 1;
  const complete = (line: SudokuLine): boolean =>
    line.achievementIds.length > 0 &&
    line.achievementIds.every((id) => {
      const config = catalog.achievement(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id);
      if (!config) return false;
      const value = projectAchievementProgress(player, config, sources);
      return achievementProgress(value) >= requiredAchievementCount(config);
    });
  const lineOf = (index: number): SudokuLine | undefined =>
    lines.find((line) => line.index === index);

  const indices: number[] = [];
  const { index } = request;
  if (request.getAll && (index === undefined || index < 0)) {
    for (const line of lines) {
      if (line.index >= 1 && !claimed(line.index) && complete(line)) {
        indices.push(line.index);
      }
    }
    indices.sort((left, right) => left - right);
    if (indices.length === 0) return { ok: false, reason: "nothing_ready" };
  } else if (index === undefined || !Number.isSafeInteger(index) || index < 0) {
    return { ok: false, reason: "invalid_index" };
  } else {
    const line = lineOf(index);
    if (!line) return { ok: false, reason: "invalid_index" };
    if (claimed(index)) return { ok: false, reason: "already_claimed" };
    if (index >= 1) {
      if (!complete(line)) return { ok: false, reason: "line_not_ready" };
    } else if (board && window) {
      const allLines = lines.filter((entry) => entry.index >= 1);
      const ready =
        allLines.length > 0 &&
        allLines.every((entry) => claimed(entry.index)) &&
        Math.floor(nowMs / 1_000) >= window.birthday;
      if (!ready) return { ok: false, reason: "final_not_ready" };
    } else if (!complete(line)) {
      return { ok: false, reason: "final_not_ready" };
    }
    indices.push(index);
  }

  const awards: BaseAward[] = [];
  for (const claimIndex of indices) {
    const line = lineOf(claimIndex);
    if (!line?.awards || !line.awards.every(isGrantable)) {
      return { ok: false, reason: "unsupported_award" };
    }
    awards.push(...line.awards);
  }
  for (const claimIndex of indices)
    player.taskValues[markKey(activityId, claimIndex)] = 1;
  grant(awards);
  return { ok: true, indices, awards };
}
