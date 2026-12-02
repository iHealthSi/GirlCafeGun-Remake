import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createConnection, type Server, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { loadConfig } from "../src/config.js";
import {
  DATA_DRILL_ANCHOR,
  DATA_DRILL_WEEK,
  DataDrillCatalog,
  dataDrillDay,
  dataDrillSeason,
  dataDrillTaskId,
  evaluateDataDrillScore,
  positionalArguments,
} from "../src/game-data/data-drill-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
  type Player,
} from "../src/persistence/player-repository.js";
import { COMMAND } from "../src/protocol/commands.js";
import { makeServerLuaCall, parseTaskChanges } from "../src/protocol/messages.js";
import {
  HEADER_SIZE,
  makePacket,
  readPacket,
  type GamePacket,
} from "../src/protocol/packet.js";
import { decodeFields, fieldBytes, firstString } from "../src/protocol/protobuf.js";
import { createGatewayServer } from "../src/servers/gateway-server.js";
import { mkdtemp } from "./helpers/temp.js";

const account = "drill-wire:local-test";
const username = "drill-wire";
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

const catalog = DataDrillCatalog.loadDefault();
const at = (iso: string): number => Date.parse(iso);
/** Thursday of week 372, content row 23. */
const THURSDAY = "2026-12-03T12:00:00+08:00";

const TRIES = dataDrillTaskId(45_900);
const TOTAL = dataDrillTaskId(45_901);
const CLAIMED = dataDrillTaskId(45_906);

// Row 23: the first speed-zone node and its levels.
const season = dataDrillSeason(at(THURSDAY) / 1000, catalog.rowCount);
const node = catalog.rows
  .get(season.row)!
  .find((id) => catalog.nodes.get(id)!.zone === 1)!;
const levels = catalog.nodes.get(node)!.levels;
const slot = catalog.rows.get(season.row)!.indexOf(node) + 1;
const progressTask = (position: number): number =>
  dataDrillTaskId(45_000 + slot * 100 + position);
const scoreTask = (position: number): number =>
  dataDrillTaskId(46_000 + slot * 100 + position);

function callback(packet: GamePacket): Record<string, unknown> | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  if (firstString(fields, 1) !== "LuaCall") return null;
  return JSON.parse(firstString(fields, 2)) as Record<string, unknown>;
}

function request(
  socket: Socket,
  command: number,
  serial: number,
  payload: Buffer,
  finished: (packet: GamePacket) => boolean,
): Promise<GamePacket[]> {
  return new Promise((resolve, reject) => {
    let pending = Buffer.alloc(0);
    const packets: GamePacket[] = [];
    const timeout = setTimeout(
      () => finish(new Error(`Timed out waiting for ${command}/${serial}`)),
      5_000,
    );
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
        if (finished(packet)) {
          finish();
          return;
        }
      }
    }
    socket.on("data", onData);
    socket.write(makePacket(command, serial, payload));
  });
}

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  vi.useRealTimers();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

interface Drill {
  /** Sends LuaCall `sCmd`; resolves with the decoded reply and every task value synced before it. */
  call(
    sCmd: number,
    tbParam: unknown,
    options?: { settle?: boolean },
  ): Promise<{
    reply: Record<string, unknown>;
    wrapped: boolean;
    tasks: Map<number, number>;
  }>;
  player(): Player;
  store: JsonStore<ReturnType<typeof makeInitialState>>;
  formation: number;
  setNow(iso: string): void;
}

