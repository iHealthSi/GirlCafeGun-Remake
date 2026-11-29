import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createConnection, type Server, type Socket } from "node:net";
import path from "node:path";

import { expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import { makeCafeBusinessState } from "../src/game-data/cafe-runtime.js";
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
import {
  decodeFields,
  fieldBytes,
  firstNumber,
  firstString,
} from "../src/protocol/protobuf.js";
import { createGatewayServer } from "../src/servers/gateway-server.js";
import { mkdtemp } from "./helpers/temp.js";

const account = "girl-update:local-test";
const scratchRoot = path.resolve(import.meta.dirname, "../../tools/cafe-fix");
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

function isLuaReply(packet: GamePacket, command: number): boolean {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return false;
  const fields = decodeFields(packet.payload);
  if (firstString(fields, 1) !== "LuaCall") return false;
  return (JSON.parse(firstString(fields, 2)) as { sCmd?: number }).sCmd === command;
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

// The client message GirlDataNtf (pf 1030) holds one GirlInfo, not a list
// (gsproto GirlDataNtf.girl_ / has_girl()). Several girls packed into one
// packet reach the client as one girl only, so each girl needs her own packet.
it("sends one girl update packet per girl when a café catch-up changes several girls", async () => {
  const directory = await mkdtemp(path.join(scratchRoot, "cafe-test-"));
  const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
  const store = new JsonStore({
    filePath: path.join(directory, "state.json"),
    initialState: makeInitialState(),
    logger,
  });
  await store.initialize();
  const players = new PlayerRepository({
    store,
    defaults: { ...config.playerDefaults, firstLevelComplete: false },
    logger,
  });
  await players.getOrCreate(account);
  const threeHoursAgo = Math.floor(Date.now() / 1_000) - 3 * 3_600;
  await store.update((state) => {
    const player = state.players[account]!;
    const template = player.girls[0]!;
    for (const girlId of [1, 2, 3])
      if (!player.girls.some((girl) => girl.girlId === girlId))
        player.girls.push({ ...template, girlId });
    for (const girl of player.girls) girl.vigor = 50;
    player.cafe.level = 7;
    // Three girls in the rest room since three hours ago: each recovers.
    player.cafe.roomGirlsList = [
      [],
      [1, 2, 3].map((girlId) => ({ girlId, modelId: 1 })),
      [],
    ];
    const business = makeCafeBusinessState(threeHoursAgo);
    for (const girl of player.girls)
      business.moodAt[String(girl.girlId)] = threeHoursAgo;
    player.cafe.business = business;
  });
  let server: Server | undefined;
  let socket: Socket | undefined;
  try {
    server = createGatewayServer({ config, logger, players });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no address");
    socket = createConnection({ host: "127.0.0.1", port: address.port });
    await once(socket, "connect");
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
      fieldBytes(1, "girl-update"),
      (packet) => packet.command === COMMAND.LOGIN_RSP,
    );
    const packets = await request(
      socket,
      COMMAND.C2S_CALL_REQ,
      ++serial,
      makeServerLuaCall("LuaCall", { sCmd: 112, tbParam: [] }),
      (packet) => isLuaReply(packet, 112),
    );
    const updates = packets.filter(
      (packet) => packet.command === COMMAND.GIRL_UPDATE_NTF,
    );
    const sent = updates.map((packet) => {
      const outer = decodeFields(packet.payload);
      expect(outer, "one GirlInfo per GirlDataNtf").toHaveLength(1);
      const girl = decodeFields(outer[0]!.value as Buffer);
      return { girlId: firstNumber(girl, 1), vigor: firstNumber(girl, 6) };
    });
    const saved = players.get(account)!.girls;
    expect(sent.map((entry) => entry.girlId).sort()).toEqual([1, 2, 3]);
    for (const entry of sent) {
      expect(entry.vigor).toBeGreaterThan(50);
      expect(entry.vigor).toBe(
        saved.find((girl) => girl.girlId === entry.girlId)!.vigor,
      );
    }
  } finally {
    if (socket) {
      const closed = once(socket, "close");
      socket.destroy();
      await closed;
    }
    if (server?.listening)
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    await store.flush();
    const resolved = path.resolve(directory);
    if (
      resolved.startsWith(`${scratchRoot}${path.sep}`) &&
      path.basename(resolved).startsWith("cafe-test-")
    )
      await rm(resolved, { recursive: true, force: true });
  }
});
