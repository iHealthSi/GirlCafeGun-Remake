import { once } from "node:events";
import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import { createConnection, type Server, type Socket } from "node:net";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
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
import { decodeFields, fieldBytes, firstString } from "../src/protocol/protobuf.js";
import { createGatewayServer } from "../src/servers/gateway-server.js";

const account = "training-fixes:local-test";
const username = "training-fixes";
const scratchRoot = path.resolve(import.meta.dirname, "../../tools/training-fixes");

function positionKey(girlId: number): number {
  return (3 << 16) | ((girlId - 1) * 2_000 + 11);
}
function endTimeKey(girlId: number): number {
  return (3 << 16) | ((girlId - 1) * 2_000 + 12);
}
function outdoorKey(girlId: number): number {
  return (3 << 16) | ((girlId - 1) * 2_000 + 16);
}

interface ClientCall {
  method: string;
  parameters: Record<string, unknown>;
}
function callback(packet: GamePacket): ClientCall | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  return {
    method: firstString(fields, 1),
    parameters: JSON.parse(firstString(fields, 2)) as Record<string, unknown>,
  };
}
function isGirlLogic(packet: GamePacket, sCmd: string): boolean {
  const call = callback(packet);
  return call?.method === "GirlLogic" && call.parameters.sCmd === sCmd;
}
function reply(packets: readonly GamePacket[], sCmd: string): Record<string, unknown> {
  const call = packets
    .map(callback)
    .find((entry) => entry?.method === "GirlLogic" && entry.parameters.sCmd === sCmd);
  expect(call, `missing GirlLogic ${sCmd} reply`).toBeDefined();
  return call!.parameters;
}
function syncedTasks(packets: readonly GamePacket[]): Map<number, number> {
  return new Map(
    packets
      .filter((packet) => packet.command === COMMAND.TASK_VALUE_RSP)
      .flatMap((packet) => parseTaskChanges(packet.payload))
      .map(({ id, value }) => [id, value]),
  );
}
function indexOfCommand(packets: readonly GamePacket[], command: number): number {
  return packets.findIndex((packet) => packet.command === command);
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
      () => finish(new Error(`Timed out waiting for request ${command}/${serial}`)),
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
    socket.write(makePacket(command, serial, payload));
  });
}

async function fixture(cafeLevel: number) {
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
    const template = player.girls[0]!;
    player.girls = [1, 2, 3, 4, 5, 6].map((girlId) => ({
      ...template,
      girlId,
      level: 10,
      exp: 0,
    }));
    player.cafe.level = cafeLevel;
  });
  let server: Server | undefined;
  let socket: Socket | undefined;
  let serial = 0;
  async function stop(): Promise<void> {
    if (socket) {
      const closed = once(socket, "close");
      socket.destroy();
      await closed;
      socket = undefined;
    }
    if (server?.listening)
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => (error ? reject(error) : resolve())),
      );
    server = undefined;
  }
  async function start(): Promise<void> {
    server = createGatewayServer({ config, logger, players });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing bound port");
    socket = createConnection({ host: "127.0.0.1", port: address.port });
    await once(socket, "connect");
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
  }
  async function girlLogic(
    sCmd: string,
    parameters: Record<string, unknown>,
  ): Promise<GamePacket[]> {
    return request(
      socket!,
      COMMAND.C2S_CALL_REQ,
      ++serial,
      makeServerLuaCall("GirlLogic", { sCmd, ...parameters }),
      (packet) => isGirlLogic(packet, sCmd),
    );
  }
  async function cleanup(): Promise<void> {
    await stop();
    await store.flush();
    const resolved = path.resolve(directory);
    if (
      !resolved.startsWith(`${scratchRoot}${path.sep}`) ||
      !path.basename(resolved).startsWith("tcp-test-")
    )
      throw new Error("Refusing cleanup outside isolated test root");
    await rm(resolved, { recursive: true, force: true });
  }
  try {
    await start();
  } catch (error) {
    await cleanup();
    throw error;
  }
  return {
    startTrain: (girlId: number, pos: number) =>
      girlLogic("StartTrain", { nId: girlId, nPos: pos }),
    interruptTrain: (girlId: number) => girlLogic("InterruptTrain", { nId: girlId }),
    cleanup,
    get players() {
      return players;
    },
  };
}

