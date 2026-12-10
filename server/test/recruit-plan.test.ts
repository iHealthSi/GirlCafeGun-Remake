import { once } from "node:events";
import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import { createConnection, type Server, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import { AutoUseItemCatalog } from "../src/game-data/auto-use-item-data.js";
import { makeIBShopTaskId } from "../src/game-data/ib-shop-data.js";
import {
  EARTH_COINS_PER_CNY,
  makeRecruitPlanTaskId,
  RecruitPlanCatalog,
  recruitDayFlag,
} from "../src/game-data/recruit-plan-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  IBShopError,
  makeInitialState,
  PlayerRepository,
  RecruitPlanError,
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
const PACK = 131;
const ACTIVITY = 149;
/** 2026-12-02 12:00 UTC: game day 2026-12-02 (04:00 UTC+8 = 20:00 UTC the day before). */
const NOW = Date.UTC(2026, 11, 2, 12);
const DAY_MS = 24 * 60 * 60 * 1_000;
const catalog = RecruitPlanCatalog.loadDefault();
const plan = catalog.plan(ACTIVITY)!;

async function fixture(account = "tester") {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg-recruit-"));
  directories.push(directory);
  const store = new JsonStore({
    filePath: path.join(directory, "state.json"),
    initialState: makeInitialState(),
    logger,
  });
  await store.initialize();
  const repository = new PlayerRepository({ store, defaults, logger });
  await repository.getOrCreate(account);
  await repository.setProgressMode(account, "whale", NOW);
  return { repository, store };
}

function setEarthCoins(
  store: JsonStore<PersistedState>,
  free: number,
  paid: number,
  account = "tester",
): Promise<void> {
  return store.update((state) => {
    const player = state.players[account]!;
    player.money = player.money.filter(({ id }) => id !== 3 && id !== 12);
    player.money.push({ id: 3, count: free }, { id: 12, count: paid });
  });
}

function earthCoins(store: JsonStore<PersistedState>): [number, number] {
  const money = store.snapshot().players.tester!.money;
  return [
    money.find(({ id }) => id === 3)?.count ?? 0,
    money.find(({ id }) => id === 12)?.count ?? 0,
  ];
}

function flags(store: JsonStore<PersistedState>): number[] {
  const tasks = store.snapshot().players.tester!.taskValues;
  return plan.days.map(({ day }) => recruitDayFlag(tasks, plan, day));
}

describe("recruit plan table", () => {
  it("serves the Escort Plan (activity 149) as pack 131 for 1280 Earth Coins", () => {
    expect(EARTH_COINS_PER_CNY).toBe(10);
    expect(plan).toMatchObject({
      id: ACTIVITY,
      packId: PACK,
      cost: 1280,
      buyFlagTask: 600,
      buyTimeTask: 650,
      awardFlagTask: 700,
    });
    expect(plan.days.map(({ day }) => day)).toEqual(
      Array.from({ length: 15 }, (_, i) => i + 1),
    );
    // Day 1 and day 15 as the client screen shows them.
    expect(plan.days[0]!.awards).toEqual([
      [15, 2, 1, 1, 100],
      [7, 1, 4, 4, 2],
      [7, 3, 1, 4, 2],
      [15, 1, 1, 1, 20_000],
    ]);
    expect(plan.days[14]!.awards).toEqual([
      [9, 15, 1, 1, 1],
      [7, 4, 1, 4, 1],
      [2, 2, 10_000, 1, 1],
      [15, 1, 1, 1, 100_000],
    ]);
    expect(catalog.planForPack(PACK)).toBe(plan);
    // The plans of activities 233, 244 and 268 sold ended packs.
    expect(catalog.plans().map(({ id }) => id)).toEqual([ACTIVITY]);
  });

  it("pays only items this server has a rule for", () => {
    const rules = AutoUseItemCatalog.loadDefault();
    const wallets = new Set([1, 2, 4, 10, 11, 20]);
    for (const { day, awards } of plan.days) {
      for (const [g, d, p, l] of awards) {
        const effect = rules.effect(g, d, p, l);
        const grantable =
          (g === 15 && wallets.has(d)) || effect === null || effect.kind !== "none";
        expect(grantable, `day ${day} ${g}-${d}-${p}-${l}`).toBe(true);
      }
    }
  });
});

describe("buyRecruitPlan", () => {
  it("takes 1280 Earth Coins, free ones first, and opens day 1", async () => {
    const { repository, store } = await fixture();
    await setEarthCoins(store, 1_000, 500);
    const result = await repository.buyRecruitPlan("tester", PACK, NOW);
    expect(result.plan.id).toBe(ACTIVITY);
    expect(earthCoins(store)).toEqual([0, 220]);
    expect(result.updatedMoney.map(({ id }) => id).sort((a, b) => a - b)).toEqual([
      3, 12,
    ]);
    const tasks = store.snapshot().players.tester!.taskValues;
    expect(tasks[String(makeIBShopTaskId(PACK))]).toBe(1);
    expect(tasks[String(makeRecruitPlanTaskId(600))]).toBe(1);
    expect(tasks[String(makeRecruitPlanTaskId(650))]).toBe(Math.floor(NOW / 1000));
    expect(tasks[String(makeRecruitPlanTaskId(700))]).toBe(1);
    expect(flags(store)).toEqual([1, ...Array(14).fill(0)]);
  });

  it("sells the plan once", async () => {
    const { repository, store } = await fixture();
    await setEarthCoins(store, 5_000, 0);
    await repository.buyRecruitPlan("tester", PACK, NOW);
    await expect(repository.buyRecruitPlan("tester", PACK, NOW)).rejects.toMatchObject({
      reason: "limit_reached",
      clientError: 20075,
    });
    expect(earthCoins(store)).toEqual([3_720, 0]);
  });

  it("refuses without enough Earth Coins and changes nothing", async () => {
    const { repository, store } = await fixture();
    await setEarthCoins(store, 1_000, 279);
    const before = structuredClone(store.snapshot().players.tester!);
    const error = await repository
      .buyRecruitPlan("tester", PACK, NOW)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(IBShopError);
    expect(error).toMatchObject({
      reason: "insufficient_diamonds",
      clientError: 20013,
    });
    expect(store.snapshot().players.tester).toEqual(before);
  });

  it("rejects a pack that is not a plan", async () => {
    const { repository } = await fixture();
    await expect(repository.buyRecruitPlan("tester", 181, NOW)).rejects.toMatchObject({
      reason: "unknown_item",
    });
  });
});

describe("recruit plan login days", () => {
  it("opens one more day on each new game day with a login, up to day 15", async () => {
    const { repository, store } = await fixture();
    await setEarthCoins(store, 2_000, 0);
    await repository.markLogin("tester", NOW);
    expect(flags(store).every((flag) => flag === 0)).toBe(true);

    await repository.buyRecruitPlan("tester", PACK, NOW);
    await repository.markLogin("tester", NOW + 60_000);
    expect(flags(store)).toEqual([1, ...Array(14).fill(0)]);

    // 04:00 UTC+8 = 20:00 UTC: one minute before stays the same game day.
    const nextDay = Date.UTC(2026, 11, 2, 20);
    await repository.markLogin("tester", nextDay - 60_000);
    expect(flags(store)).toEqual([1, ...Array(14).fill(0)]);
    await repository.markLogin("tester", nextDay);
    expect(flags(store)).toEqual([1, 1, ...Array(13).fill(0)]);

    // A gap of several days still opens only one day: the plan counts logins.
    await repository.markLogin("tester", nextDay + 5 * DAY_MS);
    expect(flags(store)).toEqual([1, 1, 1, ...Array(12).fill(0)]);

    for (let i = 6; i < 30; i += 1)
      await repository.markLogin("tester", nextDay + i * DAY_MS);
    expect(flags(store)).toEqual(Array(15).fill(1));
  });

  it("does not open days of a plan that was not bought", async () => {
    const { repository, store } = await fixture();
    for (let i = 0; i < 3; i += 1)
      await repository.markLogin("tester", NOW + i * DAY_MS);
    expect(flags(store).every((flag) => flag === 0)).toBe(true);
    expect(store.snapshot().players.tester!.recruitPlans).toBeUndefined();
  });
});

describe("claimRecruitPlanDays", () => {
  it("pays an open day once and marks it claimed", async () => {
    const { repository, store } = await fixture();
    await setEarthCoins(store, 1_280, 0);
    await repository.buyRecruitPlan("tester", PACK, NOW);
    const gold = () =>
      store.snapshot().players.tester!.money.find(({ id }) => id === 2)?.count ?? 0;
    const count = (g: number, d: number, p: number, l: number) =>
      store
        .snapshot()
        .players.tester!.inventory.filter(
          (item) =>
            item.genre === g &&
            item.detail === d &&
            item.particular === p &&
            item.templateLevel === l,
        )
        .reduce((sum, item) => sum + item.count, 0);
    const goldBefore = gold();
    const itemsBefore = [count(7, 1, 4, 4), count(7, 3, 1, 4)];

    const result = await repository.claimRecruitPlanDays("tester", ACTIVITY, 1, false);
    expect(result.days).toEqual([1]);
    expect(result.awards).toEqual(plan.days[0]!.awards);
    expect(flags(store)).toEqual([2, ...Array(14).fill(0)]);
    expect(earthCoins(store)).toEqual([100, 0]);
    expect(gold()).toBe(goldBefore + 20_000);
    expect([count(7, 1, 4, 4), count(7, 3, 1, 4)]).toEqual([
      itemsBefore[0]! + 2,
      itemsBefore[1]! + 2,
    ]);

    await expect(
      repository.claimRecruitPlanDays("tester", ACTIVITY, 1, false),
    ).rejects.toMatchObject({ reason: "not_claimable" });
    await expect(
      repository.claimRecruitPlanDays("tester", ACTIVITY, 2, false),
    ).rejects.toMatchObject({ reason: "not_claimable" });
  });

  it("claims every open day with bGetAll", async () => {
    const { repository, store } = await fixture();
    await setEarthCoins(store, 1_280, 0);
    await repository.buyRecruitPlan("tester", PACK, NOW);
    await repository.markLogin("tester", NOW + DAY_MS);
    await repository.markLogin("tester", NOW + 2 * DAY_MS);
    const result = await repository.claimRecruitPlanDays("tester", ACTIVITY, 0, true);
    expect(result.days).toEqual([1, 2, 3]);
    expect(flags(store)).toEqual([2, 2, 2, ...Array(12).fill(0)]);
  });

  it("refuses a plan that was not bought or does not exist", async () => {
    const { repository } = await fixture();
    const error = await repository
      .claimRecruitPlanDays("tester", ACTIVITY, 1, false)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RecruitPlanError);
    expect(error).toMatchObject({ reason: "not_bought" });
    await expect(
      repository.claimRecruitPlanDays("tester", 233, 1, false),
    ).rejects.toMatchObject({ reason: "unknown_plan" });
  });
});

