import { afterEach, describe, expect, it } from "vitest";

import { decodeFields } from "../src/protocol/protobuf.js";
import {
  makePhoneMessageNotification,
  makeTowerPetUpdateNotification,
} from "../src/protocol/messages.js";
import {
  PET_REPLY,
  TowerPetCatalog,
  addTowerPetExp,
  changeTowerPetWeapon,
  createTowerPet,
  parseTowerPetCall,
  reconcileTowerPets,
  towerPetGuid,
  upgradeTowerPetSkill,
  type TowerPet,
} from "../src/game-data/tower-pet-data.js";
import {
  TowerFixture,
  account,
  giveStack,
  stack,
  task,
} from "./helpers/event-tower-fixture.js";

const catalog = TowerPetCatalog.loadDefault();
const fixtures = new TowerFixture();
afterEach(() => fixtures.cleanup());

const EXP_SMALL = [7, 9, 1, 1];
const EXP_MEDIUM = [7, 9, 1, 2];
const EXP_LARGE = [7, 9, 1, 3];
const key = (item: readonly number[]): string => item.join("-");
const holding =
  (counts: Record<string, number>) =>
  (item: readonly number[]): number =>
    counts[key(item)] ?? 0;

function pet(template = 1, change: Partial<TowerPet> = {}): TowerPet {
  return { ...createTowerPet(template, catalog), ...change };
}

describe("tower pet tables", () => {
  it("give towers 3, 7 and 11 (Back Cover Ops, Seventh, Eleventh) the pets 1, 2 and 3", () => {
    expect([...catalog.towerPets]).toEqual([
      [3, 1],
      [7, 2],
      [11, 3],
    ]);
    expect(catalog.pets.get(1)).toMatchObject({
      skills: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      expItems: [EXP_SMALL, EXP_MEDIUM, EXP_LARGE],
      weapons: [
        { gdpl: [2, 1, 11, 1], unlockLevel: 1 },
        { gdpl: [2, 2, 11, 1], unlockLevel: 15 },
        { gdpl: [2, 3, 11, 1], unlockLevel: 45 },
      ],
    });
  });

  it("cap a pet at level 70 and a skill at level 5, as #Upgrade counts them in PetLogic", () => {
    for (const template of [1, 2, 3]) expect(catalog.maxLevel(template)).toBe(70);
    expect(catalog.skillMaxLevel(1)).toBe(5);
    expect(catalog.skillMaxLevel(51)).toBe(5);
  });
});

describe("a new tower pet", () => {
  it("starts at level 1 with weapon 1, no talent and every skill locked (no first level is free)", () => {
    expect(createTowerPet(1, catalog)).toEqual({
      guid: towerPetGuid(1),
      template: 1,
      level: 1,
      exp: 0,
      weapon: 1,
      talent: 0,
      skills: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((id) => ({ id, level: 0 })),
    });
  });

  it("is seeded once per tower with its guid in task 30/tower", () => {
    const pets: TowerPet[] = [];
    const tasks: Record<string, number> = {};
    expect(reconcileTowerPets(pets, tasks, catalog)).toBe(true);
    expect(pets.map(({ template }) => template)).toEqual([1, 2, 3]);
    expect(tasks[String((30 << 16) | 3)]).toBe(towerPetGuid(1));
    expect(tasks[String((30 << 16) | 7)]).toBe(towerPetGuid(2));
    expect(tasks[String((30 << 16) | 11)]).toBe(towerPetGuid(3));
    pets[0]!.level = 9;
    expect(reconcileTowerPets(pets, tasks, catalog)).toBe(false);
    expect(pets[0]!.level).toBe(9);
  });
});

describe("pet experience (191, PetLogic:AddExp)", () => {
  it("uses a whole stack, levels up through the table and pays each level's Points", () => {
    const target = pet();
    const result = addTowerPetExp(target, catalog, holding({ [key(EXP_SMALL)]: 1 }));
    // 400: 200 to level 2, 200 of the 280 that level 2 needs.
    expect(result).toEqual({
      isok: PET_REPLY.ok,
      used: [{ item: EXP_SMALL, count: 1 }],
    });
    expect(target).toMatchObject({ level: 2, exp: 200, talent: 1 });
  });

  it("stops at level 70 with 0 experience and takes only the items it needed", () => {
    const target = pet(1, { level: 69, exp: 0 });
    const result = addTowerPetExp(target, catalog, holding({ [key(EXP_LARGE)]: 9 }));
    // Level 69 needs 69526: ceil(69526 / 15000) = 5 items.
    expect(result).toEqual({
      isok: PET_REPLY.ok,
      used: [{ item: EXP_LARGE, count: 5 }],
    });
    expect(target).toMatchObject({ level: 70, exp: 0, talent: 25 });
    expect(addTowerPetExp(target, catalog, holding({ [key(EXP_LARGE)]: 4 }))).toEqual({
      isok: PET_REPLY.levelMax,
    });
  });

  it("answers 6 without items and changes nothing", () => {
    const target = pet();
    expect(addTowerPetExp(target, catalog, holding({}))).toEqual({
      isok: PET_REPLY.noItems,
    });
    expect(target).toMatchObject({ level: 1, exp: 0, talent: 0 });
  });
});

