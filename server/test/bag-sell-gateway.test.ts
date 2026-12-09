import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createConnection, type Server, type Socket } from "node:net";
import path from "node:path";

import { afterEach, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
  type InventoryEntryState,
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

const account = "bag-sell:local-test";
const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};
const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function luaCall(packet: GamePacket): { sCmd: number; tbParam: unknown } | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  if (firstString(fields, 1) !== "LuaCall") return null;
  return JSON.parse(firstString(fields, 2)) as { sCmd: number; tbParam: unknown };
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
      () => finish(new Error(`Timed out waiting for ${command}/${serial}`)),
      4_000,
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

const entry = (
  guid: number,
  [genre, detail, particular, templateLevel]: readonly number[],
  count = 1,
  extra: Partial<InventoryEntryState> = {},
): InventoryEntryState => ({
  guid,
  genre: genre!,
  detail: detail!,
  particular: particular!,
  templateLevel: templateLevel!,
  count,
  createTime: 1,
  enhanceLevel: genre === 3 ? 1 : 0,
  enhanceExp: 0,
  breakLevel: 0,
  lockOn: 0,
  ...extra,
});

async function connect() {
  const directory = await mkdtemp(path.resolve("../release/work/bag-sell-gateway-"));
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
  const server: Server = createGatewayServer({ config, logger, players });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing bound port");
  const socket = createConnection({ host: "127.0.0.1", port: address.port });
  await once(socket, "connect");
  cleanups.push(async () => {
    const closed = once(socket, "close");
    socket.destroy();
    await closed;
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await store.flush();
    await rm(directory, { recursive: true, force: true });
  });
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
    fieldBytes(1, "bag-sell"),
    (packet) => packet.command === COMMAND.LOGIN_RSP,
  );
  return {
    store,
    players,
    async call(sCmd: number, tbParam: unknown) {
      const packets = await request(
        socket,
        COMMAND.C2S_CALL_REQ,
        ++serial,
        makeServerLuaCall("LuaCall", { sCmd, tbParam }),
        (packet) => luaCall(packet)?.sCmd === sCmd,
      );
      const reply = luaCall(packets.at(-1)!)!;
      return { packets, tbParam: reply.tbParam };
    },
  };
}

function itemUpdates(packets: readonly GamePacket[]): number[][] {
  return packets
    .filter((packet) => packet.command === COMMAND.ITEM_UPDATE_NTF)
    .flatMap((packet) =>
      decodeFields(packet.payload).flatMap((field) => {
        if (field.fieldNumber !== 1 || !Buffer.isBuffer(field.value)) return [];
        const item = decodeFields(field.value);
        return [[1, 2, 3, 4, 5, 6].map((number) => firstNumber(item, number))];
      }),
    );
}

it("breaks down a module (LuaCall 32): pays gold and tokens, removes it, then replies", async () => {
  const client = await connect();
  await client.store.update((state) => {
    const player = state.players[account]!;
    player.inventory.push(
      // Rarity-4 module at level 4: 2500 + 0.3 * (2500 + 3500 + 5000) = 5800 gold.
      entry(90_001, [3, 1, 4, 1], 1, { enhanceLevel: 4, breakLevel: 1 }),
    );
  });
  const goldBefore =
    client.players.get(account)!.money.find(({ id }) => id === 2)?.count ?? 0;

  const { packets, tbParam } = await client.call(32, [90_001]);

  expect(tbParam).toEqual({
    Gold: 5800,
    items: [
      [15, 20, 1, 1, 250],
      [7, 8, 1, 4, 1],
    ],
  });
  const updates = itemUpdates(packets);
  expect(updates).toContainEqual([90_001, 3, 1, 4, 1, 0]);
  const updateIndex = packets.findIndex((p) => p.command === COMMAND.ITEM_UPDATE_NTF);
  const moneyIndex = packets.findIndex((p) => p.command === COMMAND.MONEY_UPDATE_NTF);
  expect(updateIndex).toBeGreaterThanOrEqual(0);
  expect(moneyIndex).toBeGreaterThanOrEqual(0);
  expect(updateIndex).toBeLessThan(packets.length - 1);
  expect(moneyIndex).toBeLessThan(packets.length - 1);
  const player = client.players.get(account)!;
  expect(player.inventory.some(({ guid }) => guid === 90_001)).toBe(false);
  expect(player.money.find(({ id }) => id === 2)!.count).toBe(goldBefore + 5800);
  expect(player.money.find(({ id }) => id === 16)!.count).toBeGreaterThanOrEqual(250);
});

it("refuses a locked module (LuaCall 32) with Error 20015 and changes nothing", async () => {
  const client = await connect();
  await client.store.update((state) => {
    state.players[account]!.inventory.push(
      entry(90_002, [3, 2, 1, 1], 1, { lockOn: 1 }),
    );
  });
  const before = client.store.snapshot();
  const { tbParam } = await client.call(32, [90_002]);
  expect(tbParam).toEqual({ nError: 20015 });
  expect(client.store.snapshot()).toEqual(before);
});

it("breaks down badge fragments (LuaCall 26): pays Dalton precursor as a numbered reply", async () => {
  const client = await connect();
  await client.store.update((state) => {
    state.players[account]!.inventory.push(
      entry(90_003, [7, 2, 1, 2], 10),
      entry(90_004, [7, 2, 7, 5], 3),
    );
  });

  const { packets, tbParam } = await client.call(26, [
    { guid: 90_003, num: 4 },
    { guid: 90_004, num: 2 },
  ]);

  // Level 2: 5 precursor each; level 5: 25 gold each and no precursor.
  expect(tbParam).toEqual([50, [[15, 38, 1, 1, 20]]]);
  const updates = itemUpdates(packets);
  expect(updates).toContainEqual([90_003, 7, 2, 1, 2, 6]);
  expect(updates).toContainEqual([90_004, 7, 2, 7, 5, 1]);
  expect(client.players.get(account)!.money.find(({ id }) => id === 22)!.count).toBe(
    20,
  );
});

it("refuses a stuff break-down that asks for more than the stack holds (LuaCall 26)", async () => {
  const client = await connect();
  await client.store.update((state) => {
    state.players[account]!.inventory.push(entry(90_005, [7, 2, 1, 1], 1));
  });
  const before = client.store.snapshot();
  const { tbParam } = await client.call(26, [{ guid: 90_005, num: 2 }]);
  expect(tbParam).toMatchObject({ nError: 20009 });
  expect(typeof (tbParam as { sMsg: unknown }).sMsg).toBe("string");
  expect(client.store.snapshot()).toEqual(before);
});

it("sells items by template at their ItemList price (LuaCall 25)", async () => {
  const client = await connect();
  await client.store.update((state) => {
    state.players[account]!.inventory.push(entry(90_006, [5, 1, 1, 2], 5));
  });
  const { packets, tbParam } = await client.call(25, [[5, 1, 1, 2, 3]]);
  expect(tbParam).toEqual({ Gold: 2700 });
  expect(itemUpdates(packets)).toContainEqual([90_006, 5, 1, 1, 2, 2]);
});

it("answers a malformed break-down instead of leaving the warehouse waiting", async () => {
  const client = await connect();
  const { tbParam } = await client.call(32, {});
  expect(tbParam).toEqual({ nError: 1 });
});
