import type { BaseAward } from "./chapter-config.js";

/**
 * Girl Trial (character trial, client screen UI_GirlTest), period 1.
 *
 * The client asks for the open period with LuaCall 202 (`GirlTest_OpenQi`; reply
 * `{ Result }`, 0 = closed, `girltestlogic.lua:49-57`) and needs stage 2-6 cleared
 * (`GirlTestLogic:IsOpen`, `girltestlogic.lua:37-46`). The fights are local; the
 * client then sends 203 `{levelID, passType, info}` (`ui_missionsuccess.lua:2211`;
 * passType 1 = clear, `info` = the six goal digits as a string), and claims star
 * rewards with 204 `{rewardID}` / 205 `{rewardIDS}` (`ui_challenge.lua:110, 135`).
 *
 * It keeps the state in task group 33, two bits per digit, digit k at bits
 * 2k-2..2k-1 (`girltestlogic.lua:5-20`): task 2 = star rewards claimed (digit k =
 * reward k), task 3 = levels cleared (digit k = level k), tasks 11-15 = the goal
 * digits of levels 1-5 (0 none, 1 reached now, 2 reached before). The client never
 * writes group 33 itself.
 *
 * Tables: `activities/girltest/` of the Remake 0.1.3 setting.u. girltestlevel.txt
 * gives every level the FirstAward [15-2-1-1-10]; girltestreward.txt gives reward N
 * StarGoal 5/10/15/20/30 and [7-1-1-2-1, 7-1-2-2-1, 7-1-3-2-N]. The rules are a port
 * of the C# build's EventMiscFeature.cs:169-243 (it wrote the same digits).
 */
export const LUA_COMMAND_GIRL_TEST_LEVEL_PASS = 203;
export const LUA_COMMAND_GIRL_TEST_AWARD_ONE = 204;
export const LUA_COMMAND_GIRL_TEST_AWARD_SOME = 205;

/** The only period of the client tables. The client checks no dates (`IsOpen`). */
export const GIRL_TEST_OPEN_PERIOD = 1;
export const GIRL_TEST_TASK_GROUP = 33;

const REWARDS_TASK = 2;
const PASS_TASK = 3;
const STARS_TASK_BASE = 10;
const LEVELS = 5;
const STARS_PER_LEVEL = 6;

export const GIRL_TEST_FIRST_AWARD: BaseAward = Object.freeze([
  15, 2, 1, 1, 10,
]) as unknown as BaseAward;

export interface GirlTestReward {
  rewardId: number;
  starGoal: number;
  awards: readonly BaseAward[];
}

// girltestreward.txt: [RewardId, StarGoal]; the last item's count is the RewardId.
const REWARD_GOALS: readonly (readonly [number, number])[] = [
  [1, 5],
  [2, 10],
  [3, 15],
  [4, 20],
  [5, 30],
];

export const GIRL_TEST_REWARDS: readonly GirlTestReward[] = Object.freeze(
  REWARD_GOALS.map(([rewardId, starGoal]) =>
    Object.freeze({
      rewardId,
      starGoal,
      awards: Object.freeze([
        [7, 1, 1, 2, 1],
        [7, 1, 2, 2, 1],
        [7, 1, 3, 2, rewardId],
      ] as BaseAward[]),
    }),
  ),
);

export function girlTestTaskId(id: number): number {
  return (GIRL_TEST_TASK_GROUP << 16) | id;
}

export function girlTestDigit(value: number, k: number): number {
  return (value >>> (2 * (k - 1))) & 3;
}

export function withGirlTestDigit(value: number, k: number, digit: number): number {
  const shift = 2 * (k - 1);
  return ((value & ~(3 << shift)) | ((digit & 3) << shift)) >>> 0;
}

function task(taskValues: Readonly<Record<string, number>>, id: number): number {
  return taskValues[String(girlTestTaskId(id))] ?? 0;
}

export function girlTestStarCount(
  taskValues: Readonly<Record<string, number>>,
): number {
  let stars = 0;
  for (let level = 1; level <= LEVELS; level += 1) {
    const value = task(taskValues, STARS_TASK_BASE + level);
    for (let k = 1; k <= STARS_PER_LEVEL; k += 1) {
      const digit = girlTestDigit(value, k);
      if (digit === 1 || digit === 2) stars += 1;
    }
  }
  return stars;
}

export interface GirlTestChange {
  /** Task values to store, keyed `String(girlTestTaskId(id))`. */
  values: Record<string, number>;
  awards: BaseAward[];
}

/**
 * LuaCall 203. A first clear pays the FirstAward and marks the level; every clear
 * stores the goal digits the client sends (0, 1 or 2 each; other characters keep
 * the digit). Exits (passType 2-4) and unknown levels change nothing.
 */
export function girlTestLevelPass(
  taskValues: Readonly<Record<string, number>>,
  call: { levelId: number; passType: number; info: unknown },
): GirlTestChange {
  const change: GirlTestChange = { values: {}, awards: [] };
  const { levelId } = call;
  if (
    call.passType !== 1 ||
    !Number.isInteger(levelId) ||
    levelId < 1 ||
    levelId > LEVELS
  )
    return change;
  const pass = task(taskValues, PASS_TASK);
  if (girlTestDigit(pass, levelId) === 0) {
    change.awards.push([...GIRL_TEST_FIRST_AWARD] as BaseAward);
    change.values[String(girlTestTaskId(PASS_TASK))] = withGirlTestDigit(
      pass,
      levelId,
      1,
    );
  }
  if (typeof call.info === "string") {
    let stars = task(taskValues, STARS_TASK_BASE + levelId);
    const length = Math.min(STARS_PER_LEVEL, call.info.length);
    for (let k = 1; k <= length; k += 1) {
      const character = call.info[k - 1];
      if (character === "0" || character === "1" || character === "2")
        stars = withGirlTestDigit(stars, k, Number(character));
    }
    change.values[String(girlTestTaskId(STARS_TASK_BASE + levelId))] = stars;
  }
  return change;
}

/**
 * LuaCall 204/205, one reward. Null when the reward does not exist, the stars do
 * not reach its goal, or it was claimed.
 */
export function girlTestClaim(
  taskValues: Readonly<Record<string, number>>,
  rewardId: number,
): GirlTestChange | null {
  const reward = GIRL_TEST_REWARDS.find((row) => row.rewardId === rewardId);
  if (!reward) return null;
  if (girlTestStarCount(taskValues) < reward.starGoal) return null;
  const claimed = task(taskValues, REWARDS_TASK);
  if (girlTestDigit(claimed, rewardId) !== 0) return null;
  return {
    values: {
      [String(girlTestTaskId(REWARDS_TASK))]: withGirlTestDigit(claimed, rewardId, 1),
    },
    awards: reward.awards.map((award) => [...award] as BaseAward),
  };
}
