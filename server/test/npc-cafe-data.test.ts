import { describe, expect, it } from "vitest";

import * as npc from "../src/game-data/npc-cafe-data.js";

// Runbook L-07 (2026-11-30, Alex: build café visits to NPC cafés): the café
// visit screen's Random button picks a role id from the HouseRandomListRsp
// (pf 1110) list and asks pf 1107 for that café (ui_cafevisitmain.lua:614-633).
// Offline there are no other players, so the server offers made-up cafés.
// A café is built from the player's own café (furniture the client already
// loads), with another owner name, level and girls; system furniture
// (objId below 1000) is left out, the client builds it itself (C# build's
// VisitCafeFeature.cs notes).

function player() {
  return {
    roleId: 7,
    girls: [
      { girlId: 1, modelId: 1001 },
      { girlId: 2, modelId: 2001 },
      { girlId: 3, modelId: 3002 },
      { girlId: 5, modelId: 5001 },
      { girlId: 8, modelId: 8001 },
    ],
    cafe: {
      level: 5,
      furniture: [
        { objId: 12, templateId: 1 },
        { objId: 1001, templateId: 2 },
        { objId: 1002, templateId: 3 },
      ],
      rooms: [
        { roomId: 1, girlIds: [1], friendGirlId: 0, themeId: 3, furnitureIds: [1001] },
      ],
      themes: [{ themeId: 3, templateThemeId: 3, name: "" }],
    },
  } as unknown as Parameters<typeof npc.buildNpcCafe>[1];
}

describe("NPC cafés", () => {
  it("offers 12 role ids far above any real role id", () => {
    expect(npc.NPC_CAFE_ROLE_IDS).toHaveLength(12);
    expect(new Set(npc.NPC_CAFE_ROLE_IDS).size).toBe(12);
    for (const id of npc.NPC_CAFE_ROLE_IDS) {
      expect(Number.isSafeInteger(id)).toBe(true);
      expect(id).toBeGreaterThanOrEqual(990_000_001);
      expect(npc.isNpcCafeRoleId(id)).toBe(true);
    }
    expect(npc.isNpcCafeRoleId(7)).toBe(false);
    expect(npc.isNpcCafeRoleId(990_000_000)).toBe(false);
  });

  it("builds a café from the player's own: player furniture only, all three rooms, girls up to the level's limit", () => {
    const id = npc.NPC_CAFE_ROLE_IDS[0]!;
    const cafe = npc.buildNpcCafe(id, player(), 1_700_000_000_123, 120);
    expect(cafe.roleName.length).toBeGreaterThan(0);
    expect(cafe.house.furniture.map(({ objId }) => objId)).toEqual([1001, 1002]);
    expect(cafe.house.rooms.map(({ roomId }) => roomId)).toEqual([1, 2, 6, 5]);
    expect(cafe.house.themes).toEqual([{ themeId: 3, templateThemeId: 3, name: "" }]);
    expect(cafe.cafe.comfort).toBe(120);
    expect(cafe.cafe.basetime).toBe(1_700_000_000);
    expect(cafe.cafe.level).toBeGreaterThanOrEqual(4);
    expect(cafe.cafe.level).toBeLessThanOrEqual(6);
    const rooms = cafe.cafe.roomgirlslist!;
    expect(rooms).toHaveLength(3);
    expect(rooms[1]).toEqual([]);
    expect(rooms[2]).toEqual([]);
    // A café of level 4 or 5 holds one girl in the café room, level 6 two
    // (ncafelevels.txt CafeUnlockNum).
    expect(rooms[0]!.length).toBe(cafe.cafe.level >= 6 ? 2 : 1);
    const owned = new Map(player().girls.map((girl) => [girl.girlId, girl.modelId]));
    for (const girl of rooms[0]!) expect(girl.modelId).toBe(owned.get(girl.girlId));
    expect(new Set(rooms[0]!.map(({ girlId }) => girlId)).size).toBe(rooms[0]!.length);
    const sixth = npc.buildNpcCafe(npc.NPC_CAFE_ROLE_IDS[2]!, player(), 0, 0);
    expect(sixth.cafe.level).toBe(6);
    expect(sixth.cafe.roomgirlslist![0]).toHaveLength(2);
    // The café room lists the same girls; the other rooms are empty.
    expect(cafe.house.rooms[0]!.girlIds).toEqual(rooms[0]!.map(({ girlId }) => girlId));
    expect(cafe.house.rooms[1]!.girlIds).toEqual([]);
  });

  it("is the same café every time for one role id, and differs between ids", () => {
    const a = npc.buildNpcCafe(npc.NPC_CAFE_ROLE_IDS[0]!, player(), 1_000, 0);
    const again = npc.buildNpcCafe(npc.NPC_CAFE_ROLE_IDS[0]!, player(), 1_000, 0);
    expect(again).toEqual(a);
    const names = new Set(
      npc.NPC_CAFE_ROLE_IDS.map(
        (id) => npc.buildNpcCafe(id, player(), 1_000, 0).roleName,
      ),
    );
    expect(names.size).toBe(12);
    const girlSets = new Set(
      npc.NPC_CAFE_ROLE_IDS.map((id) =>
        JSON.stringify(npc.buildNpcCafe(id, player(), 1_000, 0).cafe.roomgirlslist![0]),
      ),
    );
    expect(girlSets.size).toBeGreaterThan(1);
  });

  it("works for a player with fewer than three girls and no café data", () => {
    const poor = {
      roleId: 7,
      girls: [{ girlId: 4, modelId: 4001 }],
      cafe: {},
    } as unknown as Parameters<typeof npc.buildNpcCafe>[1];
    const cafe = npc.buildNpcCafe(npc.NPC_CAFE_ROLE_IDS[3]!, poor, 0, 0);
    expect(cafe.cafe.roomgirlslist).toEqual([[{ girlId: 4, modelId: 4001 }], [], []]);
    expect(cafe.house.furniture).toEqual([]);
    expect(cafe.house.rooms.map(({ roomId }) => roomId)).toEqual([1, 2, 6, 5]);
    expect(cafe.cafe.level).toBeGreaterThanOrEqual(1);
  });
});
