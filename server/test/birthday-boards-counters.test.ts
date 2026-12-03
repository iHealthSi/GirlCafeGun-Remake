import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createConnection, type Server, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { loadConfig } from "../src/config.js";
import {
  ACTIVITY_ACHIEVEMENT_TASK_GROUP,
  ActivityAchievementCatalog,
  achievementProgress,
  makeAchievementTaskId,
  makeAchievementTaskValue,
  requiredAchievementCount,
} from "../src/game-data/activity-achievement-data.js";
import {
  BIRTHDAY_BOARD_YEAR_INDEX,
  SUDOKU_MARK_TASK_GROUP,
} from "../src/game-data/birthday-board-data.js";
import { DataDrillCatalog, dataDrillSeason } from "../src/game-data/data-drill-data.js";
import { parseEventTowerCall } from "../src/game-data/event-tower-data.js";
import { GachaCatalog } from "../src/game-data/gacha-data.js";
import { girlAffectionMaxLevel } from "../src/game-data/girl-gift-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  InsufficientGachaCurrencyError,
  makeInitialState,
  PlayerRepository,
  type PersistedState,
  type Player,
} from "../src/persistence/player-repository.js";
import { getBountyLevel, rollBountyRun } from "../src/game-data/bounty-data.js";
import { COMMAND } from "../src/protocol/commands.js";
import { makeServerLuaCall } from "../src/protocol/messages.js";
import {
  HEADER_SIZE,
  makePacket,
  readPacket,
  type GamePacket,
} from "../src/protocol/packet.js";
import { decodeFields, fieldBytes, firstString } from "../src/protocol/protobuf.js";
import { createGatewayServer } from "../src/servers/gateway-server.js";
import { mkdtemp } from "./helpers/temp.js";

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};
const account = "tester";
const catalog = ActivityAchievementCatalog.loadDefault();
const directories: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    directories.splice(0).map((dir) => rm(dir, { force: true, recursive: true })),
  );
});

async function fixture(): Promise<{
  repository: PlayerRepository;
  store: JsonStore<PersistedState>;
}> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-birthday-counters-"));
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
      name: "",
      level: 40,
      exp: 0,
      fightPower: 0,
      serverZone: 8,
      firstLevelComplete: false,
    },
    logger,
  });
  await repository.getOrCreate(account);
  return { repository, store };
}

/** The cell of a board with this achievement type. */
function cellOfType(activityId: number, type: number): number {
  const line = catalog.sudokuLines(activityId).find((entry) => entry.index === 0)!;
  const id = line.achievementIds.find(
    (cellId) =>
      catalog.achievement(ACTIVITY_ACHIEVEMENT_TASK_GROUP, cellId)?.type === type,
  );
  if (id === undefined) throw new Error(`No type ${type} cell on board ${activityId}`);
  return id;
}

function progress(target: Player, cellId: number): number {
  return achievementProgress(
    target.taskValues[
      String(makeAchievementTaskId(ACTIVITY_ACHIEVEMENT_TASK_GROUP, cellId))
    ] ?? 0,
  );
}

function addItem(target: Player, guid: number, gdpl: number[], count: number): void {
  target.inventory.push({
    guid,
    genre: gdpl[0]!,
    detail: gdpl[1]!,
    particular: gdpl[2]!,
    templateLevel: gdpl[3]!,
    count,
    createTime: 1,
    enhanceLevel: 1,
    enhanceExp: 0,
    breakLevel: 0,
    lockOn: 0,
  });
}

function at(iso: string): number {
  const time = Date.parse(iso);
  vi.spyOn(Date, "now").mockReturnValue(time);
  return time;
}

