import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createConnection, type Server, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import {
  CLUB_MISSION_VIGOUR,
  clubMissionProgress,
  clubTaskId,
  createClubState,
  parseCreateClubRequest,
  type ClubPlayer,
} from "../src/game-data/club-data.js";
import {
  dailyMissionProgress,
  makeDailyMissionTaskId,
} from "../src/game-data/daily-mission-data.js";
import {
  CoopSoloCatalog,
  coopBonusTaskId,
  coopDifficultyTaskId,
  coopPassTaskId,
  reconcileCoopSoloDay,
  rollCoopAwards,
  type CoopSoloPlayer,
} from "../src/game-data/coop-solo-data.js";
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
import { decodeFields, fieldBytes, firstString } from "../src/protocol/protobuf.js";
import { createGatewayServer } from "../src/servers/gateway-server.js";
import { mkdtemp } from "./helpers/temp.js";

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};

const catalog = CoopSoloCatalog.loadDefault();

async function makeRepository(directory: string, account: string) {
  const store = new JsonStore({
    filePath: path.join(directory, "state.json"),
    initialState: makeInitialState(),
    logger,
  });
  await store.initialize();
  const repository = new PlayerRepository({
    store,
    defaults: {
      name: "",
      level: 34,
      exp: 0,
      fightPower: 0,
      serverZone: 8,
      firstLevelComplete: false,
    },
    logger,
  });
  await repository.getOrCreate(account);
  const edit = (change: (player: CoopSoloPlayer) => void) =>
    store.update((state) => change(state.players[account] as never));
  return { repository, edit, account };
}

