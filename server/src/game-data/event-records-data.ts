/**
 * One record per event for the event families whose events share one task record.
 *
 * BuffTowerLogic.lua keeps its records in task group 64: total score 5008, claimed score awards 5009, the clears
 * at 5100 + LevelId (a bit per difficulty) and the best scores at 5200 + (LevelId - 1) * 6 + Diff. CoopClientEvent.lua
 * (the armed surveys) keeps them in group 68: the best SP damage at 5 and the clears at 10 + LevelId. Neither key
 * holds the event id, and every event of the family numbers its stages from 1 (BuffTowerLevel.txt Id 1-7: LevelId
 * 1-6; CoopClientLevel.txt Id 1-8: LevelId 1-8). So a clear in one event showed as a clear in all the others.
 * [INFER] The official server ran one event of a family at a time and cleared the group between them; in this build
 * every event is open at once.
 *
 * The server keeps a record per event (player.namedTower.records) and copies the record of the event the player is
 * in into the stock keys: on a call that names the event (enter, pass, score awards) and on LuaCall
 * EVENT_RECORDS_COMMAND, which the event list sends before it opens such an event. The stock screens then read the
 * record of their own event. The cache keys of the open fight (buff 5001-5003, coop 1-4) stay shared.
 */
import { makeTowerTaskId } from "./event-tower-data.js";

/** LuaCall of the event list: { sFamily?, nId? } selects that event's record; the reply lists every record. */
export const EVENT_RECORDS_COMMAND = 9606;

export type RecordFamily = "buff" | "coop";

interface RecordFamilySpec {
  group: number;
  /** The task keys of one event's record. */
  keys: readonly number[];
}

function span(from: number, to: number): number[] {
  const out: number[] = [];
  for (let key = from; key <= to; key++) out.push(key);
  return out;
}

export const RECORD_FAMILIES: Readonly<Record<RecordFamily, RecordFamilySpec>> = {
  // 5100-5999 is the client's record range; LevelId <= 6 and 6 difficulties use 5101-5106 and 5201-5236.
  buff: { group: 64, keys: [5008, 5009, ...span(5101, 5199), ...span(5201, 5299)] },
  // nTask_PassLevel 10-100.
  coop: { group: 68, keys: [5, ...span(11, 100)] },
};

export function isRecordFamily(value: unknown): value is RecordFamily {
  return value === "buff" || value === "coop";
}

/** The non-zero values of one event's record, by task key. */
export type EventRecord = Record<string, number>;

export interface FamilyRecords {
  /** The event whose record sits in the stock keys; absent until the first event is selected. */
  active?: number;
  /** The saved records of the other events, by event id. */
  banks: Record<string, EventRecord>;
}

export type EventRecordsState = Partial<Record<RecordFamily, FamilyRecords>>;

function readLive(
  taskValues: Record<string, number>,
  family: RecordFamily,
): EventRecord {
  const { group, keys } = RECORD_FAMILIES[family];
  const out: EventRecord = {};
  for (const key of keys) {
    const value = taskValues[String(makeTowerTaskId(group, key))] ?? 0;
    if (value) out[String(key)] = value;
  }
  return out;
}

function writeLive(
  taskValues: Record<string, number>,
  family: RecordFamily,
  record: EventRecord,
): boolean {
  const { group, keys } = RECORD_FAMILIES[family];
  let changed = false;
  for (const key of keys) {
    const id = String(makeTowerTaskId(group, key));
    const value = record[String(key)] ?? 0;
    if ((taskValues[id] ?? 0) === value) continue;
    changed = true;
    if (value) taskValues[id] = value;
    else delete taskValues[id];
  }
  return changed;
}

/**
 * Puts the record of event `eventId` into the stock keys and keeps the record that was there for its own event.
 * A save from before this module has no owner for the stock record: the first event selected keeps it.
 * Returns true when a task value changed (the client needs a task sync).
 */
export function selectEventRecord(
  state: EventRecordsState,
  taskValues: Record<string, number>,
  family: RecordFamily,
  eventId: number,
): boolean {
  if (!Number.isSafeInteger(eventId) || eventId <= 0) return false;
  const records = (state[family] ??= { banks: {} });
  if (records.active === eventId) return false;
  if (records.active === undefined) {
    records.active = eventId;
    delete records.banks[String(eventId)];
    return false;
  }
  const live = readLive(taskValues, family);
  if (Object.keys(live).length) records.banks[String(records.active)] = live;
  else delete records.banks[String(records.active)];
  const next = records.banks[String(eventId)] ?? {};
  delete records.banks[String(eventId)];
  records.active = eventId;
  return writeLive(taskValues, family, next);
}

/**
 * Every saved record of the families, the selected event's from the live keys: { family: { eventId: record } }.
 * A stock record with no owner yet is listed under event 0.
 */
export function listEventRecords(
  state: EventRecordsState,
  taskValues: Record<string, number>,
): Record<RecordFamily, Record<string, EventRecord>> {
  const out = {} as Record<RecordFamily, Record<string, EventRecord>>;
  for (const family of Object.keys(RECORD_FAMILIES) as RecordFamily[]) {
    const records = state[family];
    const byEvent: Record<string, EventRecord> = { ...(records?.banks ?? {}) };
    byEvent[String(records?.active ?? 0)] = readLive(taskValues, family);
    out[family] = byEvent;
  }
  return out;
}
