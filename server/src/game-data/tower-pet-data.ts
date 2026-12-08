/**
 * The node towers' partner (No.7 in Back Cover Ops, and the partners of the
 * Seventh and Eleventh towers): LuaCall 190 to 193 and the pets the client's
 * Game.PetMgr holds.
 *
 * Rules come from PetLogic.lua of the 0.1.3 client, which still ships its
 * server half (MODULE_SERVER branches). Tower.txt names each tower's pet
 * (PetId); the pet's guid goes in task (30, tower), where the screens
 * (UI_NodeTowerInfo, UI_Pet, UI_Lottery) and the fight setup (Activity.lua)
 * read it. Pets reach the client in PhoneMsgNtf.petlist (pf 1035, field 3) at
 * login and in PetUpdateNtf (pf 1063) after a change.
 *
 * With every event open, each tower's pet exists from the first login. On the
 * original server it arrived through the event's progress; the client has no
 * screen that asks for it (PetLogic:GetNewPet has no caller).
 *
 * Without a pet, UI_Pet.PreOpen returns false after UI.__Load has put its
 * prefab on screen: the placeholder page ("Skill Name", "Lv.800/100", white
 * skill squares) then stays over every later screen, and the force guide 419
 * (nana) runs on it.
 *
 * Tables are in resources/tower/pet (byte copies, see ../provenance.json).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { int, numbers, parseTable, type Row } from "./event-tower-data.js";

export const LUA_COMMAND_PET_ADD = 190;
export const LUA_COMMAND_PET_ADD_EXP = 191;
export const LUA_COMMAND_PET_CHANGE_WEAPON = 192;
export const LUA_COMMAND_PET_UPGRADE_SKILL = 193;

/** PetLogic.groupID: task (30, tower id) holds the tower's pet guid. */
export const PET_TASK_GROUP = 30;

/** Guids of the tower pets: base + template id. Game.PetMgr keys its pets by guid only. */
export const TOWER_PET_GUID_BASE = 30000;

/** PetLogic.Reason: the isok values of 191 to 193. */
export const PET_REPLY = {
  ok: 1,
  weaponLocked: 2,
  noPoints: 3,
  skillMax: 4,
  levelMax: 5,
  noItems: 6,
} as const;

/**
 * Experience per item: ItemList ExtParam1 of the 0.1.3 client (ItemList.asset), the
 * same for the three pets' items 7-9-1-x, 7-11-1-x and 7-12-1-x (x = 1, 2, 3).
 */
export const PET_EXP_PER_ITEM_LEVEL: Readonly<Record<number, number>> = {
  1: 400,
  2: 2500,
  3: 15000,
};

export interface TowerPetSkill {
  id: number;
  level: number;
}

/** One pet in the save (Player.towerPets). */
export interface TowerPet {
  guid: number;
  template: number;
  level: number;
  exp: number;
  /** 1-based index into the template's WeaponList. */
  weapon: number;
  talent: number;
  skills: TowerPetSkill[];
}

export interface PetTemplate {
  id: number;
  /** WeaponList: G-D-P-L-unlock level. */
  weapons: { gdpl: [number, number, number, number]; unlockLevel: number }[];
  skills: number[];
  /** UpgradeItem in order: G-D-P-L. */
  expItems: [number, number, number, number][];
}

export type TowerPetRequest =
  | { command: typeof LUA_COMMAND_PET_ADD; template: number; taskId: number }
  | { command: typeof LUA_COMMAND_PET_ADD_EXP; guid: number }
  | { command: typeof LUA_COMMAND_PET_CHANGE_WEAPON; guid: number; index: number }
  | { command: typeof LUA_COMMAND_PET_UPGRADE_SKILL; guid: number; skill: number };

export class TowerPetCatalog {
  readonly pets = new Map<number, PetTemplate>();
  /** Per template, Upgrade[level] = { exp to the next level, talent points it gives }. */
  readonly levels = new Map<number, Map<number, { exp: number; points: number }>>();
  /** Per skill, cost of the upgrade from each level (rows 0..max; the top row is the cap). */
  readonly skillCosts = new Map<number, Map<number, number>>();
  /** Tower id -> pet template (Tower.txt PetId). */
  readonly towerPets = new Map<number, number>();

