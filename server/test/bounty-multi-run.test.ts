import { once } from "node:events";
import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import { createConnection, type Server, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { loadConfig } from "../src/config.js";
import type { Award } from "../src/game-data/chapter-config.js";
import { getPlayerLevelConfig } from "../src/game-data/player-level-data.js";
import {
  BOUNTY_MAX_RUNS,
  affordableBountyRuns,
  getBountyLevel,
  makeBountyDailyTaskId,
  rollBountyRun,
  rollBountyRuns,
  thiefAwards,
  type BountyLevelConfig,
} from "../src/game-data/bounty-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
  type Player,
  type PersistedState,
} from "../src/persistence/player-repository.js";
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

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};
const NOW = Date.UTC(2026, 10, 28, 6);
const directories: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  );
});

const seedFor = (index: number) => `multi:${index}`;
const total = (awards: readonly Award[]) => {
  const sums = new Map<string, number>();
  for (const [g, d, p, l, count] of awards) {
    const key = [g, d, p, l].join("-");
    sums.set(key, (sums.get(key) ?? 0) + count);
  }
  return sums;
};

describe("rollBountyRuns", () => {
  const level = getBountyLevel(8, 5)!; // Limit Break, Hell: random tiers and thieves
  it("returns the single-run result unchanged for one run", () => {
    expect(rollBountyRuns(level, seedFor, 2, 1)).toEqual({
      ...rollBountyRun(level, seedFor(0), 2),
      runs: 1,
      dailyBonusCount: 1,
    });
  });

  it("pays what N single runs in a row pay, in one entry per award", () => {
    for (const runs of [2, 3, 7, 20]) {
      const multi = rollBountyRuns(level, seedFor, 2, runs);
      const singles = Array.from({ length: runs }, (_, index) =>
        rollBountyRun(level, seedFor(index), 2 - index),
      );
      const expected: Award[] = singles.flatMap((run, index) => [
        ...run.awards,
        ...(index > 0 ? thiefAwards(run.thiefDrops) : []),
      ]);
      expect(total(multi.awards)).toEqual(total(expected));
      expect(multi.runs).toBe(runs);
      expect(multi.dailyBonusCount).toBe(Math.min(runs, 2));
      expect(multi.thiefDrops).toEqual(singles[0]!.thiefDrops);
      const keys = multi.awards.map((a) => [a[0], a[1], a[2], a[3], a[5]].join("-"));
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("caps the count at BOUNTY_MAX_RUNS and at least one", () => {
    expect(rollBountyRuns(level, seedFor, 0, 1_000).runs).toBe(BOUNTY_MAX_RUNS);
    expect(rollBountyRuns(level, seedFor, 0, 0).runs).toBe(1);
  });
});

async function repository(account = "tester") {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg-bounty-multi-"));
  directories.push(directory);
  const store = new JsonStore<PersistedState>({
    filePath: path.join(directory, "state.json"),
    initialState: makeInitialState(),
    logger,
  });
  await store.initialize();
  const players = new PlayerRepository({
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
  await players.getOrCreate(account);
  await store.update((state) => {
    const player = state.players[account]!;
    player.money = player.money.filter(({ id }) => id !== 1);
    player.money.push({ id: 1, count: 300 });
    player.inventory.push({
      guid: 990_001,
      genre: 9,
      detail: 4,
      particular: 3,
      templateLevel: 3,
      count: 5,
      createTime: 0,
      enhanceLevel: 0,
      enhanceExp: 0,
      breakLevel: 0,
      lockOn: 0,
    });
  });
  return { store, players, account };
}

function comparable(player: Player) {
  const inventory = new Map<string, number>();
  for (const item of player.inventory) {
    const key = [item.genre, item.detail, item.particular, item.templateLevel].join(
      "-",
    );
    inventory.set(key, (inventory.get(key) ?? 0) + item.count);
  }
  return {
    level: player.level,
    exp: player.exp,
    money: [...player.money].sort((a, b) => a.id - b.id),
    inventory: [...inventory].sort(),
    taskValues: player.taskValues,
    bounty: player.bounty,
  };
}

describe("one fight that pays N clears", () => {
  async function oracle(
    level: BountyLevelConfig,
    runs: number,
    key: boolean,
    setup: (player: Player) => void = () => {},
  ) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const keyItem: [number, number, number, number, number] | null = key
      ? [9, 4, 3, 3, 1]
      : null;
    const one = await repository();
    const many = await repository();
    for (const side of [one, many])
      await side.store.update((state) => setup(state.players.tester!));
    const daily =
      one.store.snapshot().players.tester!.taskValues[
        String(makeBountyDailyTaskId(level.eventType))
      ];
    const multi = rollBountyRuns(level, seedFor, daily ?? 0, runs);
    await one.players.settleBounty(
      "tester",
      level,
      multi.awards,
      multi.dailyBonusApplied,
      keyItem,
      undefined,
      { runs: multi.runs, dailyBonusCount: multi.dailyBonusCount },
    );
    for (let index = 0; index < runs; index += 1) {
      const remaining =
        many.store.snapshot().players.tester!.taskValues[
          String(makeBountyDailyTaskId(level.eventType))
        ] ?? 0;
      const run = rollBountyRun(level, seedFor(index), remaining);
      await many.players.settleBounty(
        "tester",
        level,
        [...run.awards, ...(index > 0 ? thiefAwards(run.thiefDrops) : [])],
        run.dailyBonusApplied,
        keyItem,
      );
    }
    expect(comparable(one.store.snapshot().players.tester!)).toEqual(
      comparable(many.store.snapshot().players.tester!),
    );
    return one.store.snapshot().players.tester!;
  }

  it("leaves the save as N single clears would: energy, awards, counters, exp", async () => {
    const player = await oracle(getBountyLevel(1, 3)!, 4, false);
    expect(player.money.find(({ id }) => id === 1)?.count).toBe(300 - 4 * 20);
    expect(player.bounty?.completionCounts).toEqual({ "1:3": 4 });
  });

  it("charges each clear at the level the player has then, across level 35", async () => {
    // One exp short of 35: the first clear costs half (below 35), the later ones full.
    const need = getPlayerLevelConfig(34)!.experience;
    const level = getBountyLevel(1, 3)!; // 20 vigour, 10 below level 35
    const player = await oracle(level, 4, false, (p) => {
      p.level = 34;
      p.exp = need - 1;
    });
    expect(player.level).toBe(35);
    const recovered = getPlayerLevelConfig(34)!.vigourRecovery;
    expect(player.money.find(({ id }) => id === 1)?.count).toBe(
      300 - 10 - 3 * 20 + recovered,
    );
    // The least vigour for four clears: 10 before the level-up, then 3 x 20 after it.
    const least = Math.max(10, 10 + 3 * 20 - recovered);
    expect(affordableBountyRuns(level, 34, need - 1, least, 4)).toBe(4);
    expect(affordableBountyRuns(level, 34, need - 1, least - 1, 4)).toBeLessThan(4);
  });

  it("spends one key per clear on a closed day", async () => {
    const player = await oracle(getBountyLevel(8, 5)!, 3, true);
    expect(
      player.inventory.find((item) => item.genre === 9 && item.detail === 4)?.count,
    ).toBe(2);
  });

  it("refuses the whole settlement when the vigour does not cover every clear", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const { store, players } = await repository();
    const level = getBountyLevel(1, 6)!; // 30 vigour per clear
    const start = store.snapshot().players.tester!;
    const vigour = start.money.find(({ id }) => id === 1)!.count;
    const limit = affordableBountyRuns(level, start.level, start.exp, vigour, 99);
    expect(limit).toBeGreaterThanOrEqual(Math.floor(vigour / 30));
    const multi = rollBountyRuns(level, seedFor, 0, limit + 1);
    const before = store.snapshot().players.tester;
    await expect(
      players.settleBounty("tester", level, multi.awards, false, null, undefined, {
        runs: limit + 1,
        dailyBonusCount: 0,
      }),
    ).rejects.toThrow();
    expect(store.snapshot().players.tester).toEqual(before);
    await players.settleBounty("tester", level, multi.awards, false, null, undefined, {
      runs: limit,
      dailyBonusCount: 0,
    });
  });
});

function clientCall(packet: GamePacket) {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  const method = firstString(fields, 1);
  const json = firstString(fields, 2);
  if (method === undefined || json === undefined) return null;
  return { method, parameters: JSON.parse(json) as Record<string, unknown> };
}

function request(
  socket: Socket,
  command: number,
  serial: number,
  payload: Buffer,
  completed: (packet: GamePacket) => boolean,
): Promise<GamePacket[]> {
  return new Promise((resolve, reject) => {
    let pending = Buffer.alloc(0);
    const packets: GamePacket[] = [];
    const timeout = setTimeout(() => finish(new Error(`No reply ${command}`)), 5_000);
    function finish(error?: Error): void {
      clearTimeout(timeout);
      socket.off("data", onData);
      if (error) reject(error);
      else resolve(packets);
    }
    function onData(chunk: Buffer): void {
      pending = Buffer.concat([pending, chunk]);
      let done = false;
      while (pending.length >= HEADER_SIZE) {
        const size = pending.readUInt32LE(4);
        if (pending.length < size) break;
        const packet = readPacket(pending.subarray(0, size));
        pending = pending.subarray(size);
        packets.push(packet);
        done ||= completed(packet);
      }
      if (done) finish();
    }
    socket.on("data", onData);
    socket.write(makePacket(command, serial, payload));
  });
}

describe("bounty Join and Pass with nTimes over the gateway", () => {
  it("clamps the count to the vigour, answers it, and settles that many clears", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "gcg-bounty-multi-gw-"));
    directories.push(directory);
    let server: Server | undefined;
    let socket: Socket | undefined;
    try {
      const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
      const account = "bounty-multi";
      const identity = config.release?.singlePlayerAccount ?? account;
      const store = new JsonStore<PersistedState>({
        filePath: path.join(directory, "state.json"),
        initialState: makeInitialState(),
        logger,
      });
      await store.initialize();
      const players = new PlayerRepository({
        store,
        defaults: { ...config.playerDefaults, level: 40 },
        logger,
      });
      await players.getOrCreate(identity);
      await store.update((state) => {
        const player = state.players[identity]!;
        player.level = 40;
        player.money = player.money.filter(({ id }) => id !== 1);
        // Crystala Hunt Easy costs 10: 35 vigour pays three clears, not five.
        player.money.push({ id: 1, count: 35 });
      });
      server = createGatewayServer({ config, logger, players });
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("no port");
      socket = createConnection({ host: "127.0.0.1", port: address.port });
      await once(socket, "connect");
      await request(
        socket,
        COMMAND.VERIFY_REQ,
        1,
        Buffer.concat([fieldBytes(1, "android"), fieldBytes(2, account)]),
        (packet) => packet.command === COMMAND.VERIFY_RSP,
      );
      await request(
        socket,
        COMMAND.LOGIN_REQ,
        2,
        fieldBytes(1, account),
        (packet) => packet.command === COMMAND.LOGIN_RSP,
      );
      const formationId = players.get(identity)!.formations[0]!.id;
      const call = async (serial: number, sCmd: number, tbParam: object) => {
        const packets = await request(
          socket!,
          COMMAND.C2S_CALL_REQ,
          serial,
          makeServerLuaCall("LuaCall", { sCmd, tbParam }),
          (packet) => clientCall(packet)?.parameters.sCmd === sCmd,
        );
        return packets.map(clientCall).find((entry) => entry?.parameters.sCmd === sCmd)!
          .parameters.tbParam as Record<string, unknown>;
      };

      const joined = await call(3, 50, {
        id: 1,
        diff: 1,
        nFormationId: formationId,
        nTimes: 5,
      });
      expect(joined.nError).toBe(0);
      expect(joined.tbData).toEqual({ id: 1, diff: 1, nTimes: 3 });
      const level = getBountyLevel(1, 1)!;
      const fixedGold = level.fixedAwards[0]![4];
      const drops = joined.tbDropItems as Award[];
      const fixedEntry = drops.find((award) => award[0] === 15 && award[5] === 100)!;
      expect(fixedEntry[4]).toBeGreaterThanOrEqual(3 * fixedGold);

      const passed = await call(4, 51, {
        nActivityId: 1,
        nDiff: 1,
        nFormationId: formationId,
        nGold: 0,
        tbThiefDeath: [],
        tbThiefDropItem: [],
        nTimes: 3,
      });
      expect(passed.nError).toBe(0);
      expect(passed.nMasterExp).toBe(3 * level.masterExp);
      const player = players.get(identity)!;
      expect(player.money.find(({ id }) => id === 1)?.count).toBe(5);
      expect(player.bounty?.completionCounts).toEqual({ "1:1": 3 });

      // A Pass with no Join on its connection (a reconnect) pays one clear, not nTimes.
      await store.update((state) => {
        state.players[identity]!.money.find(({ id }) => id === 1)!.count = 100;
      });
      const second = createConnection({ host: "127.0.0.1", port: address.port });
      await once(second, "connect");
      try {
        await request(
          second,
          COMMAND.VERIFY_REQ,
          10,
          Buffer.concat([fieldBytes(1, "android"), fieldBytes(2, account)]),
          (packet) => packet.command === COMMAND.VERIFY_RSP,
        );
        await request(
          second,
          COMMAND.LOGIN_REQ,
          11,
          fieldBytes(1, account),
          (packet) => packet.command === COMMAND.LOGIN_RSP,
        );
        const packets = await request(
          second,
          COMMAND.C2S_CALL_REQ,
          12,
          makeServerLuaCall("LuaCall", {
            sCmd: 51,
            tbParam: {
              nActivityId: 1,
              nDiff: 1,
              nFormationId: formationId,
              nGold: 0,
              tbThiefDeath: [],
              tbThiefDropItem: [],
              nTimes: 3,
            },
          }),
          (packet) => clientCall(packet)?.parameters.sCmd === 51,
        );
        const recovered = packets
          .map(clientCall)
          .find((entry) => entry?.parameters.sCmd === 51)!.parameters.tbParam as Record<
          string,
          unknown
        >;
        expect(recovered.nError).toBe(0);
        expect(recovered.nMasterExp).toBe(level.masterExp);
      } finally {
        second.destroy();
      }
      expect(players.get(identity)!.bounty?.completionCounts).toEqual({ "1:1": 4 });
      expect(players.get(identity)!.money.find(({ id }) => id === 1)?.count).toBe(90);
      await store.update((state) => {
        state.players[identity]!.money.find(({ id }) => id === 1)!.count = 5;
      });

      // A plain Join (no nTimes) is still one clear.
      const single = await call(5, 50, { id: 1, diff: 1, nFormationId: formationId });
      expect(single.nError).toBe(5);
    } finally {
      socket?.destroy();
      if (server?.listening)
        await new Promise<void>((resolve, reject) =>
          server!.close((error) => (error ? reject(error) : resolve())),
        );
    }
  });
});
