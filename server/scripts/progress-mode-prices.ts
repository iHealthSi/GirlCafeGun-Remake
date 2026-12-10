/**
 * Writes release/client/progress_mode_prices.json, the price table that
 * release/client/patch_progress_mode.py puts into the client's IBLogic.lua:
 * - whale: PurchaseIBShop id -> Earth Coins (progress-mode-data.ts whalePrice), for
 *   every real-money pack that Whale sells, Escort Plan packs included;
 * - unsold: real-money packs that this server cannot grant in any mode.
 *
 *   npx tsx scripts/progress-mode-prices.ts [--check]
 *
 * --check exits 1 when the file differs (test/progress-mode-prices.test.ts runs the same comparison).
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { progressModePriceTable } from "../src/game-data/progress-mode-prices.js";

const target = path.resolve(
  process.cwd(),
  "../release/client/progress_mode_prices.json",
);
const text = `${JSON.stringify(progressModePriceTable(), null, 1)}\n`;
if (process.argv.includes("--check")) {
  const old = readFileSync(target, "utf8");
  if (old !== text) {
    console.error(
      `${target} is out of date: run npx tsx scripts/progress-mode-prices.ts`,
    );
    process.exit(1);
  }
  console.log("up to date");
} else {
  writeFileSync(target, text);
  console.log(`wrote ${target}`);
}
