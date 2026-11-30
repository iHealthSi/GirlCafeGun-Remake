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

// Runbook L-02 (2026-11-30): Girl Trial LuaCalls. 202 GirlTest_OpenQi answers
// the open period (girltestlogic.lua:53-57); 203 GirlTest_LevelPass pays the
// first clear and stores the goal digits, reply `Award` = ONE tuple
// (UI_MissionSuccess:SetAward wraps it, ui_missionsuccess.lua:2214-2226);
// 204 answers `{ID, Award}`, 205 `{AwardResult}` (ui_challenge.lua:152-203).

const account = "girl-test:local-test";
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};
const task = (id: number) => String((33 << 16) | id);

function luaReply(packet: GamePacket, sCmd: number): Record<string, unknown> | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  if (firstString(fields, 1) !== "LuaCall") return null;
  const parameters = JSON.parse(firstString(fields, 2)) as {
    sCmd: unknown;
    tbParam: Record<string, unknown>;
  };
  return parameters.sCmd === sCmd ? parameters.tbParam : null;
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

describe("Girl Trial LuaCalls 202-205", () => {
  it("opens period 1, pays the first clear once and the star rewards when earned", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-girl-test-"));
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
    let serial = 2;
    const call = async (sCmd: number, tbParam: Record<string, unknown>) => {
      const packets = await request(
        socket,
        COMMAND.C2S_CALL_REQ,
        ++serial,
        makeServerLuaCall("LuaCall", { sCmd, tbParam }),
        (packet) => luaReply(packet, sCmd) !== null,
      );
      return { packets, reply: packets.map((p) => luaReply(p, sCmd)).find(Boolean)! };
    };
    const diamonds = () =>
      players.get(identity)!.money.find(({ id }) => id === 3)?.count ?? 0;
    try {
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

      expect((await call(202, {})).reply).toEqual({ Result: 1 });

      const before = diamonds();
      const first = await call(203, { levelID: 1, passType: 1, info: "111000" });
      expect(first.reply).toEqual({ Award: [15, 2, 1, 1, 10] });
      expect(diamonds()).toBe(before + 10);
      const values = players.get(identity)!.taskValues;
      expect(values[task(3)]).toBe(1);
      expect(values[task(11)]).toBe(1 | (1 << 2) | (1 << 4));
      // The task values reach the client before the reply.
      const replyIndex = first.packets.findIndex((p) => luaReply(p, 203) !== null);
      expect(
        first.packets
          .slice(0, replyIndex)
          .some((packet) => packet.command === COMMAND.TASK_VALUE_RSP),
      ).toBe(true);

      const again = await call(203, { levelID: 1, passType: 1, info: "211000" });
      expect(again.reply).toEqual({});
      expect(diamonds()).toBe(before + 10);
      expect(players.get(identity)!.taskValues[task(11)]).toBe(2 | (1 << 2) | (1 << 4));

      const quit = await call(203, { levelID: 2, passType: 2, info: "NULL" });
      expect(quit.reply).toEqual({});
      expect(players.get(identity)!.taskValues[task(3)]).toBe(1);

      // 3 stars: reward 1 (goal 5) is refused, the reply still answers.
      expect((await call(204, { rewardID: 1 })).reply).toEqual({ ID: 1, Award: [] });

      await call(203, { levelID: 2, passType: 1, info: "111000" }); // 6 stars
      const items = () =>
        players
          .get(identity)!
          .inventory.filter(
            (item) =>
              item.genre === 7 &&
              item.detail === 1 &&
              item.particular === 3 &&
              item.templateLevel === 2,
          )
          .reduce((sum, item) => sum + item.count, 0);
      const itemsBefore = items();
      expect((await call(204, { rewardID: 1 })).reply).toEqual({
        ID: 1,
        Award: [
          [7, 1, 1, 2, 1],
          [7, 1, 2, 2, 1],
          [7, 1, 3, 2, 1],
        ],
      });
      expect(players.get(identity)!.taskValues[task(2)]).toBe(1);
      expect(items()).toBe(itemsBefore + 1);

      // 1 is claimed, 2 needs 10 stars: nothing is paid.
      expect((await call(205, { rewardIDS: [1, 2] })).reply).toEqual({
        AwardResult: {},
      });
    } finally {
      socket.destroy();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await rm(directory, { force: true, recursive: true });
    }
  }, 20_000);
});
