import { once } from "node:events";
import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import { createConnection, type Server, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import { CafeCatalog } from "../src/game-data/cafe-catalog.js";
import {
  EXTERIOR_ITEM_DETAIL,
  EXTERIOR_PACKS,
  exteriorPack,
} from "../src/game-data/exterior-shop-data.js";
import { makeIBShopTaskId } from "../src/game-data/ib-shop-data.js";
import { GiftPackCatalog } from "../src/game-data/gift-pack-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
  type PersistedState,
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

const defaults = {
  name: "",
  level: 1,
  exp: 0,
  fightPower: 0,
  serverZone: 8,
  firstLevelComplete: false,
};
const NOW = Date.UTC(2026, 11, 6, 12);
const resource = (file: string): string[][] =>
  readFileSync(path.resolve(import.meta.dirname, "../resources", file), "utf8")
    .split(/\r?\n/)
    .slice(3)
    .map((line) => line.split("\t"))
    .filter((fields) => /^\d+$/.test(fields[0] ?? ""));
const numbers = (text: string): number[] =>
  [...text.matchAll(/\d+/g)].map((match) => Number(match[0]));
// The ten backyard exteriors: ncafeitems.txt Type 72 rows whose ItemInfo is an item 11-19-N-1.
const EXTERIORS = resource("cafe/ncafeitems.txt")
  .filter((fields) => fields[1]?.startsWith("11-19-"))
  .map((fields) => ({
    templateId: Number(fields[0]),
    item: fields[1]!,
    type: fields[7],
  }));

async function fixture(account = "tester") {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg-exterior-"));
  directories.push(directory);
  const filePath = path.join(directory, "state.json");
  const store = new JsonStore({ filePath, initialState: makeInitialState(), logger });
  await store.initialize();
  const repository = new PlayerRepository({ store, defaults, logger });
  await repository.getOrCreate(account);
  return { repository, store };
}

function setMoney(
  store: JsonStore<PersistedState>,
  free: number,
  paid: number,
): Promise<void> {
  return store.update((state) => {
    const player = state.players.tester!;
    player.money = player.money.filter(({ id }) => ![3, 12].includes(id));
    player.money.push({ id: 3, count: free }, { id: 12, count: paid });
  });
}
const diamonds = (store: JsonStore<PersistedState>): [number, number] => {
  const money = store.snapshot().players.tester!.money;
  return [
    money.find(({ id }) => id === 3)?.count ?? 0,
    money.find(({ id }) => id === 12)?.count ?? 0,
  ];
};
const furnitureIds = (store: JsonStore<PersistedState>): number[] =>
  (store.snapshot().players.tester!.cafe.furniture ?? []).map(
    (item) => item.templateId,
  );
const stock = (store: JsonStore<PersistedState>, gdpl: number[]): number =>
  store
    .snapshot()
    .players.tester!.inventory.filter(
      (item) =>
        [item.genre, item.detail, item.particular, item.templateLevel].join("-") ===
        gdpl.join("-"),
    )
    .reduce((sum, item) => sum + item.count, 0);

describe("exterior packs of the Ext. Setup tab", () => {
  it("copies rows 10 and 20 of PurchaseIBShop and their gift boxes", () => {
    const shop = resource("shop/purchaseibshop.txt");
    const autoUse = resource("item/autouse.txt");
    const boxes = resource("shop/itemboxinfo.txt");
    expect(EXTERIOR_PACKS.map(({ id }) => id)).toEqual([10, 20]);
    for (const pack of EXTERIOR_PACKS) {
      const row = shop.find((fields) => Number(fields[0]) === pack.id)!;
      // Currency -2 = Diamonds, LabelIdx 2 = "Ext. Setup", once per account, never ends.
      expect(row[8]).toMatch(/^\[14,3,1,\d+,1\]$/);
      // columns: 9 Currency, 10 Cost, 19 EndTime, 20 LimitType, 21 LimitTimes, 26 LabelIdx
      expect([row[9], row[10], row[19], row[20], row[21], row[26]]).toEqual([
        "-2",
        String(pack.cost),
        "",
        "4",
        "1",
        "2",
      ]);
      const [g, d, p, l] = numbers(row[8]!);
      const gift = autoUse.find(
        (fields) => fields.slice(0, 4).map(Number).join("-") === `${g}-${d}-${p}-${l}`,
      )!;
      expect(gift[4]).toBe("IBGiftAuto");
      const box = boxes
        .filter((fields) => Number(fields[0]) === Number(gift[5]))
        .map((fields) => {
          expect(fields[3]).toBe("Fix");
          return numbers(fields[1]!);
        });
      expect(box.length).toBeGreaterThan(0);
      expect(pack.contents).toEqual(box);
    }
  });

  it("gives every one of the ten exteriors a way to get it", () => {
    expect(EXTERIORS.map(({ templateId }) => templateId)).toEqual([
      1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900,
    ]);
    expect(new Set(EXTERIORS.map(({ type }) => type))).toEqual(new Set(["72"]));
    const catalog = CafeCatalog.loadDefault();
    const gifts = GiftPackCatalog.loadDefault().packs();
    for (const { templateId, item } of EXTERIORS) {
      const [g, d, p, l] = item.split("-").map(Number) as [
        number,
        number,
        number,
        number,
      ];
      expect(g === 11 && d === EXTERIOR_ITEM_DETAIL).toBe(true);
      expect(catalog.furnitureForItem([g, d, p, l])?.Id).toBe(templateId);
      const fromEarthCoins = EXTERIOR_PACKS.filter((pack) =>
        pack.contents.some((award) => award.slice(0, 4).join("-") === item),
      );
      const fromGifts = gifts.filter((pack) =>
        pack.contents?.some((award) => award.slice(0, 4).join("-") === item),
      );
      expect(
        fromEarthCoins.length + fromGifts.length,
        `exterior ${templateId} (${item}) needs a pack`,
      ).toBe(1);
    }
    // Summer Island, Winter Resort and Christmas Resort are the three that no free gift pack gives.
    expect(
      EXTERIORS.filter(({ item }) =>
        EXTERIOR_PACKS.some((pack) =>
          pack.contents.some((award) => award.slice(0, 4).join("-") === item),
        ),
      ).map(({ templateId }) => templateId),
    ).toEqual([1000, 1100, 1200]);
  });
});

describe("buyExteriorPack", () => {
  it("takes the Earth Coins (free first), grants the box and unlocks the exterior", async () => {
    const { repository, store } = await fixture();
    await setMoney(store, 500, 1000);
    const result = await repository.buyExteriorPack("tester", 10, NOW);
    expect(diamonds(store)).toEqual([0, 640]);
    expect(result.unlockedExteriors).toEqual([1000]);
    expect(result.updatedFurniture.map((item) => item.templateId)).toEqual([1000]);
    expect(result.contents).toEqual(exteriorPack(10)!.contents);
    expect(furnitureIds(store)).toContain(1000);
    // the exterior item was used up; the four furniture pieces and the music stay in the bag
    expect(stock(store, [11, 19, 1, 1])).toBe(0);
    for (const gdpl of [
      [11, 2, 45, 3],
      [11, 2, 46, 3],
      [11, 3, 29, 3],
      [11, 4, 8, 3],
    ]) {
      expect(stock(store, gdpl)).toBe(1);
    }
    expect(
      store.snapshot().players.tester!.taskValues[String(makeIBShopTaskId(10))],
    ).toBe(1);
  });

  it("unlocks Winter Resort and Christmas Resort with one pack", async () => {
    const { repository, store } = await fixture();
    await setMoney(store, 1500, 0);
    const result = await repository.buyExteriorPack("tester", 20, NOW);
    expect(result.unlockedExteriors).toEqual([1100, 1200]);
    expect(furnitureIds(store)).toEqual(expect.arrayContaining([1100, 1200]));
    expect(diamonds(store)).toEqual([0, 0]);
  });

  it("sells each pack once and takes nothing for a second buy", async () => {
    const { repository, store } = await fixture();
    await setMoney(store, 5000, 0);
    await repository.buyExteriorPack("tester", 10, NOW);
    await expect(repository.buyExteriorPack("tester", 10, NOW)).rejects.toMatchObject({
      reason: "limit_reached",
      clientError: 20075,
    });
    expect(diamonds(store)).toEqual([4140, 0]);
    expect(furnitureIds(store).filter((id) => id === 1000)).toHaveLength(1);
  });

  it("refuses without enough Earth Coins and changes nothing", async () => {
    const { repository, store } = await fixture();
    await setMoney(store, 859, 0);
    await expect(repository.buyExteriorPack("tester", 10, NOW)).rejects.toMatchObject({
      reason: "insufficient_diamonds",
      clientError: 20013,
    });
    expect(diamonds(store)).toEqual([859, 0]);
    expect(furnitureIds(store)).not.toContain(1000);
    expect(
      store.snapshot().players.tester!.taskValues[String(makeIBShopTaskId(10))],
    ).toBeUndefined();
  });

  it("refuses an unknown pack", async () => {
    const { repository } = await fixture();
    await expect(repository.buyExteriorPack("tester", 52, NOW)).rejects.toMatchObject({
      reason: "unknown_item",
    });
  });
});

describe("buyGiftPack with an exterior", () => {
  it("unlocks the exterior of the gift pack at once", async () => {
    const { repository, store } = await fixture();
    const pack = GiftPackCatalog.loadDefault()
      .packs()
      .find((row) =>
        row.contents?.some(
          ([g, d, p, l]) => g === 11 && d === 19 && p === 4 && l === 1,
        ),
      )!;
    expect(pack.id).toBe(52);
    await repository.setProgressMode("tester", "whale", NOW);
    await setMoney(store, 10_000, 0);
    const result = await repository.buyGiftPack("tester", pack.id, NOW);
    expect(furnitureIds(store)).toContain(1300);
    // The running client learns of it from ADD_FURNITURE_RSP (2026-12-10: Lively Stage stayed locked until a restart).
    expect(result.updatedFurniture.map((item) => item.templateId)).toEqual([1300]);
    expect(stock(store, [11, 19, 4, 1])).toBe(0);
  });
});

describe("DoRecharge exterior pack over the gateway", () => {
  it("sells the pack for Earth Coins and refuses a second buy", async () => {
    const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
    const directory = await mkdtemp(path.join(os.tmpdir(), "gcg-exterior-tcp-"));
    directories.push(directory);
    const account = "exterior-wire:local-test";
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
    await players.getOrCreate(account);
    await store.update((state) => {
      const player = state.players[account]!;
      player.money = player.money.filter(({ id }) => id !== 3 && id !== 12);
      player.money.push({ id: 3, count: 900 });
    });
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
    const rechargeReply = (packet: GamePacket) => {
      if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
      const parameters = JSON.parse(firstString(decodeFields(packet.payload), 2)) as {
        sCmd?: number;
        tbParam?: Record<string, unknown>;
      };
      return parameters.sCmd === 10000 ? parameters : null;
    };
    const recharge = (id: number) =>
      exchange(
        COMMAND.C2S_CALL_REQ,
        makeServerLuaCall("LuaCall", { sCmd: 10000, tbParam: { Type: 1, Id: id } }),
        (packet) => rechargeReply(packet) !== null,
      );
    try {
      await exchange(
        COMMAND.VERIFY_REQ,
        Buffer.concat([fieldBytes(1, "android"), fieldBytes(2, account)]),
        (packet) => packet.command === COMMAND.VERIFY_RSP,
      );
      await exchange(
        COMMAND.LOGIN_REQ,
        fieldBytes(1, "exterior-wire"),
        (packet) => packet.command === COMMAND.LOGIN_RSP,
      );
      const bought = await recharge(10);
      expect(rechargeReply(bought.at(-1)!)!.tbParam).toEqual({
        Type: 1,
        Id: 10,
        Error: 0,
        tbItem: exteriorPack(10)!.contents,
      });
      expect(bought.some((packet) => packet.command === COMMAND.MONEY_UPDATE_NTF)).toBe(
        true,
      );
      expect(
        bought.some((packet) => packet.command === COMMAND.ADD_FURNITURE_RSP),
      ).toBe(true);
      const player = store.snapshot().players[account]!;
      expect(player.money.find(({ id }) => id === 3)?.count).toBe(40);
      expect((player.cafe.furniture ?? []).map((item) => item.templateId)).toContain(
        1000,
      );

      const again = await recharge(10);
      expect(rechargeReply(again.at(-1)!)!.tbParam).toMatchObject({
        Id: 10,
        Error: 20075,
      });
      const poor = await recharge(20);
      expect(rechargeReply(poor.at(-1)!)!.tbParam).toMatchObject({
        Id: 20,
        Error: 20013,
      });
      expect(
        store.snapshot().players[account]!.money.find(({ id }) => id === 3)?.count,
      ).toBe(40);
    } finally {
      socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
