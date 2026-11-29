import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createConnection, type Server, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";

import { expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import { dailyMissionOperationalDate } from "../src/game-data/daily-mission-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
  type PersistedState,
} from "../src/persistence/player-repository.js";
import { COMMAND } from "../src/protocol/commands.js";
import { makeServerLuaCall, parseTaskChanges } from "../src/protocol/messages.js";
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

const account = "girl-mission:local-test";
const key = (group: number, id: number): number => (group << 16) | id;
const unhandled: unknown[] = [];
const logger: Logger = {
  debug() {},
  info() {},
  warn(event: string, fields?: unknown) {
    if (event === "lua.unhandled") unhandled.push(fields);
  },
  error() {},
  async close() {},
};

interface ClientCall {
  method: string;
  parameters: { sCmd?: unknown; tbParam?: Record<string, unknown> };
}

function call(packet: GamePacket): ClientCall | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  return {
    method: firstString(fields, 1),
    parameters: JSON.parse(firstString(fields, 2)) as ClientCall["parameters"],
  };
}

function isReply(method: string, command: number | string) {
  return (packet: GamePacket): boolean => {
    const entry = call(packet);
    return entry?.method === method && entry.parameters.sCmd === command;
  };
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

function syncedTasks(packets: readonly GamePacket[]): Map<number, number> {
  const tasks = new Map<number, number>();
  for (const packet of packets)
    if (packet.command === COMMAND.TASK_VALUE_RSP)
      for (const { id, value } of parseTaskChanges(packet.payload))
        tasks.set(id, value);
  return tasks;
}

// GirlMissionManager.lua: the café shows the day's girl from task (5, 20000)
// and mission (5, 20001); the client sends LuaCall 173 when the mission task
// reaches its target and LuaCall 174 { nId = mission id } to claim. OnReward
// (GirlMissionManager.lua:274-305) needs `reward` (a "G-D-P-L-N;..." string)
// and `love` (girlID, nOldLevel, nOldExp, nNewLevel, nNewExp, nAdd).
it("serves the daily girl mission over the wire: pick, progress sync, 173 and 174", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-girl-mission-wire-"));
  const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
  const store = new JsonStore<PersistedState>({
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
  await store.update((state) => {
    state.players[account]!.inventory.push({
      guid: 900_001,
      genre: 5,
      detail: 2,
      particular: 1,
      templateLevel: 1,
      count: 10,
      createTime: 0,
      enhanceLevel: 0,
      enhanceExp: 0,
      breakLevel: 0,
      lockOn: 0,
    });
  });
  const force = (missionId: number, progress: number) =>
    store.update((state) => {
      const player = state.players[account]! as PersistedState["players"][string] & {
        girlMission?: { operationalDate: string };
      };
      player.girlMission = { operationalDate: dailyMissionOperationalDate() };
      player.taskValues[String(key(5, 20_000))] = 7;
      player.taskValues[String(key(5, 20_001))] = missionId;
      player.taskValues[String(key(5, missionId))] = progress * 2;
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
      fieldBytes(1, "girl-mission"),
      (packet) => packet.command === COMMAND.LOGIN_RSP,
    );
    // The login picks today's girl from the starter roster (girls 7, 9, 2).
    expect([7, 9, 2]).toContain(
      players.get(account)!.taskValues[String(key(5, 20_000))],
    );

    // A gift counts for mission 3 and its task value reaches the client.
    await force(3, 0);
    const gift = await request(
      socket,
      COMMAND.C2S_CALL_REQ,
      ++serial,
      makeServerLuaCall("GirlLogic", {
        sCmd: "GirlGift",
        nId: 7,
        tbItem: [5, 2, 1, 1],
        ItemNum: 1,
      }),
      isReply("GirlLogic", "GirlGift"),
    );
    expect(syncedTasks(gift).get(key(5, 3))).toBe(2);

    // Mission 1 done: 173 is answered, 174 pays.
    await force(1, 5);
    await request(
      socket,
      COMMAND.C2S_CALL_REQ,
      ++serial,
      makeServerLuaCall("LuaCall", { sCmd: 173 }),
      isReply("LuaCall", 173),
    );
    const before = players.get(account)!.girls.find(({ girlId }) => girlId === 7)!;
    const claim = await request(
      socket,
      COMMAND.C2S_CALL_REQ,
      ++serial,
      makeServerLuaCall("LuaCall", { sCmd: 174, tbParam: { nId: 1 } }),
      isReply("LuaCall", 174),
    );
    const reply = call(claim.at(-1)!)!.parameters.tbParam!;
    expect(reply.reward).toBe("15-2-1-1-20;9-16-1-1-1");
    expect(reply.love).toMatchObject({
      girlID: 7,
      nOldLevel: before.level,
      nOldExp: before.exp,
      nAdd: 300,
    });
    expect(syncedTasks(claim).get(key(5, 1))).toBe(11);
    const girlUpdates = claim.filter(
      (packet) => packet.command === COMMAND.GIRL_UPDATE_NTF,
    );
    expect(girlUpdates).toHaveLength(1);
    const girl = decodeFields(
      decodeFields(girlUpdates[0]!.payload)[0]!.value as Buffer,
    );
    expect(firstNumber(girl, 1)).toBe(7);
    expect(claim.some((packet) => packet.command === COMMAND.MONEY_UPDATE_NTF)).toBe(
      true,
    );
    expect(claim.some((packet) => packet.command === COMMAND.ITEM_UPDATE_NTF)).toBe(
      true,
    );

    // A second claim is refused with nError (OnReward then returns at once).
    const again = await request(
      socket,
      COMMAND.C2S_CALL_REQ,
      ++serial,
      makeServerLuaCall("LuaCall", { sCmd: 174, tbParam: { nId: 1 } }),
      isReply("LuaCall", 174),
    );
    expect(call(again.at(-1)!)!.parameters.tbParam).toEqual({ nError: 1 });
    expect(unhandled).toEqual([]);
  } finally {
    if (socket) {
      const closed = once(socket, "close");
      socket.destroy();
      await closed;
    }
    if (server?.listening)
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    await store.flush();
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);
