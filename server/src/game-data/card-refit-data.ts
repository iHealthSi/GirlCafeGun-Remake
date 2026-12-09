/**
 * Character card refit (LuaCall 8 Card_Refit) and card sync rate.
 *
 * The refit checks, the collection mark and the sync gain from spent vigour are
 * adapted from SssjServer CardFeature.OnRefit, CardRefitCollection and
 * CardSynchronization (MIT, (c) 2025 luoxiadesu; repos/sssj-new branch
 * steve-1130). See LICENSES/SssjServer-MIT.txt.
 *
 * Client contract (0.1.3 Lua):
 * - UI_CardMain:ConfirmRefit sends {guid, refitNum}: refitNum is the step,
 *   RefitNum + 1. The button works only with sync >= RefitSync<step>, the
 *   step's items and currency, and its MissionId done (UI_CardMain.lua:2625).
 * - LuaCall.lua Card_Refit: only {ok = true} calls UI_CardMain:ReceiveUpResult,
 *   which reads the card again; the item update must come first.
 * - CardCommon:GetMaxRefitNum: the steps before the first empty RefitItem<n>.
 * - CardCommon:GetCardRefitInfo: no refit before the row's UnlockTime.
 * - CardCommon:GetSyncState: the SyncAdd thresholds the sync rate reached.
 * - CardCommon:HasRefitMax: task group 71 (94 for link girls), task id/30, bit
 *   id%30 with id = girl*10000 + P*10 + L (the card album reads it).
 * - The sync rate is in 1/1000 %: UI_CardMain shows SyncRate / 1000 as a
 *   percentage and RefitSync4 = 100000 is 100%.
 * - ItemInfo field 18 is syncrate, field 19 refitnum (the C# build's
 *   gsproto_ItemInfo.cs).
 *
 * The refit gate missions (MissionId<n>) are Mission/AchievementOther.txt rows
 * of task group 18. MissionManager:CheckInfoState reads their stored progress,
 * so cardRefitGateActivity keeps it, as the event pages do for theirs.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { ActivityHandler } from "../activities/activity-engine.js";
import type { DomainEvent } from "../activities/domain-events.js";
import {
  ACTIVITY_ACHIEVEMENT_TASK_GROUP,
  ActivityAchievementCatalog,
  type ActivityAchievementPlayer,
  type AchievementConfig,
  addAchievementCount,
  countedAchievementIncrement,
  parseActivityDate,
  playerAchievementSources,
  prerequisiteMet,
  projectAchievementProgress,
} from "./activity-achievement-data.js";

export const LUA_COMMAND_CARD_REFIT = 8;
/** CardCommon.nTaskRefitGroup and nTaskRefitGroupEx. */
export const REFIT_TASK_GROUP = 71;
export const REFIT_LINK_TASK_GROUP = 94;
/** GirlConfig.NormalEndGirlId, LinkGirlId and LinkEndGirlId. */
const NORMAL_END_GIRL_ID = 32;
const LINK_GIRL_ID = 200;
const LINK_END_GIRL_ID = 232;
const MAX_STEPS = 5;
export const CARD_REFIT_GATE_ACTIVITY_ID = "card-refit-gates";

export interface CardIdentity {
  genre: number;
  detail: number;
  particular: number;
  templateLevel: number;
}

export interface CardRefitItem extends CardIdentity {
  count: number;
}

export interface CardRefitStep {
  step: number;
  /** AchievementOther id that must be done first; 0 = none. */
  missionId: number;
  /** Sync rate (1/1000 %) the step needs. */
  requiredSync: number;
  items: readonly CardRefitItem[];
  currencyId: number;
  currencyCount: number;
}

export interface CardRefitRow extends CardIdentity {
  /** Sync rate gained per vigour spent in a won fight (Vigour2Sync). */
  vigourToSync: number;
  /** First value of each SyncAdd group. */
  syncThresholds: readonly number[];
  /** Seconds; the card cannot be refitted before. 0 = always. */
  unlockTime: number;
  /** Only the steps that have items (CardCommon:GetMaxRefitNum). */
  steps: readonly CardRefitStep[];
}

