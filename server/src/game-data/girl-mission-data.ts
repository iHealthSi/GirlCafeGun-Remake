import type { BaseAward } from "./chapter-config.js";
import {
  dailyMissionProgress,
  hasClaimedDailyMission,
  makeDailyMissionTaskId,
  makeDailyMissionTaskValue,
} from "./daily-mission-data.js";

/**
 * Daily girl mission ("少女事件": DailyMission.txt rows with missionType 2).
 *
 * Client 0.1.3 (`assets/lua.u` of GCG-Offline-v0.1.3.apk):
 * - MissionManager.lua:6-8 and 609-616: the day's girl is task (5, 20000),
 *   the day's mission id is task (5, 20001).
 * - MissionManager:CheckInfoState: task (5, mission id) holds the progress in
 *   bits 1-31 and the claim mark in bit 0 (the daily-mission encoding).
 * - GirlMissionManager.lua:56-120: the café bubble shows while the progress is
 *   below the target; at the target the client sends LuaCall 173 once.
 *   UI_GirlMission:DoGetAward sends LuaCall 174 { nId = mission id }.
 * - GirlMissionManager.lua:15-16, 213-222: task (29, 100) is 0 until the
 *   client has played the start cartoon of the day; the client sets it to 1.
 * - GirlMissionManager:ChooseCartoon indexes DailyMissionPlot.txt by girl and
 *   mission, so only girls with rows there can be the day's girl.
 *
 * The original server code (Mission:SetGirlMissionFinished, Mission:
 * GetMissionReward) ran under MODULE_SERVER and is not in the client. The C#
 * build (GirlLoveFeature.cs:119-122, 575-680) answers 173 and 174 but never
 * picks a girl or counts progress.
 */
/** LuaCall.lua:156-157: GirlMissionFinish, GirlMissionReward. */
export const LUA_COMMAND_GIRL_MISSION_FINISH = 173;
export const LUA_COMMAND_GIRL_MISSION_REWARD = 174;

export const GIRL_MISSION_TASK_GROUP = 5;
export const GIRL_MISSION_GIRL_TASK_ID = 20_000;
export const GIRL_MISSION_ID_TASK_ID = 20_001;
export const GIRL_MISSION_GIRL_KEY = String(
  makeDailyMissionTaskId(GIRL_MISSION_GIRL_TASK_ID),
);
export const GIRL_MISSION_ID_KEY = String(
  makeDailyMissionTaskId(GIRL_MISSION_ID_TASK_ID),
);
/** GirlMissionManager.lua:15-16: Key_Group 29, Key_Event_IsFirst 100. */
export const GIRL_MISSION_FIRST_VIEW_KEY = String((29 << 16) | 100);

export type GirlMissionKind =
  "headpat" | "training" | "gift" | "fight" | "mainGirl" | "waiter";

export interface GirlMissionDefinition {
  id: number;
  kind: GirlMissionKind;
  target: number;
  /** ChapterLimit [chapter-index-difficulty]: the stage that unlocks the mission. */
  unlockLevel: readonly [number, number, number] | null;
  awards: readonly BaseAward[];
  /** AddGirlLove: affection for the day's girl. */
  affection: number;
}

const GIRL_MISSION_AWARDS: readonly BaseAward[] = [
  [15, 2, 1, 1, 20],
  [9, 16, 1, 1, 1],
];

/**
 * setting.u mission/dailymission.txt, the missionType 2 rows (missionId 5 is
 * missionType -1, retired). Kind from the description (lang.u):
 * 1 motou "Pet %s's head 5 times" (摸摸%s的头5次),
 * 2 waichu "Complete Training with %s once today" (今日%s完成特训1次),
 * 3 songli "Give a gift to %s once", 4 chuzhan "Clear the stage with %s once"
 * (携带%s战斗通关1次), 6 kanbanniang "Set %s as the M.Scr Grl",
 * 7 fuwusheng "Set %s as a waitress". Every row: awardsList
 * [15-2-1-1-20,9-16-1-1-1], AddGirlLove 300.
 */
const row = (
  id: number,
  kind: GirlMissionKind,
  target: number,
  unlockLevel: readonly [number, number, number] | null,
): GirlMissionDefinition => ({
  id,
  kind,
  target,
  unlockLevel,
  awards: GIRL_MISSION_AWARDS,
  affection: 300,
});

export const GIRL_MISSIONS: readonly GirlMissionDefinition[] = [
  row(1, "headpat", 5, null),
  row(2, "training", 1, [2, 4, 1]),
  row(3, "gift", 1, [2, 1, 1]),
  row(4, "fight", 1, [2, 1, 1]),
  row(6, "mainGirl", 1, null),
  row(7, "waiter", 1, null),
];

const GIRL_MISSIONS_BY_ID = new Map(
  GIRL_MISSIONS.map((mission) => [mission.id, mission]),
);

/** setting.u mission/dailymissionplot.txt holds rows (missions 1-7 and -1) for girls 1-16 only. */
export const GIRL_MISSION_MAX_GIRL_ID = 16;