describe("birthday board counters", () => {
  it("a head pat at the affection cap still counts (type 51)", async () => {
    const now = at("2027-01-10T04:00:00Z"); // board 264 (girl 7)
    const { repository, store } = await fixture();
    await store.update((state) => {
      const girl = state.players[account]!.girls.find(({ girlId }) => girlId === 7)!;
      girl.level = girlAffectionMaxLevel(7);
    });
    const cell = cellOfType(264, 51);
    await repository.headpatGirl(account, 7, 1, now);
    expect(progress(repository.get(account)!, cell)).toBe(1);
  });

  it("a gift counts for its girl at any gift level (type 68)", async () => {
    const now = at("2027-01-10T04:00:00Z");
    const { repository, store } = await fixture();
    await store.update((state) =>
      addItem(state.players[account]!, 900_001, [5, 2, 1, 1], 10),
    );
    await repository.sendGirlGift(account, 7, [5, 2, 1, 1], 3, now);
    expect(progress(repository.get(account)!, cellOfType(264, 68))).toBe(3);
  });

  it("only the 8-hour training counts (type 148)", async () => {
    const now = at("2027-01-10T04:00:00Z");
    const { repository } = await fixture();
    const cell = cellOfType(264, 148);
    await repository.startGirlTraining(account, 7, 11, now - 40_000_000);
    await repository.endGirlTraining(account, 7, now);
    expect(progress(repository.get(account)!, cell)).toBe(0);
    await repository.startGirlTraining(account, 7, 41, now - 40_000_000);
    await repository.endGirlTraining(account, 7, now);
    expect(progress(repository.get(account)!, cell)).toBe(1);
  });

  it("a chapter clear with the girl's card counts 103 and 147; a bounty clear counts 103", async () => {
    at("2026-12-02T04:00:00Z"); // board 252 (girl 10)
    const { repository, store } = await fixture();
    await store.update((state) =>
      addItem(state.players[account]!, 5_001, [1, 10, 1, 1], 1),
    );
    await repository.settleLevel(account, 1, 1, 1, 3, 0, [], 0, {
      kind: "chapter",
      runId: "run-1",
      formationId: 1,
      cardGuids: [5_001],
      chapter: 1,
      index: 1,
      difficulty: 1,
    });
    let current = repository.get(account)!;
    expect(progress(current, cellOfType(252, 103))).toBe(1);
    expect(progress(current, cellOfType(252, 147))).toBe(1);

    const level = getBountyLevel(1, 1)!;
    const run = rollBountyRun(level, "first", 2);
    await repository.settleBounty(
      account,
      level,
      run.awards,
      run.dailyBonusApplied,
      null,
    );
    current = repository.get(account)!;
    expect(progress(current, cellOfType(252, 103))).toBe(2);
  });

  it("counts diamonds spent by the balance, a ticket pull at its price, and no refused pull (type 149)", async () => {
    at("2026-06-14T04:00:00Z"); // board 401
    const { repository, store } = await fixture();
    const gachaCatalog = GachaCatalog.loadDefault();
    const pool = gachaCatalog.get(70)!;
    const roll = () =>
      gachaCatalog.roll(
        70,
        true,
        { pity: 0, upPity: 0, total: 0 },
        new Set(),
        [],
        () => 0,
      );
    const cell = cellOfType(401, 149);

    await store.update((state) => {
      state.players[account]!.money = [{ id: 12, count: 100 }];
    });
    await expect(
      repository.performGacha(account, pool, true, roll()),
    ).rejects.toBeInstanceOf(InsufficientGachaCurrencyError);
    expect(progress(repository.get(account)!, cell)).toBe(0);

    await store.update((state) => {
      state.players[account]!.money = [
        { id: 3, count: 500 },
        { id: 12, count: 2_000 },
      ];
    });
    await repository.performGacha(account, pool, true, roll());
    expect(progress(repository.get(account)!, cell)).toBe(1_500);

    // A Sp. Supply Permit (9-13) pays the ten-pull: it counts 1500, once.
    await store.update((state) =>
      addItem(state.players[account]!, 900_002, [9, 13, 1, 1], 1),
    );
    await repository.performGacha(account, pool, true, roll());
    const current = repository.get(account)!;
    expect(current.inventory.find(({ guid }) => guid === 900_002)?.count).toBe(0);
    expect(progress(current, cell)).toBe(3_000);
    expect(pool.exchangeRate * 10).toBe(1_500);
    expect(pool.cashType).toBe(0);
  });

  it("a ticket pull in a ticket-only pool (CashType 1) counts nothing (type 149)", async () => {
    at("2026-06-14T04:00:00Z"); // board 401
    const { repository, store } = await fixture();
    const gachaCatalog = GachaCatalog.loadDefault();
    const pool = gachaCatalog.get(666)!;
    expect(pool.cashType).toBe(1);
    const [genre, detail, particular, level, count] = pool.costTen!;
    await store.update((state) =>
      addItem(
        state.players[account]!,
        900_003,
        [genre, detail, particular, level],
        count,
      ),
    );
    await repository.performGacha(
      account,
      pool,
      true,
      gachaCatalog.roll(
        666,
        true,
        { pity: 0, upPity: 0, total: 0 },
        new Set(),
        [],
        () => 0,
      ),
    );
    const current = repository.get(account)!;
    expect(current.inventory.find(({ guid }) => guid === 900_003)?.count).toBe(0);
    expect(progress(current, cellOfType(401, 149))).toBe(0);
  });
});

