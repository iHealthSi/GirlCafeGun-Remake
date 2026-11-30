import { describe, expect, it } from "vitest";

import * as girlTest from "../src/game-data/girl-test-data.js";

// Runbook L-02 (2026-11-30, Alex: build Girl Trial): the character trial
// (UI_GirlTest). The client keeps its state in task group 33, two bits per
// digit (girltestlogic.lua:5-20): task 2 = star rewards claimed (digits 1-5),
// task 3 = levels cleared (digits 1-5), tasks 11-15 = the six goal digits of
// levels 1-5. Port of the C# build's EventMiscFeature.cs:169-243.

const task = (id: number) => String((33 << 16) | id);

describe("girl test data", () => {
  it("reads and writes two-bit digits", () => {
    expect(girlTest.girlTestDigit(0b10_01_00, 1)).toBe(0);
    expect(girlTest.girlTestDigit(0b10_01_00, 2)).toBe(1);
    expect(girlTest.girlTestDigit(0b10_01_00, 3)).toBe(2);
    expect(girlTest.withGirlTestDigit(0, 3, 2)).toBe(0b10_00_00);
    expect(girlTest.withGirlTestDigit(0b11_11_11, 2, 0)).toBe(0b11_00_11);
    expect(girlTest.girlTestTaskId(3)).toBe((33 << 16) | 3);
  });

  it("holds the five levels and five star rewards of period 1", () => {
    expect(girlTest.GIRL_TEST_OPEN_PERIOD).toBe(1);
    expect(girlTest.GIRL_TEST_FIRST_AWARD).toEqual([15, 2, 1, 1, 10]);
    expect(
      girlTest.GIRL_TEST_REWARDS.map(({ rewardId, starGoal }) => [rewardId, starGoal]),
    ).toEqual([
      [1, 5],
      [2, 10],
      [3, 15],
      [4, 20],
      [5, 30],
    ]);
    expect(girlTest.GIRL_TEST_REWARDS[4]!.awards).toEqual([
      [7, 1, 1, 2, 1],
      [7, 1, 2, 2, 1],
      [7, 1, 3, 2, 5],
    ]);
  });

  it("pays the first clear once and copies the goal digits", () => {
    const first = girlTest.girlTestLevelPass(
      {},
      { levelId: 2, passType: 1, info: "120010" },
    );
    expect(first.awards).toEqual([[15, 2, 1, 1, 10]]);
    expect(first.values).toEqual({
      [task(3)]: 1 << 2,
      // digit k of "120010" -> bits 2k-2..2k-1
      [task(12)]: 1 | (2 << 2) | (1 << 8),
    });

    const again = girlTest.girlTestLevelPass(
      { ...first.values },
      { levelId: 2, passType: 1, info: "220020" },
    );
    expect(again.awards).toEqual([]);
    expect(again.values).toEqual({ [task(12)]: 2 | (2 << 2) | (2 << 8) });
  });

  it("ignores exits, unknown levels and digits above 2", () => {
    expect(
      girlTest.girlTestLevelPass({}, { levelId: 1, passType: 2, info: "NULL" }),
    ).toEqual({
      values: {},
      awards: [],
    });
    expect(
      girlTest.girlTestLevelPass({}, { levelId: 6, passType: 1, info: "111111" }),
    ).toEqual({
      values: {},
      awards: [],
    });
    const odd = girlTest.girlTestLevelPass(
      { [task(3)]: 1 },
      { levelId: 1, passType: 1, info: "9x1" },
    );
    expect(odd).toEqual({ values: { [task(11)]: 1 << 4 }, awards: [] });
  });

  it("counts stars and claims a star reward once", () => {
    // Level 1: digits 1, 2, 1, 0, 0, 0 -> 3 stars; level 3: 2, 2 -> 2 stars.
    const values = {
      [task(11)]: 1 | (2 << 2) | (1 << 4),
      [task(13)]: 2 | (2 << 2),
    };
    expect(girlTest.girlTestStarCount(values)).toBe(5);
    const claim = girlTest.girlTestClaim(values, 1);
    expect(claim).toEqual({
      values: { [task(2)]: 1 },
      awards: [
        [7, 1, 1, 2, 1],
        [7, 1, 2, 2, 1],
        [7, 1, 3, 2, 1],
      ],
    });
    expect(girlTest.girlTestClaim({ ...values, ...claim!.values }, 1)).toBeNull();
    expect(girlTest.girlTestClaim(values, 2)).toBeNull(); // needs 10 stars
    expect(girlTest.girlTestClaim(values, 9)).toBeNull(); // no such reward
  });
});