describe("Escort Plan over the gateway", () => {
  it("sells pack 131 through DoRecharge and pays a day through LuaCall 386", async () => {
    const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
    const directory = await mkdtemp(path.join(os.tmpdir(), "gcg-recruit-tcp-"));
    directories.push(directory);
    const account = "recruit-wire:local-test";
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
    await players.setProgressMode(account, "whale");
    await setEarthCoins(store, 1_300, 0, account);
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
    const luaReply = (packet: GamePacket, command: number) => {
      if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
      const parameters = JSON.parse(firstString(decodeFields(packet.payload), 2)) as {
        sCmd?: number;
        tbParam?: Record<string, unknown>;
      };
      return parameters.sCmd === command ? parameters.tbParam! : null;
    };
    const findReply = (packets: GamePacket[], command: number) =>
      packets
        .map((packet) => luaReply(packet, command))
        .find((reply) => reply !== null);
    const call = (command: number, tbParam: Record<string, unknown>, until: number) =>
      exchange(
        COMMAND.C2S_CALL_REQ,
        makeServerLuaCall("LuaCall", { sCmd: command, tbParam }),
        (packet) => luaReply(packet, until) !== null,
      );
    try {
      await exchange(
        COMMAND.VERIFY_REQ,
        Buffer.concat([fieldBytes(1, "android"), fieldBytes(2, account)]),
        (packet) => packet.command === COMMAND.VERIFY_RSP,
      );
      await exchange(
        COMMAND.LOGIN_REQ,
        fieldBytes(1, "recruit-wire"),
        (packet) => packet.command === COMMAND.LOGIN_RSP,
      );

      // DoRecharge (10000): the paid reply, then the 387 redraw.
      const bought = await call(10000, { Type: 1, Id: PACK }, 387);
      expect(findReply(bought, 10000)).toEqual({
        Type: 1,
        Id: PACK,
        Error: 0,
        tbItem: [[6, 10, 1, 2, 1]],
      });
      expect(findReply(bought, 387)).toEqual({ nId: ACTIVITY, nIdx: 0 });
      const syncIndex = bought.findIndex(
        (packet) => packet.command === COMMAND.TASK_VALUE_RSP,
      );
      const replyIndex = bought.findIndex((packet) => luaReply(packet, 10000) !== null);
      expect(syncIndex).toBeGreaterThanOrEqual(0);
      expect(syncIndex).toBeLessThan(replyIndex);
      const tasks = new Map(
        bought
          .filter((packet) => packet.command === COMMAND.TASK_VALUE_RSP)
          .flatMap((packet) => parseTaskChanges(packet.payload))
          .map(({ id, value }) => [id, value]),
      );
      expect(tasks.get(makeRecruitPlanTaskId(600))).toBe(1);
      expect(tasks.get(makeRecruitPlanTaskId(700))).toBe(1);
      expect(tasks.get(makeIBShopTaskId(PACK))).toBe(1);
      expect(bought.some((packet) => packet.command === COMMAND.MONEY_UPDATE_NTF)).toBe(
        true,
      );

      const again = await call(10000, { Type: 1, Id: PACK }, 10000);
      expect(findReply(again, 10000)).toMatchObject({ Id: PACK, Error: 20075 });

      const claimed = await call(386, { nId: ACTIVITY, nIdx: 1, bGetAll: false }, 386);
      expect(findReply(claimed, 386)).toEqual({
        nId: ACTIVITY,
        nIdx: 1,
        tbAward: plan.days[0]!.awards,
      });
      const claimTasks = new Map(
        claimed
          .filter((packet) => packet.command === COMMAND.TASK_VALUE_RSP)
          .flatMap((packet) => parseTaskChanges(packet.payload))
          .map(({ id, value }) => [id, value]),
      );
      expect(claimTasks.get(makeRecruitPlanTaskId(700))).toBe(2);

      const refused = await call(386, { nId: ACTIVITY, nIdx: 2, bGetAll: false }, 386);
      expect(findReply(refused, 386)).toEqual({ nId: ACTIVITY, nIdx: 2, Error: 1 });

      // The buy and the claim send full task lists. The socket's delta tracker
      // must record them, or the next push resends the plan's values (review
      // 2026-12-03). A signature change then moves only task (1, 29).
      const signed = await exchange(
        COMMAND.C2S_CALL_REQ,
        makeServerLuaCall("LuaCall", { sCmd: 72, tbParam: ["hello"] }),
        (packet) => luaReply(packet, 72) !== null,
      );
      expect(
        signed
          .filter((packet) => packet.command === COMMAND.TASK_VALUE_RSP)
          .flatMap((packet) => parseTaskChanges(packet.payload))
          .map(({ id }) => id),
      ).toEqual([(1 << 16) | 29]);
    } finally {
      socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await store.flush();
    }
  }, 20_000);
});
