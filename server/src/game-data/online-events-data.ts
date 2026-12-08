/**
 * Online events (OnlineActivities.txt) played alone: a weekly rotation of the
 * co-op events and their progress tasks.
 *
 * Every row of the table ended by 2022. The client recipe
 * release/client/patch_online_events.py opens one co-op row a week, in the
 * order of ONLINE_EVENT_ROTATION, and plays its stages with the Coordinated
 * Attack solo mode (LuaCall 9601-9603, coop-solo-data.ts). This module holds the
 * same rotation (the two must agree: test_online_events.py compares them) and
 * the rules the official server ran in Lua (Online_CoopEvent and
 * Online_RescueOperation of the 0.1.3 client dump):
 * - 3P9C (type 1): task group 65; node 1000, node difficulty 1001, selected node 2,
 *   score 3, paid score 4, pass flags 2000 + (level | diff << 9). A story node pays
 *   its Award once and opens the next node (NotifyCartoonEnd, LuaCall 260); a pass of
 *   the current node's stage opens the next node, or raises the last node's
 *   difficulty (NotifyFightResult). Score comes from the event's ScoreItem in the
 *   stage awards (FixAward 15-45 of WZKC2) [INFER: the official AddScore caller is
 *   not in the dump]; score goals pay once (GetReward, LuaCall 261).
 * - Rescue Operation (type 4): task group 97; pass of node n at 10 + n.
 * Every task value packs the event id in bits 0-10 and the value in bits 11-31,
 * and task 1 of the group holds the event id the values belong to.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { BaseAward } from "./chapter-config.js";
import { int, numbers, parseAwards, parseTable, type Row } from "./event-tower-data.js";

/** OnlineActivities.txt ids in play order; patch_online_events.py ROTATION. */
export const ONLINE_EVENT_ROTATION = [1, 3, 4, 9, 11];
/** Week number of Monday 2026-11-30 04:00 UTC+8; patch_online_events.py FIRST_WEEK. */
export const ONLINE_EVENT_FIRST_WEEK = 2970;

const DAY = 86_400;
/** UTC+8 with the day starting at 04:00: unix seconds + 4 h. */
const SHIFT = 4 * 3_600;

export const ONLINE_TYPE_3P9C = 1;
export const ONLINE_TYPE_RESCUE = 4;

export const COOP_EVENT_GROUP = 65;
export const COOP_EVENT_TASK = {
  openId: 1,
  selectNode: 2,
  score: 3,
  gotScore: 4,
  node: 1000,
  diff: 1001,
  pass: 2000,
} as const;
export const RESCUE_GROUP = 97;
export const RESCUE_TASK = { openId: 1, level: 10 } as const;

/** Week number of a unix time (seconds): weeks start on Monday 04:00 UTC+8. */
export function onlineEventWeek(seconds: number): number {
  const day = Math.floor((seconds + SHIFT) / DAY);
  return Math.floor((day + 3) / 7);
}

export function onlineEventWeekStart(week: number): number {
  return (week * 7 - 3) * DAY - SHIFT;
}

/** The open event of a time (milliseconds): its id and week. */
export function onlineEventOf(now = Date.now()): { id: number; week: number } {
  const week = onlineEventWeek(Math.floor(now / 1000));
  const n = ONLINE_EVENT_ROTATION.length;
  const index = (((week - ONLINE_EVENT_FIRST_WEEK) % n) + n) % n;
  return { id: ONLINE_EVENT_ROTATION[index]!, week };
}

export interface CoopEventNode {
  id: number;
  /** 1 story, 2 one stage, 3 a stage of rising difficulty. */
  type: number;
  story: string;
  award: BaseAward[];
  level: { id: number; diff: number; maxDiff: number } | null;
}

export interface RescueNode {
  node: number;
  /** 1 story, 2 stage, 3 scored stage. */
  type: number;
  levelId: number;
  diff: number;
}

export interface OnlineEvent {
  id: number;
  type: number;
  scoreItem: number[] | null;
  /** ActivityList.txt page of the event's missions (OnlineActivities.txt Param[1]), 0 when none. */
  page: number;
  coopNodes: CoopEventNode[];
  rescueNodes: RescueNode[];
  goals: Array<{ index: number; point: number; awards: BaseAward[] }>;
}

export class OnlineEventCatalog {
  readonly events = new Map<number, OnlineEvent>();