/** Every task the day change clears: the mission rows, retired id 5 included. */
const GIRL_MISSION_PROGRESS_IDS = [1, 2, 3, 4, 5, 6, 7];

/** Every task value the daily pick writes. */
export const GIRL_MISSION_TASK_KEYS: readonly string[] = [
  ...GIRL_MISSION_PROGRESS_IDS.map((id) => String(makeDailyMissionTaskId(id))),
  GIRL_MISSION_GIRL_KEY,
  GIRL_MISSION_ID_KEY,
  GIRL_MISSION_FIRST_VIEW_KEY,
];

export function girlMission(missionId: number): GirlMissionDefinition | null {
  return GIRL_MISSIONS_BY_ID.get(missionId) ?? null;
}

export interface GirlMissionCandidate {
  girlId: number;
  atMaxAffection: boolean;
  isMainGirl: boolean;
  isWaiter: boolean;
}

export interface GirlMissionPick {
  girlId: number;
  missionId: number;
}

/** FNV-1a, 32 bit: a stable pick for one seed. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value;
}

/**
 * The day's girl and mission, the same for one seed (player and day).
 *
 * How the original server chose is not known [INFER]. The rules here keep the
 * mission doable: an owned girl with DailyMissionPlot rows, preferably one
 * below the affection cap (the reward is affection); a mission whose
 * ChapterLimit stage is cleared; no gift mission for a girl at the cap (the
 * gift is refused at the cap, GirlLogic OnGirlGiftError code 4); no main-girl
 * or waitress mission for a girl who already holds that place.
 */
export function pickGirlMission(
  seed: string,
  candidates: readonly GirlMissionCandidate[],
  isUnlocked: (level: readonly [number, number, number]) => boolean,
): GirlMissionPick | null {
  const eligible = candidates
    .filter(({ girlId }) => girlId >= 1 && girlId <= GIRL_MISSION_MAX_GIRL_ID)
    .sort((left, right) => left.girlId - right.girlId);
  const belowCap = eligible.filter(({ atMaxAffection }) => !atMaxAffection);
  const pool = belowCap.length > 0 ? belowCap : eligible;
  if (pool.length === 0) return null;
  const girl = pool[hash(`${seed}:girl`) % pool.length]!;
  const missions = GIRL_MISSIONS.filter(
    (mission) =>
      (!mission.unlockLevel || isUnlocked(mission.unlockLevel)) &&
      !(mission.kind === "gift" && girl.atMaxAffection) &&
      !(mission.kind === "mainGirl" && girl.isMainGirl) &&
      !(mission.kind === "waiter" && girl.isWaiter),
  );
  if (missions.length === 0) return null;
  const mission = missions[hash(`${seed}:mission`) % missions.length]!;
  return { girlId: girl.girlId, missionId: mission.id };
}

/** Writes the day's pick and clears the progress, claims and cartoon flag. */
export function applyGirlMissionPick(
  taskValues: Record<string, number>,
  pick: GirlMissionPick | null,
): void {
  for (const id of GIRL_MISSION_PROGRESS_IDS)
    taskValues[String(makeDailyMissionTaskId(id))] = 0;
  taskValues[GIRL_MISSION_GIRL_KEY] = pick?.girlId ?? 0;
  taskValues[GIRL_MISSION_ID_KEY] = pick?.missionId ?? 0;
  taskValues[GIRL_MISSION_FIRST_VIEW_KEY] = 0;
}

/** The day's mission, when the day's girl and mission are set. */
export function currentGirlMission(
  taskValues: Readonly<Record<string, number>>,
): { girlId: number; mission: GirlMissionDefinition } | null {
  const girlId = taskValues[GIRL_MISSION_GIRL_KEY] ?? 0;
  const mission = girlMission(taskValues[GIRL_MISSION_ID_KEY] ?? 0);
  return girlId > 0 && mission ? { girlId, mission } : null;
}

/** Adds progress when the action is the day's mission for the day's girl. */
export function addGirlMissionProgress(
  taskValues: Record<string, number>,
  kind: GirlMissionKind,
  girlId: number,
  amount = 1,
): boolean {
  const current = currentGirlMission(taskValues);
  if (!current || current.girlId !== girlId || current.mission.kind !== kind)
    return false;
  if (!Number.isSafeInteger(amount) || amount <= 0) return false;
  const key = String(makeDailyMissionTaskId(current.mission.id));
  const value = taskValues[key] ?? 0;
  const progress = dailyMissionProgress(value);
  const next = Math.min(current.mission.target, progress + amount);
  if (next === progress) return false;
  taskValues[key] = makeDailyMissionTaskValue(next, hasClaimedDailyMission(value));
  return true;
}

export function girlMissionTaskKey(missionId: number): string {
  return String(makeDailyMissionTaskId(missionId));
}

/** OnReward splits `reward` at ";" and each entry at "-" (GirlMissionManager.lua:278-283). */
export function girlMissionRewardText(awards: readonly BaseAward[]): string {
  return awards.map((award) => award.join("-")).join(";");
}
