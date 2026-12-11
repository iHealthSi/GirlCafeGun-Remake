import { once } from "node:events";
import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import os from "node:os";
import { createConnection, type Socket } from "node:net";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import { NPC_CAFE_ROLE_IDS } from "../src/game-data/npc-cafe-data.js";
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
import {
  decodeFields,
  fieldBytes,
  fieldVarint,
  firstBytes,
  firstNumber,
  firstString,
} from "../src/protocol/protobuf.js";
import { createGatewayServer } from "../src/servers/gateway-server.js";

// Runbook L-07 (2026-11-30): HOUSE_RANDOM_REQ (1109) lists the NPC cafés and
// HOUSE_OTHER_REQ (1107) answers OtherHouseInfoRsp (1108) for one of them
// (roleid, rolename, houseinfo, cafeinfo, entrusttime: gsproto_OtherHouseInfoRsp.cs).
// A role id that is no NPC café, or the player's own, gets no reply: the client
// then stays on the list (the C# build did the same).

const account = "npc-cafe:local-test";
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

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

async function waitFor(packets: GamePacket[], command: number): Promise<GamePacket> {
  const start = Date.now();
  for (;;) {
    const found = packets.find((packet) => packet.command === command);
    if (found) return found;
    if (Date.now() - start > 5_000) throw new Error(`Timed out waiting for ${command}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe("café visits to NPC cafés", () => {
  it("lists the NPC cafés and answers a visit to one of them only", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-npc-cafe-"));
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
      await waitFor(packets, COMMAND.VERIFY_RSP);
      socket.write(makePacket(COMMAND.LOGIN_REQ, 2, fieldBytes(1, account)));
      await waitFor(packets, COMMAND.LOGIN_RSP);
      const ownRoleId = players.get(identity)!.roleId;

      socket.write(makePacket(COMMAND.HOUSE_RANDOM_REQ, 3, Buffer.alloc(0)));
      const list = await waitFor(packets, COMMAND.HOUSE_RANDOM_RSP);
      const roleIds = decodeFields(list.payload)
        .filter(({ fieldNumber }) => fieldNumber === 1)
        .map(({ value }) => Number(value));
      expect(roleIds).toEqual([...NPC_CAFE_ROLE_IDS]);
      expect(roleIds).not.toContain(ownRoleId);

      socket.write(makePacket(COMMAND.HOUSE_OTHER_REQ, 4, fieldVarint(1, roleIds[2]!)));
      const visit = await waitFor(packets, COMMAND.HOUSE_OTHER_RSP);
      expect(visit.serial).toBe(4);
      expect(visit.returnCode).toBe(0);
      const fields = decodeFields(visit.payload);
      expect(firstNumber(fields, 1)).toBe(roleIds[2]);
      expect(firstString(fields, 2).length).toBeGreaterThan(0);
      const house = decodeFields(firstBytes(fields, 3)!);
      expect(firstNumber(house, 1)).toBe(roleIds[2]);
      // HouseCache rooms (field 4): 1, 2 and 6.
      expect(house.filter(({ fieldNumber }) => fieldNumber === 4)).toHaveLength(4);
      const cafe = decodeFields(firstBytes(fields, 4)!);
      expect(firstNumber(cafe, 1)).toBeGreaterThanOrEqual(1); // level
      // CafePb roomgirlslist (field 7): exactly three wraps.
      expect(cafe.filter(({ fieldNumber }) => fieldNumber === 7)).toHaveLength(3);

      const before = packets.length;
      socket.write(makePacket(COMMAND.HOUSE_OTHER_REQ, 5, fieldVarint(1, ownRoleId)));
      socket.write(makePacket(COMMAND.HOUSE_OTHER_REQ, 6, fieldVarint(1, 12_345)));
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      expect(
        packets
          .slice(before)
          .filter(({ command }) => command === COMMAND.HOUSE_OTHER_RSP),
      ).toEqual([]);
    } finally {
      socket.destroy();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await rm(directory, { force: true, recursive: true });
    }
  }, 20_000);
});