async function withRepository(
  run: (context: Awaited<ReturnType<typeof makeRepository>>) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-coop-solo-"));
  try {
    await run(await makeRepository(directory, "coop"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const setVigour = (count: number) => (player: CoopSoloPlayer) => {
  const vigour = player.money.find(({ id }) => id === 1);
  if (vigour) vigour.count = count;
  else player.money.push({ id: 1, count });
};

const vigourOf = (player: CoopSoloPlayer): number =>
  player.money.find(({ id }) => id === 1)?.count ?? 0;

const amountOf = (awards: readonly number[][], key: string): number =>
  awards.find((award) => award.slice(0, 4).join("-") === key)?.[4] ?? 0;

function syntheticCatalog(row: Record<string, string>): CoopSoloCatalog {
  const fields = ["Id", "Diff", "Type", "Vigour", ...Object.keys(row)].filter(
    (field, index, all) => all.indexOf(field) === index,
  );
  const base: Record<string, string> = { Id: "1", Diff: "1", Type: "1", Vigour: "10" };
  const merged = { ...base, ...row };
  return new CoopSoloCatalog(
    [
      "",
      "",
      fields.join("\t"),
      fields.map((field) => merged[field] ?? "").join("\t"),
    ].join("\n"),
  );
}

it("parses a real row of Pvp/Levels.txt", () => {
  const level = catalog.get(3, 1)!;
  expect(level.type).toBe(1);
  expect(level.vigour).toBe(10);
  expect(level.masterExp).toBe(10);
  expect(level.times).toBe(2);
  expect(level.randDropNum).toBe(4);
  expect(level.fixedAwards).toEqual([{ award: [15, 20, 1, 1, 5], rate: 10_000 }]);
  expect(level.dailyAwards).toEqual([[15, 20, 1, 1, 9]]);
  expect(level.randomAwards[0]).toEqual({ award: [15, 1, 1, 1, 1200], weight: 4142 });
  expect(catalog.highestDifficulty(3)).toBe(5);
  expect(catalog.highestDifficulty(8)).toBe(3);
  expect(catalog.get(8, 1)!.firstAwards).toEqual([[15, 2, 1, 1, 20]]);
});

it("pays FixAward by rate and draws RandomAward by weight from the random source", () => {
  const level = syntheticCatalog({
    RandDropNum: "3",
    FixAward: "[1-1-1-1-1-5000,2-1-1-1-1-10000]",
    RandomAward: "[7-1-1-1-1-3000-0-0,8-1-1-1-1-7000-0-0]",
  }).get(1, 1)!;
  const player: CoopSoloPlayer = { taskValues: {}, money: [] };
  const sequence = [0.4, 0.1, 0.5, 0.95];
  let index = 0;
  const lucky = rollCoopAwards(level, player, () => sequence[index++]!);
  expect(lucky.awards).toEqual([
    [1, 1, 1, 1, 1],
    [2, 1, 1, 1, 1],
    [7, 1, 1, 1, 1],
    [8, 1, 1, 1, 1],
    [8, 1, 1, 1, 1],
  ]);
  const unlucky = rollCoopAwards(level, player, () => 0.6);
  // 0.6 misses the 5000 rate; 10000 is always paid; the 3 draws land on weight 7000.
  expect(unlucky.awards.filter(([genre]) => genre === 1)).toEqual([]);
  expect(unlucky.awards.filter(([genre]) => genre === 2)).toHaveLength(1);
  expect(unlucky.awards.filter(([genre]) => genre === 8)).toHaveLength(3);
});

it("refuses Enter for an unknown stage, a locked difficulty and missing vigour", async () => {
  await withRepository(async ({ repository, edit, account }) => {
    expect((await repository.enterCoopSolo(account, 99, 1, 1)).error).toBe(1);
    expect((await repository.enterCoopSolo(account, 3, 2, 1)).error).toBe(2);
    // Stage 9 is Type 2 with no cost; Type 3 and 4 rows do not exist, so test the cost.
    await edit(setVigour(5));
    const poor = await repository.enterCoopSolo(account, 3, 1, 1);
    expect(poor.error).toBe(3);
    expect(poor.player.coopSolo?.run ?? null).toBeNull();
    await edit(setVigour(50));
    const ok = await repository.enterCoopSolo(account, 3, 1, 2, 1_000);
    expect(ok.error).toBe(0);
    expect(ok.player.coopSolo?.run).toEqual({
      id: 3,
      diff: 1,
      formationId: 2,
      startedAt: 1_000,
    });
  });
});

it("needs the run that Enter stored before a pass pays", async () => {
  await withRepository(async ({ repository, edit, account }) => {
    await edit(setVigour(100));
    expect((await repository.passCoopSolo(account, 3, 1, 1)).error).toBe(4);
    await repository.enterCoopSolo(account, 3, 1, 1);
    expect((await repository.passCoopSolo(account, 3, 2, 1)).error).toBe(4);
    const paid = await repository.passCoopSolo(account, 3, 1, 1, () => 0.5);
    expect(paid.error).toBe(0);
    // The run is spent: the same pass sent again is refused, nothing is paid twice.
    const replay = await repository.passCoopSolo(account, 3, 1, 1, () => 0.5);
    expect(replay.error).toBe(4);
    expect(vigourOf(replay.player)).toBe(vigourOf(paid.player));
    // Fail clears a run without a charge.
    await repository.enterCoopSolo(account, 3, 1, 1);
    const failed = await repository.failCoopSolo(account);
    expect(failed.player.coopSolo?.run).toBeNull();
    expect(vigourOf(failed.player)).toBe(vigourOf(paid.player));
    expect((await repository.passCoopSolo(account, 3, 1, 1)).error).toBe(4);
  });
});

it("counts the vigour of a paid run for the weekly club mission", async () => {
  await withRepository(async ({ repository, edit, account }) => {
    const now = Date.UTC(2026, 10, 23, 21, 0);
    await edit((player) => {
      setVigour(100)(player);
      const club = player as unknown as ClubPlayer;
      club.club = createClubState(
        club,
        parseCreateClubRequest({ applylevel: 10, clubname: "Solo", autojoinlevel: 10 }),
        now,
      );
    });
    await repository.enterCoopSolo(account, 3, 1, 1, now);
    const paid = await repository.passCoopSolo(account, 3, 1, 1, () => 0.5, now);
    expect(paid.error).toBe(0);
    const spent = paid.settlement?.energyCost ?? 0;
    expect(spent).toBeGreaterThan(0);
    const value = paid.player.taskValues[String(clubTaskId(CLUB_MISSION_VIGOUR))] ?? 0;
    expect(clubMissionProgress(value)).toBe(spent);
  });
});

it("counts a won run as a co-op battle for Battlefield Flower (type 104), a replay does not", async () => {
  await withRepository(async ({ repository, edit, account }) => {
    const now = Date.UTC(2026, 11, 9, 12, 0);
    await edit(setVigour(100));
    await repository.enterCoopSolo(account, 3, 1, 1, now);
    const paid = await repository.passCoopSolo(account, 3, 1, 1, () => 0.5, now);
    expect(paid.error).toBe(0);
    // Mission 234 "Complete any Co-op battle 5 times" (page 14), task group 18.
    const key = String((18 << 16) | 234);
    expect((paid.player.taskValues[key] ?? 0) >>> 1).toBe(1);
    const replay = await repository.passCoopSolo(account, 3, 1, 1, () => 0.5, now);
    expect(replay.error).not.toBe(0);
    expect((repository.get(account)!.taskValues[key] ?? 0) >>> 1).toBe(1);
  });
});

it("charges vigour at the pass, pays the first clear once and the fixed award always", async () => {
  await withRepository(async ({ repository, edit, account }) => {
    await edit(setVigour(100));
    const entered = await repository.enterCoopSolo(account, 8, 1, 1);
    expect(vigourOf(entered.player)).toBe(100);

    const first = await repository.passCoopSolo(account, 8, 1, 1, () => 0.5);
    const settlement = first.settlement!;
    expect(vigourOf(first.player)).toBe(90);
    expect(settlement.firstClear).toBe(true);
    expect(amountOf(settlement.awards, "15-2-1-1")).toBe(20);
    expect(amountOf(settlement.awards, "15-20-1-1")).toBe(6);
    expect(first.player.taskValues[coopPassTaskId(8, 1)]).toBe(1);
    expect(settlement.masterExp).toBe(10);
    // Daily missions: 109 counts the spent vigour, 101 the cleared stage.
    const mission = (id: number) =>
      dailyMissionProgress(
        first.player.taskValues[String(makeDailyMissionTaskId(id))] ?? 0,
      );
    expect(mission(109)).toBe(10);
    expect(mission(101)).toBe(1);

    await repository.enterCoopSolo(account, 8, 1, 1);
    const second = await repository.passCoopSolo(account, 8, 1, 1, () => 0.5);
    expect(second.settlement!.firstClear).toBe(false);
    expect(amountOf(second.settlement!.awards, "15-2-1-1")).toBe(0);
    expect(amountOf(second.settlement!.awards, "15-20-1-1")).toBe(6);
    // Stage 8 has Times 0: no bonus run at all.
    expect(second.settlement!.dailyApplied).toBe(false);
    expect(second.settlement!.bonusLeft).toBe(0);
  });
});

it("gives two bonus runs a day and resets them at 04:00 Asia/Shanghai", async () => {
  await withRepository(async ({ repository, edit, account }) => {
    await edit(setVigour(500));
    // 2026-01-10T19:59Z is 03:59 in Shanghai: still the day of 2026-01-10.
    const before = Date.UTC(2026, 0, 10, 19, 59);
    const after = Date.UTC(2026, 0, 10, 20, 0);
    const bonus = coopBonusTaskId(3);

    const runs: boolean[] = [];
    const left: number[] = [];
    for (let run = 0; run < 3; run++) {
      await repository.enterCoopSolo(account, 3, 1, 1, before);
      const result = await repository.passCoopSolo(account, 3, 1, 1, () => 0.5, before);
      runs.push(result.settlement!.dailyApplied);
      left.push(result.settlement!.bonusLeft);
      if (run === 0) {
        // 5 fixed + 9 daily share one gdpl key and are merged.
        expect(amountOf(result.settlement!.awards, "15-20-1-1")).toBe(14);
      }
      if (run === 2) {
        expect(amountOf(result.settlement!.awards, "15-20-1-1")).toBe(5);
        expect(result.player.taskValues[bonus]).toBe(2);
      }
    }
    expect(runs).toEqual([true, true, false]);
    expect(left).toEqual([1, 0, 0]);

    const entered = await repository.enterCoopSolo(account, 3, 1, 1, after);
    expect(entered.tasksChanged).toBe(true);
    expect(entered.player.taskValues[bonus]).toBe(0);
  });
});

it("moves the bonus-run day at the Shanghai boundary, not at UTC midnight", () => {
  const player: CoopSoloPlayer = { taskValues: { [coopBonusTaskId(3)]: 2 }, money: [] };
  expect(reconcileCoopSoloDay(player, Date.UTC(2026, 0, 10, 12, 0))).toBe(false);
  // 00:00 UTC is 08:00 in Shanghai, the same day as 20:00Z the evening before.
  expect(reconcileCoopSoloDay(player, Date.UTC(2026, 0, 10, 19, 59))).toBe(false);
  expect(player.taskValues[coopBonusTaskId(3)]).toBe(2);
  expect(reconcileCoopSoloDay(player, Date.UTC(2026, 0, 10, 20, 0))).toBe(true);
  expect(player.taskValues[coopBonusTaskId(3)]).toBe(0);
  expect(reconcileCoopSoloDay(player, Date.UTC(2026, 0, 11, 0, 0))).toBe(false);
  player.taskValues[coopBonusTaskId(3)] = 1;
  expect(reconcileCoopSoloDay(player, Date.UTC(2026, 0, 11, 19, 59))).toBe(false);
  expect(player.taskValues[coopBonusTaskId(3)]).toBe(1);
});

it("opens the next difficulty and stops at the last Diff of the stage", async () => {
  await withRepository(async ({ repository, edit, account }) => {
    await edit(setVigour(500));
    await repository.enterCoopSolo(account, 3, 1, 1);
    const opened = await repository.passCoopSolo(account, 3, 1, 1, () => 0.5);
    expect(opened.player.taskValues[coopDifficultyTaskId(3)]).toBe(2);

    // Stage 8 has Diff 1-3: passing 3 opens nothing beyond it.
    await edit((player) => {
      player.taskValues[coopDifficultyTaskId(8)] = 3;
    });
    await repository.enterCoopSolo(account, 8, 3, 1);
    const last = await repository.passCoopSolo(account, 8, 3, 1, () => 0.5);
    expect(last.player.taskValues[coopDifficultyTaskId(8)]).toBe(3);

    // A lower difficulty never closes a higher one.
    await repository.enterCoopSolo(account, 3, 1, 1);
    const again = await repository.passCoopSolo(account, 3, 1, 1, () => 0.5);
    expect(again.player.taskValues[coopDifficultyTaskId(3)]).toBe(2);
  });
});

function clientCall(packet: GamePacket): {
  method: string;
  parameters: Record<string, unknown>;
} | null {
  if (packet.command !== COMMAND.NTF_S2C_CALL) return null;
  const fields = decodeFields(packet.payload);
  const method = firstString(fields, 1);
  const json = firstString(fields, 2);
  if (method === undefined || json === undefined) return null;
  return { method, parameters: JSON.parse(json) as Record<string, unknown> };
}

function request(
  socket: Socket,
  command: number,
  serial: number,
  payload: Buffer,
  completed: (packet: GamePacket) => boolean,
): Promise<GamePacket[]> {
  return new Promise((resolve, reject) => {
    let pending = Buffer.alloc(0);
    const packets: GamePacket[] = [];
    const timeout = setTimeout(
      () => finish(new Error(`No reply for ${command}/${serial}`)),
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
      finish(new Error("Gateway closed before replying"));
    }
    function onData(chunk: Buffer): void {
      pending = Buffer.concat([pending, chunk]);
      let done = false;
      while (pending.length >= HEADER_SIZE) {
        const size = pending.readUInt32LE(4);
        if (size < HEADER_SIZE) {
          finish(new Error("Invalid packet size"));
          return;
        }
        if (pending.length < size) break;
        const packet = readPacket(pending.subarray(0, size));
        pending = pending.subarray(size);
        packets.push(packet);
        done ||= completed(packet);
      }
      if (done) finish();
    }
    socket.on("data", onData);
    socket.once("error", onError);
    socket.once("close", onClose);
    socket.write(makePacket(command, serial, payload));
  });
}

it("answers 9601 and 9602 over the gateway", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "gcg2-coop-gateway-"));
  let server: Server | undefined;
  let socket: Socket | undefined;
  try {
    const config = await loadConfig(path.resolve(import.meta.dirname, ".."));
    const account = "coop-gate";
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
    server = createGatewayServer({ config, logger, players });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Gateway did not bind a TCP port");
    }
    socket = createConnection({ host: "127.0.0.1", port: address.port });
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

    const call = async (serial: number, sCmd: number, tbParam: object) => {
      const packets = await request(
        socket!,
        COMMAND.C2S_CALL_REQ,
        serial,
        makeServerLuaCall("LuaCall", { sCmd, tbParam }),
        (packet) => {
          const reply = clientCall(packet);
          return reply?.method === "LuaCall" && reply.parameters.sCmd === sCmd;
        },
      );
      return packets
        .map(clientCall)
        .find(
          (reply) => reply?.method === "LuaCall" && reply.parameters.sCmd === sCmd,
        )!;
    };

    const lockedReply = await call(3, 9601, { nId: 3, nDiff: 2, nFormationId: 1 });
    expect(lockedReply.parameters).toEqual({ sCmd: 9601, tbParam: { nError: 2 } });
    const noRun = await call(4, 9602, {
      nId: 3,
      nDiff: 1,
      nUseTime: 30,
      nFormationId: 1,
      tbKillMonster: [],
    });
    expect(noRun.parameters).toEqual({ sCmd: 9602, tbParam: { nError: 4 } });

    const enter = await call(5, 9601, { nId: 3, nDiff: 1, nFormationId: 1 });
    expect(enter.parameters).toEqual({
      sCmd: 9601,
      tbParam: { nRet: 0, nId: 3, nDiff: 1 },
    });
    const vigourBefore = vigourOf(players.get(identity)!);
    const levelBefore = players.get(identity)!.level;
    const pass = await call(6, 9602, {
      nId: 3,
      nDiff: 1,
      nUseTime: 30,
      nFormationId: 1,
      tbKillMonster: [],
    });
    const result = pass.parameters.tbParam as Record<string, unknown>;
    expect(result).toMatchObject({
      nRet: 0,
      nId: 3,
      nDiff: 1,
      nMasterExp: 10,
      nCardExp: 0,
      bFirst: true,
      bDaily: true,
      nBonusLeft: 1,
    });
    expect(amountOf(result.tbAward as number[][], "15-20-1-1")).toBe(14);
    const after = players.get(identity)!;
    // A level-up refills vigour, so check the charge only when the level held.
    if (after.level === levelBefore) expect(vigourOf(after)).toBe(vigourBefore - 10);
    expect(after.taskValues[coopDifficultyTaskId(3)]).toBe(2);
  } finally {
    socket?.destroy();
    if (server?.listening) {
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => (error ? reject(error) : resolve())),
      );
    }
    await rm(directory, { recursive: true, force: true });
  }
});
