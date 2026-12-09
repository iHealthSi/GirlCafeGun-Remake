import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  listEventRecords,
  selectEventRecord,
  type EventRecordsState,
} from "../src/game-data/event-records-data.js";
import { makeTowerTaskId } from "../src/game-data/event-tower-data.js";
import {
  parseNamedTowerCall,
  type NamedTowerRequest,
} from "../src/game-data/named-tower-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
  type Player,
} from "../src/persistence/player-repository.js";
import { mkdtemp } from "./helpers/temp.js";

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};
const account = "tester";
const directories: string[] = [];

afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});

const id = (group: number, key: number): string => String(makeTowerTaskId(group, key));

describe("event records", () => {
  it("keeps one record per Buff event and swaps it into the stock keys", () => {
    // The phone save of 2026-12-09: Merit Upgrade (Buff event 2) stages 1-5 cleared, the shared total 280.
    const taskValues: Record<string, number> = {
      [id(64, 5101)]: 1,
      [id(64, 5103)]: 3,
      [id(64, 5008)]: 280,
      [id(64, 5002)]: 4, // the open fight's cache stays shared
      [id(64, 6000)]: 9, // the music relay in the same group is not a Buff record
    };
    const state: EventRecordsState = {};
    // The first event selected keeps the record that had no owner.
    expect(selectEventRecord(state, taskValues, "buff", 2)).toBe(false);
    expect(taskValues[id(64, 5101)]).toBe(1);
    // Happy Challenge (event 4) starts empty.
    expect(selectEventRecord(state, taskValues, "buff", 4)).toBe(true);
    expect(taskValues[id(64, 5101)]).toBeUndefined();
    expect(taskValues[id(64, 5103)]).toBeUndefined();
    expect(taskValues[id(64, 5008)]).toBeUndefined();
    expect(taskValues[id(64, 5002)]).toBe(4);
    expect(taskValues[id(64, 6000)]).toBe(9);
    taskValues[id(64, 5102)] = 1;
    // Back to Merit Upgrade: its own record, and Happy Challenge's clear is kept for it.
    expect(selectEventRecord(state, taskValues, "buff", 2)).toBe(true);
    expect(taskValues[id(64, 5101)]).toBe(1);
    expect(taskValues[id(64, 5102)]).toBeUndefined();
    expect(taskValues[id(64, 5008)]).toBe(280);
    expect(listEventRecords(state, taskValues).buff).toEqual({
      "2": { "5008": 280, "5101": 1, "5103": 3 },
      "4": { "5102": 1 },
    });
    // The same event again changes nothing.
    expect(selectEventRecord(state, taskValues, "buff", 2)).toBe(false);
  });

  it("lists a record with no owner under event 0 and ignores bad ids", () => {
    const taskValues: Record<string, number> = { [id(68, 11)]: 1, [id(68, 5)]: 700 };
    const state: EventRecordsState = {};
    expect(selectEventRecord(state, taskValues, "coop", 0)).toBe(false);
    expect(selectEventRecord(state, taskValues, "coop", Number.NaN)).toBe(false);
    expect(state.coop).toBeUndefined();
    expect(listEventRecords(state, taskValues).coop).toEqual({
      "0": { "5": 700, "11": 1 },
    });
    expect(listEventRecords(state, taskValues).buff).toEqual({ "0": {} });
  });
});

async function fixture() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-event-records-"));
  directories.push(directory);
  const store = new JsonStore({
    filePath: path.join(directory, "state.json"),
    initialState: makeInitialState(),
    logger,
  });
  await store.initialize();
  const repository = new PlayerRepository({
    store,
    defaults: {
      name: "Tester",
      level: 1,
      exp: 0,
      fightPower: 0,
      serverZone: 8,
      firstLevelComplete: false,
    },
    logger,
  });
  await repository.getOrCreate(account);
  await store.update((state) => {
    const player = state.players[account]!;
    player.level = 40;
    player.money = [{ id: 1, count: 100 }];
    player.inventory = [
      {
        guid: 11,
        genre: 1,
        detail: 1,
        particular: 1,
        templateLevel: 1,
        count: 1,
        createTime: 1,
        enhanceLevel: 1,
        enhanceExp: 0,
        breakLevel: 0,
        lockOn: 0,
      },
    ];
    player.nextItemGuid = 1_000;
    player.formations = [
      {
        id: 1,
        title: "one",
        fightCards: [
          {
            mainCardGuid: 11,
            secondaryCardGuids: [],
            usedCardGuid: 0,
            weaponGuid: 0,
            runeItemGuids: [],
          },
        ],
      },
    ];
    player.taskValues = {};
  });
  return { store, repository };
}

function named(command: number, body: unknown, settled = false): NamedTowerRequest {
  const call = parseNamedTowerCall(
    settled
      ? { sCmd: 252, tbParam: { sCmd: command, tbParam: body } }
      : { sCmd: command, tbParam: body },
  );
  if (!call) throw new Error(`Not a named tower request: ${command}`);
  return call.request;
}
const task = (player: Player, group: number, key: number): number =>
  player.taskValues[String(makeTowerTaskId(group, key))] ?? 0;

describe("Buff events through the tower calls", () => {
  const fight = (event: number, level: number) => {
    const fields = {
      nType: 20,
      nId: event,
      nLevelId: level,
      nDiff: 1,
      nFormationId: 1,
      tbBuffs: [],
    };
    return [named(377, fields), named(378, fields, true)] as const;
  };

  it("a clear in Merit Upgrade does not clear Happy Challenge", async () => {
    const { repository } = await fixture();
    for (const request of fight(2, 1))
      expect(
        (await repository.handleNamedTowerRequest(account, request)).rejected,
      ).toBeNull();
    expect(task(repository.get(account)!, 64, 5101)).toBe(1);
    // Entering Happy Challenge stage 1 shows it not cleared, and its first clear is its own.
    const [enter, pass] = fight(4, 1);
    await repository.handleNamedTowerRequest(account, enter);
    expect(task(repository.get(account)!, 64, 5101)).toBe(0);
    await repository.handleNamedTowerRequest(account, pass);
    expect(task(repository.get(account)!, 64, 5101)).toBe(1);
    // The event list call selects an event and lists both records.
    const listed = await repository.eventRecords(account, {
      family: "buff",
      eventId: 3,
    });
    expect(listed.tasksChanged).toBe(true);
    expect(task(listed.player, 64, 5101)).toBe(0);
    expect(listed.records.buff["2"]).toMatchObject({ "5101": 1 });
    expect(listed.records.buff["4"]).toMatchObject({ "5101": 1 });
    expect(listed.records.buff["3"]).toEqual({});
  });
});
