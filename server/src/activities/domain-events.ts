export interface LevelClearedEvent {
  type: "level.cleared";
  chapter: number;
  index: number;
  difficulty: number;
  stars: number;
  firstClear: boolean;
  /** True for a story level, which is read rather than fought. */
  story?: boolean;
  /** True when a helper (AssistId above 0) fought along: AchieveType 109 counts it. */
  assisted?: boolean;
  /** The girls of the cards that fought (a card's detail is its girl); omitted when unknown. */
  girlIds?: readonly number[];
}

export interface PlayerLevelChangedEvent {
  type: "player.level_changed";
  level: number;
}

/** A character card gained a level or a limit break. */
export interface CardProgressedEvent {
  type: "card.progressed";
  guid: number;
  level: number;
  breakLevel: number;
}

export interface GirlAffectionChangedEvent {
  type: "girl.affection_changed";
  girlId: number;
  level: number;
}

export interface GirlGiftSentEvent {
  type: "girl.gift_sent";
  girlId: number;
  count: number;
}

/** A girl trained; `trainingId` is the training type (1 = 1 hour ... 4 = 8 hours). */
export interface GirlTrainingFinishedEvent {
  type: "girl.training_finished";
  girlId: number;
  trainingId: number;
}

/** A successful head pat, also when the girl is at the affection cap. */
export interface GirlHeadPattedEvent {
  type: "girl.head_patted";
  girlId: number;
}

/** A won, non-story stage of an event tower. */
export interface TowerClearedEvent {
  type: "tower.cleared";
  activityType: number;
  girlIds?: readonly number[];
  /** The event's period (期数) as the missions name it; omitted when unknown. */
  period?: number;
  /** The event page (ActivityList id) of the event played: its own missions only (PAGE_BOUND_TYPES). */
  page?: number;
  levelId?: number;
  /** True for an SP (challenge) stage, false for an Act stage; omitted when unknown. */
  sp?: boolean;
  /** From the result's tbKillMonster, when the client sent it. */
  seconds?: number;
  kills?: number;
  fainted?: number;
  dashes?: number;
}

/** Free and paid diamonds (money 3 and 12) left the wallet. */
export interface DiamondsSpentEvent {
  type: "diamonds.spent";
  amount: number;
  /** The diamond price a gacha ticket stood in for (type 149 counts it, type 90 does not). */
  ticket?: boolean;
}

export interface VigourSpentEvent {
  type: "vigour.spent";
  amount: number;
}

export interface BountyClearedEvent {
  type: "bounty.cleared";
  activityId: number;
  difficulty: number;
  girlIds?: readonly number[];
  /** The team's main cards as the fight began (type 173 reads the refit step). */
  cards?: readonly {
    genre: number;
    detail: number;
    particular: number;
    templateLevel: number;
    refitNum: number;
  }[];
}

export interface CoffeeSoldEvent {
  type: "coffee.sold";
  count: number;
}

export interface WeaponBrokenEvent {
  type: "weapon.broken";
  guid: number;
  breakLevel: number;
}

export interface CafeLevelChangedEvent {
  type: "cafe.level_changed";
  level: number;
}

/** The furniture placed in the cafe and rest rooms changed the comfort. */
export interface CafeComfortChangedEvent {
  type: "cafe.comfort_changed";
  comfort: number;
}

/** Furniture pieces bought in the furniture shop (shop 40001). */
export interface CafeFurnitureBoughtEvent {
  type: "cafe.furniture_bought";
  count: number;
}

export interface WeaponEnhancedEvent {
  type: "weapon.enhanced";
  guid: number;
  level: number;
}

export interface FormationUpdatedEvent {
  type: "formation.updated";
  formationId: number;
  hasEquippedWeapon: boolean;
}

export interface FightPowerChangedEvent {
  type: "fight_power.changed";
  value: number;
}

/**
 * Plain mission counters that one action adds to: counter key (see
 * missionCounterKey in activity-achievement-data.ts) to amount.
 */
export interface MissionCountedEvent {
  type: "mission.counted";
  counts: Readonly<Record<string, number>>;
  /** The event page (ActivityList id) of the event played: its own missions only (PAGE_BOUND_TYPES). */
  page?: number;
}

export type DomainEvent =
  | MissionCountedEvent
  | LevelClearedEvent
  | WeaponEnhancedEvent
  | FormationUpdatedEvent
  | FightPowerChangedEvent
  | PlayerLevelChangedEvent
  | CardProgressedEvent
  | GirlAffectionChangedEvent
  | GirlGiftSentEvent
  | GirlTrainingFinishedEvent
  | GirlHeadPattedEvent
  | TowerClearedEvent
  | DiamondsSpentEvent
  | VigourSpentEvent
  | BountyClearedEvent
  | CoffeeSoldEvent
  | WeaponBrokenEvent
  | CafeLevelChangedEvent
  | CafeComfortChangedEvent
  | CafeFurnitureBoughtEvent;

export type DomainEventType = DomainEvent["type"];