async function connect(): Promise<Drill> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(THURSDAY));
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-data-drill-"));
  cleanups.push(() => rm(directory, { force: true, recursive: true }));
  const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
  const store = new JsonStore({
    filePath: path.join(directory, "state.json"),
    initialState: makeInitialState(),
    logger,
  });
  await store.initialize();
  cleanups.push(() => store.flush());
  const players = new PlayerRepository({
    store,
    defaults: config.playerDefaults,
    logger,
  });
  await players.getOrCreate(account);

  const server: Server = createGatewayServer({ config, logger, players });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing bound port");
  const socket = createConnection({ host: "127.0.0.1", port: address.port });
  await once(socket, "connect");
  cleanups.push(async () => {
    const closed = once(socket, "close");
    socket.destroy();
    await closed;
  });

  let serial = 0;
  await request(
    socket,
    COMMAND.VERIFY_REQ,
    ++serial,
    Buffer.concat([fieldBytes(1, "android"), fieldBytes(2, account)]),
    (packet) => packet.command === COMMAND.VERIFY_RSP,
  );
  await request(
    socket,
    COMMAND.LOGIN_REQ,
    ++serial,
    fieldBytes(1, username),
    (packet) => packet.command === COMMAND.LOGIN_RSP,
  );

  const player = (): Player => store.snapshot().players[account]!;
  return {
    store: store as never,
    player,
    formation: player().formations[0]!.id,
    setNow: (iso) => void vi.setSystemTime(new Date(iso)),
    async call(sCmd, tbParam, options = {}) {
      const body = options.settle
        ? { sCmd: 252, tbParam: { sCmd, tbParam } }
        : { sCmd, tbParam };
      const packets = await request(
        socket,
        COMMAND.C2S_CALL_REQ,
        ++serial,
        makeServerLuaCall("LuaCall", body),
        (packet) => {
          const reply = callback(packet);
          if (!reply) return false;
          const inner =
            reply.sCmd === 252 ? (reply.tbParam as Record<string, unknown>) : reply;
          return inner.sCmd === sCmd;
        },
      );
      const last = callback(packets[packets.length - 1]!)!;
      const wrapped = last.sCmd === 252;
      const inner = wrapped ? (last.tbParam as Record<string, unknown>) : last;
      const tasks = new Map<number, number>();
      for (const packet of packets) {
        if (packet.command !== COMMAND.TASK_VALUE_RSP) continue;
        for (const { id, value } of parseTaskChanges(packet.payload))
          tasks.set(id, value);
      }
      return {
        reply: inner.tbParam as Record<string, unknown>,
        wrapped,
        tasks,
      };
    },
  };
}

const target = (drill: Drill, position: number, row = season.row): unknown[] => [
  6,
  row,
  node,
  levels[position - 1],
  drill.formation,
];

/** A speed-zone win with `left` seconds left. */
const win = (drill: Drill, position: number, left: number): unknown[] => [
  ...target(drill, position),
  {
    isPass: true,
    leftTime: left,
    nDamage: 1000,
    maxHp: 1,
    leftHp: 1,
    leftShd: 0,
    mxShd: 0,
  },
  null,
  [],
  0,
];

const inventoryAndMoney = (drill: Drill): string =>
  JSON.stringify([drill.player().inventory, drill.player().money]);

async function play(drill: Drill, position: number, left: number, keep: boolean) {
  const entered = await drill.call(54, target(drill, position));
  expect(entered.reply).toEqual({
    tbData: [6, season.row, node, levels[position - 1]],
  });
  const settled = await drill.call(55, win(drill, position, left), { settle: true });
  const exit = await drill.call(207, keep);
  return { settled, exit };
}

describe("Data Drill calendar", () => {
  it("counts weeks from 2019-10-22 04:00 UTC+8", () => {
    expect(DATA_DRILL_ANCHOR).toBe(Date.UTC(2019, 9, 21, 20) / 1000);
    expect(DATA_DRILL_ANCHOR).toBe(1_571_688_000);
    expect(dataDrillSeason(at(THURSDAY) / 1000, 349)).toMatchObject({
      week: 372,
      row: 23,
    });
    const tuesday = at("2026-12-01T04:00:00+08:00") / 1000;
    expect(dataDrillSeason(tuesday, 349)).toMatchObject({ week: 372, begin: tuesday });
    expect(dataDrillSeason(tuesday - 1, 349).week).toBe(371);
    expect(dataDrillSeason(tuesday + DATA_DRILL_WEEK, 349)).toMatchObject({
      week: 373,
      row: 24,
    });
    const start = (week: number): number =>
      DATA_DRILL_ANCHOR + (week - 1) * DATA_DRILL_WEEK;
    expect(dataDrillSeason(start(349), 349)).toMatchObject({ week: 349, row: 349 });
    expect(dataDrillSeason(start(350), 349)).toMatchObject({ week: 350, row: 1 });
    expect(dataDrillSeason(start(350) - 1, 349).row).toBe(349);
    expect(catalog.rowCount).toBe(349);
  });

  it("turns the game day at 04:00 UTC+8", () => {
    const four = at("2026-12-04T04:00:00+08:00") / 1000;
    expect(dataDrillDay(four)).toBe(dataDrillDay(four - 1) + 1);
  });

  it("reads positions from an array or from a numbered object", () => {
    expect(positionalArguments([6, 1, null])).toEqual([6, 1, null]);
    expect(positionalArguments({ 1: 6, 2: 1, 9: 5 })).toEqual([
      6,
      1,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      5,
    ]);
    expect(positionalArguments(true)).toBeNull();
  });
});