  static load(
    directory: string,
    maxDiff: (levelId: number) => number,
  ): OnlineEventCatalog {
    const read = (file: string): Row[] =>
      parseTable(readFileSync(path.join(directory, file), "utf8"));
    const catalog = new OnlineEventCatalog();
    const goals = read("coopevent/coopeventgoalreward.txt");
    const rescue = read("rescueoperation/rescueoperationlevels.txt");
    for (const row of read("onlineactivities.txt")) {
      const id = int(row.Id);
      const type = int(row.Type);
      if (id <= 0) continue;
      const score = numbers(row.ScoreItem);
      const event: OnlineEvent = {
        id,
        type,
        scoreItem: score.length >= 4 ? score.slice(0, 4) : null,
        page: numbers(row.Param)[0] ?? 0,
        coopNodes: [],
        rescueNodes: [],
        goals: goals
          .filter((goal) => int(goal.Id) === id)
          .map((goal) => ({
            index: int(goal.GoalIndex),
            point: int(goal.GoalPoint),
            awards: parseAwards(goal.Reward),
          }))
          .sort((a, b) => a.index - b.index),
      };
      const file = (row.ConfigTxt ?? "").trim().toLowerCase();
      if (type === ONLINE_TYPE_3P9C && file !== "") {
        for (const node of read(`coopevent/${file}`)) {
          const nodeId = int(node.Id);
          if (nodeId <= 0) continue;
          const nodeType = int(node.Type);
          const content = (node.ContentId ?? "").trim();
          const target = content.split("_").map(Number);
          event.coopNodes.push({
            id: nodeId,
            type: nodeType,
            story: nodeType === 1 ? content.toLowerCase() : "",
            award: nodeType === 1 ? parseAwards(node.Award) : [],
            level:
              nodeType === 1
                ? null
                : {
                    id: target[0] ?? 0,
                    diff: target[1] ?? 0,
                    maxDiff:
                      nodeType === 3 ? maxDiff(target[0] ?? 0) : (target[1] ?? 0),
                  },
          });
        }
        event.coopNodes.sort((a, b) => a.id - b.id);
      }
      if (type === ONLINE_TYPE_RESCUE) {
        for (const node of rescue) {
          if (int(node.Id) !== id || int(node.NodeId) <= 0) continue;
          const target = (node.ContentId ?? "").split("_").map(Number);
          event.rescueNodes.push({
            node: int(node.NodeId),
            type: int(node.Type),
            levelId: target[0] ?? 0,
            diff: target[1] ?? 0,
          });
        }
      }
      catalog.events.set(id, event);
    }
    return catalog;
  }

  static #default: OnlineEventCatalog | undefined;

  static loadDefault(maxDiff: (levelId: number) => number): OnlineEventCatalog {
    return (OnlineEventCatalog.#default ??= OnlineEventCatalog.load(
      path.resolve(process.cwd(), "resources/tower/online"),
      maxDiff,
    ));
  }

  /** The event of this week, or null when its row is missing. */
  current(now = Date.now()): OnlineEvent | null {
    return this.events.get(onlineEventOf(now).id) ?? null;
  }

  /** Story files of the 3P9C events (a shared story pays once: see the joint events). */
  get stories(): Set<string> {
    const out = new Set<string>();
    for (const event of this.events.values())
      for (const node of event.coopNodes) if (node.story) out.add(node.story);
    return out;
  }
}

// ---------------------------------------------------------------- packed tasks

export interface OnlineEventPlayer {
  taskValues: Record<string, number>;
}

function taskKey(group: number, key: number): string {
  return String((group << 16) | key);
}

/** The value of a packed task, 0 when it belongs to another event. */
export function eventTask(
  player: OnlineEventPlayer,
  group: number,
  eventId: number,
  key: number,
): number {
  if ((player.taskValues[taskKey(group, 1)] ?? 0) !== eventId) return 0;
  const value = player.taskValues[taskKey(group, key)] ?? 0;
  return (value & 0x7ff) === eventId ? value >>> 11 : 0;
}

/** Sets a packed task; task 1 of the group then names the event. */
export function setEventTask(
  player: OnlineEventPlayer,
  group: number,
  eventId: number,
  key: number,
  value: number,
): void {
  player.taskValues[taskKey(group, 1)] = eventId;
  const packed =
    ((Math.max(0, Math.trunc(value)) & 0xfffff) * 2048 + (eventId & 0x7ff)) >>> 0;
  player.taskValues[taskKey(group, key)] = Math.min(packed, 0x7fffffff);
}

const coopGet = (player: OnlineEventPlayer, event: OnlineEvent, key: number): number =>
  eventTask(player, COOP_EVENT_GROUP, event.id, key);
const coopSet = (
  player: OnlineEventPlayer,
  event: OnlineEvent,
  key: number,
  value: number,
): void => setEventTask(player, COOP_EVENT_GROUP, event.id, key, value);

/** Online_CoopEvent:GetCurrNode: 0 means node 1. */
export function coopEventNode(player: OnlineEventPlayer, event: OnlineEvent): number {
  return Math.max(1, coopGet(player, event, COOP_EVENT_TASK.node));
}

