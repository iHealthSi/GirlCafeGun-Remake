import { once } from "node:events";
import { rm } from "node:fs/promises";
import { mkdtemp } from "./helpers/temp.js";
import { createConnection, type Server, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import {
  WeaponCalibrationCatalog,
  WeaponCalibrationError,
  weaponCalibrationSkills,
} from "../src/game-data/weapon-calibration-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
  type InventoryEntryState,
  type Player,
} from "../src/persistence/player-repository.js";
import { COMMAND } from "../src/protocol/commands.js";
import { makeItemNotification, makeServerLuaCall } from "../src/protocol/messages.js";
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

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

// 2:2:28:1 has fixed passive 40992 and calibration skill 40991.
// 2:1:2:2 has no fixed passive and calibration skills 40001 and 40037.
const WEAPON_FIXED = [2, 2, 28, 1] as const;
const WEAPON_PLAIN = [2, 1, 2, 2] as const;
const MATERIAL = [7, 8, 1, 4] as const;

function entry(
  guid: number,
  [genre, detail, particular, templateLevel]: readonly number[],
  count = 1,
): InventoryEntryState {
  return {
    guid,
    genre: genre!,
    detail: detail!,
    particular: particular!,
    templateLevel: templateLevel!,
    count,
    createTime: 1,
    enhanceLevel: 1,
    enhanceExp: 0,
    breakLevel: 0,
    lockOn: 0,
  };
}

async function makeRepository(seed: (player: Player) => void) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-weapon-calibration-"));
  const store = new JsonStore({
    filePath: path.join(directory, "state.json"),
    initialState: makeInitialState(),
    logger,
  });
  await store.initialize();
  const players = new PlayerRepository({
    store,
    defaults: {
      name: "",
      level: 1,
      exp: 0,
      fightPower: 0,
      serverZone: 8,
      firstLevelComplete: false,
    },
    logger,
  });
  await players.getOrCreate("tester");
  await store.update((state) => seed(state.players["tester"]!));
  return {
    directory,
    store,
    players,
    state: () => store.snapshot().players["tester"]!,
  };
}

function seedStandard(player: Player) {
  player.money = [{ id: 2, count: 6000 }];
  player.formations = [];
  player.inventory = [
    entry(100, WEAPON_FIXED),
    entry(101, WEAPON_PLAIN),
    entry(200, MATERIAL, 2),
    entry(201, MATERIAL, 4),
  ];
  player.nextItemGuid = 300;
}

describe("weapon calibration catalog", () => {
  it("loads the additional skills of every client weapon row", () => {
    const catalog = WeaponCalibrationCatalog.loadDefault();
    expect(catalog.size).toBe(141);
    expect(catalog.skillsOf(entry(1, WEAPON_FIXED))).toEqual([40991]);
    expect(catalog.skillsOf(entry(1, WEAPON_PLAIN))).toEqual([40001, 40037]);
    expect(catalog.skillsOf(entry(1, [1, 1, 1, 1]))).toEqual([]);
  });

  it("sends additional slots after the fixed passive and the pending result as type 4", () => {
    const weapon = entry(1, WEAPON_PLAIN);
    expect(weaponCalibrationSkills(weapon)).toEqual([
      { skillId: 40001, skillLevel: 1, skillType: 2 },
      { skillId: 40037, skillLevel: 1, skillType: 2 },
    ]);
    weapon.calibrationLevels = [4, 9];
    weapon.calibrationPending = [10, 2];
    expect(weaponCalibrationSkills(weapon)).toEqual([
      { skillId: 40001, skillLevel: 4, skillType: 2 },
      { skillId: 40037, skillLevel: 9, skillType: 2 },
      { skillId: 40001, skillLevel: 10, skillType: 4 },
      { skillId: 40037, skillLevel: 2, skillType: 4 },
    ]);
  });
});

