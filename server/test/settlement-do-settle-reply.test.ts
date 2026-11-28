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

// Evidence: phone server.log 2026-11-28 17:33:02Z (.local/bugs-2026-11-28/freeze/).
// The player quit 4-9 from the pause menu. The client then sent its 4-8 clear of
// 17:25:25Z again, byte for byte, and the server paid it a second time. The
// client keeps each result sent through DoSettle (252) in
// GameManager.tbMissionParam (GameManager.lua:116-150); only a DoSettle reply
// clears it (LuaCall.lua:3231-3240). The pause-menu quit sends whatever is still
// stored (LevelManager.WriteLog, CompleteType 2, LevelManager.lua:727-731).

const account = "do-settle-reply:local-test";
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

interface ClientCall {
  method: string;
  parameters: Record<string, unknown>;
}

function clientCall(packet: GamePacket): ClientCall | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  return {
    method: firstString(fields, 1),
    parameters: JSON.parse(firstString(fields, 2)) as Record<string, unknown>,
  };
}

/** Inner reply of a DoSettle reply (`{sCmd: 252, tbParam: {sCmd, tbParam}}`), else null. */
function doSettleReply(
  packet: GamePacket,
): { sCmd: unknown; tbParam: Record<string, unknown> } | null {
  const call = clientCall(packet);
  if (call?.method !== "LuaCall" || call.parameters.sCmd !== 252) return null;
  return call.parameters.tbParam as { sCmd: unknown; tbParam: Record<string, unknown> };
}

/** ChapterMsg parameters, bare or inside DoSettle. */
function chapterReply(packet: GamePacket): Record<string, unknown> | null {
  const call = clientCall(packet);
  if (call?.method === "ChapterMsg") return call.parameters;
  const inner = doSettleReply(packet);
  return inner?.sCmd === "ChapterMsg" ? inner.tbParam : null;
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

/**
 * The client side of GameManager.SendInfoToServer: it stores the last result and
 * forgets it only when a DoSettle reply arrives.
 */
class SettlementClient {
  stored: Record<string, unknown> | null = null;
  #serial = 2;

  constructor(private readonly socket: Socket) {}

  async send(
    payload: Buffer,
    finished: (packet: GamePacket) => boolean,
  ): Promise<GamePacket[]> {
    const packets = await request(
      this.socket,
      COMMAND.C2S_CALL_REQ,
      ++this.#serial,
      payload,
      finished,
    );
    // LuaCall.lua:3236-3240: the DoSettle handler clears the stored result first.
    if (packets.some((packet) => doSettleReply(packet) !== null)) this.stored = null;
    return packets;
  }

  /** SendInfoToServer(sCmd, tbParam): store, then send inside DoSettle. */
  settle(inner: string | number, parameters: Record<string, unknown>) {
    this.stored = { sCmd: inner, tbParam: parameters };
    return this.resend();
  }

  /** SendInfoToServer() with no arguments: send the stored result again. */
  resend(): Promise<GamePacket[]> {
    const stored = this.stored;
    if (!stored) return Promise.resolve([]);
    const inner = stored.sCmd;
    return this.send(
      makeServerLuaCall("LuaCall", { sCmd: 252, tbParam: stored }),
      (packet) =>
        inner === "ChapterMsg"
          ? chapterReply(packet) !== null
          : doSettleReply(packet)?.sCmd === inner ||
            (clientCall(packet)?.method === "LuaCall" &&
              clientCall(packet)?.parameters.sCmd === inner),
    );
  }

  /** SendCmd("ChapterMsg", ...) of UI_LevelInfoNew:EnterChapter: a bare call. */
  enter(chapter: number, index: number, difficulty: number) {
    return this.send(
      makeServerLuaCall("ChapterMsg", {
        nState: 0,
        Chapter: chapter,
        Index: index,
        Difficult: difficulty,
        nFormationId: 1,
      }),
      (packet) => chapterReply(packet) !== null,
    );
  }
}

async function withGateway(
  run: (
    client: SettlementClient,
    players: PlayerRepository,
    identity: string,
  ) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-do-settle-"));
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
  const socket = createConnection({ host: "127.0.0.1", port: address.port });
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
    await run(new SettlementClient(socket), players, identity);
  } finally {
    socket.destroy();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(directory, { force: true, recursive: true });
  }
}

/** Chapter.lua:350-363 fnSettlement, shaped like the 17:25:25Z 4-8 clear. */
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

function passCount(
  players: PlayerRepository,
  identity: string,
  levelId: number,
): number {
  const star =
    players.get(identity)?.levels.find(({ id }) => id === levelId)?.star ?? 0;
  return star >>> 3;
}

describe("battle results sent inside DoSettle", () => {
  it("answers a chapter clear inside DoSettle, so a later pause-menu quit pays nothing again", async () => {
    await withGateway(async (client, players, identity) => {
      const cleared = makeLevelId(1, 1, 1);
      await client.enter(1, 1, 1);
      const settlement = await client.settle("ChapterMsg", chapterClear(1, 1, 1));
      expect(passCount(players, identity, cleared)).toBe(1);
      const vigourAfterClear = players
        .get(identity)!
        .money.find(({ id }) => id === 1)?.count;

      // Enter the next stage, then quit it from the pause menu.
      await client.enter(1, 2, 1);
      const quit = await client.resend();

      expect(quit.map(chapterReply).filter(Boolean)).toEqual([]);
      expect(passCount(players, identity, cleared)).toBe(1);
      expect(players.get(identity)!.money.find(({ id }) => id === 1)?.count).toBe(
        vigourAfterClear,
      );

      const reply = settlement.map(doSettleReply).find(Boolean);
      expect(reply).toMatchObject({
        sCmd: "ChapterMsg",
        tbParam: { nError: 0, nState: 1, nStar: 7 + 8 },
      });
      expect(client.stored).toBeNull();
    });
  }, 20_000);

  it("answers a bounty result inside DoSettle, also when it is refused", async () => {
    await withGateway(async (client) => {
      // No joined run and a locked difficulty: the server refuses with nError 1.
      const packets = await client.settle(51, {
        nActivityId: 1,
        nDiff: 6,
        nFormationId: 1,
        nGold: 0,
        tbThiefDeath: [],
        tbThiefDropItem: [],
      });
      expect(packets.map(doSettleReply).filter(Boolean)).toEqual([
        { sCmd: 51, tbParam: { nError: 1 } },
      ]);
      expect(client.stored).toBeNull();
    });
  }, 20_000);

  it("answers a bare chapter enter bare", async () => {
    await withGateway(async (client) => {
      const packets = await client.enter(1, 1, 1);
      const bare = packets
        .map(clientCall)
        .find((call) => call?.method === "ChapterMsg");
      expect(bare?.parameters).toMatchObject({ nError: 0, nState: 0 });
      expect(packets.map(doSettleReply).filter(Boolean)).toEqual([]);
    });
  }, 20_000);
});
