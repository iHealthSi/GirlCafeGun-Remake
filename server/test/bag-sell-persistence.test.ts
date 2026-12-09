import { rm } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { BagSellError } from "../src/game-data/bag-sell-data.js";
import type { Logger } from "../src/logger.js";
import { JsonStore } from "../src/persistence/json-store.js";
import {
  makeInitialState,
  PlayerRepository,
  type InventoryEntryState,
} from "../src/persistence/player-repository.js";
import { mkdtemp } from "./helpers/temp.js";

const logger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  async close() {},
};
const account = "bag-sell-fixture";
const defaults = {
  name: "",
  level: 1,
  exp: 0,
  fightPower: 0,
  serverZone: 8,
  firstLevelComplete: false,
};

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

async function fixture(
  inventory: InventoryEntryState[],
  run: (ctx: {
    store: JsonStore<ReturnType<typeof makeInitialState>>;
    repository: PlayerRepository;
  }) => Promise<void>,
) {
  const dir = await mkdtemp(path.resolve("../release/work/bag-sell-tests-"));
  const store = new JsonStore({
    filePath: path.join(dir, "state.json"),
    initialState: makeInitialState(),
    logger,
  });
  try {
    await store.initialize();
    const repository = new PlayerRepository({ store, defaults, logger });
    await repository.getOrCreate(account);
    await store.update((state) => {
      const player = state.players[account]!;
      player.inventory = inventory;
      player.formations = [];
      player.money = [{ id: 2, count: 1_000 }];
    });
    await run({ store, repository });
  } finally {
    await store.flush();
    await rm(dir, { recursive: true, force: true });
  }
}

async function rejection(promise: Promise<unknown>): Promise<BagSellError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(BagSellError);
  return error as BagSellError;
}

describe("bag sell persistence", () => {
  it("refuses a module that a team uses and keeps everything", async () => {
    await fixture([entry(10, [3, 1, 2, 1])], async ({ store, repository }) => {
      await store.update((state) => {
        state.players[account]!.formations = [
          {
            id: 1,
            title: "",
            fightCards: [
              {
                mainCardGuid: 0,
                secondaryCardGuids: [],
                usedCardGuid: 0,
                weaponGuid: 0,
                runeItemGuids: [10, 0, 0, 0],
              },
            ],
          },
        ];
      });
      const before = store.snapshot();
      const error = await rejection(
        repository.sellBagItems(account, { command: 32, guids: [10] }),
      );
      expect(error.reason).toBe("item_equipped");
      expect(error.clientError).toBe(20016);
      expect(store.snapshot()).toEqual(before);
    });
  });

  it("rejects the whole module list when one module is missing", async () => {
    await fixture([entry(10, [3, 1, 2, 1])], async ({ store, repository }) => {
      const before = store.snapshot();
      const error = await rejection(
        repository.sellBagItems(account, { command: 32, guids: [10, 11] }),
      );
      expect(error.reason).toBe("item_not_owned");
      expect(store.snapshot()).toEqual(before);
    });
  });

  it("sells by template from the oldest unlocked stacks first and skips locked ones", async () => {
    await fixture(
      [
        entry(20, [5, 1, 1, 2], 2, { createTime: 5 }),
        entry(21, [5, 1, 1, 2], 4, { createTime: 3 }),
        entry(22, [5, 1, 1, 2], 9, { createTime: 1, lockOn: 1 }),
      ],
      async ({ repository }) => {
        const result = await repository.sellBagItems(account, {
          command: 25,
          items: [{ gdpl: [5, 1, 1, 2], count: 5 }],
        });
        expect(result.gold).toBe(4_500);
        expect(result.itemList).toEqual([]);
        const counts = Object.fromEntries(
          result.player.inventory
            .filter((item) => item.genre === 5)
            .map((item) => [item.guid, item.count]),
        );
        expect(counts).toEqual({ 20: 1, 21: 0, 22: 9 });
        expect(result.updatedMoney).toEqual([{ id: 2, count: 5_500 }]);
      },
    );
  });

  it("names the lock when only locked stacks could cover a template sale", async () => {
    await fixture(
      [entry(22, [5, 1, 1, 2], 9, { lockOn: 1 })],
      async ({ store, repository }) => {
        const before = store.snapshot();
        const error = await rejection(
          repository.sellBagItems(account, {
            command: 25,
            items: [{ gdpl: [5, 1, 1, 2], count: 1 }],
          }),
        );
        expect(error.reason).toBe("item_locked");
        expect(store.snapshot()).toEqual(before);
      },
    );
  });

  it("refuses a Stuff-tab request for an item the Stuff tab does not list", async () => {
    await fixture([entry(30, [7, 8, 1, 4], 3)], async ({ store, repository }) => {
      const before = store.snapshot();
      const error = await rejection(
        repository.sellBagItems(account, {
          command: 26,
          items: [{ guid: 30, count: 1 }],
        }),
      );
      expect(error.reason).toBe("not_sellable");
      expect(store.snapshot()).toEqual(before);
    });
  });

  it("writes a Stuff-tab sale and its Dalton precursor to the save", async () => {
    await fixture([entry(40, [7, 2, 5, 3], 2)], async ({ store, repository }) => {
      const result = await repository.sellBagItems(account, {
        command: 26,
        items: [{ guid: 40, count: 2 }],
      });
      expect(result.itemList).toEqual([[15, 38, 1, 1, 50]]);
      await store.flush();
      const saved = store.snapshot().players[account]!;
      expect(saved.inventory.find((item) => item.guid === 40)!.count).toBe(0);
      expect(saved.money.find((money) => money.id === 22)!.count).toBe(50);
    });
  });
});
