import { once } from "node:events";
import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import os from "node:os";
import { createConnection, type Socket } from "node:net";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  makeLevelId,
  PlayerRepository,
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

// Runbook B-02 (2026-11-30): the replay cache of chapter and bounty results
// lived on the socket. The client keeps a result sent through DoSettle (252)
// until a DoSettle reply arrives (GameManager.lua:116-150, LuaCall.lua:3231-3240)
// and sends it again later. When the reply was lost with the socket, the
// resend came on a new socket, missed the cache and was paid a second time.

const account = "settlement-reconnect:local-test";
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

function clientCall(
  packet: GamePacket,
): { method: string; parameters: Record<string, unknown> } | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  return {
    method: firstString(fields, 1),
    parameters: JSON.parse(firstString(fields, 2)) as Record<string, unknown>,
  };
}

/** ChapterMsg parameters, bare or inside DoSettle (`{sCmd: 252, tbParam: {sCmd, tbParam}}`). */
function chapterReply(packet: GamePacket): Record<string, unknown> | null {
  const call = clientCall(packet);
  if (call?.method === "ChapterMsg") return call.parameters;
  if (call?.method !== "LuaCall" || call.parameters.sCmd !== 252) return null;
  const inner = call.parameters.tbParam as {
    sCmd: unknown;
    tbParam: Record<string, unknown>;
  };
  return inner.sCmd === "ChapterMsg" ? inner.tbParam : null;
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

async function connectAndLogin(port: number): Promise<Socket> {
  const socket = createConnection({ host: "127.0.0.1", port });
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
  return socket;
}

/** Chapter.lua:350-363 fnSettlement, shaped like the phone's 4-8 clear of 2026-11-28. */
function chapterClear(chapter: number, index: number, difficulty: number) {
  return {
    tbDropInfo: [],
    tbKillMonster: [50, 15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    cVal: 1,
    nState: 1,
    killnum: 15,
    totalkillMonster: 57,
    nZDL: 9672,
    Index: index,
    killCount: 6,
    killElite: 2,
    Chapter: chapter,
    moveSkillCount: 5.0,
    nFormationId: 1,
    Difficult: difficulty,
    nStar: 7,
    playerDeath: 0,
    breakDown: 2,
    AssistId: 0,
  };
}

describe("battle result resent on a new socket", () => {
  it("answers a chapter clear resent after a reconnect with the first reply and pays nothing again", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-settle-reconnect-"));
    const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
    const identity = config.release?.singlePlayerAccount ?? account;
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
    const server = createGatewayServer({ config, logger, players });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Missing gateway TCP address");
    const sockets: Socket[] = [];
    try {
      const first = await connectAndLogin(address.port);
      sockets.push(first);
      await request(
        first,
        COMMAND.C2S_CALL_REQ,
        3,
        makeServerLuaCall("ChapterMsg", {
          nState: 0,
          Chapter: 1,
          Index: 1,
          Difficult: 1,
          nFormationId: 1,
        }),
        (packet) => chapterReply(packet) !== null,
      );
      const result = { sCmd: "ChapterMsg", tbParam: chapterClear(1, 1, 1) };
      const settled = await request(
        first,
        COMMAND.C2S_CALL_REQ,
        4,
        makeServerLuaCall("LuaCall", { sCmd: 252, tbParam: result }),
        (packet) => chapterReply(packet) !== null,
      );
      const firstReply = settled.map(chapterReply).find(Boolean);
      expect(firstReply).toMatchObject({ nError: 0, nState: 1 });

      const cleared = makeLevelId(1, 1, 1);
      const passCount = () =>
        (players.get(identity)?.levels.find(({ id }) => id === cleared)?.star ?? 0) >>>
        3;
      const money = () =>
        JSON.stringify(
          [...players.get(identity)!.money].sort((left, right) => left.id - right.id),
        );
      const inventoryCount = () => players.get(identity)!.inventory.length;
      expect(passCount()).toBe(1);
      const moneyAfterClear = money();
      const inventoryAfterClear = inventoryCount();
      const expAfterClear = players.get(identity)!.exp;

      // The reply was lost with the socket; the client logs in again and
      // sends the stored result once more.
      first.destroy();
      await once(first, "close");
      const second = await connectAndLogin(address.port);
      sockets.push(second);
      const resent = await request(
        second,
        COMMAND.C2S_CALL_REQ,
        3,
        makeServerLuaCall("LuaCall", { sCmd: 252, tbParam: result }),
        (packet) => chapterReply(packet) !== null,
      );

      expect(resent.map(chapterReply).filter(Boolean)).toEqual([firstReply]);
      expect(passCount()).toBe(1);
      expect(money()).toBe(moneyAfterClear);
      expect(inventoryCount()).toBe(inventoryAfterClear);
      expect(players.get(identity)!.exp).toBe(expAfterClear);
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await rm(directory, { force: true, recursive: true });
    }
  }, 20_000);
});
