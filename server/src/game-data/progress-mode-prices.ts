/**
 * The client's price table of the progress modes (release/client/progress_mode_prices.json,
 * written by scripts/progress-mode-prices.ts and checked by test/progress-mode-prices.test.ts).
 */
import { GiftPackCatalog } from "./gift-pack-data.js";
import { whalePrice } from "./progress-mode-data.js";
import { RecruitPlanCatalog } from "./recruit-plan-data.js";

export interface ProgressModePriceTable {
  /** PurchaseIBShop id -> Whale price in Earth Coins (0 = free). */
  whale: Record<string, number>;
  /** Real-money packs this server cannot grant in any mode. */
  unsold: number[];
}

export function progressModePriceTable(
  gifts = GiftPackCatalog.loadDefault(),
  plans = RecruitPlanCatalog.loadDefault(),
): ProgressModePriceTable {
  const whale: Record<string, number> = {};
  const unsold: number[] = [];
  const planPacks = new Map<number, number>();
  for (const plan of plans.plans()) planPacks.set(plan.packId, plan.cost);
  for (const pack of gifts.packs().sort((a, b) => a.id - b.id)) {
    if (planPacks.has(pack.id)) continue;
    if (!pack.contents) {
      unsold.push(pack.id);
      continue;
    }
    if (!pack.ended) whale[String(pack.id)] = whalePrice(pack.cny, pack.earthCoins);
  }
  for (const [packId, cost] of [...planPacks].sort((a, b) => a[0] - b[0]))
    whale[String(packId)] = cost;
  return { whale, unsold };
}