function cardKey(card: CardIdentity): string {
  return `${card.genre}:${card.detail}:${card.particular}:${card.templateLevel}`;
}

function integer(value: string | undefined, label: string): number {
  const text = (value ?? "").trim();
  if (text === "") return 0;
  const parsed = Number(text);
  if (!Number.isSafeInteger(parsed)) throw new Error(`Invalid card refit ${label}`);
  return parsed;
}

function parseItems(text: string | undefined): CardRefitItem[] {
  const body = (text ?? "").trim().replace(/^\[/, "").replace(/\]$/, "");
  if (!body) return [];
  return body.split(",").map((entry) => {
    const values = entry.split("-").map(Number);
    if (values.length !== 5 || !values.every((n) => Number.isSafeInteger(n) && n > 0))
      throw new Error("Invalid card refit item");
    const [genre, detail, particular, templateLevel, count] = values as [
      number,
      number,
      number,
      number,
      number,
    ];
    return { genre, detail, particular, templateLevel, count };
  });
}

function parseThresholds(text: string | undefined): number[] {
  return [...(text ?? "").matchAll(/\[\s*(\d+)/g)].map((match) => Number(match[1]));
}

function tableRows(text: string): { header: Map<string, number>; rows: string[][] } {
  const lines = text.split(/\r?\n/);
  const names = (lines[2] ?? "").split("\t").map((name) => name.trim());
  const header = new Map(names.map((name, index) => [name, index]));
  const rows = lines
    .slice(3)
    .map((line) => line.split("\t"))
    .filter((values) => values.some((value) => value.trim() !== ""));
  return { header, rows };
}

function column(
  header: ReadonlyMap<string, number>,
  values: readonly string[],
  name: string,
): string | undefined {
  const index = header.get(name);
  if (index === undefined) throw new Error(`Card refit table lacks column ${name}`);
  return values[index];
}

interface CostRow {
  items: CardRefitItem[];
  currencyId: number;
  currencyCount: number;
}

/** Item/CardRefit.txt with Item/CardRefitCost.txt, parsed once. */
export class CardRefitCatalog {
  readonly #rows = new Map<string, CardRefitRow>();
  private constructor() {}

  static load(refitText: string, costText: string): CardRefitCatalog {
    const costs = new Map<number, CostRow[]>();
    const cost = tableRows(costText);
    for (const values of cost.rows) {
      const type = integer(column(cost.header, values, "Type"), "cost type");
      if (type <= 0) continue;
      const steps: CostRow[] = [];
      for (let n = 1; n <= MAX_STEPS; n++) {
        steps.push({
          items: parseItems(column(cost.header, values, `RefitItem${n}`)),
          currencyId: integer(
            column(cost.header, values, `CurrencyId${n}`),
            "currency",
          ),
          currencyCount: integer(
            column(cost.header, values, `CurrencyCount${n}`),
            "currency count",
          ),
        });
      }
      costs.set(type, steps);
    }

    const result = new CardRefitCatalog();
    const refit = tableRows(refitText);
    for (const values of refit.rows) {
      const read = (name: string) => column(refit.header, values, name);
      const card: CardIdentity = {
        genre: integer(read("Genre"), "genre"),
        detail: integer(read("Detail"), "detail"),
        particular: integer(read("Particular"), "particular"),
        templateLevel: integer(read("Level"), "level"),
      };
      if (card.genre <= 0) continue;
      const costSteps = costs.get(integer(read("CostType"), "cost type"));
      if (!costSteps) throw new Error(`Card refit row ${cardKey(card)} has no cost`);
      const steps: CardRefitStep[] = [];
      for (let n = 1; n <= MAX_STEPS; n++) {
        const stepCost = costSteps[n - 1]!;
        if (stepCost.items.length === 0) break;
        steps.push({
          step: n,
          missionId: integer(read(`MissionId${n}`), "mission"),
          requiredSync: integer(read(`RefitSync${n}`), "sync"),
          ...stepCost,
        });
      }
      if (result.#rows.has(cardKey(card)))
        throw new Error(`Duplicate card refit row ${cardKey(card)}`);
      result.#rows.set(cardKey(card), {
        ...card,
        vigourToSync: integer(read("Vigour2Sync"), "vigour to sync"),
        syncThresholds: parseThresholds(read("SyncAdd")),
        unlockTime: parseActivityDate(read("UnlockTime")),
        steps,
      });
    }
    return result;
  }

  static loadDefault(): CardRefitCatalog {
    const read = (name: string) =>
      readFileSync(path.resolve("resources/card", name), "utf8");
    return (defaultCatalog ??= CardRefitCatalog.load(
      read("cardrefit.txt"),
      read("cardrefitcost.txt"),
    ));
  }

  /** The row of a card; null when it has none or, given `nowSeconds`, before UnlockTime. */
  row(card: CardIdentity, nowSeconds?: number): CardRefitRow | null {
    const row = this.#rows.get(cardKey(card)) ?? null;
    if (!row || card.genre !== 1) return null;
    if (nowSeconds !== undefined && nowSeconds < row.unlockTime) return null;
    return row;
  }

  rows(): readonly CardRefitRow[] {
    return [...this.#rows.values()];
  }

  /** Every MissionId<n> of a refit step. */
  missionIds(): number[] {
    const ids = new Set<number>();
    for (const row of this.#rows.values())
      for (const step of row.steps) if (step.missionId > 0) ids.add(step.missionId);
    return [...ids].sort((left, right) => left - right);
  }
}
let defaultCatalog: CardRefitCatalog | null = null;

/** The highest sync rate a card can reach: its last step's or SyncAdd's need. */
export function syncCap(row: CardRefitRow): number {
  return Math.max(
    0,
    ...row.steps.map((step) => step.requiredSync),
    ...row.syncThresholds,
  );
}

/** CardCommon:GetSyncState: how many SyncAdd thresholds the sync rate reached. */
export function syncState(row: CardRefitRow, syncRate: number): number {
  const index = row.syncThresholds.findIndex((threshold) => syncRate < threshold);
  return index === -1 ? row.syncThresholds.length : index;
}

/**
 * FormationCommon.ComputePowerValue, main card: + 55 per refit step and + 25
 * per sync state.
 */
export function refitPower(
  card: CardIdentity & { refitNum?: number; syncRate?: number },
  catalog: CardRefitCatalog = CardRefitCatalog.loadDefault(),
): number {
  const row = catalog.row(card);
  if (!row) return 0;
  return 55 * (card.refitNum ?? 0) + 25 * syncState(row, card.syncRate ?? 0);
}

export interface SyncCard extends CardIdentity {
  guid: number;
  count: number;
  syncRate?: number;
}

/**
 * Raises the sync rate of the refit cards among `cardGuids` by
 * vigour x Vigour2Sync, up to the card's cap. Returns the changed guids.
 *
 * [INFER] When the original server added sync: CardRefit.txt names the column
 * "vigour to sync rate ratio (per 100,000)" and UI_MissionSuccess shows each
 * refit card's sync rate with "+x%" since the fight began. As in SssjServer
 * CardSynchronization.ApplyVictory, a won chapter or bounty fight adds the
 * vigour it cost.
 */
export function raiseCardSync(
  inventory: SyncCard[],
  cardGuids: readonly number[],
  vigour: number,
  catalog: CardRefitCatalog = CardRefitCatalog.loadDefault(),
): number[] {
  if (!(vigour > 0) || !Number.isSafeInteger(vigour)) return [];
  const changed: number[] = [];
  for (const guid of new Set(cardGuids)) {
    const card = inventory.find((entry) => entry.guid === guid && entry.count > 0);
    if (!card) continue;
    const row = catalog.row(card);
    if (!row || row.vigourToSync <= 0 || row.steps.length === 0) continue;
    const cap = syncCap(row);
    const before = card.syncRate ?? 0;
    if (before >= cap) continue;
    card.syncRate = Math.min(cap, before + vigour * row.vigourToSync);
    changed.push(guid);
  }
  return changed;
}

/** The task value bit CardCommon:HasRefitMax reads for a card; null for no girl. */
export function refitCollectionTask(
  card: CardIdentity,
): { taskId: string; mask: number } | null {
  const link = card.detail > LINK_GIRL_ID && card.detail <= LINK_END_GIRL_ID;
  if (!link && !(card.detail > 0 && card.detail <= NORMAL_END_GIRL_ID)) return null;
  const girl = link ? card.detail - LINK_GIRL_ID : card.detail;
  const id = girl * 10_000 + card.particular * 10 + card.templateLevel;
  const key = Math.floor(id / 30);
  if (key > 0xffff) return null;
  const group = link ? REFIT_LINK_TASK_GROUP : REFIT_TASK_GROUP;
  return { taskId: String((group << 16) | key), mask: 2 ** (id % 30) };
}

export function parseCardRefitRequest(
  parameters: unknown,
): { guid: number; step: number } | null {
  if (typeof parameters !== "object" || parameters === null) return null;
  const envelope = parameters as Record<string, unknown>;
  const value =
    typeof envelope.tbParam === "object" && envelope.tbParam !== null
      ? (envelope.tbParam as Record<string, unknown>)
      : envelope;
  const guid = Number(value.guid);
  const step = Number(value.refitNum);
  if (!Number.isSafeInteger(guid) || guid <= 0) return null;
  if (!Number.isSafeInteger(step) || step <= 0 || step > MAX_STEPS) return null;
  return { guid, step };
}

export class CardRefitError extends Error {
  constructor(
    readonly reason: string,
    readonly guid = 0,
  ) {
    super(`Card refit rejected: ${reason}`);
    this.name = "CardRefitError";
  }
}

function gateConfigs(catalog: ActivityAchievementCatalog): AchievementConfig[] {
  return CardRefitCatalog.loadDefault()
    .missionIds()
    .map((id) => catalog.achievement(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id))
    .filter((config): config is AchievementConfig => config !== null);
}

function projectGates(player: ActivityAchievementPlayer): void {
  const sources = playerAchievementSources(player);
  for (const config of gateConfigs(ActivityAchievementCatalog.loadDefault()))
    projectAchievementProgress(player, config, sources);
}

/**
 * Keeps the progress of the refit gate missions: the state ones (1 commander
 * level, 135 affection, 172 cards at a level) from the save, the counted ones
 * (173 bounty clears with the card, 174 trainings, 175 head pats) from events.
 * AchieveType.txt: 174 and 175 count only after the previous mission is done.
 */
export const cardRefitGateActivity: ActivityHandler<ActivityAchievementPlayer> = {
  id: CARD_REFIT_GATE_ACTIVITY_ID,
  revision: 1,
  subscriptions: [
    "player.level_changed",
    "girl.affection_changed",
    "card.progressed",
    "bounty.cleared",
    "girl.training_finished",
    "girl.head_patted",
  ],
  reconcile(player) {
    projectGates(player);
  },
  onEvent(player, event: DomainEvent) {
    const catalog = ActivityAchievementCatalog.loadDefault();
    // Decide every mission's share before any count changes, so one action
    // never finishes a mission and also counts for the next one.
    const counts = gateConfigs(catalog)
      .filter((config) => prerequisiteMet(player, catalog, config))
      .map((config) => [config, countedAchievementIncrement(config, event)] as const);
    for (const [config, increment] of counts)
      addAchievementCount(player, config, increment);
    projectGates(player);
  },
};