describe("birthday board counters: event towers", () => {
  const request = (command: number, body: unknown, settled = false) => {
    const call = parseEventTowerCall(
      settled
        ? { sCmd: 252, tbParam: { sCmd: command, tbParam: body } }
        : { sCmd: command, tbParam: body },
    );
    if (!call) throw new Error(`Not an event tower request: ${command}`);
    return call.request;
  };

  it("a tower pass counts 103, 105 (type 6 cell) and 147 once, not again on a resent pass", async () => {
    at("2026-06-14T04:00:00Z"); // board 401 (girl 1)
    const { repository, store } = await fixture();
    await store.update((state) => {
      const target = state.players[account]!;
      target.money = [{ id: 1, count: 100 }];
      addItem(target, 11, [1, 1, 1, 1], 1);
      target.formations = [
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
    });
    const entered = await repository.handleEventTowerRequest(
      account,
      request(54, [2, 1, 0, 2, 1]),
    );
    expect(entered.rejected).toBeNull();
    const pass = () =>
      repository.handleEventTowerRequest(
        account,
        request(55, [2, 1, 0, 2, 1, { nScore: 5 }, null, [], 0], true),
      );
    expect((await pass()).rejected).toBeNull();
    const cells = [103, 105, 147].map((type) => cellOfType(401, type));
    for (const cell of cells) expect(progress(repository.get(account)!, cell)).toBe(1);
    expect((await pass()).rejected).toBeNull();
    for (const cell of cells) expect(progress(repository.get(account)!, cell)).toBe(1);
  });
});

describe("birthday board counters: Data Drill", () => {
  it("a won Data Drill stage counts 103, 105 and 147 once, not on a lost or resent result", async () => {
    const now = at("2026-06-14T04:00:00Z"); // board 401 (girl 1)
    const drill = DataDrillCatalog.loadDefault();
    const season = dataDrillSeason(now / 1000, drill.rowCount);
    const node = drill.rows
      .get(season.row)!
      .find((id) => drill.nodes.get(id)!.zone === 1)!;
    const level = drill.nodes.get(node)!.levels[0]!;
    const { repository, store } = await fixture();
    await store.update((state) => {
      const target = state.players[account]!;
      addItem(target, 11, [1, 1, 1, 1], 1);
      target.formations = [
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
    });
    const target = [6, season.row, node, level, 1];
    const result = (isPass: boolean): unknown[] => [
      ...target,
      { isPass, leftTime: 100, nDamage: 500, enemyMaxHp: 1000, maxHp: 10 },
      null,
      [],
      0,
    ];
    const cells = [103, 105, 147].map((type) => cellOfType(401, type));
    const counts = (): number[] =>
      cells.map((cell) => progress(repository.get(account)!, cell));

    await repository.handleDataDrill(account, { kind: "enter", args: target }, now);
    await repository.handleDataDrill(
      account,
      { kind: "settle", args: result(false) },
      now,
    );
    expect(counts()).toEqual([0, 0, 0]);

    await repository.handleDataDrill(account, { kind: "enter", args: target }, now);
    await repository.handleDataDrill(
      account,
      { kind: "settle", args: result(true) },
      now,
    );
    expect(counts()).toEqual([1, 1, 1]);
    await repository.handleDataDrill(
      account,
      { kind: "settle", args: result(true) },
      now,
    );
    expect(counts()).toEqual([1, 1, 1]);
  });
});

// ---------------------------------------------------------------- gateway

const wireAccount = "birthday-wire:local-test";
const wireUsername = "birthday-wire";

function callback(packet: GamePacket): { method: string; parameters: unknown } | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  return {
    method: firstString(fields, 1),
    parameters: JSON.parse(firstString(fields, 2)),
  };
}

function exchange(
  socket: Socket,
  command: number,
  serial: number,
  payload: Buffer,
  finished: (packet: GamePacket) => boolean,
): Promise<GamePacket[]> {
  return new Promise((resolve, reject) => {
    let pending = Buffer.alloc(0);
    const packets: GamePacket[] = [];
    const timeout = setTimeout(() => finish(new Error("Timed out")), 5_000);
    function finish(error?: Error): void {
      clearTimeout(timeout);
      socket.off("data", onData);
      if (error) reject(error);
      else resolve(packets);
    }
    function onData(chunk: Buffer): void {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= HEADER_SIZE) {
        const size = pending.readUInt32LE(4);
        if (pending.length < size) return;
        const packet = readPacket(pending.subarray(0, size));
        pending = pending.subarray(size);
        packets.push(packet);
        if (finished(packet)) return finish();
      }
    }
    socket.on("data", onData);
    socket.write(makePacket(command, serial, payload));
  });
}