const passKey = (levelId: number, diff: number): number =>
  COOP_EVENT_TASK.pass + ((levelId & 0xff) | ((diff & 0x7f) << 9));

/**
 * The story node `node` was watched (LuaCall 260 with bOnline). Pays the node's
 * Award when `payStory` allows it and opens the next node. -> the awards paid,
 * or null when the node is not the current story node.
 */
export function coopEventStory(
  player: OnlineEventPlayer,
  event: OnlineEvent,
  node: number,
  payStory: (story: string) => boolean,
): BaseAward[] | null {
  if (event.type !== ONLINE_TYPE_3P9C) return null;
  const current = coopEventNode(player, event);
  const conf = event.coopNodes.find(({ id }) => id === current);
  if (!conf || conf.type !== 1 || node !== current) return null;
  const awards = payStory(conf.story) ? conf.award.map((a) => [...a] as BaseAward) : [];
  coopSet(player, event, COOP_EVENT_TASK.node, current + 1);
  coopSet(player, event, COOP_EVENT_TASK.diff, 1);
  return awards;
}

/** The fightable node of a Rescue Operation event that plays stage levelId/diff. */
export function rescueNodeOf(
  event: OnlineEvent,
  levelId: number,
  diff: number,
): RescueNode | undefined {
  return event.rescueNodes.find(
    (entry) => entry.type !== 1 && entry.levelId === levelId && entry.diff === diff,
  );
}

/**
 * A solo pass of stage levelId/diff. Applies the event's progress when the stage
 * belongs to it (NotifyFightResult for 3P9C, the node pass for Rescue
 * Operation) and adds the ScoreItem count of `awards` to the 3P9C score.
 * -> true when the stage belongs to the event.
 */
export function onlineEventPass(
  player: OnlineEventPlayer,
  event: OnlineEvent,
  levelId: number,
  diff: number,
  awards: readonly BaseAward[],
): boolean {
  if (event.type === ONLINE_TYPE_3P9C) {
    const owns = event.coopNodes.some((node) => node.level?.id === levelId);
    if (!owns) return false;
    coopSet(player, event, passKey(levelId, diff), 1);
    if (event.scoreItem) {
      const [g, d, p, l] = event.scoreItem;
      const gained = awards
        .filter((a) => a[0] === g && a[1] === d && a[2] === p && a[3] === l)
        .reduce((sum, a) => sum + a[4], 0);
      if (gained > 0)
        coopSet(
          player,
          event,
          COOP_EVENT_TASK.score,
          coopGet(player, event, COOP_EVENT_TASK.score) + gained,
        );
    }
    const last = event.coopNodes.length;
    const current = coopEventNode(player, event);
    const conf = event.coopNodes.find(({ id }) => id === current);
    if (!conf?.level || conf.level.id !== levelId) return true;
    if (diff < conf.level.diff || diff > conf.level.maxDiff) return true;
    const next = Math.min(current + 1, last);
    if (next > current) {
      coopSet(player, event, COOP_EVENT_TASK.node, next);
      coopSet(player, event, COOP_EVENT_TASK.diff, 1);
      coopSet(player, event, COOP_EVENT_TASK.selectNode, next);
    } else if (
      current === last &&
      diff === coopGet(player, event, COOP_EVENT_TASK.diff)
    ) {
      coopSet(player, event, COOP_EVENT_TASK.diff, diff + 1);
    }
    return true;
  }
  if (event.type === ONLINE_TYPE_RESCUE) {
    const node = rescueNodeOf(event, levelId, diff);
    if (!node) return false;
    const key = RESCUE_TASK.level + node.node;
    const passes = eventTask(player, RESCUE_GROUP, event.id, key);
    setEventTask(player, RESCUE_GROUP, event.id, key, passes + 1);
    return true;
  }
  return false;
}

/** The 3P9C event's score (the total its score goals and mission type 127 read); 0 for other types. */
export function coopEventScore(player: OnlineEventPlayer, event: OnlineEvent): number {
  return event.type === ONLINE_TYPE_3P9C
    ? coopGet(player, event, COOP_EVENT_TASK.score)
    : 0;
}

/** Score goals reached and not paid yet (GetReward, LuaCall 261); marks them paid. */
export function coopEventGoalReward(
  player: OnlineEventPlayer,
  event: OnlineEvent,
): BaseAward[] {
  if (event.type !== ONLINE_TYPE_3P9C) return [];
  const score = coopGet(player, event, COOP_EVENT_TASK.score);
  const got = coopGet(player, event, COOP_EVENT_TASK.gotScore);
  const awards: BaseAward[] = [];
  for (const goal of event.goals) {
    if (goal.point <= score && goal.point > got)
      awards.push(...goal.awards.map((a) => [...a] as BaseAward));
  }
  coopSet(player, event, COOP_EVENT_TASK.gotScore, score);
  return awards;
}
