import { once } from "node:events";
import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import { createConnection, type Server, type Socket } from "node:net";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { loadConfig } from "../src/config.js";
import { PromiseCatalog } from "../src/game-data/girl-promise-data.js";
import {
  claimGirlBirthday,
  GIRL_BIRTHDAYS,
  girlBirthdayDate,
  girlBirthdayTaskKey,
} from "../src/game-data/girl-birthday-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  makeLevelId,
  MONEY_DIAMOND,
  MONEY_GOLD,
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

const account = "girl-cafe-calls:local-test";
const bareUsername = "girl-cafe-calls";
const scratchRoot = path.resolve(import.meta.dirname, "../../tools/girl-cafe-calls");
// 2026-12-02 10:00 UTC+8: girl 10's birthday (girlbirthday.txt row 10, 12/2).
const GIRL_10_BIRTHDAY = Date.UTC(2026, 11, 2, 2);
const VISIT_GIRL_TASK_ID = (49 << 16) | 1;

afterEach(() => {
  vi.restoreAllMocks();
});

function callback(packet: GamePacket): { method: string; parameters: unknown } | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  return {
    method: firstString(fields, 1),
    parameters: JSON.parse(firstString(fields, 2)) as unknown,
  };
}
function isLuaCallback(packet: GamePacket, command: number): boolean {
  const call = callback(packet);
  return (
    call?.method === "LuaCall" &&
    typeof call.parameters === "object" &&
    call.parameters !== null &&
    (call.parameters as { sCmd?: number }).sCmd === command
  );
}
function luaValue(packets: readonly GamePacket[], command: number): unknown {
  const packet = packets.find((entry) => isLuaCallback(entry, command));
  expect(packet, `missing Lua callback ${command}`).toBeDefined();
  return (callback(packet!)!.parameters as { tbParam: unknown }).tbParam;
}
function syncedTasks(packets: readonly GamePacket[]): Map<number, number> {
  return new Map(
    packets
      .filter((packet) => packet.command === COMMAND.TASK_VALUE_RSP)
      .flatMap((packet) => parseTaskChanges(packet.payload))
      .map(({ id, value }) => [id, value]),
  );
}

