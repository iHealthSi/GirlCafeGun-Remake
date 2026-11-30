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
import {
  HEADER_SIZE,
  makePacket,
  readPacket,
  type GamePacket,
} from "../src/protocol/packet.js";
import { fieldBytes } from "../src/protocol/protobuf.js";
import { createGatewayServer } from "../src/servers/gateway-server.js";

// Runbook B-03 (2026-11-30): PVP_APPLY_BEGIN_MATCH_REQ schedules the team data
// push (500 ms) and the fight connect (1500 ms) with plain setTimeout calls
// that nothing cancels. A player who cancels matching (END_MATCH) or leaves the
// team (EXIT_TEAM) right away still gets PVP_NOTIFY_TEAM_DATA and, after a
// cancel, PVP_NOTIFY_CONNECT_TO_PVP pulls the client into a fight.

const account = "pvp-match-timers:local-test";
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

/** Collects every packet that arrives on the socket. */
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
  command: number,
  timeoutMs = 5_000,
): Promise<void> {
  const start = Date.now();
  while (!packets.some((packet) => packet.command === command)) {
    if (Date.now() - start > timeoutMs)
      throw new Error(`Timed out waiting for ${command}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function withLoggedInSocket(
  run: (socket: Socket, packets: GamePacket[]) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-pvp-timers-"));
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
  const server = createGatewayServer({ config, logger, players });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing gateway TCP address");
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
    await waitFor(packets, COMMAND.VERIFY_RSP);
    socket.write(makePacket(COMMAND.LOGIN_REQ, 2, fieldBytes(1, account)));
    await waitFor(packets, COMMAND.LOGIN_RSP);
    await run(socket, packets);
  } finally {
    socket.destroy();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(directory, { force: true, recursive: true });
  }
}

const pushes = (packets: GamePacket[]) =>
  packets
    .map(({ command }) => command)
    .filter(
      (command) =>
        command === COMMAND.PVP_NOTIFY_TEAM_DATA ||
        command === COMMAND.PVP_NOTIFY_CONNECT_TO_PVP,
    );

describe("PvP matching timers", () => {
  it("sends team data and the fight connect after a match begins", async () => {
    await withLoggedInSocket(async (socket, packets) => {
      socket.write(makePacket(COMMAND.PVP_APPLY_BEGIN_MATCH_REQ, 3, Buffer.alloc(0)));
      await waitFor(packets, COMMAND.PVP_APPLY_BEGIN_MATCH_RSP);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      expect(pushes(packets)).toEqual([
        COMMAND.PVP_NOTIFY_TEAM_DATA,
        COMMAND.PVP_NOTIFY_CONNECT_TO_PVP,
      ]);
    });
  }, 20_000);

  it.each([
    ["END_MATCH", COMMAND.PVP_APPLY_END_MATCH_REQ, COMMAND.PVP_APPLY_END_MATCH_RSP],
    ["EXIT_TEAM", COMMAND.PVP_APPLY_EXIT_TEAM_REQ, COMMAND.PVP_APPLY_EXIT_TEAM_RSP],
  ])(
    "sends no team data and no fight connect after %s right after the match began",
    async (_name, cancelRequest, cancelResponse) => {
      await withLoggedInSocket(async (socket, packets) => {
        socket.write(makePacket(COMMAND.PVP_APPLY_BEGIN_MATCH_REQ, 3, Buffer.alloc(0)));
        await waitFor(packets, COMMAND.PVP_APPLY_BEGIN_MATCH_RSP);
        socket.write(makePacket(cancelRequest, 4, Buffer.alloc(0)));
        await waitFor(packets, cancelResponse);
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        expect(pushes(packets)).toEqual([]);
      });
    },
    20_000,
  );
});
