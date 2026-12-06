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

// Runbook P-01 (2026-11-30): a TASK_VALUE_RSP push after the login list carries
// only the values that changed since this socket last sent them. The client's
// handler merges key by key and never clears (C# build notes, GameNotify.cs:22,
// 268). A TASK_VALUE_REQ answer stays a full list.

const account = "task-delta:local-test";
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

/** TaskValueSyncRsp entries (field 1: {1 id, 2 value}) as {id: value}. */
function taskValues(packet: GamePacket): Record<string, number> {
  const out: Record<string, number> = {};
  for (const field of decodeFields(packet.payload)) {
    if (field.fieldNumber !== 1 || !Buffer.isBuffer(field.value)) continue;
    const inner = decodeFields(field.value);
    const id = inner.find(({ fieldNumber }) => fieldNumber === 1)?.value;
    const value = inner.find(({ fieldNumber }) => fieldNumber === 2)?.value;
    out[String(Number(id ?? 0n))] = Number(value ?? 0n);
  }
  return out;
}

function collect(socket: Socket): GamePacket[] {
  const packets: GamePacket[] = [];
  let pending = Buffer.alloc(0);
  socket.on("data", (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= HEADER_SIZE) {
      const size = pending.readUInt32LE(4);
      if (size < HEADER_SIZE || pending.length < size) return;
      packets.push(readPacket(pending.subarray(0, size)));
      pending = pending.subarray(size);
    }
  });
  return packets;
}

async function waitFor(
  packets: GamePacket[],
  found: (packet: GamePacket, index: number) => boolean,
): Promise<number> {
  const start = Date.now();
  for (;;) {
    const index = packets.findIndex(found);
    if (index >= 0) return index;
    if (Date.now() - start > 5_000) throw new Error("Timed out");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const isLua = (sCmd: number) => (packet: GamePacket) => {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return false;
  const fields = decodeFields(packet.payload);
  if (firstString(fields, 1) !== "LuaCall") return false;
  return (JSON.parse(firstString(fields, 2)) as { sCmd: unknown }).sCmd === sCmd;
};

describe("task value pushes", () => {
  it("send the full list at login and on request, and only the changed values otherwise", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-task-delta-"));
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
      throw new Error("Missing gateway address");
    const socket = createConnection({ host: "127.0.0.1", port: address.port });
    try {
      await once(socket, "connect");
      const packets = collect(socket);
      socket.write(
        makePacket(
          COMMAND.VERIFY_REQ,
          1,
          Buffer.concat([fieldBytes(1, "android"), fieldBytes(2, account)]),
        ),
      );
      await waitFor(packets, ({ command }) => command === COMMAND.VERIFY_RSP);
      socket.write(makePacket(COMMAND.LOGIN_REQ, 2, fieldBytes(1, account)));
      await waitFor(packets, ({ command }) => command === COMMAND.LOGIN_RSP);
      // The login list: every stored value.
      const loginIndex = await waitFor(
        packets,
        ({ command }) => command === COMMAND.TASK_VALUE_RSP,
      );
      const stored = players.get(identity)!.taskValues;
      const fullCount = Object.keys(taskValues(packets[loginIndex]!)).length;
      expect(fullCount).toBeGreaterThan(1);

      // The phone sends LOGIN twice on one socket at every start (server.log
      // 2026-11-28, peer 127.0.0.1:36964): the second login list is full too.
      const secondLogin = packets.length;
      socket.write(makePacket(COMMAND.LOGIN_REQ, 2, fieldBytes(1, account)));
      const secondIndex = await waitFor(
        packets,
        ({ command }, index) =>
          index >= secondLogin && command === COMMAND.TASK_VALUE_RSP,
      );
      expect(Object.keys(taskValues(packets[secondIndex]!)).length).toBe(fullCount);

      // Signature change: task (1, 29) "changes left" moves; nothing else.
      const before = packets.length;
      socket.write(
        makePacket(
          COMMAND.C2S_CALL_REQ,
          3,
          makeServerLuaCall("LuaCall", { sCmd: 72, tbParam: ["hello"] }),
        ),
      );
      await waitFor(packets, isLua(72));
      const pushed = packets
        .slice(before)
        .filter(({ command }) => command === COMMAND.TASK_VALUE_RSP)
        .map(taskValues);
      const key = String((1 << 16) | 29);
      const now = players.get(identity)!.taskValues;
      expect(now[key]).not.toBe(stored[key]);
      expect(pushed).toEqual([{ [key]: now[key] }]);

      // A request still gets every value.
      const requested = packets.length;
      socket.write(makePacket(COMMAND.TASK_VALUE_REQ, 4, Buffer.alloc(0)));
      const answer = await waitFor(
        packets,
        ({ command, serial }) => command === COMMAND.TASK_VALUE_RSP && serial === 4,
      );
      expect(answer).toBeGreaterThanOrEqual(requested);
      expect(packets[answer]!.serial).toBe(4);
      expect(taskValues(packets[answer]!)).toEqual(
        Object.fromEntries(
          Object.entries(players.get(identity)!.taskValues).map(([id, value]) => [
            String(Number(id)),
            value,
          ]),
        ),
      );
    } finally {
      socket.destroy();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await rm(directory, { force: true, recursive: true });
    }
  }, 20_000);
});