/** Writes every payload, then collects packets until `finished` matches. */
function exchange(
  socket: Socket,
  payloads: readonly { command: number; serial: number; payload: Buffer }[],
  finished: (packet: GamePacket) => boolean,
): Promise<GamePacket[]> {
  return new Promise((resolve, reject) => {
    let pending = Buffer.alloc(0);
    const packets: GamePacket[] = [];
    const timeout = setTimeout(
      () => finish(new Error(`Timed out after ${payloads.map((p) => p.serial)}`)),
      5_000,
    );
    function finish(error?: Error): void {
      clearTimeout(timeout);
      socket.off("data", onData);
      socket.off("error", onError);
      socket.off("close", onClose);
      if (error) reject(error);
      else resolve(packets);
    }
    function onError(error: Error): void {
      finish(error);
    }
    function onClose(): void {
      finish(new Error("Gateway closed before responding"));
    }
    function onData(chunk: Buffer): void {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= HEADER_SIZE) {
        const size = pending.readUInt32LE(4);
        if (size < HEADER_SIZE) {
          finish(new Error(`Invalid gateway packet size ${size}`));
          return;
        }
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
    socket.once("error", onError);
    socket.once("close", onClose);
    for (const { command, serial, payload } of payloads)
      socket.write(makePacket(command, serial, payload));
  });
}

async function fixture() {
  const directory = await mkdtemp(path.join(scratchRoot, "tcp-test-"));
  const filePath = path.join(directory, "state.json");
  const logger: Logger = {
    debug() {},
    info() {},
    warn() {},
    error() {},
    async close() {},
  };
  const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
  const store = new JsonStore({ filePath, initialState: makeInitialState(), logger });
  await store.initialize();
  const players = new PlayerRepository({
    store,
    defaults: config.playerDefaults,
    logger,
  });
  await players.getOrCreate(account);
  await store.update((state) => {
    const player = state.players[account]!;
    for (const girlId of [2, 10])
      if (!player.girls.some((girl) => girl.girlId === girlId))
        player.girls.push({ ...player.girls[0]!, girlId, level: 100 });
    player.girls.find((girl) => girl.girlId === 2)!.level = 100;
    player.levels.push({ id: makeLevelId(6, 12, 1), star: 15 });
    player.inventory.push({
      guid: 20_000,
      genre: 9,
      detail: 16,
      particular: 1,
      templateLevel: 1,
      count: 500,
      createTime: 1,
      enhanceLevel: 0,
      enhanceExp: 0,
      breakLevel: 0,
      lockOn: 0,
    });
  });
  const server: Server = createGatewayServer({ config, logger, players });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing gateway port");
  const socket = createConnection({ host: "127.0.0.1", port: address.port });
  await once(socket, "connect");
  let serial = 0;
  await exchange(
    socket,
    [
      {
        command: COMMAND.VERIFY_REQ,
        serial: ++serial,
        payload: Buffer.concat([fieldBytes(1, "android"), fieldBytes(2, account)]),
      },
    ],
    (packet) => packet.command === COMMAND.VERIFY_RSP,
  );
  await exchange(
    socket,
    [
      {
        command: COMMAND.LOGIN_REQ,
        serial: ++serial,
        payload: fieldBytes(1, bareUsername),
      },
    ],
    (packet) => packet.command === COMMAND.LOGIN_RSP,
  );
  const lua = (command: number, tbParam: unknown) => ({
    command: COMMAND.C2S_CALL_REQ,
    serial: ++serial,
    payload: makeServerLuaCall("LuaCall", { sCmd: command, tbParam }),
  });
  /** One call; waits for its own Lua callback. */
  const call = (command: number, tbParam: unknown = {}) =>
    exchange(socket, [lua(command, tbParam)], (packet) =>
      isLuaCallback(packet, command),
    );
  /**
   * A call that may get no answer, followed by the café clock call 123, which
   * always answers: every packet of the first call arrives before the 123 reply.
   */
  const callThenClock = (command: number, tbParam: unknown) =>
    exchange(socket, [lua(command, tbParam), lua(123, {})], (packet) =>
      isLuaCallback(packet, 123),
    );
  async function cleanup(): Promise<void> {
    const closed = once(socket, "close");
    socket.destroy();
    await closed;
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await store.flush();
    const resolved = path.resolve(directory);
    if (
      !resolved.startsWith(`${scratchRoot}${path.sep}`) ||
      !path.basename(resolved).startsWith("tcp-test-")
    )
      throw new Error("Refusing cleanup outside isolated test directory");
    await rm(resolved, { recursive: true, force: true });
  }
  return { store, players, call, callThenClock, cleanup };
}

function money(player: Player, id: number): number {
  return player.money.find((entry) => entry.id === id)?.count ?? 0;
}
function itemCount(player: Player, gdpl: readonly number[]): number {
  return player.inventory
    .filter(
      (item) =>
        item.genre === gdpl[0] &&
        item.detail === gdpl[1] &&
        item.particular === gdpl[2] &&
        item.templateLevel === gdpl[3],
    )
    .reduce((sum, item) => sum + item.count, 0);
}

describe("girl birthday present (LuaCall 136)", () => {
  it("uses the UTC+8 calendar date, the zone the client shifts to after login", () => {
    expect(girlBirthdayDate(Date.UTC(2026, 11, 1, 16))).toEqual({
      year: 2026,
      month: 12,
      day: 2,
    });
    expect(girlBirthdayDate(Date.UTC(2026, 11, 1, 15, 59, 59))).toEqual({
      year: 2026,
      month: 12,
      day: 1,
    });
    expect(girlBirthdayDate(Date.UTC(2026, 11, 31, 16))).toEqual({
      year: 2027,
      month: 1,
      day: 1,
    });
  });

  it("pays once a year, only on the girl's day and only for an owned girl", () => {
    const player = {
      girls: [{ girlId: 10 }],
      taskValues: {} as Record<string, number>,
    };
    const paid: unknown[] = [];
    const grant = (awards: unknown) => paid.push(awards);
    expect(claimGirlBirthday(player, 10, Date.UTC(2026, 11, 1, 15, 59), grant)).toBe(
      "not_birthday",
    );
    expect(claimGirlBirthday(player, 2, Date.UTC(2026, 11, 28, 2), grant)).toBe(
      "girl_not_owned",
    );
    expect(claimGirlBirthday(player, 2, GIRL_10_BIRTHDAY, grant)).toBe("not_birthday");
    expect(claimGirlBirthday(player, "10", GIRL_10_BIRTHDAY, grant)).toBe(
      "invalid_girl",
    );
    expect(paid).toEqual([]);
    player.taskValues[girlBirthdayTaskKey(10)] = 2025;
    const row = claimGirlBirthday(player, 10, Date.UTC(2026, 11, 1, 16), grant);
    expect(row).toMatchObject({ girlId: 10, month: 12, day: 2 });
    expect(paid).toEqual([GIRL_BIRTHDAYS.find((entry) => entry.girlId === 10)!.awards]);
    expect(player.taskValues[girlBirthdayTaskKey(10)]).toBe(2026);
    expect(claimGirlBirthday(player, 10, GIRL_10_BIRTHDAY, grant)).toBe(
      "already_claimed",
    );
    expect(paid).toHaveLength(1);
  });

  it("holds the 15 table rows; girl 6's row pays both twins", () => {
    expect(GIRL_BIRTHDAYS).toHaveLength(15);
    expect(new Set(GIRL_BIRTHDAYS.map((row) => row.girlId)).size).toBe(15);
    expect(GIRL_BIRTHDAYS.find((row) => row.girlId === 10)!.awards).toEqual([
      [15, 2, 1, 1, 20],
      [15, 1, 1, 1, 5000],
      [5, 1, 10, 2, 5],
      [5, 1, 10, 4, 2],
      [10, 1, 1, 3, 3],
    ]);
    expect(GIRL_BIRTHDAYS.find((row) => row.girlId === 6)!.awards).toContainEqual([
      5, 1, 16, 2, 5,
    ]);
  });

  it("answers { nRet: 0 }, grants the row and syncs task (58, girl) on the birthday", async () => {
    vi.spyOn(Date, "now").mockReturnValue(GIRL_10_BIRTHDAY);
    const f = await fixture();
    try {
      const before = structuredClone(f.players.get(account)!);
      const packets = await f.call(136, { girlId: 10 });
      expect(luaValue(packets, 136)).toEqual({ nRet: 0 });
      const after = f.players.get(account)!;
      expect(money(after, MONEY_GOLD) - money(before, MONEY_GOLD)).toBe(5000);
      expect(money(after, MONEY_DIAMOND) - money(before, MONEY_DIAMOND)).toBe(20);
      expect(itemCount(after, [5, 1, 10, 2]) - itemCount(before, [5, 1, 10, 2])).toBe(
        5,
      );
      expect(itemCount(after, [5, 1, 10, 4]) - itemCount(before, [5, 1, 10, 4])).toBe(
        2,
      );
      expect(itemCount(after, [10, 1, 1, 3]) - itemCount(before, [10, 1, 1, 3])).toBe(
        3,
      );
      expect(syncedTasks(packets).get((58 << 16) | 10)).toBe(2026);
      expect(packets.some((packet) => packet.command === COMMAND.ITEM_UPDATE_NTF)).toBe(
        true,
      );
      expect(
        packets.some((packet) => packet.command === COMMAND.MONEY_UPDATE_NTF),
      ).toBe(true);
      // The sync and the grants reach the client before the reply opens the popup.
      const reply = packets.findIndex((packet) => isLuaCallback(packet, 136));
      expect(
        packets.findIndex((packet) => packet.command === COMMAND.TASK_VALUE_RSP),
      ).toBeLessThan(reply);

      // A second claim: no reply at all (any reply without nRet 0 raises a Lua
      // error, ncafenet.lua:440-449) and nothing paid again.
      const again = await f.callThenClock(136, { girlId: 10 });
      expect(again.some((packet) => isLuaCallback(packet, 136))).toBe(false);
      expect(f.players.get(account)!.money).toEqual(after.money);
    } finally {
      await f.cleanup();
    }
  }, 20_000);

  it("sends no reply on another day", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 1, 2));
    const f = await fixture();
    try {
      const before = structuredClone(f.players.get(account)!);
      const packets = await f.callThenClock(136, { girlId: 10 });
      expect(packets.some((packet) => isLuaCallback(packet, 136))).toBe(false);
      expect(f.players.get(account)!.money).toEqual(before.money);
      expect(
        f.players.get(account)!.taskValues[girlBirthdayTaskKey(10)],
      ).toBeUndefined();
    } finally {
      await f.cleanup();
    }
  }, 20_000);
});

