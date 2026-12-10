import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createConnection, type Server, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import {
  CONCERT_STARTED_TASK_ID,
  LUA_COMMAND_CONCERT_STARTED,
} from "../src/game-data/named-tower-data.js";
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
import { mkdtemp } from "./helpers/temp.js";

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};
const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  );
});

async function repository() {
  const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg-concert-started-"));
  directories.push(directory);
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
  return { config, store, players };
}

describe("Concert started mark (LuaCall 9611)", () => {
  it("uses task 1/3302, which the stock client leaves alone", () => {
    expect(LUA_COMMAND_CONCERT_STARTED).toBe(9611);
    expect(CONCERT_STARTED_TASK_ID).toBe((1 << 16) | 3302);
  });

  it("sets the mark once and keeps it", async () => {
    const { store, players } = await repository();
    await players.getOrCreate("tester");
    const first = await players.markConcertStarted("tester");
    expect(first.changed).toBe(true);
    const again = await players.markConcertStarted("tester");
    expect(again.changed).toBe(false);
    expect(
      store.snapshot().players.tester!.taskValues[String(CONCERT_STARTED_TASK_ID)],
    ).toBe(1);
  });

  it("answers the call over the gateway and pushes the task value", async () => {
    const { config, store, players } = await repository();
    const account = "concert-wire:local-test";
    await players.getOrCreate(account);
    const server: Server = createGatewayServer({ config, logger, players });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no port");
    const socket: Socket = createConnection({ host: "127.0.0.1", port: address.port });
    await once(socket, "connect");
    let serial = 0;
    const exchange = (
      command: number,
      payload: Buffer,
      done: (packet: GamePacket) => boolean,
    ): Promise<GamePacket[]> =>
      new Promise((resolve, reject) => {
        let pending = Buffer.alloc(0);
        const packets: GamePacket[] = [];
        const timer = setTimeout(() => reject(new Error("timeout")), 5_000);
        const onData = (chunk: Buffer): void => {
          pending = Buffer.concat([pending, chunk]);
          while (pending.length >= HEADER_SIZE) {
            const size = pending.readUInt32LE(4);
            if (pending.length < size) return;
            const packet = readPacket(pending.subarray(0, size));
            pending = pending.subarray(size);
            packets.push(packet);
            if (done(packet)) {
              clearTimeout(timer);
              socket.off("data", onData);
              resolve(packets);
              return;
            }
          }
        };
        socket.on("data", onData);
        socket.write(makePacket(command, ++serial, payload));
      });
    const reply = (packet: GamePacket) => {
      if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
      const parameters = JSON.parse(firstString(decodeFields(packet.payload), 2)) as {
        sCmd?: number;
        tbParam?: Record<string, unknown>;
      };
      return parameters.sCmd === LUA_COMMAND_CONCERT_STARTED ? parameters : null;
    };
    try {
      await exchange(
        COMMAND.VERIFY_REQ,
        Buffer.concat([fieldBytes(1, "android"), fieldBytes(2, account)]),
        (packet) => packet.command === COMMAND.VERIFY_RSP,
      );
      await exchange(
        COMMAND.LOGIN_REQ,
        fieldBytes(1, "concert-wire"),
        (packet) => packet.command === COMMAND.LOGIN_RSP,
      );
      const packets = await exchange(
        COMMAND.C2S_CALL_REQ,
        makeServerLuaCall("LuaCall", {
          sCmd: LUA_COMMAND_CONCERT_STARTED,
          tbParam: {},
        }),
        (packet) => reply(packet) !== null,
      );
      expect(reply(packets.at(-1)!)!.tbParam).toEqual({ nRet: 0 });
      expect(packets.some((packet) => packet.command === COMMAND.TASK_VALUE_RSP)).toBe(
        true,
      );
      expect(
        store.snapshot().players[account]!.taskValues[String(CONCERT_STARTED_TASK_ID)],
      ).toBe(1);
    } finally {
      socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