describe("birthday board over the wire", () => {
  it("get-all on board 252 sends the task values before NormalActivityMsg nType 6 with the awards", async () => {
    at("2026-12-02T04:00:00Z");
    const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-birthday-wire-"));
    directories.push(directory);
    let server: Server | undefined;
    let socket: Socket | undefined;
    try {
      const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
      const store = new JsonStore({
        filePath: path.join(directory, "state.json"),
        initialState: makeInitialState(),
        logger,
      });
      await store.initialize();
      const players = new PlayerRepository({
        store,
        defaults: config.playerDefaults,
        logger,
      });
      await players.getOrCreate(wireAccount);
      const line = catalog.sudokuLines(252).find((entry) => entry.index === 1)!;
      await store.update((state) => {
        const target = state.players[wireAccount]!;
        target.taskValues[
          String(
            makeAchievementTaskId(
              SUDOKU_MARK_TASK_GROUP,
              2520 + BIRTHDAY_BOARD_YEAR_INDEX,
            ),
          )
        ] = 2026;
        for (const id of line.achievementIds) {
          const cfg = catalog.achievement(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id)!;
          target.taskValues[
            String(makeAchievementTaskId(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id))
          ] = makeAchievementTaskValue(requiredAchievementCount(cfg), false);
        }
      });

      server = createGatewayServer({ config, logger, players });
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("No port");
      socket = createConnection({ host: "127.0.0.1", port: address.port });
      await once(socket, "connect");
      let serial = 0;
      await exchange(
        socket,
        COMMAND.VERIFY_REQ,
        ++serial,
        Buffer.concat([fieldBytes(1, "android"), fieldBytes(2, wireAccount)]),
        (packet) => packet.command === COMMAND.VERIFY_RSP,
      );
      await exchange(
        socket,
        COMMAND.LOGIN_REQ,
        ++serial,
        fieldBytes(1, wireUsername),
        (packet) => packet.command === COMMAND.LOGIN_RSP,
      );
      const packets = await exchange(
        socket,
        COMMAND.C2S_CALL_REQ,
        ++serial,
        makeServerLuaCall("NormalActivityGetAward", {
          nActivityId: 252,
          nIndex: -1,
          bGetAll: true,
        }),
        (packet) => callback(packet)?.method === "NormalActivityMsg",
      );
      const commands = packets.map(({ command }) => command);
      expect(callback(packets.at(-1)!)).toEqual({
        method: "NormalActivityMsg",
        parameters: { nType: 6, tbReward: line.awards!.map((award) => [...award]) },
      });
      expect(commands.indexOf(COMMAND.TASK_VALUE_RSP)).toBeGreaterThanOrEqual(0);
      expect(commands.indexOf(COMMAND.TASK_VALUE_RSP)).toBeLessThan(
        commands.indexOf(COMMAND.NTF_S2C_CALL),
      );
      expect(
        players.get(wireAccount)!.taskValues[
          String(makeAchievementTaskId(SUDOKU_MARK_TASK_GROUP, 2521))
        ],
      ).toBe(1);

      const again = await exchange(
        socket,
        COMMAND.C2S_CALL_REQ,
        ++serial,
        makeServerLuaCall("NormalActivityGetAward", {
          nActivityId: 252,
          nIndex: -1,
          bGetAll: true,
        }),
        (packet) => callback(packet)?.method === "NormalActivityMsg",
      );
      expect(callback(again.at(-1)!)?.parameters).toEqual({ nType: 6, tbReward: [] });
    } finally {
      socket?.destroy();
      if (server) {
        server.close();
        await once(server, "close");
      }
    }
  });
});
