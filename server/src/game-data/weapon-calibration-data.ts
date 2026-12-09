/**
 * Weapon calibration (recast), `WeaponLogicMsg` nCmd 4 and 5.
 *
 * Ported from SssjServer `WeaponCalibration.cs` / `WeaponCalibrationTable.cs`
 * (steve-1130 branch, MIT, (c) 2025 luoxiadesu; see LICENSES/SssjServer-MIT.txt).
 *
 * What the stock client tables hold:
 * - cost: `WeaponCommon.WEAPON_RECAST_COSTITEM = {7,8,1,4,3}` (3 items of
 *   7:8:1:4) and `WEAPON_RECAST_COSTCOUNT = 2500` gold (weaponcommon.lua:74-75);
 * - the weapon template column `SKills` (1 or 2 skill ids per weapon).
 *
 * What no client table holds, so it is a guess ([INFER]):
 * - that the `SKills` ids are the calibration pool. Source of the guess:
 *   sssj-new steve-1130 WeaponCalibration.cs (it also warns that these ids are
 *   firing skills and that no original pool is known);
 * - the odds: each additional slot rolls a level 1..10 with a uniform draw
 *   (sssj-new steve-1130 WeaponCalibration.cs `CalibrationDraw(10) + 1`);
 * - the default level 1 of an additional slot that was never calibrated
 *   (sssj-new steve-1130 `WeaponCalibration.Baseline`).
 * Every official server is shut down, so no capture can replace these values.
 *
 * Client contract (ui_weaponstrong.lua:2655-2800, weaponcommon.lua:701):
 * - skill type 2 entries in `ItemInfo.skillinfo` are the passive slots, in
 *   order: the template `PassiveSkill1/2` first, then the additional slots.
 *   The panel reads `PassiveSkill[nFixed]`; the Calibrate button is enabled
 *   only when that slot exists;
 * - skill type 4 entries are the pending result (`RecastSkill[0..1]`). The
 *   panel switches to the Keep / Take view while `RecastSkill[0] > 0`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { InventoryEntryState, Player } from "../persistence/player-repository.js";
import { WEAPON_GENRE, WEAPON_SKILL_TYPE_PASSIVE } from "./weapon-skill-data.js";

export const WEAPON_SKILL_TYPE_RECAST = 4;
/** `WeaponCommon.WEAPON_RECAST_COSTCOUNT`, gold is money id 2. */
export const WEAPON_CALIBRATION_GOLD = 2500;
export const WEAPON_CALIBRATION_MONEY_GOLD = 2;
/** `WeaponCommon.WEAPON_RECAST_COSTITEM`: genre, detail, particular, level, count. */
export const WEAPON_CALIBRATION_ITEM = [7, 8, 1, 4] as const;
export const WEAPON_CALIBRATION_ITEM_COUNT = 3;
/** [INFER] sssj-new steve-1130 WeaponCalibration.cs: level 1..10, uniform. */
export const WEAPON_CALIBRATION_MAX_LEVEL = 10;
export const WEAPON_CALIBRATION_DEFAULT_LEVEL = 1;
/** nSelect values of nCmd 5 (ui_weaponstrong.lua:2795: `bChange and 2 or 1`). */
export const WEAPON_CALIBRATION_KEEP_OLD = 1;
export const WEAPON_CALIBRATION_TAKE_NEW = 2;

export class WeaponCalibrationError extends Error {
  constructor(
    readonly reason: string,
    readonly guid = 0,
  ) {
    super(`Weapon calibration rejected: ${reason}`);
    this.name = "WeaponCalibrationError";
  }
}

export class WeaponCalibrationCatalog {
  #rows = new Map<string, number[]>();

  private constructor() {}

  static loadDefault(): WeaponCalibrationCatalog {
    const file = path.resolve(process.cwd(), "resources/weapon/calibration-skills.txt");
    return WeaponCalibrationCatalog.load(readFileSync(file, "utf8"));
  }

  static load(contents: string): WeaponCalibrationCatalog {
    const catalog = new WeaponCalibrationCatalog();
    for (const line of contents.split(/\r?\n/).slice(3)) {
      if (!line.trim()) continue;
      const columns = line.split("\t").map((column) => Number(column));
      if (
        columns.length < 6 ||
        !columns.every((value) => Number.isSafeInteger(value))
      ) {
        throw new Error(`Malformed weapon calibration row: ${line}`);
      }
      const skills = columns.slice(4, 6).filter((skillId) => skillId > 0);
      if (skills.length === 0) continue;
      catalog.#rows.set(columns.slice(0, 4).join(":"), skills);
    }
    return catalog;
  }

  get size(): number {
    return this.#rows.size;
  }

  /** The additional skill ids of this weapon template, or an empty list. */
  skillsOf(
    item: Pick<
      InventoryEntryState,
      "genre" | "detail" | "particular" | "templateLevel"
    >,
  ): readonly number[] {
    if (item.genre !== WEAPON_GENRE) return [];
    return (
      this.#rows.get(
        [item.genre, item.detail, item.particular, item.templateLevel].join(":"),
      ) ?? []
    );
  }
}

let defaultCatalog: WeaponCalibrationCatalog | null = null;

export function weaponCalibrationCatalog(): WeaponCalibrationCatalog {
  defaultCatalog ??= WeaponCalibrationCatalog.loadDefault();
  return defaultCatalog;
}

function savedLevels(
  levels: readonly number[] | undefined,
  count: number,
  fallback: number,
): number[] {
  return Array.from({ length: count }, (_, index) => {
    const level = levels?.[index];
    return Number.isSafeInteger(level) &&
      level! >= 1 &&
      level! <= WEAPON_CALIBRATION_MAX_LEVEL
      ? level!
      : fallback;
  });
}