describe("weapon calibration persistence", () => {
  it("pays 2500 gold and 3 materials, keeps a pending result and resends it for free", async () => {
    const fixture = await makeRepository(seedStandard);
    try {
      const draws = [3, 9];
      const result = await fixture.players.calibrateWeapon("tester", 101, null, () =>
        draws.shift()!,
      );
      expect(result.weapon.calibrationPending).toEqual([4, 10]);
      expect(result.weapon.calibrationLevels).toBeUndefined();
      expect(result.updatedMoney).toEqual([{ id: 2, count: 3500 }]);
      expect(result.updatedItems.map(({ guid, count }) => [guid, count])).toEqual([
        [200, 0],
        [201, 3],
      ]);
      const saved = fixture.state();
      expect(
        saved.inventory.find(({ guid }) => guid === 101)!.calibrationPending,
      ).toEqual([4, 10]);

      const again = await fixture.players.calibrateWeapon("tester", 101, null, () => {
        throw new Error("must not draw again");
      });
      expect(again.updatedMoney).toEqual([]);
      expect(fixture.state().money).toEqual([{ id: 2, count: 3500 }]);
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it("takes the new levels on choice 2 and keeps the old ones on choice 1", async () => {
    const fixture = await makeRepository(seedStandard);
    try {
      await fixture.players.calibrateWeapon("tester", 101, null, () => 4);
      const kept = await fixture.players.calibrateWeapon("tester", 101, 1);
      expect(kept.weapon.calibrationPending).toBeUndefined();
      expect(kept.weapon.calibrationLevels).toBeUndefined();

      await fixture.players.calibrateWeapon("tester", 101, null, () => 6);
      const taken = await fixture.players.calibrateWeapon("tester", 101, 2);
      expect(taken.weapon.calibrationPending).toBeUndefined();
      expect(taken.weapon.calibrationLevels).toEqual([7, 7]);

      // Nothing pending: the choice succeeds and changes nothing.
      const before = JSON.stringify(fixture.state());
      await fixture.players.calibrateWeapon("tester", 101, 2);
      expect(JSON.stringify(fixture.state())).toBe(before);
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });

  it("refuses bad weapon, missing gold, missing material and bad choice without any change", async () => {
    const fixture = await makeRepository((player) => {
      seedStandard(player);
      player.inventory.push(entry(102, [1, 1, 1, 1]));
    });
    try {
      const reasons: string[] = [];
      for (const [guid, select] of [
        [999, null],
        [102, null],
        [101, 3],
        [0, null],
      ] as const) {
        await fixture.players.calibrateWeapon("tester", guid, select).catch((error) => {
          expect(error).toBeInstanceOf(WeaponCalibrationError);
          reasons.push((error as WeaponCalibrationError).reason);
        });
      }
      expect(reasons).toEqual([
        "weapon_not_owned",
        "weapon_not_owned",
        "invalid_selection",
        "invalid_request",
      ]);

      await fixture.store.update((state) => {
        state.players["tester"]!.money = [{ id: 2, count: 2499 }];
      });
      await expect(
        fixture.players.calibrateWeapon("tester", 101, null),
      ).rejects.toMatchObject({ reason: "insufficient_gold" });
      await fixture.store.update((state) => {
        const player = state.players["tester"]!;
        player.money = [{ id: 2, count: 6000 }];
        player.inventory.find(({ guid }) => guid === 201)!.count = 0;
      });
      await expect(
        fixture.players.calibrateWeapon("tester", 101, null),
      ).rejects.toMatchObject({ reason: "insufficient_material" });
      await fixture.store.update((state) => {
        state.players["tester"]!.inventory.find(({ guid }) => guid === 201)!.count = 4;
      });
      await expect(
        fixture.players.calibrateWeapon("tester", 101, null, () => 10),
      ).rejects.toMatchObject({ reason: "invalid_draw" });
      expect(fixture.state().money).toEqual([{ id: 2, count: 6000 }]);
      expect(
        fixture.state().inventory.find(({ guid }) => guid === 101)!.calibrationPending,
      ).toBeUndefined();
    } finally {
      await rm(fixture.directory, { recursive: true, force: true });
    }
  });
});

function sendAndCollect(
  socket: Socket,
  serial: number,
  payload: Buffer,
): Promise<GamePacket[]> {
  return new Promise((resolve, reject) => {
    let pending = Buffer.alloc(0);
    const packets: GamePacket[] = [];
    const timeout = setTimeout(() => reject(new Error("timeout")), 5000);
    const onData = (chunk: Buffer) => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= HEADER_SIZE) {
        const size = pending.readUInt32LE(4);
        if (pending.length < size) return;
        const packet = readPacket(pending.subarray(0, size));
        pending = pending.subarray(size);
        packets.push(packet);
        if (packet.command === COMMAND.NTF_S2C_CALL && serial !== 1 && serial !== 2) {
          clearTimeout(timeout);
          socket.off("data", onData);
          resolve(packets);
          return;
        }
        if (
          (serial === 1 && packet.command === COMMAND.VERIFY_RSP) ||
          (serial === 2 && packet.command === COMMAND.LOGIN_RSP)
        ) {
          clearTimeout(timeout);
          socket.off("data", onData);
          resolve(packets);
          return;
        }
      }
    };
    socket.on("data", onData);
    const command =
      serial === 1
        ? COMMAND.VERIFY_REQ
        : serial === 2
          ? COMMAND.LOGIN_REQ
          : COMMAND.C2S_CALL_REQ;
    socket.write(makePacket(command, serial, payload));
  });
}

function skillList(payload: Buffer, guid: number) {
  const item = decodeFields(payload)
    .filter((field) => field.fieldNumber === 1)
    .map((field) => decodeFields(field.value as Buffer))
    .find((fields) => firstNumber(fields, 1) === guid)!;
  return item
    .filter((field) => field.fieldNumber === 11)
    .map((field) => {
      const skill = decodeFields(field.value as Buffer);
      return [firstNumber(skill, 1), firstNumber(skill, 2), firstNumber(skill, 3)];
    });
}

describe("weapon calibration over TCP", () => {
  it("answers nCmd 4 and 5 with item and money updates before the success call", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-weapon-calib-tcp-"));
    let server: Server | undefined;
    let socket: Socket | undefined;
    try {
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
      await players.getOrCreate("calib");
      await store.update((state) => seedStandard(state.players["calib"]!));
      server = createGatewayServer({ config, logger, players });
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("No test port");
      socket = createConnection({ host: "127.0.0.1", port: address.port });
      await once(socket, "connect");
      await sendAndCollect(
        socket,
        1,
        Buffer.concat([fieldBytes(1, "android"), fieldBytes(2, "calib")]),
      );
      const login = await sendAndCollect(socket, 2, fieldBytes(1, "calib-wire"));
      const inventory = login.find(({ command }) => command === COMMAND.ITEM_NTF)!;
      // The fixed passive comes first, then the additional slot at level 1.
      expect(skillList(inventory.payload, 100)).toEqual([
        [40992, 1, 2],
        [40991, 1, 2],
      ]);

      const first = await sendAndCollect(
        socket,
        3,
        makeServerLuaCall("WeaponLogicMsg", { nCmd: 4, nGuid: 100 }),
      );
      const update = first.find(({ command }) => command === COMMAND.ITEM_UPDATE_NTF)!;
      const skills = skillList(update.payload, 100);
      expect(skills.slice(0, 2)).toEqual([
        [40992, 1, 2],
        [40991, 1, 2],
      ]);
      expect(skills).toHaveLength(3);
      expect(skills[2]![0]).toBe(40991);
      expect(skills[2]![1]).toBeGreaterThanOrEqual(1);
      expect(skills[2]![1]).toBeLessThanOrEqual(10);
      expect(skills[2]![2]).toBe(4);
      expect(first.some(({ command }) => command === COMMAND.MONEY_UPDATE_NTF)).toBe(
        true,
      );
      const done = first.at(-1)!;
      expect(firstString(decodeFields(done.payload), 1)).toBe("WeaponLogicMsg");
      expect(JSON.parse(firstString(decodeFields(done.payload), 2))).toEqual({
        nError: 0,
        nCmd: 4,
      });
      const pendingLevel = skills[2]![1]!;

      const second = await sendAndCollect(
        socket,
        4,
        makeServerLuaCall("WeaponLogicMsg", { nCmd: 5, nGuid: 100, nSelect: 2 }),
      );
      const adopted = skillList(
        second.find(({ command }) => command === COMMAND.ITEM_UPDATE_NTF)!.payload,
        100,
      );
      expect(adopted).toEqual([
        [40992, 1, 2],
        [40991, pendingLevel, 2],
      ]);
      expect(JSON.parse(firstString(decodeFields(second.at(-1)!.payload), 2))).toEqual({
        nError: 0,
        nCmd: 5,
      });
      expect(
        store.snapshot().players["calib"]!.money.find(({ id }) => id === 2),
      ).toEqual({ id: 2, count: 3500 });
      expect(
        skillList(makeItemNotification(store.snapshot().players["calib"]!), 100),
      ).toEqual(adopted);

      const denied = await sendAndCollect(
        socket,
        5,
        makeServerLuaCall("WeaponLogicMsg", { nCmd: 4, nGuid: 999 }),
      );
      expect(JSON.parse(firstString(decodeFields(denied.at(-1)!.payload), 2))).toEqual({
        nError: 1,
        nCmd: 4,
      });
      expect(
        denied.some(
          ({ command }) =>
            command === COMMAND.ITEM_UPDATE_NTF || command === COMMAND.MONEY_UPDATE_NTF,
        ),
      ).toBe(false);
    } finally {
      if (socket) {
        const closed = once(socket, "close");
        socket.destroy();
        await closed;
      }
      if (server?.listening)
        await new Promise<void>((resolve, reject) =>
          server!.close((error) => (error ? reject(error) : resolve())),
        );
      await rm(directory, { recursive: true, force: true });
    }
  });
});