describe("Data Drill score", () => {
  it("scores a speed win from the time left", () => {
    // Node 10, level 1: MaxScore 5000, LevelTime 300, no time offset.
    const result = evaluateDataDrillScore(catalog, 10, 1, { leftTime: 150 }, true, 3);
    expect(result).toEqual({ status: "available", score: 3750, detail: 150 });
  });

  it("scores a lost speed run from the damage done", () => {
    const result = evaluateDataDrillScore(
      catalog,
      10,
      1,
      { enemyMaxHp: 1000, nDamage: 500 },
      false,
      3,
    );
    expect(result).toEqual({ status: "available", score: 1250, detail: 0 });
    expect(
      evaluateDataDrillScore(catalog, 10, 1, { nDamage: 500 }, false, 3).status,
    ).toBe("unavailable");
  });
});

describe("Data Drill gateway", () => {
  it("answers 53 with the tower type and the daily tries", async () => {
    const drill = await connect();
    const { reply, tasks } = await drill.call(53, [0, 6]);
    expect(reply).toEqual({ ActivityType: 6 });
    expect(tasks.get(TRIES)).toBe(3);
    expect((await drill.call(56, [6, season.row, node, levels[0]])).reply).toEqual({});
  });

  it("refuses an entry outside the current row, node, level order or formation", async () => {
    const drill = await connect();
    expect((await drill.call(54, target(drill, 1, season.row + 1))).reply).toEqual({
      nError: 3,
    });
    expect(
      (await drill.call(54, [6, season.row, 999_999, levels[0], drill.formation]))
        .reply,
    ).toEqual({
      nError: 2,
    });
    // The second level needs the first one cleared.
    expect((await drill.call(54, target(drill, 2))).reply).toEqual({ nError: 1 });
    expect(
      (await drill.call(54, [6, season.row, node, levels[0], 987_654])).reply,
    ).toEqual({ nError: 10 });
  });

  it("pays the first clear once and replies with the result fields", async () => {
    const drill = await connect();
    await drill.call(54, target(drill, 1));
    const before = inventoryAndMoney(drill);
    const first = await drill.call(55, win(drill, 1, 150), { settle: true });
    expect(first.wrapped).toBe(true);
    const level = catalog.levels.get(levels[0]!)!;
    expect(first.reply).toEqual({
      tbData: level.firstAward,
      isPass: true,
      SingleScore: 3750,
      isBest: true,
      nGetScore: 0,
      TotalScore: 0,
      NextGoal: 2000,
    });
    expect(first.tasks.get(progressTask(1))).toBe(1);
    const paid = inventoryAndMoney(drill);
    expect(paid).not.toBe(before);

    // The client sends the stored result again until a DoSettle reply clears it.
    const again = await drill.call(55, win(drill, 1, 150), { settle: true });
    expect(again.wrapped).toBe(true);
    expect(again.reply).toEqual(first.reply);
    expect(inventoryAndMoney(drill)).toBe(paid);
  });

  it("settles a loss with a real boolean isPass", async () => {
    const drill = await connect();
    await drill.call(54, target(drill, 1));
    const lost = await drill.call(
      55,
      [
        ...target(drill, 1),
        { isPass: false, nDamage: 500, enemyMaxHp: 1000, maxHp: 10 },
        null,
        [],
        0,
      ],
      { settle: true },
    );
    expect(lost.reply).toMatchObject({
      tbData: [],
      isPass: false,
      SingleScore: 1250,
      isBest: true,
    });
    expect(drill.player().taskValues[String(progressTask(1))] ?? 0).toBe(0);
  });

  it("keeps a better score with 207 true, spends a try, and ignores 207 false", async () => {
    const drill = await connect();
    const kept = await play(drill, 1, 150, true);
    expect(kept.exit.reply).toEqual({});
    expect(kept.exit.wrapped).toBe(false);
    expect(kept.exit.tasks.get(scoreTask(1))).toBe(3750);
    expect(kept.exit.tasks.get(TOTAL)).toBe(3750);
    expect(kept.exit.tasks.get(TRIES)).toBe(2);
    // A second 207 of the same result changes nothing.
    expect((await drill.call(207, true)).tasks.get(TRIES)).toBe(2);

    // Worse score, kept: no change. Better score, dropped: no change.
    const worse = await play(drill, 1, 100, true);
    expect(worse.settled.reply).toMatchObject({ isBest: false, nGetScore: 3750 });
    expect(worse.exit.tasks.get(TRIES)).toBe(2);
    const dropped = await play(drill, 1, 200, false);
    expect(dropped.settled.reply).toMatchObject({ isBest: true, SingleScore: 4167 });
    expect(dropped.exit.tasks.get(TRIES)).toBe(2);
    expect(drill.player().taskValues[String(TOTAL)]).toBe(3750);
  });

  it("refuses the fourth try of a day", async () => {
    const drill = await connect();
    for (const left of [50, 100, 150]) await play(drill, 1, left, true);
    expect(drill.player().taskValues[String(TRIES)]).toBe(0);
    expect((await drill.call(54, target(drill, 1))).reply).toEqual({ nError: 11 });
  });

  it("gives the tries back at 04:00 UTC+8 and clears the scores on Tuesday 04:00", async () => {
    const drill = await connect();
    for (const left of [50, 100, 150]) await play(drill, 1, left, true);
    const total = drill.player().taskValues[String(TOTAL)]!;
    expect(total).toBeGreaterThan(0);

    drill.setNow("2026-12-04T03:59:59+08:00");
    expect((await drill.call(53, [0, 6])).tasks.get(TRIES)).toBe(0);
    drill.setNow("2026-12-04T04:00:00+08:00");
    const day = await drill.call(53, [0, 6]);
    expect(day.tasks.get(TRIES)).toBe(3);
    expect(day.tasks.get(TOTAL)).toBe(total);

    drill.setNow("2026-12-08T03:59:59+08:00");
    expect((await drill.call(53, [0, 6])).tasks.get(TOTAL)).toBe(total);
    drill.setNow("2026-12-08T04:00:00+08:00");
    const week = await drill.call(53, [0, 6]);
    expect(week.tasks.get(TOTAL)).toBe(0);
    expect(week.tasks.get(progressTask(1))).toBe(0);
    expect(week.tasks.get(scoreTask(1))).toBe(0);
    expect(week.tasks.get(TRIES)).toBe(3);
    // The new week has the next content row, and the old row is closed.
    expect((await drill.call(54, target(drill, 1))).reply).toEqual({ nError: 3 });
  });

  it("claims every reached score goal once with 206", async () => {
    const drill = await connect();
    expect((await drill.call(206, {})).reply).toEqual({ res: false });
    await drill.store.update((state) => {
      state.players[account]!.taskValues[String(TOTAL)] = 5000;
    });
    const claim = await drill.call(206, {});
    expect(claim.reply).toEqual({
      res: true,
      Reward: [
        [7, 1, 4, 2, 1],
        [15, 1, 1, 1, 10_000],
        [2, 2, 10_001, 1, 1],
      ],
    });
    expect(claim.tasks.get(CLAIMED)).toBe(4900);
    expect((await drill.call(206, {})).reply).toEqual({ res: false });
  });
});
