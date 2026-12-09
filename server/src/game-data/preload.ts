import type { Logger } from "../logger.js";
import { ActivityAchievementCatalog } from "./activity-achievement-data.js";
import { AnniversaryCatalog } from "./anniversary-data.js";
import { AutoUseItemCatalog } from "./auto-use-item-data.js";
import { CafeCatalog } from "./cafe-catalog.js";
import { CafePetCatalog } from "./cafe-pet-catalog.js";
import { CardBreakCatalog } from "./card-break-data.js";
import { CharacterCardCatalog } from "./character-card-template-data.js";
import { EventMissionCatalog } from "./event-mission-data.js";
import { EventTowerCatalog } from "./event-tower-data.js";
import { defaultGirlFetterCatalog } from "./girl-fetter-data.js";
import { PromiseCatalog } from "./girl-promise-data.js";
import { itemBoxCatalog } from "./item-box-data.js";
import { NamedTowerCatalog } from "./named-tower-data.js";
import { RikiCodexCatalog } from "./riki-codex-data.js";
import { runeTemplateCatalog } from "./rune-data.js";
import { WeaponBreakthroughCatalog } from "./weapon-breakthrough-data.js";
import { weaponTemplateCatalog } from "./weapon-skill-data.js";
import { GiftPackCatalog } from "./gift-pack-data.js";

export interface GameDataLoader {
  name: string;
  load: () => unknown;
}

export interface GameDataPreloadResult {
  loaded: string[];
  failed: { name: string; reason: string }[];
}

/**
 * Catalogs that read their tables on first use and keep them. The gateway
 * loads the chapter, gacha and shop tables itself when it is created.
 */
export const GAME_DATA_LOADERS: readonly GameDataLoader[] = [
  {
    name: "activity-achievement",
    load: () => ActivityAchievementCatalog.loadDefault(),
  },
  { name: "anniversary", load: () => AnniversaryCatalog.loadDefault() },
  { name: "auto-use-item", load: () => AutoUseItemCatalog.loadDefault() },
  { name: "cafe", load: () => CafeCatalog.loadDefault() },
  { name: "cafe-pet", load: () => CafePetCatalog.loadDefault() },
  { name: "card-break", load: () => CardBreakCatalog.loadDefault() },
  { name: "character-card", load: () => CharacterCardCatalog.loadDefault() },
  { name: "event-mission", load: () => EventMissionCatalog.loadDefault() },
  { name: "event-tower", load: () => EventTowerCatalog.loadDefault() },
  { name: "girl-fetter", load: () => defaultGirlFetterCatalog() },
  { name: "girl-promise", load: () => PromiseCatalog.loadDefault() },
  { name: "item-box", load: () => itemBoxCatalog() },
  { name: "named-tower", load: () => NamedTowerCatalog.loadDefault() },
  { name: "riki-codex", load: () => RikiCodexCatalog.loadDefault() },
  { name: "rune", load: () => runeTemplateCatalog() },
  { name: "weapon-breakthrough", load: () => WeaponBreakthroughCatalog.loadDefault() },
  { name: "weapon-skill", load: () => weaponTemplateCatalog() },
  { name: "gift-pack", load: () => GiftPackCatalog.loadDefault() },
];

/**
 * Loads every catalog once at server start, so no request pays for the disk
 * reads later and a broken table shows in the log at start. A table that is
 * missing or malformed is logged and skipped, not fatal: an update package
 * carries only the resource folders it names, and the rest of the game must
 * still start (runbook P-05).
 */
export function preloadGameData(
  logger: Logger,
  loaders: readonly GameDataLoader[] = GAME_DATA_LOADERS,
): GameDataPreloadResult {
  const startedAt = performance.now();
  const result: GameDataPreloadResult = { loaded: [], failed: [] };
  for (const { name, load } of loaders) {
    try {
      load();
      result.loaded.push(name);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      result.failed.push({ name, reason });
      logger.error("game_data.preload_failed", { name, reason });
    }
  }
  logger.info("game_data.preloaded", {
    loaded: result.loaded.length,
    failed: result.failed.length,
    ms: Math.round(performance.now() - startedAt),
  });
  return result;
}