describe("pet weapons and skills (192, 193)", () => {
  it("lock weapon 2 until level 15", () => {
    const target = pet();
    expect(changeTowerPetWeapon(target, 2, catalog)).toEqual({
      isok: PET_REPLY.weaponLocked,
      unlockLv: 15,
    });
    target.level = 15;
    expect(changeTowerPetWeapon(target, 2, catalog)).toEqual({
      isok: PET_REPLY.ok,
      unlockLv: 0,
      weapon: 2,
    });
    expect(target.weapon).toBe(2);
  });

  it("charge the cost of the current level and refuse at the cap", () => {
    const target = pet();
    expect(upgradeTowerPetSkill(target, 1, catalog)).toEqual({
      isok: PET_REPLY.noPoints,
    });
    target.talent = 40;
    const levels: number[] = [];
    for (let i = 0; i < 5; i++) {
      const reply = upgradeTowerPetSkill(target, 1, catalog);
      expect(reply.isok).toBe(PET_REPLY.ok);
      levels.push(reply.skilllevel!);
    }
    expect(levels).toEqual([1, 2, 3, 4, 5]);
    // 1 + 3 + 7 + 10 + 15
    expect(target.talent).toBe(40 - 36);
    expect(upgradeTowerPetSkill(target, 1, catalog)).toEqual({
      isok: PET_REPLY.skillMax,
    });
  });
});

describe("pet calls and packets", () => {
  it("read 190 to 193 as UI_Pet and PetLogic send them", () => {
    expect(parseTowerPetCall({ sCmd: 190, tbParam: { id: 1, TaskId: 3 } })).toEqual({
      command: 190,
      template: 1,
      taskId: 3,
    });
    expect(parseTowerPetCall({ sCmd: 191, tbParam: { petID: 30001 } })).toEqual({
      command: 191,
      guid: 30001,
    });
    expect(
      parseTowerPetCall({ sCmd: 192, tbParam: { petID: 30001, index: 2 } }),
    ).toEqual({
      command: 192,
      guid: 30001,
      index: 2,
    });
    expect(
      parseTowerPetCall({ sCmd: 193, tbParam: { petID: 30001, skillID: 4 } }),
    ).toEqual({ command: 193, guid: 30001, skill: 4 });
    expect(parseTowerPetCall({ sCmd: 177, tbParam: {} })).toBeNull();
  });

  it("put each pet in PetUpdateNtf field 1 as gsproto PetInfo", () => {
    const target = pet(1, { level: 3, exp: 7, talent: 2, weapon: 2 });
    target.skills[1]!.level = 4;
    const [info] = decodeFields(makeTowerPetUpdateNotification([target])).filter(
      ({ fieldNumber }) => fieldNumber === 1,
    );
    const fields = decodeFields(info!.value as Buffer);
    const value = (n: number) =>
      Number(fields.find(({ fieldNumber }) => fieldNumber === n)?.value);
    expect([value(1), value(2), value(3), value(4), value(6), value(7)]).toEqual([
      30001, 1, 3, 7, 2, 2,
    ]);
    const skills = fields
      .filter(({ fieldNumber }) => fieldNumber === 5)
      .map(({ value: skill }) =>
        decodeFields(skill as Buffer).map(({ value: number }) => Number(number)),
      );
    expect(skills).toHaveLength(11);
    expect(skills[1]).toEqual([2, 4]);
  });
});

describe("tower pets in the save", () => {
  it("exist after login, reach the login PhoneMsgNtf and restore task 30/3", async () => {
    const { repository } = await fixtures.create();
    const player = await repository.markLogin(account);
    expect(player.towerPets?.map(({ template }) => template)).toEqual([1, 2, 3]);
    expect(task(player, 30, 3)).toBe(towerPetGuid(1));
    const pets = decodeFields(makePhoneMessageNotification(player)).filter(
      ({ fieldNumber }) => fieldNumber === 3,
    );
    expect(pets).toHaveLength(3);
  });

  it("level No.7 up with the player's items and push the changed pet", async () => {
    const { repository } = await fixtures.create({
      setup: (player) => giveStack(player, EXP_SMALL, 3),
    });
    await repository.markLogin(account);
    const result = await repository.handleTowerPetRequest(account, {
      command: 191,
      guid: towerPetGuid(1),
    });
    // 1200: 200 + 280 + 395 = 875 to level 4, 325 of level 4.
    expect(result.response).toEqual({ isok: 1, Level: 4, Exp: 325, TalentPoint: 3 });
    expect(stack(result.player, EXP_SMALL)).toBe(0);
    expect(result.updatedItems).toHaveLength(1);
    expect(result.updatedPets.map(({ level }) => level)).toEqual([4]);
    const missing = await repository.handleTowerPetRequest(account, {
      command: 191,
      guid: towerPetGuid(1),
    });
    expect(missing.response).toEqual({ isok: PET_REPLY.noItems });
    expect(missing.updatedPets).toEqual([]);
  });

  it("send no reply to 190, only the pet and its task", async () => {
    const { repository } = await fixtures.create();
    await repository.markLogin(account);
    const result = await repository.handleTowerPetRequest(account, {
      command: 190,
      template: 2,
      taskId: 7,
    });
    expect(result.response).toBeNull();
    expect(result.updatedPets.map(({ template }) => template)).toEqual([2]);
    expect(task(result.player, 30, 7)).toBe(towerPetGuid(2));
  });
});
