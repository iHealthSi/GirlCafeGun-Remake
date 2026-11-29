import { describe, expect, it } from "vitest";

import {
  addGirlMissionProgress,
  applyGirlMissionPick,
  GIRL_MISSION_FIRST_VIEW_KEY,
  GIRL_MISSION_GIRL_KEY,
  GIRL_MISSION_ID_KEY,
  GIRL_MISSIONS,
  girlMissionRewardText,
  pickGirlMission,
  type GirlMissionCandidate,
} from "../src/game-data/girl-mission-data.js";

const girl = (girlId: number, extra: Partial<GirlMissionCandidate> = {}) => ({
  girlId,
  atMaxAffection: false,
  isMainGirl: false,
  isWaiter: false,
  ...extra,
});
const allUnlocked = () => true;
const seeds = Array.from({ length: 300 }, (_, day) => `1:2026-01-${day}`);

describe("girl mission data", () => {
  it("holds the six missionType 2 rows of DailyMission.txt", () => {
    expect(GIRL_MISSIONS.map(({ id, kind, target }) => [id, kind, target])).toEqual([
      [1, "headpat", 5],
      [2, "training", 1],
      [3, "gift", 1],
      [4, "fight", 1],
      [6, "mainGirl", 1],
      [7, "waiter", 1],
    ]);
    for (const mission of GIRL_MISSIONS) {
      expect(mission.affection).toBe(300);
      expect(girlMissionRewardText(mission.awards)).toBe("15-2-1-1-20;9-16-1-1-1");
    }
  });

  it("gives one pick per seed", () => {
    const candidates = [girl(1), girl(2), girl(3)];
    for (const seed of seeds)
      expect(pickGirlMission(seed, candidates, allUnlocked)).toEqual(
        pickGirlMission(seed, [...candidates].reverse(), allUnlocked),
      );
  });

  it("prefers girls below the affection cap and never asks a gift from a girl at the cap", () => {
    const capped = [girl(4, { atMaxAffection: true })];
    for (const seed of seeds) {
      expect(pickGirlMission(seed, [...capped, girl(5)], allUnlocked)?.girlId).toBe(5);
      expect(pickGirlMission(seed, capped, allUnlocked)?.missionId).not.toBe(3);
    }
  });

  it("does not ask to seat a waitress again, and skips girls above 16", () => {
    for (const seed of seeds) {
      const pick = pickGirlMission(
        seed,
        [girl(6, { isWaiter: true }), girl(17), girl(27)],
        allUnlocked,
      );
      expect(pick?.girlId).toBe(6);
      expect(pick?.missionId).not.toBe(7);
    }
    expect(pickGirlMission("x", [girl(27)], allUnlocked)).toBeNull();
  });

  it("counts only the day's girl and kind, up to the target, keeping the claim bit", () => {
    const tasks: Record<string, number> = {};
    applyGirlMissionPick(tasks, { girlId: 3, missionId: 1 });
    expect(tasks[GIRL_MISSION_GIRL_KEY]).toBe(3);
    expect(tasks[GIRL_MISSION_ID_KEY]).toBe(1);
    expect(tasks[GIRL_MISSION_FIRST_VIEW_KEY]).toBe(0);
    const key = String((5 << 16) | 1);
    expect(addGirlMissionProgress(tasks, "headpat", 4)).toBe(false);
    expect(addGirlMissionProgress(tasks, "gift", 3)).toBe(false);
    for (let pat = 0; pat < 7; pat++) addGirlMissionProgress(tasks, "headpat", 3);
    expect(tasks[key]).toBe(10);
    tasks[key] = 11;
    expect(addGirlMissionProgress(tasks, "headpat", 3)).toBe(false);
    expect(tasks[key]).toBe(11);
  });
});
