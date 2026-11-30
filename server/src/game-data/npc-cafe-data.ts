import { CafeCatalog } from "./cafe-catalog.js";
import {
  completeHouseRooms,
  type HouseCafeSnapshot,
  type HouseData,
  type HouseThemeState,
} from "./house-data.js";
import type {
  CafeFurnitureState,
  GirlState,
  Player,
} from "../persistence/player-repository.js";

/**
 * Made-up NPC cafés for the café visit screen (Random button). Offline there are
 * no other players, so the server builds a café from the player's own café
 * (furniture the client already loads), with another owner name, a level near
 * the player's, and as many of the player's girls in the café room as a café of
 * that level holds (ncafelevels.txt CafeUnlockNum: 1 up to level 5, 2 up to 10).
 * Client side: ui_cafevisitmain.lua:614-633 (Random picks a role id and asks
 * pf 1107), ncafe.lua:199-228 (asks for the list again). C# build notes
 * (VisitCafeFeature.cs): system furniture (objId below 1000) must not be sent,
 * the client builds it; roomgirlslist must be exactly 3 wraps (café, rest,
 * dorm) or the client crashes.
 */

export const NPC_CAFE_ROLE_IDS: readonly number[] = Object.freeze(
  Array.from({ length: 12 }, (_, i) => 990_000_001 + i),
);

export const NPC_CAFE_NAMES: readonly string[] = Object.freeze([
  "Mira",
  "Kaede",
  "Lumi",
  "Rin",
  "Sora",
  "Noa",
  "Yuna",
  "Hana",
  "Aoi",
  "Mei",
  "Lily",
  "Nana",
]);

export function isNpcCafeRoleId(roleId: number): boolean {
  return NPC_CAFE_ROLE_IDS.includes(roleId);
}

function npcCafeIndex(roleId: number): number {
  const index = NPC_CAFE_ROLE_IDS.indexOf(roleId);
  if (index === -1) throw new Error(`Unknown NPC cafe role id: ${roleId}`);
  return index;
}

export function buildNpcCafe(
  roleId: number,
  player: Pick<Player, "girls" | "cafe">,
  nowMs: number,
  comfort: number,
): { roleName: string; house: HouseData; cafe: HouseCafeSnapshot } {
  const index = npcCafeIndex(roleId);
  const level = Math.min(30, Math.max(1, (player.cafe.level ?? 1) + (index % 3) - 1));

  const girls = [...player.girls].sort((a, b) => a.girlId - b.girlId);
  const n = girls.length;
  const limit = CafeCatalog.loadDefault().level(level)?.CafeUnlockNum ?? 1;
  const count = Math.min(3, limit, n);
  const chosen: { girlId: number; modelId: number }[] = [];
  for (let i = 0; i < count; i++) {
    const girl: GirlState = girls[(index + i) % n]!;
    chosen.push({ girlId: girl.girlId, modelId: girl.modelId });
  }

  const furniture: CafeFurnitureState[] = (player.cafe.furniture ?? [])
    .filter((item) => item.objId >= 1000)
    .map((item) => ({ ...item }));

  const rooms = completeHouseRooms(player.cafe.rooms ?? []).map((room) => ({
    ...room,
    girlIds: room.roomId === 1 ? chosen.map((girl) => girl.girlId) : [],
    friendGirlId: 0,
    furnitureIds: room.furnitureIds.filter((objId) => objId >= 1000),
  }));

  const themes: HouseThemeState[] = (player.cafe.themes ?? []).map((theme) => ({
    ...theme,
  }));

  const hot = 100 + ((index * 37) % 400);

  const cafe: HouseCafeSnapshot = {
    level,
    comfort,
    hot,
    basetime: Math.floor(nowMs / 1000),
    nextidx: 1,
    touchtime: 0,
    roomgirlslist: [chosen, [], []],
    coffeelist: [],
    seatlist: [],
    customerqueue: [],
    fixedtime: 0,
  };

  return {
    roleName: NPC_CAFE_NAMES[index]!,
    house: { rooms, furniture, themes },
    cafe,
  };
}
