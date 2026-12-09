import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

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

async function fixture(
  options: { vigour?: number; money?: Record<number, number> } = {},
) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-named-tower-"));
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
    player.exp = 0;
    player.money = [
      { id: 1, count: options.vigour ?? 100 },
      ...Object.entries(options.money ?? {}).map(([id, count]) => ({
        id: Number(id),
        count,
      })),
    ];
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

function task(player: Player, group: number, key: number): number {
  return player.taskValues[String(makeTowerTaskId(group, key))] ?? 0;
}
function money(player: Player, id: number): number {
  return player.money.find((entry) => entry.id === id)?.count ?? 0;
}
function current(repository: PlayerRepository): Player {
  return repository.get(account)!;
}

type Reply = Record<string, unknown>;
const body = (result: { response: unknown }): Reply => result.response as Reply;
/** The tbData rows by their item and count; the sixth value is the roll's weight. */
const five = (rows: unknown): number[][] =>
  (rows as number[][]).map((row) => row.slice(0, 5));

/**
 * Armed Survey Multi-Clear Fight (card gcg2#207, house rule of this build, as the bounty's gcg2#123):
 * the Continuous Fight box sends its count as nTimes with Enter (336). A normal stage (LevelType 0 with a
 * Power cost) then costs and pays nTimes clears in ONE fight. Frost Camp is event 3 and 8.
 */
describe("armed survey multi-clear fight", () => {
  const enter = (tower: number, level: number, nTimes?: number) =>
    named(336, {
      nType: 17,
      nId: tower,
      nLevelId: level,
      nFormationId: 1,
      ...(nTimes === undefined ? {} : { nTimes }),
    });
  const pass = (tower: number, level: number) =>
    named(
      337,
      {
        nType: 17,
        nId: tower,
        nLevelId: level,
        nFormationId: 1,
        nUseTime: 60,
        tbKillMonster: { tbKillMonster: [], totalkillMonster: 10 },
        nAssistId: 0,
      },
      true,
    );
  const fail = (tower: number, level: number) =>
    named(338, { nType: 17, nId: tower, nLevelId: level, nEquipId: 1 }, true);

  it("answers the clears in tbData.nTimes and pays three clears for one Frost Camp fight", async () => {
    const { repository } = await fixture({ vigour: 100 });
    const entered = await repository.handleNamedTowerRequest(account, enter(8, 2, 3));
    expect(entered.response).toEqual({
      tbData: { nType: 17, nId: 8, nLevelId: 2, nTimes: 3 },
      tbDrop: [],
      tbDropItems: [],
    });
    const expBefore = current(repository).exp;
    const passed = await repository.handleNamedTowerRequest(account, pass(8, 2));
    const reply = body(passed);
    // Power 12 a clear, three clears.
    expect(money(current(repository), 1)).toBe(64);
    // Fixed award 14 of item 15-75 (wallet 47) a clear; the first clear award (50 coins) once.
    expect(money(current(repository), 47)).toBe(42);
    expect(five(reply.tbData).filter((row) => row[1] === 2)).toEqual([
      [15, 2, 1, 1, 50],
    ]);
    expect(five(reply.tbData)).toContainEqual([15, 75, 1, 1, 42]);
    // The clear record counts three clears; exp of three clears.
    expect(task(current(repository), 68, 12)).toBe(3);
    expect(current(repository).exp - expBefore).toBe(36);
    expect(reply.nMasterExp).toBe(36);
    expect(reply.nTimes).toBe(3);

    // A resent settlement replays, it never pays again.
    const again = await repository.handleNamedTowerRequest(account, pass(8, 2));
    expect(again.response).toEqual(reply);
    expect(money(current(repository), 47)).toBe(42);
  });

  it("caps the clears by the Power owned and at 99", async () => {
    const { repository } = await fixture({ vigour: 30 });
    const entered = await repository.handleNamedTowerRequest(account, enter(3, 2, 5));
    expect(body(entered).tbData).toMatchObject({ nTimes: 2 });
    await repository.handleNamedTowerRequest(account, pass(3, 2));
    expect(money(current(repository), 1)).toBe(6);
    expect(money(current(repository), 47)).toBe(28);
    expect(task(current(repository), 68, 12)).toBe(2);

    const rich = await fixture({ vigour: 5000 });
    const many = await rich.repository.handleNamedTowerRequest(
      account,
      enter(3, 2, 500),
    );
    expect(body(many).tbData).toMatchObject({ nTimes: 99 });
  });

  it("keeps one clear without nTimes, on story and SP levels, and charges one clear for a loss", async () => {
    const { repository } = await fixture({ vigour: 100, money: { 51: 100 } });
    const plain = await repository.handleNamedTowerRequest(account, enter(3, 2));
    expect(body(plain).tbData).toEqual({ nType: 17, nId: 3, nLevelId: 2, nTimes: 1 });
    await repository.handleNamedTowerRequest(account, pass(3, 2));
    expect(money(current(repository), 1)).toBe(88);

    const sp = await repository.handleNamedTowerRequest(account, enter(4, 5, 5));
    expect(body(sp).tbData).not.toHaveProperty("nTimes");
    await repository.handleNamedTowerRequest(account, pass(4, 5));
    expect(money(current(repository), 51)).toBe(40);

    await repository.handleNamedTowerRequest(account, enter(3, 3, 4));
    await repository.handleNamedTowerRequest(account, fail(3, 3));
    // A lost fight is one fight: the stock cost of one clear (16).
    expect(money(current(repository), 1)).toBe(72);
  });
});
