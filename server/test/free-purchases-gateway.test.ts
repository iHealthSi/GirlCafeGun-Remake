import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createConnection, type Server, type Socket } from "node:net";
import path from "node:path";

import { afterEach, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import { makeCycleGiftTaskId } from "../src/game-data/cycle-gift-data.js";
import {
  makeIBItemMonthTaskId,
  makeIBItemTaskId,
} from "../src/game-data/ib-shop-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
} from "../src/persistence/player-repository.js";
import { COMMAND } from "../src/protocol/commands.js";
import { makeServerLuaCall, parseTaskChanges } from "../src/protocol/messages.js";
import {
  HEADER_SIZE,
  makePacket,
  readPacket,
  type GamePacket,
} from "../src/protocol/packet.js";
import {
  decodeFields,
  fieldBytes,
  firstNumber,
  firstString,
} from "../src/protocol/protobuf.js";
import { createGatewayServer } from "../src/servers/gateway-server.js";
import { mkdtemp } from "./helpers/temp.js";

const account = "free-purchases:local-test";
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};
const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function luaCall(packet: GamePacket): { sCmd: number; tbParam: unknown } | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  if (firstString(fields, 1) !== "LuaCall") return null;
  return JSON.parse(firstString(fields, 2)) as { sCmd: number; tbParam: unknown };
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
      4_000,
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

async function connect() {
  const directory = await mkdtemp(
    path.resolve("../release/work/free-purchases-gateway-"),
  );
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
  const server: Server = createGatewayServer({ config, logger, players });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing bound port");
  const socket = createConnection({ host: "127.0.0.1", port: address.port });
  await once(socket, "connect");
  cleanups.push(async () => {
    const closed = once(socket, "close");
    socket.destroy();
    await closed;
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await store.flush();
    await rm(directory, { recursive: true, force: true });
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
    fieldBytes(1, "free-purchases"),
    (packet) => packet.command === COMMAND.LOGIN_RSP,
  );
  await players.setProgressMode(account, "whale");
  await store.update((state) => {
    const wallet = state.players[account]!.money.find(({ id }) => id === 3);
    if (wallet) wallet.count = 100_000;
    else state.players[account]!.money.push({ id: 3, count: 100_000 });
  });
  return {
    store,
    players,
    async recharge(type: number, id: number) {
      const packets = await request(
        socket,
        COMMAND.C2S_CALL_REQ,
        ++serial,
        makeServerLuaCall("LuaCall", {
          sCmd: 10000,
          tbParam: { Type: type, Id: id },
        }),
        (packet) => luaCall(packet)?.sCmd === 10000,
      );
      return { packets, tbParam: luaCall(packets.at(-1)!)!.tbParam };
    },
  };
}

const commands = (packets: readonly GamePacket[]): number[] =>
  packets.map((packet) => packet.command);

function moneyPushes(packets: readonly GamePacket[]): Map<number, number> {
  return new Map(
    packets
      .filter((packet) => packet.command === COMMAND.MONEY_UPDATE_NTF)
      .flatMap((packet) =>
        decodeFields(packet.payload).flatMap((field) => {
          if (field.fieldNumber !== 1 || !Buffer.isBuffer(field.value)) return [];
          const info = decodeFields(field.value);
          return [[firstNumber(info, 1), firstNumber(info, 2)] as [number, number]];
        }),
      ),
  );
}

function taskPushes(packets: readonly GamePacket[]): Map<number, number> {
  return new Map(
    packets
      .filter((packet) => packet.command === COMMAND.TASK_VALUE_RSP)
      .flatMap((packet) => parseTaskChanges(packet.payload))
      .map(({ id, value }) => [id, value]),
  );
}

it("DoRecharge Type 1: Whale: sells a gift pack at its Earth Coin price, with the box contents in tbItem", async () => {
  const client = await connect();
  const { packets, tbParam } = await client.recharge(1, 3);
  expect(tbParam).toEqual({
    Type: 1,
    Id: 3,
    Error: 0,
    tbItem: [
      [9, 13, 1, 1, 1],
      [7, 10, 1, 4, 1],
    ],
  });
  expect(commands(packets)).toContain(COMMAND.ITEM_UPDATE_NTF);
  expect(taskPushes(packets).get((42 << 16) | 10_003)).toBe(1);
  // The reply comes last: the client reads the pushes first.
  expect(luaCall(packets.at(-1)!)?.sCmd).toBe(10000);

  const again = await client.recharge(1, 3);
  expect(again.tbParam).toEqual({ Type: 1, Id: 3, Error: 20075 });
});

it("DoRecharge Type 1: a cycle gift pack pays its Day 0 award and starts task 89", async () => {
  const client = await connect();
  const goldBefore =
    client.players.get(account)!.money.find(({ id }) => id === 2)?.count ?? 0;
  const { packets, tbParam } = await client.recharge(1, 181);
  expect(tbParam).toEqual({
    Type: 1,
    Id: 181,
    Error: 0,
    // Whale: the 80 Earth Coins inside are paid off the price, not given.
    tbItem: [[15, 1, 1, 1, 200000]],
  });
  const money = moneyPushes(packets);
  expect(money.get(2)).toBe(goldBefore + 200000);
  expect(money.has(3)).toBe(true);
  expect(taskPushes(packets).get(makeCycleGiftTaskId(1))).toBe(1 << 16);

  const again = await client.recharge(1, 181);
  expect(again.tbParam).toEqual({ Type: 1, Id: 181, Error: 20075 });
});

it("DoRecharge Type 2: Whale: an Earth Coin row is free once per game month", async () => {
  const client = await connect();
  const first = await client.recharge(2, 4);
  expect(first.tbParam).toEqual({
    Type: 2,
    Id: 4,
    Error: 0,
    tbItem: [[15, 2, 1, 1, 1960]],
  });
  const money = moneyPushes(first.packets);
  expect(money.get(12)).toBe(980);
  expect(money.get(3)).toBeGreaterThanOrEqual(980);
  const tasks = taskPushes(first.packets);
  expect(tasks.get(makeIBItemTaskId(4))).toBe(1);
  const month = tasks.get(makeIBItemMonthTaskId(4))!;
  expect(month).toBeGreaterThan(202_000);
  expect(luaCall(first.packets.at(-1)!)?.sCmd).toBe(10000);

  const again = await client.recharge(2, 4);
  expect(again.tbParam).toEqual({ Type: 2, Id: 4, Error: 20075 });
  expect(commands(again.packets)).not.toContain(COMMAND.MONEY_UPDATE_NTF);
});

it("DoRecharge Type 2: a hair clip row pays money 62 and lists the clips", async () => {
  const client = await connect();
  const { packets, tbParam } = await client.recharge(2, 12);
  expect(tbParam).toEqual({
    Type: 2,
    Id: 12,
    Error: 0,
    tbItem: [[15, 93, 1, 1, 128]],
  });
  expect(moneyPushes(packets).get(62)).toBe(128);
});

it("DoRecharge Type 2: a row outside the currency packs keeps the unknown-item answer", async () => {
  const client = await connect();
  const { tbParam } = await client.recharge(2, 8);
  expect(tbParam).toEqual({ Type: 2, Id: 8, Error: 20074 });
});
