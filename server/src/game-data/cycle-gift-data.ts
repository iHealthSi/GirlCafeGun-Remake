/**
 * Cycle gift packs (NormalActivity/CycleGiftList.txt): a pack that pays one
 * award when it is bought and one more award by mail on each of the next days.
 *
 * Model ported from the sssj-new project (LocalPurchaseService.cs, MIT,
 * (c) 2025 luoxiadesu). The table is a byte-exact copy of the 0.1.3 client
 * table (resources/activity/provenance.json).
 *
 * - Day 0 of a cycle holds the award of the purchase (AwardList) and the pack
 *   that sells it (GiftItem: the first four numbers of the shop row's GDPL).
 * - Day 1..N hold the award of each mail.
 * - Save state: ibShop.cycles[cycleId] = { start: dayNumber, sent: n }, and the
 *   task 89/cycleId that CycleGiftLogic reads: bits 0-15 the last day mailed,
 *   bits 16-30 the active count (1 while days are still to come).
 * - The day flips at 04:00 UTC+8, as the other daily resets of the game do.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { BaseAward } from "./chapter-config.js";

export const CYCLE_GIFT_TASK_GROUP = 89;
/** Bit 16 of the task value: the cycle still has days to mail. */
export const CYCLE_GIFT_ACTIVE = 1 << 16;

export interface CycleGiftDay {
  readonly day: number;
  readonly awards: readonly BaseAward[];
}

export interface CycleGift {
  readonly id: number;
  /** Item 14-3-p-l of the shop row that sells this cycle. */
  readonly giftItem: readonly [number, number, number, number] | null;
  /** Day 0: what the purchase pays at once. */
  readonly purchase: readonly BaseAward[];
  /** Day 1..N, ascending. */
  readonly days: readonly CycleGiftDay[];
  readonly maxDay: number;
}

export function makeCycleGiftTaskId(cycleId: number): number {
  return (CYCLE_GIFT_TASK_GROUP << 16) | cycleId;
}

/** Day number of a time: whole days since the epoch, flipping at 04:00 UTC+8 (20:00 UTC). */
export function cycleGiftDayNumber(now: number): number {
  return Math.floor((Math.floor(now / 1000) + 4 * 3600) / 86_400);
}

function parseAwards(text: string): BaseAward[] {
  return [...text.matchAll(/(\d+)-(\d+)-(\d+)-(\d+)-(\d+)/g)].map(
    (match) => match.slice(1, 6).map(Number) as unknown as BaseAward,
  );
}

export class CycleGiftCatalog {
  static #default: CycleGiftCatalog | undefined;
  readonly #cycles = new Map<number, CycleGift>();

  constructor(text: string) {
    const draft = new Map<
      number,
      {
        giftItem: CycleGift["giftItem"];
        purchase: BaseAward[];
        days: CycleGiftDay[];
      }
    >();
    // Row 1 holds the types, row 2 the descriptions, row 3 the column names.
    for (const line of text.split(/\r?\n/).slice(3)) {
      const fields = line.split("\t");
      if (!/^\d+$/.test(fields[0] ?? "") || !/^\d+$/.test(fields[1] ?? "")) continue;
      const id = Number(fields[0]);
      const day = Number(fields[1]);
      const awards = parseAwards(fields[4] ?? "");
      const entry = draft.get(id) ?? { giftItem: null, purchase: [], days: [] };
      draft.set(id, entry);
      if (day === 0) {
        entry.purchase = awards;
        const gift = (fields[5] ?? "").match(/(\d+)-(\d+)-(\d+)-(\d+)/);
        if (gift)
          entry.giftItem = gift.slice(1, 5).map(Number) as [
            number,
            number,
            number,
            number,
          ];
      } else {
        entry.days.push({ day, awards });
      }
    }
    for (const [id, entry] of draft) {
      const days = entry.days.sort((a, b) => a.day - b.day);
      this.#cycles.set(id, {
        id,
        giftItem: entry.giftItem,
        purchase: entry.purchase,
        days,
        maxDay: days.at(-1)?.day ?? 0,
      });
    }
  }

  static loadDefault(): CycleGiftCatalog {
    CycleGiftCatalog.#default ??= new CycleGiftCatalog(
      readFileSync(
        path.resolve(process.cwd(), "resources", "activity/cyclegiftlist.txt"),
        "utf8",
      ),
    );
    return CycleGiftCatalog.#default;
  }

  cycle(id: number): CycleGift | undefined {
    return this.#cycles.get(id);
  }

  /** The cycle that a shop row sells, matched on the first four numbers of its GDPL. */
  forGiftItem(gdpl: readonly number[]): CycleGift | undefined {
    return [...this.#cycles.values()].find(
      ({ giftItem }) => giftItem !== null && giftItem.every((n, i) => n === gdpl[i]),
    );
  }

  cycles(): CycleGift[] {
    return [...this.#cycles.values()];
  }
}
