import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { progressModePriceTable } from "../src/game-data/progress-mode-prices.js";

// The client recipe's copy; absent when only server/ is checked out (a server-only check copy).
const file = path.resolve(process.cwd(), "../release/client/progress_mode_prices.json");

describe("progress mode price table of the client recipe", () => {
  it.skipIf(!existsSync(file))(
    "equals release/client/progress_mode_prices.json (npx tsx scripts/progress-mode-prices.ts writes it)",
    () => {
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(progressModePriceTable());
    },
  );

  it("prices Escort Plan at 1280 Earth Coins and a coin-only pack at 0", () => {
    const table = progressModePriceTable();
    expect(table.whale["131"]).toBe(1280);
    expect(Object.values(table.whale)).toContain(0);
    expect(table.unsold).not.toContain(131);
  });
});