  static load(towerDirectory: string): TowerPetCatalog {
    const read = (file: string): Row[] =>
      parseTable(readFileSync(path.join(towerDirectory, file), "utf8"));
    const catalog = new TowerPetCatalog();
    for (const row of read("pet/petskillupgradeconfig.txt")) {
      const id = int(row.Id);
      if (id <= 0) continue;
      const costs = catalog.skillCosts.get(id) ?? new Map<number, number>();
      costs.set(int(row.level), int(row.UpgradeCost));
      catalog.skillCosts.set(id, costs);
    }
    for (const row of read("pet/petconfig.txt")) {
      const id = int(row.Id);
      if (id <= 0) continue;
      const weapons = [...(row.WeaponList ?? "").matchAll(/\d+(?:-\d+){4}/g)].map(
        (match) => {
          const [g, d, p, l, unlock] = match[0].split("-").map(Number);
          return {
            gdpl: [g!, d!, p!, l!] as [number, number, number, number],
            unlockLevel: unlock!,
          };
        },
      );
      const expItems = [...(row.UpgradeItem ?? "").matchAll(/\d+(?:-\d+){3}/g)].map(
        (match) => match[0].split("-").map(Number) as [number, number, number, number],
      );
      catalog.pets.set(id, { id, weapons, skills: numbers(row.SkillList), expItems });
    }
    for (const row of read("pet/petupgradeconfig.txt")) {
      const id = int(row.Id);
      if (!catalog.pets.has(id)) continue;
      const levels = catalog.levels.get(id) ?? new Map();
      levels.set(int(row.Level), { exp: int(row.UpgradeExp), points: int(row.Points) });
      catalog.levels.set(id, levels);
    }
    for (const row of read("tower.txt")) {
      const tower = int(row.Id);
      const pet = int(row.PetId);
      if (tower > 0 && catalog.pets.has(pet)) catalog.towerPets.set(tower, pet);
    }
    return catalog;
  }

  /** #Upgrade in PetLogic: the number of level rows counted from 1 without a gap. */
  maxLevel(template: number): number {
    const levels = this.levels.get(template);
    let level = 0;
    while (levels?.has(level + 1)) level++;
    return Math.max(level, 1);
  }

  /** #Upgrade of a skill: its rows are keyed 0..max, and Lua's # counts from 1. */
  skillMaxLevel(skill: number): number {
    const costs = this.skillCosts.get(skill);
    let level = 0;
    while (costs?.has(level + 1)) level++;
    return level;
  }

  static #default: TowerPetCatalog | undefined;
  static #defaultMissing = false;
  static loadError: unknown = undefined;

  static loadDefault(): TowerPetCatalog {
    return (TowerPetCatalog.#default ??= TowerPetCatalog.load(
      path.resolve(process.cwd(), "resources/tower"),
    ));
  }

  /** Null when resources/tower/pet is missing or broken: the pet calls then stay unhandled. */
  static tryLoadDefault(): TowerPetCatalog | null {
    if (TowerPetCatalog.#defaultMissing) return null;
    try {
      return TowerPetCatalog.loadDefault();
    } catch (error) {
      TowerPetCatalog.#defaultMissing = true;
      TowerPetCatalog.loadError = error;
      return null;
    }
  }
}

export function towerPetGuid(template: number): number {
  return TOWER_PET_GUID_BASE + template;
}

/** PetLogic:OnAddPet: level 1, weapon 1, no talent, every skill at 0, then UnLockSkill. */
export function createTowerPet(template: number, catalog: TowerPetCatalog): TowerPet {
  const config = catalog.pets.get(template);
  const pet: TowerPet = {
    guid: towerPetGuid(template),
    template,
    level: 1,
    exp: 0,
    weapon: 1,
    talent: 0,
    skills: (config?.skills ?? []).map((id) => ({ id, level: 0 })),
  };
  unlockFreeSkills(pet, catalog);
  return pet;
}

/** PetLogic:UnLockSkill: a skill at 0 whose first upgrade costs nothing starts at 1. */
export function unlockFreeSkills(pet: TowerPet, catalog: TowerPetCatalog): void {
  for (const skill of pet.skills) {
    if (skill.level !== 0) continue;
    if (catalog.skillCosts.get(skill.id)?.get(0) !== 0) continue;
    if (catalog.skillMaxLevel(skill.id) <= 0) continue;
    skill.level = 1;
  }
}

/**
 * Gives every tower in Tower.txt with a PetId its pet and writes the guid to task
 * (30, tower). Returns whether it changed the save.
 */
export function reconcileTowerPets(
  pets: TowerPet[],
  taskValues: Record<string, number>,
  catalog: TowerPetCatalog,
): boolean {
  let changed = false;
  for (const [tower, template] of catalog.towerPets) {
    let pet = pets.find((entry) => entry.template === template);
    if (!pet) {
      pet = createTowerPet(template, catalog);
      pets.push(pet);
      changed = true;
    }
    const key = String((PET_TASK_GROUP << 16) | tower);
    if (taskValues[key] !== pet.guid) {
      taskValues[key] = pet.guid;
      changed = true;
    }
  }
  return changed;
}

/**
 * PetLogic:AddExp with CSCaculateExp: the items are used in UpgradeItem order. Each
 * kind is used whole unless the pet reaches its top level, which then takes only
 * ceil(experience needed / experience per item) and keeps 0 experience. Talent points
 * are the Points of every level passed (CSGetUpgradeGain).
 *
 * held(index) is how many of expItems[index] the player has; the result says how many
 * of each to take.
 */