/**
 * Skill entries for `ItemInfo.skillinfo`: type 2 additional slots (always sent,
 * the panel needs the slot) and type 4 pending slots (only while pending).
 */
export function weaponCalibrationSkills(
  item: InventoryEntryState,
  catalog: WeaponCalibrationCatalog = weaponCalibrationCatalog(),
): { skillId: number; skillLevel: number; skillType: number }[] {
  const ids = catalog.skillsOf(item);
  if (ids.length === 0) return [];
  const current = savedLevels(
    item.calibrationLevels,
    ids.length,
    WEAPON_CALIBRATION_DEFAULT_LEVEL,
  );
  const result = ids.map((skillId, index) => ({
    skillId,
    skillLevel: current[index]!,
    skillType: WEAPON_SKILL_TYPE_PASSIVE,
  }));
  if (item.calibrationPending?.length === ids.length) {
    const pending = savedLevels(item.calibrationPending, ids.length, 1);
    ids.forEach((skillId, index) =>
      result.push({
        skillId,
        skillLevel: pending[index]!,
        skillType: WEAPON_SKILL_TYPE_RECAST,
      }),
    );
  }
  return result;
}

export interface WeaponCalibrationChanges {
  weaponGuid: number;
  itemGuids: Set<number>;
  moneyIds: Set<number>;
}

function ownedWeapon(player: Player, guid: number, catalog: WeaponCalibrationCatalog) {
  if (!Number.isSafeInteger(guid) || guid <= 0)
    throw new WeaponCalibrationError("invalid_request", guid);
  const weapon = player.inventory.find(
    (item) => item.guid === guid && item.count > 0 && item.genre === WEAPON_GENRE,
  );
  if (!weapon) throw new WeaponCalibrationError("weapon_not_owned", guid);
  const ids = catalog.skillsOf(weapon);
  if (ids.length === 0) throw new WeaponCalibrationError("not_calibratable", guid);
  return { weapon, ids };
}

/**
 * nCmd 4. Charges the cost and stores a pending result. A weapon that already
 * holds a pending result is not charged again; the same result is resent.
 * `draw(max)` returns an integer in [0, max).
 */
export function startWeaponCalibration(
  player: Player,
  guid: number,
  draw: (max: number) => number = (max) => Math.floor(Math.random() * max),
  catalog: WeaponCalibrationCatalog = weaponCalibrationCatalog(),
): WeaponCalibrationChanges {
  const { weapon, ids } = ownedWeapon(player, guid, catalog);
  const changes: WeaponCalibrationChanges = {
    weaponGuid: guid,
    itemGuids: new Set(),
    moneyIds: new Set(),
  };
  if (weapon.calibrationPending?.length === ids.length) return changes;
  const [genre, detail, particular, level] = WEAPON_CALIBRATION_ITEM;
  const stacks = player.inventory.filter(
    (item) =>
      item.count > 0 &&
      item.genre === genre &&
      item.detail === detail &&
      item.particular === particular &&
      item.templateLevel === level &&
      item.lockOn === 0,
  );
  const gold = player.money.find((entry) => entry.id === WEAPON_CALIBRATION_MONEY_GOLD);
  if (!gold || gold.count < WEAPON_CALIBRATION_GOLD)
    throw new WeaponCalibrationError("insufficient_gold", guid);
  if (stacks.reduce((sum, item) => sum + item.count, 0) < WEAPON_CALIBRATION_ITEM_COUNT)
    throw new WeaponCalibrationError("insufficient_material", guid);
  const rolled = ids.map(() => {
    const roll = draw(WEAPON_CALIBRATION_MAX_LEVEL);
    if (!Number.isSafeInteger(roll) || roll < 0 || roll >= WEAPON_CALIBRATION_MAX_LEVEL)
      throw new WeaponCalibrationError("invalid_draw", guid);
    return roll + 1;
  });
  let left = WEAPON_CALIBRATION_ITEM_COUNT;
  for (const stack of stacks) {
    const take = Math.min(stack.count, left);
    if (take === 0) break;
    stack.count -= take;
    left -= take;
    changes.itemGuids.add(stack.guid);
  }
  gold.count -= WEAPON_CALIBRATION_GOLD;
  changes.moneyIds.add(WEAPON_CALIBRATION_MONEY_GOLD);
  weapon.calibrationPending = rolled;
  return changes;
}

/**
 * nCmd 5. Keep the old levels (1) or take the new ones (2). With nothing
 * pending the call changes nothing and still succeeds, so a repeated tap on
 * the choice does not show an error.
 */
export function chooseWeaponCalibration(
  player: Player,
  guid: number,
  select: number,
  catalog: WeaponCalibrationCatalog = weaponCalibrationCatalog(),
): WeaponCalibrationChanges {
  if (select !== WEAPON_CALIBRATION_KEEP_OLD && select !== WEAPON_CALIBRATION_TAKE_NEW)
    throw new WeaponCalibrationError("invalid_selection", guid);
  const { weapon, ids } = ownedWeapon(player, guid, catalog);
  if (weapon.calibrationPending?.length === ids.length) {
    if (select === WEAPON_CALIBRATION_TAKE_NEW)
      weapon.calibrationLevels = savedLevels(weapon.calibrationPending, ids.length, 1);
  }
  delete weapon.calibrationPending;
  return { weaponGuid: guid, itemGuids: new Set(), moneyIds: new Set() };
}
