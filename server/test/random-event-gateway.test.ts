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
  type Player,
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

// Runbook L-07 (2026-11-30): LuaCall 170 offers a café random event when the
// café level opens them (ncafelevels.txt OpenRandomMission, level 4 and up;
// randomevent.lua:89), the same event again while it is pending, and nothing
// for 30 minutes after one was completed. LuaCall 171 pays it: {ret: true};
// with nothing pending {ret: false} (randomevent.lua:318-328).

const account = "random-event:local-test";
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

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

function rewardCount(player: Player, gdpln: string): number {
  const [genre, detail, particular, level] = gdpln.split("-").map(Number);
  if (genre === 15 && detail === 2)
    return player.money.find(({ id }) => id === 3)?.count ?? 0;
  if (genre === 15 && detail === 1)
    return player.money.find(({ id }) => id === 2)?.count ?? 0;
  return player.inventory
    .filter(
      (item) =>
        item.genre === genre &&
        item.detail === detail &&
        item.particular === particular &&
        item.templateLevel === level,
    )
    .reduce((sum, item) => sum + item.count, 0);
}

describe("café random events (LuaCall 170, 171)", () => {
  it("offers, repeats, pays once and then rests", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-random-event-"));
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
      return packets.map((p) => luaReply(p, sCmd)).find(Boolean)!;
    };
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

      // Café level 1: random events are not open yet.
      expect(await call(170, { type: "ShangXian" })).toEqual({});

      await store.update((state) => {
        state.players[identity]!.cafe.level = 4;
      });
      const offered = await call(170, { type: "ShangXian" });
      const event = offered.random_event_ID as Record<string, unknown>;
      expect(event).toMatchObject({ Type: 1 });
      const owned = players.get(identity)!.girls.map(({ girlId }) => girlId);
      expect(owned).toContain(event.Detail);
      expect(event.Plot).toMatch(/^girl\d\d\/girl\d\d_line\d\d$/);
      expect(event.GDPLN).toMatch(/^(15-2-1-1-50|15-1-1-1-2500|5-1-\d+-2-3)$/);

      // The client asks again every second at minute :00: the same event.
      expect(await call(170, { type: "ZhengDian" })).toEqual(offered);

      const gdpln = event.GDPLN as string;
      const before = rewardCount(players.get(identity)!, gdpln);
      expect(await call(171, {})).toEqual({ ret: true });
      const amount = Number(gdpln.split("-")[4]);
      expect(rewardCount(players.get(identity)!, gdpln)).toBe(before + amount);

      expect(await call(171, {})).toEqual({ ret: false });
      expect(rewardCount(players.get(identity)!, gdpln)).toBe(before + amount);
      // Completed just now: nothing for 30 minutes.
      expect(await call(170, { type: "ZhengDian" })).toEqual({});
    } finally {
      socket.destroy();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await rm(directory, { force: true, recursive: true });
    }
  }, 20_000);
});