export function addTowerPetExp(
  pet: TowerPet,
  catalog: TowerPetCatalog,
  held: (item: readonly number[]) => number,
):
  | { isok: typeof PET_REPLY.levelMax | typeof PET_REPLY.noItems }
  | { isok: typeof PET_REPLY.ok; used: { item: readonly number[]; count: number }[] } {
  const config = catalog.pets.get(pet.template);
  const levels = catalog.levels.get(pet.template);
  if (!config || !levels) return { isok: PET_REPLY.noItems };
  const maxLevel = catalog.maxLevel(pet.template);
  if (pet.level >= maxLevel) return { isok: PET_REPLY.levelMax };

  const baseLevel = pet.level;
  let level = pet.level;
  let exp = pet.exp;
  let hadItem = false;
  const used: { item: readonly number[]; count: number }[] = [];
  for (const item of config.expItems) {
    const count = held(item);
    if (count <= 0) continue;
    hadItem = true;
    const single = PET_EXP_PER_ITEM_LEVEL[item[3]!] ?? 0;
    if (single <= 0) continue;
    let all = single * count;
    let needed = 0;
    let taken = count;
    for (;;) {
      if (level === maxLevel) {
        exp = 0;
        taken = Math.ceil(needed / single);
        break;
      }
      const step = levels.get(level)?.exp ?? 0;
      if (all >= step - exp) {
        needed += step - exp;
        all += exp - step;
        exp = 0;
        level++;
      } else {
        exp += all;
        break;
      }
    }
    if (taken > 0) used.push({ item, count: taken });
    if (level >= maxLevel) break;
  }
  if (!hadItem) return { isok: PET_REPLY.noItems };
  let gained = 0;
  for (let at = baseLevel; at < level; at++) gained += levels.get(at)?.points ?? 0;
  pet.level = level;
  pet.exp = exp;
  pet.talent += gained;
  if (level > baseLevel) unlockFreeSkills(pet, catalog);
  return { isok: PET_REPLY.ok, used };
}

/** PetLogic:ChangeWeapon (CSCanChangeWeaponOrNot). */
export function changeTowerPetWeapon(
  pet: TowerPet,
  index: number,
  catalog: TowerPetCatalog,
): { isok: number; unlockLv: number; weapon?: number } {
  const weapon = catalog.pets.get(pet.template)?.weapons[index - 1];
  if (!weapon) return { isok: PET_REPLY.weaponLocked, unlockLv: 0 };
  if (pet.level < weapon.unlockLevel)
    return { isok: PET_REPLY.weaponLocked, unlockLv: weapon.unlockLevel };
  pet.weapon = index;
  return { isok: PET_REPLY.ok, unlockLv: 0, weapon: pet.weapon };
}

/** PetLogic:UpgradeSkill (CSCanUpgradeOrNot): 4 at the cap, 3 without the points. */
export function upgradeTowerPetSkill(
  pet: TowerPet,
  skillId: number,
  catalog: TowerPetCatalog,
): { isok: number; skillID?: number; skilllevel?: number; TalentPoint?: number } {
  const skill = pet.skills.find(({ id }) => id === skillId);
  if (!skill) return { isok: PET_REPLY.skillMax };
  if (skill.level >= catalog.skillMaxLevel(skillId))
    return { isok: PET_REPLY.skillMax };
  const cost = catalog.skillCosts.get(skillId)?.get(skill.level) ?? 0;
  if (cost > pet.talent) return { isok: PET_REPLY.noPoints };
  skill.level++;
  pet.talent -= cost;
  return {
    isok: PET_REPLY.ok,
    skillID: skillId,
    skilllevel: skill.level,
    TalentPoint: pet.talent,
  };
}

function whole(value: unknown): number | null {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) ? number : null;
}

/** 190 to 193 arrive as LuaCall {sCmd, tbParam} with named fields (petID, index, skillID, id, TaskId). */
export function parseTowerPetCall(parameters: unknown): TowerPetRequest | null {
  if (typeof parameters !== "object" || parameters === null) return null;
  const envelope = parameters as Record<string, unknown>;
  const command = whole(envelope.sCmd);
  const body =
    typeof envelope.tbParam === "object" && envelope.tbParam !== null
      ? (envelope.tbParam as Record<string, unknown>)
      : {};
  switch (command) {
    case LUA_COMMAND_PET_ADD:
      return {
        command,
        template: whole(body.id) ?? 1,
        taskId: whole(body.TaskId) ?? 0,
      };
    case LUA_COMMAND_PET_ADD_EXP:
      return { command, guid: whole(body.petID) ?? 0 };
    case LUA_COMMAND_PET_CHANGE_WEAPON:
      return { command, guid: whole(body.petID) ?? 0, index: whole(body.index) ?? 0 };
    case LUA_COMMAND_PET_UPGRADE_SKILL:
      return { command, guid: whole(body.petID) ?? 0, skill: whole(body.skillID) ?? 0 };
    default:
      return null;
  }
}