describe("concurrent training limit follows the cafe level", () => {
  it("cafe level 7 allows five trainings and refuses the sixth with nError 6", async () => {
    const f = await fixture(7);
    try {
      for (const [girlId, pos] of [
        [1, 11],
        [2, 21],
        [3, 31],
        [4, 41],
        [5, 12],
      ] as const) {
        const packets = await f.startTrain(girlId, pos);
        const start = reply(packets, "StartTrain");
        expect(start, `girl ${girlId}`).toMatchObject({ nId: girlId, nPos: pos });
        expect(Object.hasOwn(start, "nError")).toBe(false);
      }
      const sixth = reply(await f.startTrain(6, 22), "StartTrain");
      expect(sixth.nError).toBe(6);
      expect(f.players.get(account)!.taskValues[String(positionKey(6))] ?? 0).toBe(0);
    } finally {
      await f.cleanup();
    }
  });

  it("cafe level 1 allows four trainings and refuses the fifth with nError 6", async () => {
    const f = await fixture(1);
    try {
      for (const [girlId, pos] of [
        [1, 11],
        [2, 21],
        [3, 31],
        [4, 41],
      ] as const) {
        expect(
          Object.hasOwn(reply(await f.startTrain(girlId, pos), "StartTrain"), "nError"),
        ).toBe(false);
      }
      expect(reply(await f.startTrain(5, 12), "StartTrain").nError).toBe(6);
    } finally {
      await f.cleanup();
    }
  });
});

describe("a taken training slot moves the girl to the next free slot of the same type", () => {
  it("uses the next free slot, keeps a retry idempotent and refuses when the type is full", async () => {
    const f = await fixture(7);
    try {
      const first = await f.startTrain(1, 11);
      expect(reply(first, "StartTrain").nPos).toBe(11);

      const second = await f.startTrain(2, 11);
      expect(reply(second, "StartTrain")).toMatchObject({ nId: 2, nPos: 12 });
      expect(syncedTasks(second).get(positionKey(2))).toBe(12);
      expect(f.players.get(account)!.taskValues[String(positionKey(2))]).toBe(12);
      const endTime = f.players.get(account)!.taskValues[String(endTimeKey(2))];

      const retry = await f.startTrain(2, 11);
      expect(reply(retry, "StartTrain")).toMatchObject({ nId: 2, nPos: 12 });
      expect(f.players.get(account)!.taskValues[String(positionKey(2))]).toBe(12);
      expect(f.players.get(account)!.taskValues[String(endTimeKey(2))]).toBe(endTime);

      const third = await f.startTrain(3, 11);
      expect(reply(third, "StartTrain")).toMatchObject({ nId: 3, nPos: 13 });

      const fourth = reply(await f.startTrain(4, 11), "StartTrain");
      expect(fourth.nError).toBeDefined();
      expect(f.players.get(account)!.taskValues[String(positionKey(4))] ?? 0).toBe(0);

      const otherType = reply(await f.startTrain(1, 21), "StartTrain");
      expect(otherType.nError).toBeDefined();
      expect(f.players.get(account)!.taskValues[String(positionKey(1))]).toBe(11);
    } finally {
      await f.cleanup();
    }
  });
});

describe("InterruptTrain over TCP", () => {
  it("clears the training without reward, syncs tasks before the reply and refuses an idle girl", async () => {
    const f = await fixture(7);
    try {
      await f.startTrain(1, 11);
      const before = f.players.get(account)!;
      const girlBefore = before.girls.find((girl) => girl.girlId === 1)!;
      const moneyBefore = structuredClone(before.money);
      expect(before.taskValues[String(positionKey(1))]).toBe(11);

      const packets = await f.interruptTrain(1);
      expect(reply(packets, "InterruptTrain")).toEqual({
        sCmd: "InterruptTrain",
        nId: 1,
      });
      const syncIndex = indexOfCommand(packets, COMMAND.TASK_VALUE_RSP);
      const replyIndex = packets.findIndex((packet) =>
        isGirlLogic(packet, "InterruptTrain"),
      );
      expect(syncIndex).toBeGreaterThanOrEqual(0);
      expect(syncIndex).toBeLessThan(replyIndex);
      const synced = syncedTasks(packets);
      expect(synced.get(positionKey(1))).toBe(0);
      expect(synced.get(endTimeKey(1))).toBe(0);
      expect(synced.get(outdoorKey(1))).toBe(0);

      const after = f.players.get(account)!;
      expect(after.taskValues[String(positionKey(1))]).toBe(0);
      expect(after.taskValues[String(endTimeKey(1))]).toBe(0);
      expect(after.taskValues[String(outdoorKey(1))]).toBe(0);
      expect(after.money).toEqual(moneyBefore);
      const girlAfter = after.girls.find((girl) => girl.girlId === 1)!;
      expect(girlAfter.exp).toBe(girlBefore.exp);
      expect(girlAfter.level).toBe(girlBefore.level);

      const idle = reply(await f.interruptTrain(1), "InterruptTrain");
      expect(idle.nError).toBe(1);
      const never = reply(await f.interruptTrain(3), "InterruptTrain");
      expect(never.nError).toBe(1);
    } finally {
      await f.cleanup();
    }
  });
});