describe("café visit girl (LuaCall 134)", () => {
  it("stores the girl in task (49, 1), syncs it and answers {}", async () => {
    const f = await fixture();
    try {
      const packets = await f.call(134, { GirlId: 2 });
      expect(luaValue(packets, 134)).toEqual({});
      expect(syncedTasks(packets).get(VISIT_GIRL_TASK_ID)).toBe(2);
      expect(f.players.get(account)!.taskValues[String(VISIT_GIRL_TASK_ID)]).toBe(2);

      const refused = await f.call(134, { GirlId: 99 });
      expect(luaValue(refused, 134)).toEqual({ nError: 1 });
      expect(f.players.get(account)!.taskValues[String(VISIT_GIRL_TASK_ID)]).toBe(2);
    } finally {
      await f.cleanup();
    }
  }, 20_000);
});

describe("Oath task values (LuaCall 235, 239)", () => {
  it("sends the task values that the stage 7 rewards change", async () => {
    const f = await fixture();
    try {
      await f.store.update((state) => {
        const player = state.players[account]!;
        if (!player.girls.some((girl) => girl.girlId === 1))
          player.girls.push({ ...player.girls[0]!, girlId: 1 });
        player.girls.find((girl) => girl.girlId === 1)!.level = 100;
      });
      expect(luaValue(await f.call(233, { girlid: 1 }), 233)).toMatchObject({
        girlid: 1,
      });
      const catalog = PromiseCatalog.loadDefault();
      await f.store.update((state) => {
        const girl = state.players[account]!.promise!.girls["1"]!;
        girl.step = 7;
        girl.rewardstep = 6;
        girl.rewardlist = [0];
        girl.taskdatas = catalog
          .getStep(1, 7)!
          .tasklist.map((id) => ({ id, count: catalog.task(id)!.count, status: 2 }));
      });
      const before = { ...f.players.get(account)!.taskValues };
      const packets = await f.call(239, { girlid: 1, step: 7 });
      expect(luaValue(packets, 239)).toMatchObject({ errid: 0, ncompletedtasknum: 9 });
      const after = f.players.get(account)!.taskValues;
      const changed = Object.keys(after).filter((key) => after[key] !== before[key]);
      expect(changed.length).toBeGreaterThan(0);
      const synced = syncedTasks(packets);
      for (const key of changed) expect(synced.get(Number(key)), key).toBe(after[key]);
    } finally {
      await f.cleanup();
    }
  }, 20_000);

  it("sends the task values that a stage card changes", async () => {
    const f = await fixture();
    try {
      expect(luaValue(await f.call(233, { girlid: 2 }), 233)).toMatchObject({
        girlid: 2,
        step: 1,
      });
      const catalog = PromiseCatalog.loadDefault();
      await f.store.update((state) => {
        const player = state.players[account]!;
        // No girl 2 card: the stage reward makes a new one, which sets its card
        // and suit task values (reconcileGirlAppearanceState).
        player.inventory = player.inventory.filter(
          (item) => !(item.genre === 1 && item.detail === 2),
        );
        for (const task of player.promise!.girls["2"]!.taskdatas) {
          task.status = 2;
          task.count = catalog.task(task.id)!.count;
        }
      });
      const before = { ...f.players.get(account)!.taskValues };
      const packets = await f.call(235, { girlid: 2 });
      expect(luaValue(packets, 235)).toMatchObject({ step: 2, rewardstep: 1 });
      const after = f.players.get(account)!.taskValues;
      const changed = Object.keys(after).filter((key) => after[key] !== before[key]);
      expect(changed.length).toBeGreaterThan(0);
      const synced = syncedTasks(packets);
      for (const key of changed) expect(synced.get(Number(key))).toBe(after[key]);
    } finally {
      await f.cleanup();
    }
  }, 20_000);
});

describe("girl birthday present date (UTC+8)", () => {
  it("is paid at 2026-12-01T16:30Z (12-02 00:30 UTC+8) and refused at 2026-12-02T16:30Z", () => {
    const player = {
      girls: [{ girlId: 10 }],
      taskValues: {} as Record<string, number>,
    };
    const paid: unknown[] = [];
    const grant = (awards: unknown) => paid.push(awards);
    expect(
      claimGirlBirthday(player, 10, Date.parse("2026-12-02T16:30:00Z"), grant),
    ).toBe("not_birthday");
    expect(
      claimGirlBirthday(player, 10, Date.parse("2026-12-01T16:30:00Z"), grant),
    ).toMatchObject({ girlId: 10 });
    expect(paid).toHaveLength(1);
  });
});
