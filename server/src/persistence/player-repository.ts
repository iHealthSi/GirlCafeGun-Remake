import {
  PromiseCatalog,
  parsePromiseRequest,
  type PromiseGirlData,
  type PromiseTaskConfig,
  type PromiseTaskData,
} from "../game-data/girl-promise-data.js";
import type { AppConfig } from "../config.js";
import {
  ITEM_BOX_MAX_OPEN_PER_REQUEST,
  ITEM_BOX_SELECT_ONCE_IDS,
  ItemBoxCatalog,
  ItemBoxError,
  type ItemBoxOpenRequest,
} from "../game-data/item-box-data.js";
import { isRotationSelectionTaskId } from "../game-data/recruitment-policy.js";
import {
  rotationSelectorCatalog,
  RotationSelectorError,
} from "../game-data/rotation-selector-data.js";
import {
  consumeHeadpatCharge,
  HEADPAT_AFFECTION_EXPERIENCE,
  isHeadpatInteractionType,
  isHeadpatTaskId,
  reconcileHeadpatCharges,
  type HeadpatResponse,
} from "../game-data/headpat-data.js";
import { isClientWritableTaskId } from "../game-data/client-task-policy.js";
import { createDefaultActivityEngine } from "../activities/default-activity-engine.js";
import {
  dueAllowanceDates,
  makeProgressModeTaskId,
  MONEY_YEN,
  PROGRESS_MODE_CODE,
  progressModeOf,
  progressToday,
  type ProgressMode,
  type ProgressState,
  whalePrice,
  YEN_ALLOWANCE,
  YEN_ALLOWANCE_AWARD,
  YEN_ITEM_DETAIL,
  IB_SHOP_ERROR_NOT_ENOUGH_YEN,
  IB_SHOP_ERROR_NOT_IN_MODE,
  WHALE_COINS_PER_CNY,
} from "../game-data/progress-mode-data.js";
import type { DomainEvent } from "../activities/domain-events.js";
import {
  addCardExperience,
  CARD_ERROR_GENERIC,
  CARD_ERROR_IN_FORMATION,
  CARD_ERROR_LOCKED,
  CARD_ERROR_MAXIMUM_BREAK,
  CARD_ERROR_MAXIMUM_LEVEL,
  CARD_ERROR_NOT_ENOUGH,
  CARD_ERROR_NOT_ENOUGH_BREAK_GOLD,
  CARD_ERROR_NOT_ENOUGH_BREAK_ITEMS,
  CARD_ERROR_SKILL_MAXED,
  CARD_EXP_MATERIALS,
  CARD_MAXIMUM_ENHANCE_LEVEL,
  CARD_SKILL_MATERIALS,
  CardEnhancementError,
  type CardEnhancementMaterial,
  type ExpMaterialDefinition,
} from "../game-data/card-enhancement-data.js";
import {
  CardBreakCatalog,
  CardBreakError,
  cardMaximumLevel,
} from "../game-data/card-break-data.js";
import {
  CardRefitCatalog,
  CardRefitError,
  raiseCardSync,
  refitCollectionTask,
} from "../game-data/card-refit-data.js";
import {
  applyCardSkillPoints,
  cardSkillFeedPoints,
  cardSkillPointsRemaining,
} from "../game-data/card-skill-data.js";
import { CharacterCardCatalog } from "../game-data/character-card-template-data.js";
import {
  addMergedAward,
  BOUNTY_DAILY_REWARD_COUNT,
  bountyOperationalDate,
  effectiveBountyEnergyCost,
  makeBountyDailyTaskId,
  makeBountyPassTaskId,
  type BountyEventType,
  type BountyLevelConfig,
} from "../game-data/bounty-data.js";
import { randomInt, randomUUID } from "node:crypto";
import {
  BOSS_RUSH_TASK,
  BOSS_RUSH_TEAMS,
  BUFF_EFFECT,
  BUFF_SLOTS,
  CARD_CHOICES,
  CARD_RESET_VIGOUR,
  CARD_SLOTS,
  CARD_STATE,
  CARD_TASK,
  CARD_TYPE,
  EventTowerCatalog,
  LUA_COMMAND_CARD_ACHIEVE_AWARD,
  LUA_COMMAND_CARD_CHOOSE_CARD,
  LUA_COMMAND_CARD_CHOOSE_DIFF,
  LUA_COMMAND_CARD_CLICK_CARD,
  LUA_COMMAND_CARD_NEXT_STAGE,
  LUA_COMMAND_CARD_RESET,
  LUA_COMMAND_BOSS_RUSH_FORMATION,
  LUA_COMMAND_BOSS_RUSH_RESET,
  LUA_COMMAND_BOSS_RUSH_RESULT,
  LUA_COMMAND_BOSS_RUSH_SELECT,
  LUA_COMMAND_NODE_POINT_REWARD,
  LUA_COMMAND_POND_DRAW,
  LUA_COMMAND_POND_RESET,
  LUA_COMMAND_SWIMWEAR_SCORE_AWARD,
  LUA_COMMAND_SWIMWEAR_SERVER_AWARD,
  LUA_COMMAND_SWIMWEAR_SERVER_SCORE,
  LUA_COMMAND_TOWER_ENTER,
  LUA_COMMAND_TOWER_FAIL,
  LUA_COMMAND_TOWER_GET,
  LUA_COMMAND_TOWER_PASS,
  LUA_COMMAND_UPGRADE_TOWER_SKILL,
  NODE_TASK,
  POND_SIZE,
  SKILL_TASK_OFFSET,
  SWIMWEAR_TASK,
  TOWER_ERROR,
  encodeBuff,
  eventTowerErrorReply,
  makeTowerTaskId,
  pickCardChoices,
  nextLevelRecord,
  pickPondSlot,
  positional,
  readEventTowerRun,
  reachedGoal,
  reportScore,
  rollTowerAwards,
  killBlock,
  TOWER_POINT_ITEMS,
  towerItemTask,
  towerItemWallet,
  whole,
  type CardTowerBuff,
  type CardTowerCard,
  type CardTowerInfo,
  type EventTowerRequest,
  type EventTowerRunState,
  type EventTowerState,
  type TowerInfo,
} from "../game-data/event-tower-data.js";
import {
  LUA_COMMAND_PET_ADD,
  LUA_COMMAND_PET_ADD_EXP,
  LUA_COMMAND_PET_CHANGE_WEAPON,
  LUA_COMMAND_PET_UPGRADE_SKILL,
  PET_REPLY,
  PET_TASK_GROUP,
  TowerPetCatalog,
  addTowerPetExp,
  changeTowerPetWeapon,
  createTowerPet,
  reconcileTowerPets,
  upgradeTowerPetSkill,
  type TowerPet,
  type TowerPetRequest,
} from "../game-data/tower-pet-data.js";
import {
  EventMissionCatalog,
  EVENT_MISSION_GROUP,
  MISSION_COUNTER,
  MISSION_ERROR,
  bumpMission,
  bumpWalletChange,
  missionDay,
  missionState,
  missionTaskValue,
  refreshEventMissions,
  taskKey as missionTaskKey,
  walletSnapshot,
  type EventMissionState,
} from "../game-data/event-mission-data.js";
import {
  ANNIVERSARY_ERROR,
  AnniversaryCatalog,
  BOARD_AWARD,
  BOARD_TASK,
  GRID_TASK,
  GUESS_LOG_ROUNDS,
  GUESS_MATCH_TRIES,
  GUESS_ROUND_SIZE,
  GUESS_TASK,
  LOVE_ITEM,
  MAIN_TASK,
  PUZZLE_TASK,
  anniversaryErrorReply,
  anniversaryReadOnly,
  type AnniversaryRequest,
  type AnniversaryState,
  type DiscoveryMap,
  type GridCell,
  type GuessAward,
  type GuessConfig,
  type PondItem,
} from "../game-data/anniversary-data.js";
import {
  ACTIVITY_TYPE,
  ANNIVERSARY_TASK,
  BOSS_TASK,
  CHESS_TASK,
  CHESS_TEAM_FORMATION,
  CONCERT_STARTED_TASK_ID,
  MUSIC_GAME_TASK,
  BUFF_TASK,
  COOP_MAX_CLEARS,
  COOP_TASK,
  coopMultiClear,
  LINKAGE_TASK,
  MICRO_DIFF_MAX,
  MICRO_TASK,
  MIX_TASK,
  NAMED_ERROR,
  NAMED_FAMILIES,
  NamedTowerCatalog,
  namedLevelKey,
  namedTowerErrorReply,
  namedTowerReadOnly,
  readNamedRun,
  type ChessMap,
  type LinkagePondSlot,
  type NamedFamily,
  type NamedLevel,
  type NamedTowerRequest,
  type NamedTowerState,
} from "../game-data/named-tower-data.js";
import {
  type EventRecord,
  isRecordFamily,
  listEventRecords,
  type RecordFamily,
  selectEventRecord,
} from "../game-data/event-records-data.js";
import {
  characterCardDecompositionReward,
  characterCardFeedValue,
  MAX_CARD_DECOMPOSITION_COUNT,
} from "../game-data/card-decomposition-data.js";
import {
  characterCardModelId,
  isPlayableGirlId,
} from "../game-data/character-card-data.js";
import { weaponRarityOf } from "../game-data/weapon-skill-data.js";
import {
  mutateRune,
  parseRuneRequest,
  reconcileRuneSkills,
  runeProgressionCatalog,
} from "../game-data/rune-progression-data.js";
import {
  BagSellError,
  itemSellPriceCatalog,
  LUA_COMMAND_ITEM_SELL_ITEM,
  LUA_COMMAND_ITEM_SELL_STUFF,
  MONEY_RECYCLE_STUFF,
  RECYCLE_STUFF_ITEM,
  runeSellReward,
  stuffSellReward,
  type BagSellRequest,
} from "../game-data/bag-sell-data.js";
import {
  WeaponBreakthroughCatalog,
  WeaponBreakthroughError,
  isWeaponBreakthroughMaterial,
} from "../game-data/weapon-breakthrough-data.js";
import {
  chooseWeaponCalibration,
  startWeaponCalibration,
} from "../game-data/weapon-calibration-data.js";
import {
  addWeaponExperience,
  sacrificedWeaponValue,
  weaponExperienceMaterial,
  weaponMaximumLevel,
  type WeaponEnhancementMaterial,
} from "../game-data/weapon-enhancement-data.js";
import {
  MAX_WEAPON_DECOMPOSITION_COUNT,
  weaponDecompositionReward,
} from "../game-data/weapon-decomposition-data.js";
import { INITIAL_COFFEE_TASK_VALUES, type CafeCoffee } from "../game-data/cafe-data.js";
import { reconcileStarterCafe } from "../game-data/cafe-starter.js";
import {
  claimDataDrillRewards,
  DataDrillCatalog,
  enterDataDrill,
  exitSaveDataDrill,
  reconcileDataDrill,
  refreshDataDrill,
  settleDataDrill,
  type DataDrillAward,
  type DataDrillOutcome,
  type DataDrillState,
} from "../game-data/data-drill-data.js";
import {
  currentEnergyWindow,
  energyActivityTaskId,
  isEnergyActivityTaskId,
  reconcileEnergyActivity,
  type EnergyActivityState,
} from "../game-data/energy-activity-data.js";
import { CafeCatalog } from "../game-data/cafe-catalog.js";
import {
  RANDOM_EVENT_COOLDOWN_MS,
  pickRandomEvent,
  randomEventAward,
  randomEventRow,
  type RandomEventRow,
} from "../game-data/random-event-data.js";
import { CafePetCatalog } from "../game-data/cafe-pet-catalog.js";
import {
  CafePetRuntime,
  isCafePetTaskId,
  type CafePetState,
  type CafePetRuntimeHooks,
} from "../game-data/cafe-pets.js";
import {
  CAFE_FURNITURE_SHOP_ID,
  CafeFurnitureCommerce,
  materializeCafeFurniture as materializeOwnedCafeFurniture,
  unlockExteriorFurniture,
} from "../game-data/cafe-furniture-commerce.js";
import {
  isNativeFixedHouseObjectId,
  completeHouseRooms,
  HOUSE_ROOM_IDS,
  type HouseChanges,
  type HouseData,
  type HouseRoomState,
  type HouseThemeState,
  type HouseMusicState,
} from "../game-data/house-data.js";
import {
  CafeRuntime,
  CafeOperationError,
  cafeComfort,
  type CafeBusinessState,
  type CafeNotification,
  type CafeRuntimeHooks,
} from "../game-data/cafe-runtime.js";
export { CafeOperationError } from "../game-data/cafe-runtime.js";
import {
  cosmeticOwnerTaskId,
  cosmeticOwnerValue,
  cosmeticShopRow,
  ownsCosmetic,
  reconcileCosmeticShop,
} from "../game-data/cosmetic-shop-data.js";
import { costumePack } from "../game-data/costume-shop-data.js";
import { exteriorPack } from "../game-data/exterior-shop-data.js";
import {
  FREE_GIFT_PACK_AWARD,
  FREE_GIFT_PACK_DAILY_LIMIT,
  FREE_GIFT_PACK_ID,
  FreeIBItemCatalog,
  isPaidEarthCoinItem,
  makeIBItemMonthTaskId,
  makeIBItemTaskId,
  makeIBShopTaskId,
  makeMonthCardTaskId,
  MONTH_CARD_CNY,
  MONTH_CARD_DAYS,
  MONTH_CARD_LIMIT_DAYS,
  MONTH_CARD_DIAMONDS,
  MONTH_CARD_ITEM_ID,
} from "../game-data/ib-shop-data.js";
import {
  goodsOpenNow,
  goodsPos,
  isGroupedPool,
  nextPriceIndex,
  refreshFee,
  rollShelf,
  shopEndTime,
  shopNextRefreshTime,
  shopOpenNow,
  shopOperationalDate,
  shopOperationalWeek,
  shopShelfKey,
  unitPrice,
  unitPrice2,
  type GoodsConfig,
  type ShopCatalog,
  type ShopTabConfig,
} from "../game-data/shop-data.js";
import {
  defaultGirlFetterCatalog,
  GIRL_CARD_STORY_EVENT_OFFSET,
  GIRL_FETTER_EVENT_OFFSET,
  GIRL_MAIN_STORY_OFFSET,
  isGirlMainStoryTaskId,
} from "../game-data/girl-fetter-data.js";
import type {
  Award,
  BaseAward,
  ChapterLevelConfig,
} from "../game-data/chapter-config.js";
import {
  COOP_ERROR_NO_RUN,
  COOP_ERROR_VIGOUR,
  CoopSoloCatalog,
  checkCoopEnter,
  coopBonusTaskId,
  coopDifficultyTaskId,
  coopPassTaskId,
  coopVigour,
  mergeAwards,
  reconcileCoopSoloDay,
  rollCoopAwards,
  type CoopSoloState,
} from "../game-data/coop-solo-data.js";
import {
  COOP_EVENT_GROUP,
  coopEventGoalReward,
  coopEventScore,
  coopEventStory,
  ONLINE_TYPE_3P9C,
  ONLINE_TYPE_RESCUE,
  OnlineEventCatalog,
  onlineEventPass,
  RESCUE_GROUP,
  rescueNodeOf,
} from "../game-data/online-events-data.js";
import {
  chapterStarAward,
  chapterStarClaimedMask,
  chapterStarTaskProgress,
  chapterStarTaskValue,
  chapterTotalStars,
  hasClaimedChapterStarAward,
  makeChapterStarTaskId,
  markChapterStarAwardClaimed,
} from "../game-data/chapter-star-award-data.js";
import {
  dailySignUpOperationalDate,
  dailySignUpReward,
  makeDailySignUpTaskId,
  DAILY_SIGN_UP_MONTH_DIAMOND_TASK,
  DAILY_SIGN_UP_MONTH_ENERGY_TASK,
  DAILY_SIGN_UP_TODAY_TASK,
  DAILY_SIGN_UP_TOTAL_TASK,
  MONTH_CARD_DAILY_DIAMOND_AWARD,
  MONTH_CARD_DAILY_ENERGY_AWARD,
} from "../game-data/daily-sign-up-data.js";
import {
  activeAwardsWithoutBattlePass,
  claimableDailyMissionActiveAwards,
  dailyMission,
  dailyMissionActiveAward,
  dailyMissionActivePoints,
  dailyMissionProgress,
  hasClaimedDailyMission,
  hasClaimedDailyMissionActiveAward,
  incrementDailyMissionProgress,
  isDailyMissionTaskValueId,
  makeDailyMissionTaskId,
  makeDailyMissionTaskValue,
  markDailyMissionActiveAwardClaimed,
  dailyMissionOperationalDate,
  reconcileDailyMissions,
  DAILY_MISSIONS,
  DAILY_MISSION_ACTIVE_POINT_MAX,
  DAILY_MISSION_ACTIVE_POINT_TASK_ID,
  type DailyMissionState,
} from "../game-data/daily-mission-data.js";
import {
  addGirlMissionProgress,
  applyGirlMissionPick,
  currentGirlMission,
  GIRL_MISSION_TASK_KEYS,
  girlMissionRewardText,
  girlMissionTaskKey,
  pickGirlMission,
  type GirlMissionKind,
} from "../game-data/girl-mission-data.js";
import { girlTestClaim, girlTestLevelPass } from "../game-data/girl-test-data.js";
import { AutoUseItemCatalog } from "../game-data/auto-use-item-data.js";
import {
  CARD_GENRE,
  makeProfilePage,
  ownedSlots,
  parseSign,
  parseSlots,
  reconcileProfilePage,
  refillSignChanges,
  renameDiamondCost,
  RENAME_COUNT_TASK_ID,
  SIGN_CHANGES_LEFT_TASK_ID,
  WEAPON_GENRE,
  type ProfilePageState,
} from "../game-data/user-page-data.js";
import {
  changeBackground,
  changeDecorate,
  reconcileMainThemes,
  type OrnamentChange,
} from "../game-data/main-ornament-data.js";
import {
  changeProfileLook,
  type ProfileLookChange,
  type ProfileLookState,
} from "../game-data/look-data.js";
import {
  CLUB_BOSS_COMMANDS,
  clubBossCommand,
  openClubBossStages,
  reconcileClubBoss,
} from "../game-data/club-boss-data.js";
import {
  applyClubAwards,
  changeClubPosition,
  claimClubDailyAward,
  claimClubMission,
  claimClubTier,
  CLUB_CREATE_FEE,
  CLUB_MISSION_ACTIVE_100,
  CLUB_MISSION_BOUNTY,
  CLUB_MISSION_CARD_DRAWS,
  CLUB_MISSION_CLAIM_METHOD,
  CLUB_MISSION_COFFEE,
  CLUB_MISSION_ELITES,
  CLUB_MISSION_GIFTS,
  CLUB_MISSION_KILLS,
  CLUB_MISSION_VIGOUR,
  CLUB_MISSION_WEAPON_DRAWS,
  CLUB_COIN_ITEM_DETAIL,
  ClubError,
  clubLogPayload,
  clubMemberList,
  clubParameters,
  clubPayload,
  clubPrimary,
  createClubState,
  kickClubMember,
  LUA_COMMAND_CLUB_AGREE,
  LUA_COMMAND_CLUB_APPLY,
  LUA_COMMAND_CLUB_APPLY_LIST,
  LUA_COMMAND_CLUB_CANCEL_APPLY,
  LUA_COMMAND_CLUB_CHANGE_POSITION,
  LUA_COMMAND_CLUB_CREATE,
  LUA_COMMAND_CLUB_DAILY_AWARD,
  LUA_COMMAND_CLUB_DISCOVER,
  LUA_COMMAND_CLUB_DISSOLVE,
  LUA_COMMAND_CLUB_FIND,
  LUA_COMMAND_CLUB_HEADER_CHANGE,
  LUA_COMMAND_CLUB_IGNORE,
  LUA_COMMAND_CLUB_INFO,
  LUA_COMMAND_CLUB_KICK,
  LUA_COMMAND_CLUB_LOG,
  LUA_COMMAND_CLUB_MEMBERS,
  LUA_COMMAND_CLUB_MODIFY_APPLY,
  LUA_COMMAND_CLUB_NOTICE,
  LUA_COMMAND_CLUB_QUIT,
  LUA_COMMAND_CLUB_SEND_MAIL,
  MONEY_CLUB_COIN,
  parseCreateClubRequest,
  reconcileClub,
  recordClubMissionProgress,
  requestClubDissolve,
  setClubApplyLevels,
  setClubNotice,
  type ClubSelf,
  type ClubState,
} from "../game-data/club-data.js";
import {
  claimSudokuBoard,
  type SudokuClaimRefusal,
} from "../game-data/birthday-board-claims.js";
import {
  ACHIEVEMENT_TASK_GROUP,
  achievementProgress,
  ACTIVITY_ACHIEVEMENT_TASK_GROUP,
  ActivityAchievementCatalog,
  countOnlineEventMissions,
  hasClaimedAchievement,
  makeAchievementTaskId,
  makeAchievementTaskValue,
  playerAchievementSources,
  missionLimitCounts,
  projectAchievementProgress,
  reconcileEventPageDailies,
  recordItemGain,
  requiredAchievementCount,
} from "../game-data/activity-achievement-data.js";
import {
  EIGHT_DAY_SIGN_UP_REWARDS,
  eightDaySignUpProgress,
  eightDaySignUpReward,
  hasClaimedEightDaySignUpReward,
  makeEightDaySignUpTaskId,
  makeEightDaySignUpTaskValue,
} from "../game-data/eight-day-sign-up-data.js";
import {
  makeRecruitPlanTaskId,
  RecruitPlanCatalog,
  recruitDayFlag,
  recruitPlanBought,
  setRecruitDayFlag,
  type RecruitPlan,
} from "../game-data/recruit-plan-data.js";
import type {
  GachaAward,
  GachaPool,
  GachaRollResult,
  Gdpl,
  Gdpln,
} from "../game-data/gacha-data.js";
import {
  completedGuideMissionCount,
  GUIDE_GIFT_MISSION_ID,
  guideMission,
  guideMissionProgress,
  guideProgressAward,
  hasClaimedGuideMission,
  hasClaimedGuideProgressAward,
  makeGuideMissionTaskValue,
  makeGuideTaskId,
  markGuideProgressAwardClaimed,
  recordGuideGift,
  recordGuideTrainingTypes,
} from "../game-data/guide-mission-data.js";
import { maximumFormationPower } from "../game-data/formation-power-data.js";
import {
  addGirlAffection,
  favoriteGiftSecretIds,
  FIT_LOVE_SECRET_LEVELS,
  girlGiftExperience,
  girlAffectionMaxLevel,
  girlLevelAwardIndex,
  handworkGiftState,
  isFavoriteGift,
  isLinkGirl,
  type GirlAffectionGain,
} from "../game-data/girl-gift-data.js";
import {
  DEFAULT_TRAINING_OUTDOOR_ID,
  getGirlTrainingConfig,
  MAX_CONCURRENT_GIRL_TRAINING,
} from "../game-data/girl-training-data.js";
import { addPlayerExperience } from "../game-data/player-level-data.js";
import {
  ENERGY_EXCHANGE_COUNT_TASK_ID,
  ENERGY_EXCHANGE_TIERS,
  ENERGY_ITEM_VIGOUR_BY_LEVEL,
  GOLD_EXCHANGE_COUNT_TASK_ID,
  GOLD_EXCHANGE_TIERS,
  MAX_GOLD,
  MAX_VIGOUR,
  MONEY_EXCHANGE_ERROR_GOLD_MAX,
  MONEY_EXCHANGE_ERROR_INVALID,
  MONEY_EXCHANGE_ERROR_NONE,
  MONEY_EXCHANGE_ERROR_NO_TIMES,
  MONEY_EXCHANGE_ERROR_NOT_ENOUGH_DIAMOND,
  MONEY_EXCHANGE_ERROR_VIGOUR_MAX,
  MONEY_RIKI_COIN,
  reconcileVigourRecovery,
  VIGOUR_RECOVERY_TIME_TASK_ID,
} from "../game-data/vigour-recovery-data.js";

export {
  ENERGY_EXCHANGE_COUNT_TASK_ID,
  GOLD_EXCHANGE_COUNT_TASK_ID,
  MONEY_RIKI_COIN,
  VIGOUR_RECOVERY_TIME_TASK_ID,
};
import {
  RUNE_GENRE,
  RUNE_SLOT_COUNT,
  runeTemplateCatalog,
} from "../game-data/rune-data.js";
import {
  applyMailAction,
  makeMailbox,
  reconcileWelcomeMail,
  type MailAction,
  type MailboxState,
} from "../game-data/mail-data.js";
import {
  clearedPhoneStages,
  eligiblePhoneTopics,
  loadPhoneEvents,
  normalizePhoneStoryPath,
} from "../game-data/phone-event-data.js";
import {
  getPhoneLetterDefinition,
  isPhoneLetterComplete,
  makePhoneReplyId,
  phoneLetterAffection,
  queueSurplusOpenLetters,
  reconcilePhoneLetterQueue,
  reconcilePhoneLetters,
} from "../game-data/phone-message-data.js";
import {
  applyMomentSelection,
  getMomentDefinition,
  isMomentComplete,
  reconcileMoments,
  type MomentsState,
} from "../game-data/moments-data.js";
import {
  GiftPackCatalog,
  mergeGiftAwards,
  type GiftPack,
} from "../game-data/gift-pack-data.js";
import {
  CycleGiftCatalog,
  CYCLE_GIFT_ACTIVE,
  cycleGiftDayNumber,
  makeCycleGiftTaskId,
} from "../game-data/cycle-gift-data.js";
import {
  markRikiCodex,
  reconcileRikiCodex,
  RikiCodexCatalog,
  RIKI_DARK_SPHERE_GROUP,
  isStageCleared,
  rikiStoryGate,
  RIKI_STORY_MONEY_ID,
  rikiTaskKey,
} from "../game-data/riki-codex-data.js";
import type { Logger } from "../logger.js";
import type { JsonStore } from "./json-store.js";

export const FIRST_LEVEL_TASK_ID = (1 << 16) | 15;
export const MONEY_VIGOUR = 1;
export const MONEY_GOLD = 2;
export const MONEY_COFFEE_COIN = 7;
export const MONEY_DIAMOND = 3;
export const MONEY_CARD_DECOMPOSITION_TOKEN = 10;
export const MONEY_PAY_DIAMOND = 12;
export const MONEY_WEAPON_DECOMPOSITION_TOKEN = 16;
export const MONEY_PAY_GOLD = 17;
export const GACHA_TASK_GROUP = 15;
export const MAIN_GIRL_TASK_ID = (2 << 16) | 2;
export const SAVE_SCHEMA_VERSION = 1 as const;

const GIRL_STATE_TASK_GROUP = 3;
const GIRL_SUIT_TASK_GROUP = 4;
interface CustomGirlOutfit {
  requiredCard: Gdpl;
  stockModelId: number;
}

const CUSTOM_GIRL_OUTFITS = new Map<number, CustomGirlOutfit>([
  [9101, { requiredCard: [1, 7, 13, 4], stockModelId: 13 }], // Nocturne Officer
  [9103, { requiredCard: [1, 27, 1, 1], stockModelId: 1 }], // Neptune
]);
const RETIRED_SILVER_DISCIPLINE_MODEL_ID = 9102;
const GIRL_CARD_TASK_GROUP = 7;
const GIRL_TASK_STRIDE = 2_000;
const GIRL_CAFE_POSITION_OFFSET = 3;
const GIRL_FIGHT_MODEL_OFFSET = 9;
const GIRL_TRAIN_POSITION_OFFSET = 11;
const GIRL_TRAIN_END_TIME_OFFSET = 12;
const GIRL_TRAIN_OUTDOOR_ID_OFFSET = 16;
const GIRL_SECRET_OFFSET = 100;
const GIRL_LEVEL_AWARD_OFFSET = 500;
const LINK_GIRL_ID = 200;
const LINK_GIRL_MIN_ID = 201;
const LINK_GIRL_MAX_ID = 204;

export function makeGachaTaskId(taskId: number): number {
  return (GACHA_TASK_GROUP << 16) | taskId;
}

export interface InventoryEntryState {
  guid: number;
  genre: number;
  detail: number;
  particular: number;
  templateLevel: number;
  count: number;
  createTime: number;
  enhanceLevel: number;
  enhanceExp: number;
  breakLevel: number;
  lockOn: number;
  /** Character cards: sync rate in 1/1000 % (card-refit-data.ts). */
  syncRate?: number;
  /** Character cards: refit steps done (LuaCall 8). */
  refitNum?: number;
  cardSkillLevels?: [number, number, number, number];
  runeSkills?: number[];
  runePendingSkills?: number[];
  /** Weapon calibration: levels of the additional passive slots (default 1). */
  calibrationLevels?: number[];
  /** Weapon calibration: unanswered recast result, shown as skill type 4. */
  calibrationPending?: number[];
}

export type CharacterCardState = InventoryEntryState;
export type InventoryItemState = InventoryEntryState;

const INSTANCE_GENRES = new Set([1, 2, 3, 4]);

export function isCharacterCard(
  entry: InventoryEntryState,
): entry is CharacterCardState {
  return entry.genre === 1;
}

export function isWeapon(entry: InventoryEntryState): boolean {
  return entry.genre === 2;
}

export function isInventoryInstance(entry: InventoryEntryState): boolean {
  return INSTANCE_GENRES.has(entry.genre);
}

export interface MoneyState {
  id: number;
  count: number;
}

export interface GirlState {
  girlId: number;
  level: number;
  exp: number;
  modelId: number;
  moodValue: number;
  vigor: number;
  flag: number;
}

export interface FightCardState {
  mainCardGuid: number;
  secondaryCardGuids: number[];
  usedCardGuid: number;
  weaponGuid: number;
  runeItemGuids: number[];
}

export interface FormationState {
  id: number;
  fightCards: FightCardState[];
  title: string;
}

export interface LevelState {
  id: number;
  star: number;
}

export interface CafeFurnitureState {
  templateId: number;
  objId: number;
  parentId: number;
  roomId: number;
  pose: {
    templateId: number;
    parentTemplateId: number;
    place: number;
    posX: number;
    posY: number;
    rotate: number;
  };
  status: number;
  isNew: boolean;
  bizcount: number;
}

export interface CafeState {
  starterVersion?: number;
  pets?: CafePetState;
  business?: CafeBusinessState;
  rooms?: HouseRoomState[];
  themes?: HouseThemeState[];
  music?: HouseMusicState;
  roomGirlsList?: { girlId: number; modelId: number }[][];
  coffees: CafeCoffee[];
  furniture?: CafeFurnitureState[];
  /** Set once the starting café (NCafeDefautItems) was considered for this profile. */
  defaultFurnitureSeeded?: boolean;
  level?: number;
}

export interface PhoneLetterState {
  topicId: number;
  initiator: number;
  createTime: number;
  replyIds: number[];
  awardClaimed?: boolean;
}

export interface PhoneState {
  letters: PhoneLetterState[];
  letterTitles?: Record<string, string>;
  deletedLetterTopicIds?: number[];
  completedDeletedLetterTopicIds?: number[];
  /** Letters whose trigger is met, in trigger order, waiting until their girl has no letter in progress. */
  queuedLetterTopicIds?: number[];
  storyPaths?: string[];
  moments?: MomentsState;
}

export interface PendingGachaState {
  poolId: number;
  ten: boolean;
  awards: GachaAward[];
  pity: number;
  upPity: number;
  total: number;
}

export interface GachaState {
  pending: PendingGachaState | null;
}

export interface DailySignUpState {
  cycle: string;
  lastOperationalDate: string | null;
}

export interface EightDaySignUpState {
  cumulativeDays: number;
  lastOperationalDate: string | null;
}

export interface BountyState {
  operationalDate: string;
  completionCounts: Record<string, number>;
}

export interface Player {
  account: string;
  roleId: number;
  name: string;
  level: number;
  exp: number;
  fightPower: number;
  serverZone: number;
  registerTime: number;
  lastLoginAt: string | null;
  live2dEnableLevel: number;
  live2dHX: boolean;
  taskValues: Record<string, number>;
  inventory: InventoryEntryState[];
  nextItemGuid: number;
  money: MoneyState[];
  girls: GirlState[];
  formations: FormationState[];
  levels: LevelState[];
  cafe: CafeState;
  phone: PhoneState;
  mail?: MailboxState;
  gacha: GachaState;
  dailyMissions?: DailyMissionState;
  /** Day (04:00 UTC+8) of the daily girl mission pick in tasks (5, 20000) and (5, 20001). */
  girlMission?: { operationalDate: string };
  /** Café random event: the row offered and not yet completed, and when the last one was completed; old saves have none. */
  randomEvent?: { pendingId: number | null; lastAt: number };
  dailySignUp: DailySignUpState;
  energyActivity?: EnergyActivityState;
  /** Data Drill (Challenge tower) season, day and the run in progress. */
  dataDrill?: DataDrillState;
  eightDaySignUp: EightDaySignUpState;
  bounty?: BountyState;
  coopSolo?: CoopSoloState;
  ibShop?: IBShopState;
  /** Progress mode (progress-mode-data.ts); absent until the player picks one. */
  progress?: ProgressState;
  shops?: Record<string, ShopState>;
  promise?: PromiseState;
  /** Card skin, list mark and chat bubble (look-data.ts). */
  profileLook?: ProfileLookState;
  /** The player's own offline club (absent = no club). */
  club?: ClubState;
  /** Set when the player first creates a club: achievement 2050 stays done. */
  clubEverJoined?: boolean;
  /** Club boss season of the claim flags (club-boss-data.ts). */
  clubBossFlagsSeason?: number;
  /** Club boss stage of the claim flags (club-boss-data.ts). */
  clubBossFlagsStage?: number;
  /** The open or last event tower run (resent settlements replay its reply). */
  eventTower?: EventTowerState;
  /** The node towers' partners (No.7 and the others; tower-pet-data.ts), one per Tower.txt PetId. */
  towerPets?: TowerPet[];
  /** The same for the named-field event towers (micro, armed survey, mixed online, buff, linkage, anniversary). */
  namedTower?: NamedTowerState;
  /** Counters behind the concert and anniversary missions (event-mission-data.ts). */
  eventMissions?: EventMissionState;
  /** Lifetime counters that event page missions read as state (activity-achievement-data.ts recordItemGain). */
  missionCounters?: Record<string, number>;
  /** missionDay of the last reset of the event pages' daily missions. */
  eventPageDailyDay?: number;
  /** What the first Anniversary's side games keep outside task values (guess round and record). */
  anniversary?: AnniversaryState;
  headFrame?: number;
  /** Signature and show slots of the profile page (user-page-data.ts). */
  profilePage?: ProfilePageState;
  /** Bought recruit plans by activity id (recruit-plan-data.ts). */
  recruitPlans?: Record<string, RecruitPlanState>;
}

export interface RecruitPlanState {
  /** Game day (dailySignUpOperationalDate) that opened the last plan day. */
  lastOpenDate: string;
}

export interface PersistedState {
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  nextRoleId: number;
  players: Record<string, Player>;
  updatedAt: string | null;
}

export interface TaskChange {
  id: number;
  value: number;
}

export interface ChapterSettlement {
  player: Player;
  energyCost: number;
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
  experienceUpdate: PlayerExperienceUpdate;
}

export interface BountySettlement {
  player: Player;
  energyCost: number;
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
  experienceUpdate: PlayerExperienceUpdate;
}

export interface EventTowerResult {
  player: Player;
  /** The reply body for the client (an error reply when rejected). */
  response: unknown;
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
  experienceUpdate: PlayerExperienceUpdate | null;
  /** Set when the request was refused; the save is unchanged then. */
  rejected: { code: number; reason: string } | null;
  /** Replies the server sends on its own after the answer (the war chess board starts a fight this way). */
  pushes?: { command: number; body: unknown }[];
}

export interface CoopSoloPassSettlement {
  awards: BaseAward[];
  masterExp: number;
  cardExp: number;
  firstClear: boolean;
  dailyApplied: boolean;
  bonusLeft: number;
  energyCost: number;
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
  experienceUpdate: PlayerExperienceUpdate;
}

/** What LuaCall 9602 reports of a solo run (LevelManager:PackKillMonster, nUseTime); 0 when absent. */
export interface CoopSoloStats {
  useTime: number;
  kills: number;
  fainted: number;
  knockedDown: number;
  dashes: number;
  /** Free revives used (nRevive); 0 or 1. */
  revives: number;
}

/** `error` is 0 on success; a refusal carries the client error number. */
export interface CoopSoloResult {
  error: number;
  player: Player;
  tasksChanged: boolean;
  settlement?: CoopSoloPassSettlement;
}

export interface TowerPetResult {
  player: Player;
  /** The LuaCall reply body, or null when the client waits for none (190). */
  response: unknown;
  updatedItems: InventoryItemState[];
  /** Pets to push in PetUpdateNtf (pf 1063). */
  updatedPets: TowerPet[];
  /** Whether task values changed (the pet guid of task 30/tower). */
  taskValuesChanged: boolean;
}

export interface ChapterStarAwardResult {
  player: Player;
  awards: readonly BaseAward[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

export interface PlayerExperienceUpdate {
  previousLevel: number;
  previousExperience: number;
  addedExperience: number;
  level: number;
  experience: number;
  levelsGained: number;
  vigourRecovery: number;
}

export interface GirlAppearanceResult {
  player: Player;
  girl: GirlState;
}

export class CustomGirlOutfitUnavailableError extends Error {
  constructor(modelId: number, reason: string) {
    super("Custom outfit " + modelId + " " + reason);
    this.name = "CustomGirlOutfitUnavailableError";
  }
}

export interface GirlTrainingResult {
  player: Player;
  girlId: number;
  position: number;
  endTime: number;
  outdoorId: number;
}

export interface GirlTrainingEndResult {
  player: Player;
  girl: GirlState;
  girlId: number;
  position: number;
  gold: number;
  updatedMoney: MoneyState[];
  addedExperience: number;
  oldExperience: number;
  newExperience: number;
  oldLevel: number;
  newLevel: number;
  unlockedSecretIds: number[];
  fetterUnlocks: GirlFetterUnlock[];
}

export class GirlTrainingError extends Error {
  constructor(
    readonly reason:
      | "girl_not_owned"
      | "invalid_position"
      | "girl_already_training"
      | "position_occupied"
      | "training_limit"
      | "not_training"
      | "training_not_finished",
    readonly clientError: 5 | 6 = 5,
  ) {
    super(`Girl training error: ${reason}`);
    this.name = "GirlTrainingError";
  }
}

export interface GirlGiftResult {
  player: Player;
  girl: GirlState;
  consumedItem: InventoryItemState;
  girlId: number;
  item: Gdpl;
  count: number;
  loved: boolean;
  activityGift: boolean;
  specialActivityGift: boolean;
  addedExperience: number;
  oldExperience: number;
  newExperience: number;
  oldLevel: number;
  newLevel: number;
  reachedMaxLevel: boolean;
  unlockedSecretIds: number[];
  fetterUnlocks: GirlFetterUnlock[];
  /** Event page achievements moved: the client needs the task values again. */
  achievementsChanged: boolean;
  /** Guide mission 40018 moved: the client needs the task values again. */
  guideMissionsChanged: boolean;
  /** The daily girl mission moved: the client needs the task values again. */
  girlMissionChanged: boolean;
}

export class GirlGiftError extends Error {
  constructor(
    readonly reason:
      | "invalid_request"
      | "gift_not_found"
      | "insufficient_gift"
      | "girl_not_owned"
      | "max_level",
    readonly clientError: 1 | 2 | 3 | 4 = reason === "girl_not_owned"
      ? 3
      : reason === "max_level"
        ? 4
        : reason === "invalid_request"
          ? 1
          : 2,
  ) {
    super(`Girl gift error: ${reason}`);
    this.name = "GirlGiftError";
  }
}

export class GirlLevelAwardError extends Error {
  constructor(readonly reason: "girl_not_owned" | "invalid_level") {
    super(`Girl level award error: ${reason}`);
    this.name = "GirlLevelAwardError";
  }
}

export class GirlViewStoryError extends Error {
  constructor(
    readonly reason:
      "girl_not_owned" | "story_not_found" | "story_locked" | "invalid_request",
  ) {
    super(`Girl view story error: ${reason}`);
    this.name = "GirlViewStoryError";
  }
}

export interface GirlViewStoryResult {
  player: Player;
  awards: BaseAward[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  alreadyRead: boolean;
}

export interface IBShopState {
  operationalDate: string;
  /** Gift packs: the day, week or month that each pack's purchase count belongs to. */
  packPeriods?: Record<string, string>;
  /** Old name of packPeriods (retired currency build); read once at login, then removed. */
  yenPeriods?: Record<string, string>;
  /** Active cycle gifts by cycle id: the day number of the purchase and the days mailed. */
  cycles?: Record<string, { start: number; sent: number }>;
  /** Currency packs (PurchaseIB Type 0): the game month "yyyy-MM" of the last free claim, by row id. */
  monthlyItems?: Record<string, string>;
}

export interface ShopShelfEntry {
  goodsId: number;
  discount: number;
  bought: number;
}

export interface ShopGoodsCounters {
  daily: number;
  week: number;
  total: number;
  shelf: number;
}

export interface ShopState {
  operationalDate: string;
  weekId: string;
  refreshCount: number;
  shelfKey: string | null;
  shelf: ShopShelfEntry[];
  counters: Record<string, ShopGoodsCounters>;
}

export type ShopGoodsListEntry = Record<string, number> & { goodsid: number };

export interface ShopGoodsListResult {
  shopId: number;
  isOpen: boolean;
  refreshCount: number;
  goodsList: ShopGoodsListEntry[];
  /** ShopTab Begin in seconds, 0 when the tab has none; sent as begintime (makeShopGoodsListTbParam). */
  beginTime: number;
  endTime: number;
  /** Next automatic refresh (unix seconds); 0 = the shop does not refresh. */
  nextRefreshTime: number;
}

export class ShopError extends Error {
  constructor(
    readonly reason:
      | "unknown_shop"
      | "shop_closed"
      | "unknown_goods"
      | "not_on_shelf"
      | "limit_reached"
      | "insufficient_funds"
      | "invalid_amount",
    readonly clientErrorKey: string = reason === "limit_reached"
      ? "Error.20075"
      : reason === "insufficient_funds"
        ? "Error.20013"
        : "Error.20074",
  ) {
    super(`shop error: ${reason}`);
    this.name = "ShopError";
  }
}

export interface IBShopFreePackResult {
  player: Player;
  item: InventoryEntryState;
  purchaseCount: number;
}

export interface IBItemFreeResult {
  player: Player;
  updatedMoney: MoneyState[];
  purchaseCount: number;
  monthCardEndTime: number;
  diamonds: number;
}

export interface CostumePackResult {
  player: Player;
  updatedMoney: MoneyState[];
  updatedItems: InventoryEntryState[];
  updatedTaskIds: number[];
}

export interface ExteriorPackResult {
  player: Player;
  contents: BaseAward[];
  updatedMoney: MoneyState[];
  updatedItems: InventoryEntryState[];
  updatedTaskIds: number[];
  /** Template ids of the backyard exteriors that the purchase unlocked. */
  unlockedExteriors: number[];
  /** The new furniture of those exteriors, for ADD_FURNITURE_RSP (the client reads the house only at login). */
  updatedFurniture: CafeFurnitureState[];
}

export interface CosmeticPackResult {
  player: Player;
  updatedMoney: MoneyState[];
  updatedTaskIds: number[];
}

export interface RecruitPlanPurchaseResult {
  player: Player;
  plan: RecruitPlan;
  updatedMoney: MoneyState[];
}

export interface RecruitPlanClaimResult {
  player: Player;
  plan: RecruitPlan;
  days: number[];
  awards: BaseAward[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

export class RecruitPlanError extends Error {
  constructor(readonly reason: "unknown_plan" | "not_bought" | "not_claimable") {
    super(`Recruit plan error: ${reason}`);
    this.name = "RecruitPlanError";
  }
}

export class IBShopError extends Error {
  constructor(
    readonly reason:
      | "unknown_item"
      | "limit_reached"
      | "month_card_active"
      | "insufficient_diamonds"
      | "pack_offline"
      | "level_too_low"
      | "not_enough_yen"
      | "not_in_mode",
    readonly clientError: number = IB_SHOP_CLIENT_ERRORS[reason],
  ) {
    super(`IB shop error: ${reason}`);
    this.name = "IBShopError";
  }
}

const IB_SHOP_CLIENT_ERRORS = {
  unknown_item: 20074,
  limit_reached: 20075,
  month_card_active: 20021,
  insufficient_diamonds: 20013,
  level_too_low: 20079,
  // Stock text "IB item error": the pack cannot be granted by this server.
  pack_offline: 20074,
  // Keys that release/client/patch_progress_mode.py adds to the language table.
  not_enough_yen: IB_SHOP_ERROR_NOT_ENOUGH_YEN,
  not_in_mode: IB_SHOP_ERROR_NOT_IN_MODE,
} as const;

export interface GiftPackResult {
  player: Player;
  pack: GiftPack;
  contents: BaseAward[];
  updatedMoney: MoneyState[];
  updatedItems: InventoryEntryState[];
  purchaseCount: number;
  /** Furniture of the exteriors the pack unlocked, for ADD_FURNITURE_RSP. */
  updatedFurniture: CafeFurnitureState[];
}

export interface FreeIBItemResult {
  player: Player;
  itemId: number;
  /** What the reply lists: the main award and the bonus, equal items added up. */
  awards: BaseAward[];
  updatedMoney: MoneyState[];
  updatedItems: InventoryEntryState[];
  /** Lifetime purchases of the row (task 42/Id), this one included. */
  purchaseCount: number;
  /** Game month of the claim, yyyyMM (task 42/(1000 + Id)). */
  month: number;
}

export interface CardEnhancementResult {
  player: Player;
  card: CharacterCardState;
  consumedItems: InventoryItemState[];
  addedExperience: number;
  addedSkillPoints: number;
  coinCost: number;
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

export interface CardBreakResult {
  player: Player;
  card: CharacterCardState;
  consumedItems: InventoryItemState[];
  coinCost: number;
  updatedMoney: MoneyState[];
}

export type CardRefitResult = CardBreakResult;

export interface ItemLockResult {
  player: Player;
  item: InventoryItemState;
}

export interface CharacterCardDecompositionResult {
  player: Player;
  removedCards: CharacterCardState[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
  itemList: Gdpln[];
  gold: number;
}

export interface WeaponDecompositionResult {
  player: Player;
  removedWeapons: InventoryItemState[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  itemList: Gdpln[];
  gold: number;
}

export interface BagSellResult {
  player: Player;
  removedItems: InventoryItemState[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  itemList: Gdpln[];
  gold: number;
}

export interface WeaponEnhancementResult {
  player: Player;
  weapon: InventoryItemState;
  consumedItems: InventoryItemState[];
  addedExperience: number;
  coinCost: number;
  updatedMoney: MoneyState[];
}

export interface GachaCommitResult {
  player: Player;
  awards: GachaAward[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
  getItem: Gdpln | null;
}

export interface RotationSelectorOpenResult {
  player: Player;
  awards: (number | boolean)[][];
  updatedItems: InventoryItemState[];
  updatedGirls: GirlState[];
}

export interface ItemBoxOpenResult {
  player: Player;
  awards: BaseAward[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

export interface DailySignUpResult {
  player: Player;
  awards: BaseAward[];
  fresh: boolean;
  cumulativeCount: number;
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

export interface EightDaySignUpAwardResult {
  player: Player;
  achievementId: number;
  awards: readonly BaseAward[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

export interface AchievementAwardResult {
  player: Player;
  group: number;
  achievementId: number;
  awards: readonly BaseAward[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

export interface SudokuBoardClaimResult {
  player: Player;
  /** Null when the claim was refused; the save is then unchanged. */
  claimed: { indices: number[]; awards: BaseAward[] } | null;
  refusal: SudokuClaimRefusal | null;
  changedTaskIds: number[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

export interface GuideAwardResult {
  player: Player;
  id: number;
  awards: readonly BaseAward[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

export interface ClubRequestResult {
  player: Player;
  /** The LuaCall tbParam to send; undefined = send no LuaCall reply. */
  response: unknown;
  /** Text key for CallClientTip, or null. */
  tip: string | null;
  /** The club was dissolved by its timer during this request. */
  dissolved: boolean;
  /** Items for the "items received" popup (LuaCall 75 ItemBox_Open); empty = none. */
  rewardBox: BaseAward[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

/** The self row and header of a club reply. */
function clubSelf(player: Player): ClubSelf {
  const mainGirlId = player.taskValues[String(MAIN_GIRL_TASK_ID)] ?? 0;
  return {
    roleId: player.roleId,
    name: player.name,
    level: player.level,
    girlIconId: mainGirlId > 0 ? mainGirlId : (player.girls[0]?.girlId ?? 1),
  };
}

/**
 * Reply of a refused club command (contract: B commands take `{}`, 10012 with a
 * club and 10026 without one take no reply at all).
 */
function clubRefusalResponse(command: number, player: Player): unknown {
  if (command === LUA_COMMAND_CLUB_QUIT && player.club) return undefined;
  if (command === LUA_COMMAND_CLUB_SEND_MAIL && !player.club) return undefined;
  return {};
}

/** Achievement 2050 ("create or join any club", achieveType 106) reaches 1. */
function markClubAchievement(player: Player): void {
  const key = String(makeAchievementTaskId(ACHIEVEMENT_TASK_GROUP, 2_050));
  const value = player.taskValues[key] ?? 0;
  const next = makeAchievementTaskValue(
    Math.max(achievementProgress(value), 1),
    hasClaimedAchievement(value),
  );
  if (next !== value) player.taskValues[key] = next;
}

export interface DailyMissionClaimResult {
  player: Player;
  claimedMissionIds: number[];
  claimedActiveAwardIds: number[];
  activeAwardItems: BaseAward[];
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
}

export class DailyMissionError extends Error {
  constructor(
    readonly reason:
      | "unknown_mission"
      | "unknown_active_award"
      | "not_completed"
      | "already_claimed"
      | "insufficient_active_points"
      | "nothing_to_claim",
  ) {
    super(`Daily mission error: ${reason}`);
    this.name = "DailyMissionError";
  }
}

export class InsufficientVigourError extends Error {
  constructor(
    readonly required: number,
    readonly available: number,
  ) {
    super(`Insufficient vigour: required ${required}, available ${available}`);
    this.name = "InsufficientVigourError";
  }
}

/** A refused event tower request; code is the client's ActivitiesLogic.tbErrorCode. */
export class EventTowerError extends Error {
  constructor(
    readonly code: number,
    readonly reason: string,
  ) {
    super(`Event tower request refused: ${reason}`);
    this.name = "EventTowerError";
  }
}

export class BountySettlementError extends Error {
  constructor(readonly reason: "key_not_owned") {
    super(`Bounty settlement error: ${reason}`);
    this.name = "BountySettlementError";
  }
}

export class InsufficientGoldError extends Error {
  constructor(
    readonly required: number,
    readonly available: number,
  ) {
    super(`Insufficient gold: required ${required}, available ${available}`);
    this.name = "InsufficientGoldError";
  }
}

export class InsufficientGachaCurrencyError extends Error {
  constructor(readonly poolId: number) {
    super(`Insufficient currency for gacha pool ${poolId}`);
    this.name = "InsufficientGachaCurrencyError";
  }
}

export class CharacterCardDecompositionError extends Error {
  constructor(
    readonly reason:
      | "card_not_owned"
      | "card_locked"
      | "card_in_formation"
      | "oath_card"
      | "unknown_rarity"
      | "invalid_request",
    readonly guid: number,
  ) {
    super(`Character card decomposition error: ${reason} (${guid})`);
    this.name = "CharacterCardDecompositionError";
  }
}

export class WeaponDecompositionError extends Error {
  constructor(
    readonly reason:
      | "weapon_not_owned"
      | "weapon_locked"
      | "weapon_equipped"
      | "unknown_rarity"
      | "invalid_request",
    readonly guid: number,
  ) {
    super(`Weapon decomposition error: ${reason} (${guid})`);
    this.name = "WeaponDecompositionError";
  }
}

export class EightDaySignUpError extends Error {
  constructor(
    readonly reason: "unknown_achievement" | "not_completed" | "already_claimed",
  ) {
    super(`Eight-day sign-up error: ${reason}`);
    this.name = "EightDaySignUpError";
  }
}

export class AchievementAwardError extends Error {
  constructor(
    readonly reason:
      | "unknown_achievement"
      | "not_in_activity"
      | "unsupported_award"
      | "no_award"
      | "not_completed"
      | "already_claimed",
  ) {
    super(`Achievement award error: ${reason}`);
    this.name = "AchievementAwardError";
  }
}

export class GuideMissionError extends Error {
  constructor(
    readonly reason:
      | "unknown_mission"
      | "unknown_progress_award"
      | "prerequisite_not_claimed"
      | "not_completed"
      | "already_claimed",
  ) {
    super(`Guide mission error: ${reason}`);
    this.name = "GuideMissionError";
  }
}

export class ChapterStarAwardError extends Error {
  constructor(readonly reason: "unknown_award" | "not_completed" | "already_claimed") {
    super(`Chapter star award error: ${reason}`);
    this.name = "ChapterStarAwardError";
  }
}

interface PlayerRepositoryOptions {
  store: JsonStore<PersistedState>;
  defaults: AppConfig["playerDefaults"];
  logger: Logger;
  welcomeGifts?: boolean;
}

function unixTime(): number {
  return Math.floor(Date.now() / 1000);
}

function makeInitialCafeState(): CafeState {
  return { coffees: [] };
}

function makeInitialPhoneState(): PhoneState {
  return { letters: [] };
}

function reconcilePlayerPhoneEvents(
  player: Player,
  now: number,
  storyPath?: string,
  atLogin = false,
) {
  const letterEvents = loadPhoneEvents("letter");
  const momentEvents = loadPhoneEvents("bbs");
  const phone = player.phone;
  let recordedStory = false;
  if (storyPath) {
    const normalized = normalizePhoneStoryPath(storyPath);
    const configured = [letterEvents, momentEvents].some((events) =>
      events.some(({ conditions }) =>
        conditions.some(
          ({ type, value }) =>
            type === 1 && normalizePhoneStoryPath(value) === normalized,
        ),
      ),
    );
    if (configured && !phone.storyPaths?.includes(normalized)) {
      (phone.storyPaths ??= []).push(normalized);
      recordedStory = true;
    }
  }

  const { added: letters, queued: queuedLetters } = reconcilePhoneLetterQueue(
    phone,
    eligiblePhoneTopics(
      letterEvents,
      player,
      (topicId) => getPhoneLetterDefinition(topicId)?.initiator,
      new Set([
        ...phone.letters.filter(isPhoneLetterComplete).map(({ topicId }) => topicId),
        ...(phone.completedDeletedLetterTopicIds ?? []),
      ]),
      now,
      new Set([
        ...phone.letters.map(({ topicId }) => topicId),
        ...(phone.deletedLetterTopicIds ?? []),
        ...(phone.queuedLetterTopicIds ?? []),
      ]),
    ),
    now,
    { acceptUnclaimed: atLogin, clearedStages: clearedPhoneStages(player) },
  );
  const currentMoments = phone.moments?.topics ?? [];
  const moments = reconcileMoments(
    phone,
    eligiblePhoneTopics(
      momentEvents,
      player,
      (topicId) => getMomentDefinition(topicId)?.initiator,
      new Set(currentMoments.filter(isMomentComplete).map(({ topicId }) => topicId)),
      now,
      new Set([
        ...currentMoments.map(({ topicId }) => topicId),
        ...(phone.moments?.publishableIds ?? []),
      ]),
    ),
    now,
  );
  return { letters, queuedLetters, moments, recordedStory };
}

function makeInitialGachaState(): GachaState {
  return { pending: null };
}

function makeInitialBountyState(now = Date.now()): BountyState {
  return {
    operationalDate: bountyOperationalDate(now),
    completionCounts: {},
  };
}

function reconcileBounty(player: Player, now = Date.now()): void {
  player.bounty ??= makeInitialBountyState(now);
  player.bounty.completionCounts ??= {};
  const operationalDate = bountyOperationalDate(now);
  const dailyReset = player.bounty.operationalDate !== operationalDate;
  if (dailyReset) player.bounty.operationalDate = operationalDate;
  for (const eventType of [1, 2, 4, 5] satisfies BountyEventType[]) {
    const taskId = String(makeBountyDailyTaskId(eventType));
    if (dailyReset || player.taskValues[taskId] === undefined) {
      player.taskValues[taskId] = BOUNTY_DAILY_REWARD_COUNT;
    }
  }
}

/**
 * Starts a new day's count of the free daily gift pack (PurchaseIBShop Id 12).
 * The client checks the count before it sends a claim (IBLogic:DoBuyBox), so a
 * count left at 1 from an earlier day shows "Sold Out" and no claim comes: the
 * reset cannot wait for one. Other fields of `ibShop` are kept.
 */
function reconcileFreeGiftPack(player: Player, now: number): void {
  if (!player.ibShop) return; // never claimed: the count is 0 already
  const operationalDate = bountyOperationalDate(now);
  if (player.ibShop.operationalDate === operationalDate) return;
  player.ibShop = { ...player.ibShop, operationalDate };
  player.taskValues[String(makeIBShopTaskId(FREE_GIFT_PACK_ID))] = 0;
}

function reconcileInventoryLockState(player: Player): void {
  for (const item of player.inventory) {
    item.lockOn = item.lockOn === 1 ? 1 : 0;
  }
}

function reconcileRuneState(player: Player): void {
  for (const item of player.inventory) {
    if (item.genre === RUNE_GENRE && item.enhanceLevel < 1) {
      item.enhanceLevel = 1;
      item.enhanceExp = 0;
    }
  }
  const inventory = new Map(player.inventory.map((item) => [item.guid, item]));
  const catalog = runeTemplateCatalog();
  for (const formation of player.formations) {
    for (const fightCard of formation.fightCards) {
      const oldSlots = fightCard.runeItemGuids;
      const normalized = Array<number>(RUNE_SLOT_COUNT).fill(0);
      for (let index = 0; index < RUNE_SLOT_COUNT; index += 1) {
        const guid = oldSlots[index] ?? 0;
        const item = inventory.get(guid);
        if (item && catalog.acceptsSlot(item, index)) normalized[index] = guid;
      }
      // Earlier saves compressed zero placeholders. Recover those runes by
      // detail, which is the client's canonical 1-based slot number.
      for (const guid of oldSlots) {
        if (guid <= 0 || normalized.includes(guid)) continue;
        const item = inventory.get(guid);
        if (!item || item.genre !== RUNE_GENRE) continue;
        const index = item.detail - 1;
        if (catalog.acceptsSlot(item, index) && normalized[index] === 0) {
          normalized[index] = guid;
        }
      }
      fightCard.runeItemGuids = normalized;
    }
  }
}

function reconcileChapterStarTaskValues(player: Player): void {
  const coordinates = new Set<string>();
  for (const level of player.levels) {
    const chapter = level.id >>> 16;
    const difficulty = level.id & 0xff;
    if (chapter > 0 && (difficulty === 1 || difficulty === 2)) {
      coordinates.add(`${chapter}:${difficulty}`);
    }
  }

  for (const coordinate of coordinates) {
    const [chapter, difficulty] = coordinate.split(":").map(Number);
    const taskId = makeChapterStarTaskId(chapter!, difficulty!);
    const currentValue = player.taskValues[String(taskId)] ?? 0;
    player.taskValues[String(taskId)] = chapterStarTaskValue(
      chapterTotalStars(player.levels, chapter!, difficulty!),
      chapterStarClaimedMask(currentValue),
    );
  }
}

/** Ids that setTaskValues never overwrites, whoever asks. */
function isSkippedTaskWrite(id: number): boolean {
  return (
    isDailyMissionTaskValueId(id) ||
    isRotationSelectionTaskId(id) ||
    isHeadpatTaskId(id) ||
    isGirlMainStoryTaskId(id) ||
    isEnergyActivityTaskId(id) ||
    isCafePetTaskId(id, CafePetCatalog.loadDefault()) ||
    (id >>> 16 === 60 && (id & 0xffff) >= 101 && (id & 0xffff) <= 104)
  );
}

function makeGirlTaskId(group: number, girlId: number, offset: number): number {
  let taskGroup = group;
  let taskGirlId = girlId;
  if (girlId >= LINK_GIRL_MIN_ID && girlId <= LINK_GIRL_MAX_ID) {
    taskGroup =
      group === GIRL_STATE_TASK_GROUP
        ? 90
        : group === GIRL_SUIT_TASK_GROUP
          ? 91
          : group === GIRL_CARD_TASK_GROUP
            ? 92
            : group;
    taskGirlId -= LINK_GIRL_ID;
  }
  return (taskGroup << 16) | ((taskGirlId - 1) * GIRL_TASK_STRIDE + offset);
}

export function girlMainStoryTaskKey(girlId: number): string {
  return String(makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_MAIN_STORY_OFFSET));
}

/**
 * Unlocks the Secret.txt FitLove secrets crossed by an affection level-up
 * (girls 1-16 only; link girls have no level-gated secrets). Returns the
 * newly unlocked secret ids.
 */
function unlockGirlLevelSecrets(
  player: Player,
  girlId: number,
  oldLevel: number,
  newLevel: number,
): number[] {
  const unlocked: number[] = [];
  if (girlId < 1 || girlId > 16) return unlocked;
  for (const { secretId, level } of FIT_LOVE_SECRET_LEVELS) {
    if (level <= oldLevel || level > newLevel) continue;
    const key = String(
      makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_SECRET_OFFSET + secretId - 1),
    );
    if ((player.taskValues[key] ?? 0) === 0) {
      player.taskValues[key] = 1;
      unlocked.push(secretId);
    }
  }
  return unlocked;
}

/**
 * Credits guide missions 40014 and 40018 from what a save still shows: the
 * types of the trainings running now, and marks only a gift can leave (the
 * favourite-gift secrets and promise GiftCount progress). Finished trainings
 * and other gifts from before these missions had a source leave no trace;
 * they count again from the next training or gift.
 */
function reconcileGuideActionMissions(player: Player): void {
  const trainingTypes: number[] = [];
  let gaveGift = false;
  for (const { girlId } of player.girls) {
    const position =
      player.taskValues[
        String(
          makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_POSITION_OFFSET),
        )
      ] ?? 0;
    const training = getGirlTrainingConfig(position);
    if (training) trainingTypes.push(training.type);
    for (const { secretId } of favoriteGiftSecretIds(girlId)) {
      const key = String(
        makeGirlTaskId(
          GIRL_STATE_TASK_GROUP,
          girlId,
          GIRL_SECRET_OFFSET + secretId - 1,
        ),
      );
      if ((player.taskValues[key] ?? 0) !== 0) gaveGift = true;
    }
  }
  if (player.promise) {
    const catalog = PromiseCatalog.loadDefault();
    if (
      Object.values(player.promise.girls).some((girl) =>
        girl.taskdatas.some(
          (task) => task.count > 0 && catalog.task(task.id)?.strtype === "GiftCount",
        ),
      )
    )
      gaveGift = true;
  }
  recordGuideTrainingTypes(player, trainingTypes);
  if (gaveGift) recordGuideGift(player);
}

export interface GirlFetterUnlock {
  girlId: number;
  index: number;
}

// 羁绊支线节点（UI_GirlLove 圆形节点）的第二道解锁门：好感等级与 SubCond
// 附加条件（类型 1 = 通关指定章节关卡）都满足时，把组 3 的 ELevel 任务位
// （偏移 300+index-1）置 1。客户端读该位决定节点是可播放还是只弹条件提示。
function reconcileGirlFetterUnlocks(
  player: Player,
  onlyGirlId?: number,
): GirlFetterUnlock[] {
  const catalog = defaultGirlFetterCatalog();
  const unlocked: GirlFetterUnlock[] = [];
  for (const girl of player.girls) {
    if (onlyGirlId !== undefined && girl.girlId !== onlyGirlId) continue;
    const nodes = catalog.nodes(girl.girlId);
    if (nodes.length === 0) continue;
    for (const node of nodes) {
      if (node.unavailable || girl.level < node.requiredLevel) continue;
      const key = String(
        makeGirlTaskId(
          GIRL_STATE_TASK_GROUP,
          girl.girlId,
          GIRL_FETTER_EVENT_OFFSET + node.index - 1,
        ),
      );
      if ((player.taskValues[key] ?? 0) !== 0) continue;
      if (node.cond) {
        const levelId = makeLevelId(
          node.cond.chapter,
          node.cond.index,
          node.cond.difficulty,
        );
        const cleared = player.levels.some(
          (level) => level.id === levelId && level.star > 0,
        );
        if (!cleared) continue;
      }
      player.taskValues[key] = 1;
      unlocked.push({ girlId: girl.girlId, index: node.index });
    }
    reconcileGirlMainStoryProgress(player, girl.girlId);
  }
  return unlocked;
}

// Older saves contain read ELevel flags but lack the separate main-story cursor.
// Repair it from consecutive completed main chapters without paying any awards.
function reconcileGirlMainStoryProgress(player: Player, girlId: number): number {
  const stories = defaultGirlFetterCatalog().mainStories(girlId);
  const key = String(
    makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_MAIN_STORY_OFFSET),
  );
  if (!stories.length) return player.taskValues[key] ?? 0;
  let completed = 0;
  for (const story of stories) {
    const readKey = String(
      makeGirlTaskId(
        GIRL_STATE_TASK_GROUP,
        girlId,
        GIRL_FETTER_EVENT_OFFSET + story.index - 1,
      ),
    );
    if ((player.taskValues[readKey] ?? 0) < 2) break;
    completed += 1;
  }
  const progress = Math.max(player.taskValues[key] ?? 0, completed);
  if (progress > 0) player.taskValues[key] = progress;
  return progress;
}

function fixGirlModelTaskOffset(modelId: number): number {
  if (!Number.isSafeInteger(modelId) || modelId <= 0) {
    throw new Error(`Invalid girl model id: ${modelId}`);
  }
  if (modelId < 2_000) return modelId;
  if (modelId >= 8_001 && modelId <= 8_003) return modelId - 6_200;
  if (modelId >= 3_000) {
    const suffix = modelId % 100;
    if (suffix <= 29) {
      return suffix + Math.floor(modelId / 1_000) * 30 + 1_500;
    }
  }
  throw new Error(`Invalid girl model id: ${modelId}`);
}

interface GirlRosterReconciliation {
  updatedGirlIds: Set<number>;
  tasksChanged: boolean;
}

function ownsCustomGirlOutfit(
  player: Player,
  girlId: number,
  outfit: CustomGirlOutfit,
): boolean {
  const [genre, detail, particular, templateLevel] = outfit.requiredCard;
  return (
    girlId === detail &&
    player.inventory.some(
      (card) =>
        card.count > 0 &&
        card.genre === genre &&
        card.detail === detail &&
        card.particular === particular &&
        card.templateLevel === templateLevel,
    )
  );
}

function reconcileCustomGirlOutfits(player: Player): GirlState[] {
  const changed: GirlState[] = [];
  for (const girl of player.girls) {
    // Saves from the combined playtest may still select Silver Discipline.
    if (girl.girlId === 9 && girl.modelId === RETIRED_SILVER_DISCIPLINE_MODEL_ID) {
      girl.modelId = 1;
      changed.push(girl);
      continue;
    }
    const outfit = CUSTOM_GIRL_OUTFITS.get(girl.modelId);
    if (!outfit || ownsCustomGirlOutfit(player, girl.girlId, outfit)) continue;
    const stockModel = player.inventory
      .filter((card) => card.count > 0 && card.detail === girl.girlId)
      .map(characterCardModelId)
      .find((model) => model !== null && !CUSTOM_GIRL_OUTFITS.has(model));
    girl.modelId = stockModel ?? 1;
    changed.push(girl);
  }
  return changed;
}

/**
 * A costume item (SuitItem, auto-use-item-data.ts) owns its model through the
 * suit task alone: it has no character card. Only the models that such an item
 * grants count here; a card model still needs its card, as before.
 */
function ownsSuitModel(player: Player, girlId: number, modelId: number): boolean {
  if (!Number.isSafeInteger(modelId) || modelId <= 1) return false;
  if (!AutoUseItemCatalog.loadDefault().grantsSuit(girlId, modelId)) return false;
  let taskId: number;
  try {
    taskId = makeGirlTaskId(
      GIRL_SUIT_TASK_GROUP,
      girlId,
      fixGirlModelTaskOffset(modelId),
    );
  } catch {
    return false;
  }
  return (player.taskValues[String(taskId)] ?? 0) > 0;
}

function reconcileGirlAppearanceState(
  player: Player,
  newlyAwardedItemGuids: ReadonlySet<number> = new Set<number>(),
): GirlRosterReconciliation {
  const updatedGirlIds = new Set(
    reconcileCustomGirlOutfits(player).map(({ girlId }) => girlId),
  );
  let tasksChanged = false;
  const setTaskValue = (taskId: number, value: number): void => {
    const key = String(taskId);
    if (player.taskValues[key] === value) return;
    player.taskValues[key] = value;
    tasksChanged = true;
  };

  const ownedModelsByGirl = new Map<number, number[]>();
  const ownedCardCounts = new Map<number, number>();
  for (const card of player.inventory.filter(isCharacterCard)) {
    if (!isPlayableGirlId(card.detail)) continue;
    const modelId = characterCardModelId(card);
    if (modelId === null) continue;

    let ownedModels = ownedModelsByGirl.get(card.detail);
    if (!ownedModels) {
      ownedModels = [];
      ownedModelsByGirl.set(card.detail, ownedModels);
    }
    if (!ownedModels.includes(modelId)) ownedModels.push(modelId);

    const cardTaskId = makeGirlTaskId(
      GIRL_CARD_TASK_GROUP,
      card.detail,
      card.particular * 20 + card.templateLevel,
    );
    ownedCardCounts.set(
      cardTaskId,
      (ownedCardCounts.get(cardTaskId) ?? 0) + Math.max(1, card.count),
    );

    const suitTaskId = makeGirlTaskId(
      GIRL_SUIT_TASK_GROUP,
      card.detail,
      fixGirlModelTaskOffset(modelId),
    );
    const suitTaskKey = String(suitTaskId);
    if ((player.taskValues[suitTaskKey] ?? 0) <= 0) {
      setTaskValue(suitTaskId, newlyAwardedItemGuids.has(card.guid) ? 1 : 2);
    }
  }

  for (const [cardTaskId, count] of ownedCardCounts) {
    setTaskValue(cardTaskId, count);
  }

  for (const [girlId, ownedModels] of ownedModelsByGirl) {
    if (
      girlId === 27 &&
      !(
        player.taskValues[
          String(makeGirlTaskId(GIRL_SUIT_TASK_GROUP, 27, fixGirlModelTaskOffset(9103)))
        ]! > 0
      )
    ) {
      setTaskValue(
        makeGirlTaskId(GIRL_SUIT_TASK_GROUP, 27, fixGirlModelTaskOffset(9103)),
        1,
      );
    }
    let girl = player.girls.find((candidate) => candidate.girlId === girlId);
    // Custom outfits were checked against inventory above and have no stock suit task.
    if (girl && CUSTOM_GIRL_OUTFITS.has(girl.modelId)) continue;
    if (!girl) {
      girl = {
        girlId,
        level: 1,
        exp: 0,
        modelId: ownedModels[0] ?? 1,
        moodValue: 100,
        vigor: 100,
        flag: 0,
      };
      player.girls.push(girl);
      updatedGirlIds.add(girlId);
    } else if (
      !ownedModels.includes(girl.modelId) &&
      !ownsSuitModel(player, girlId, girl.modelId)
    ) {
      girl.modelId = ownedModels[0] ?? 1;
      updatedGirlIds.add(girlId);
    }

    // The currently worn suit is no longer "new".
    setTaskValue(
      makeGirlTaskId(
        GIRL_SUIT_TASK_GROUP,
        girlId,
        fixGirlModelTaskOffset(girl.modelId),
      ),
      2,
    );
  }

  // Preserve explicit girl states that do not currently have a corresponding
  // card, while keeping their selected model usable.
  for (const girl of player.girls) {
    if (ownedModelsByGirl.has(girl.girlId)) continue;
    const modelId = Math.max(1, girl.modelId);
    if (girl.modelId !== modelId) {
      girl.modelId = modelId;
      updatedGirlIds.add(girl.girlId);
    }
    setTaskValue(
      makeGirlTaskId(
        GIRL_SUIT_TASK_GROUP,
        girl.girlId,
        fixGirlModelTaskOffset(modelId),
      ),
      2,
    );
  }

  const mainGirlId = player.taskValues[String(MAIN_GIRL_TASK_ID)] ?? 0;
  if (!player.girls.some(({ girlId }) => girlId === mainGirlId)) {
    const fallback = player.girls[0]?.girlId;
    if (fallback !== undefined) {
      setTaskValue(MAIN_GIRL_TASK_ID, fallback);
    }
  }

  return { updatedGirlIds, tasksChanged };
}

/** Several clears in a row as one update: from the first clear's start to the last clear's end. */
function mergeExperienceUpdates(
  updates: readonly PlayerExperienceUpdate[],
): PlayerExperienceUpdate {
  const first = updates[0]!;
  const last = updates.at(-1)!;
  return {
    previousLevel: first.previousLevel,
    previousExperience: first.previousExperience,
    addedExperience: updates.reduce((sum, u) => sum + u.addedExperience, 0),
    level: last.level,
    experience: last.experience,
    levelsGained: updates.reduce((sum, u) => sum + u.levelsGained, 0),
    vigourRecovery: updates.reduce((sum, u) => sum + u.vigourRecovery, 0),
  };
}

/**
 * Armed survey Multi-Clear Fight: how many of the requested clears the Power pays, each at the player's
 * level of that clear, its exp counted (a level-up refills Power), as affordableBountyRuns.
 */
function affordableCoopClears(
  player: Player,
  level: NamedLevel,
  requested: number,
): number {
  let clears = 0,
    currentLevel = player.level,
    experience = player.exp,
    left = towerVigour(player);
  while (clears < requested) {
    const cost = levelEnergyCost(currentLevel, level.cost);
    if (left < cost) break;
    left -= cost;
    const next = addPlayerExperience(currentLevel, experience, level.masterExp);
    currentLevel = next.level;
    experience = next.experience;
    left += next.vigourRecovery;
    clears += 1;
  }
  return clears;
}

function applyPlayerExperience(
  player: Player,
  addedExperience: number,
): PlayerExperienceUpdate {
  const previousLevel = player.level;
  const previousExperience = player.exp;
  const result = addPlayerExperience(
    previousLevel,
    previousExperience,
    addedExperience,
  );
  player.level = result.level;
  player.exp = result.experience;

  if (result.vigourRecovery > 0) {
    let vigour = player.money.find(({ id }) => id === MONEY_VIGOUR);
    if (!vigour) {
      vigour = { id: MONEY_VIGOUR, count: 0 };
      player.money.push(vigour);
    }
    vigour.count += result.vigourRecovery;
  }

  return {
    previousLevel,
    previousExperience,
    addedExperience: Math.max(
      0,
      Number.isSafeInteger(addedExperience) ? addedExperience : 0,
    ),
    ...result,
  };
}

function makeInitialDailySignUpState(now = Date.now()): DailySignUpState {
  const operationalDate = dailySignUpOperationalDate(now);
  return {
    cycle: operationalDate.slice(0, 7),
    lastOperationalDate: null,
  };
}

function makeInitialEightDaySignUpState(): EightDaySignUpState {
  return {
    cumulativeDays: 0,
    lastOperationalDate: null,
  };
}

function reconcileDailySignUp(player: Player, now = Date.now()): void {
  const operationalDate = dailySignUpOperationalDate(now);
  const cycle = operationalDate.slice(0, 7);
  const todayTaskId = String(makeDailySignUpTaskId(DAILY_SIGN_UP_TODAY_TASK));
  const totalTaskId = String(makeDailySignUpTaskId(DAILY_SIGN_UP_TOTAL_TASK));
  const monthDiamondTaskId = String(
    makeDailySignUpTaskId(DAILY_SIGN_UP_MONTH_DIAMOND_TASK),
  );
  const monthEnergyTaskId = String(
    makeDailySignUpTaskId(DAILY_SIGN_UP_MONTH_ENERGY_TASK),
  );
  if (player.dailySignUp.cycle !== cycle) {
    player.dailySignUp.cycle = cycle;
    player.dailySignUp.lastOperationalDate = null;
    player.taskValues[totalTaskId] = 0;
    player.taskValues[todayTaskId] = 0;
    player.taskValues[monthDiamondTaskId] = 0;
    player.taskValues[monthEnergyTaskId] = 0;
  } else if (player.dailySignUp.lastOperationalDate !== operationalDate) {
    player.taskValues[todayTaskId] = 0;
    player.taskValues[monthDiamondTaskId] = 0;
    player.taskValues[monthEnergyTaskId] = 0;
  }
}

function reconcileEightDaySignUp(
  player: Player,
  now = Date.now(),
  recordLogin = false,
): void {
  const operationalDate = dailySignUpOperationalDate(now);
  if (recordLogin && player.eightDaySignUp.lastOperationalDate !== operationalDate) {
    player.eightDaySignUp.cumulativeDays = Math.min(
      8,
      player.eightDaySignUp.cumulativeDays + 1,
    );
    player.eightDaySignUp.lastOperationalDate = operationalDate;
  }

  for (const { achievementId } of EIGHT_DAY_SIGN_UP_REWARDS) {
    const taskId = String(makeEightDaySignUpTaskId(achievementId));
    const current = player.taskValues[taskId] ?? 0;
    if (player.eightDaySignUp.cumulativeDays === 0 && current === 0) continue;
    player.taskValues[taskId] = makeEightDaySignUpTaskValue(
      player.eightDaySignUp.cumulativeDays,
      hasClaimedEightDaySignUpReward(current),
    );
  }
}

/** Opens the first locked day of a plan (flag 1) and records the game day. */
function openNextRecruitPlanDay(
  player: Player,
  plan: RecruitPlan,
  today: string,
): void {
  const next = plan.days.find(
    ({ day }) => recruitDayFlag(player.taskValues, plan, day) === 0,
  );
  if (next) setRecruitDayFlag(player.taskValues, plan, next.day, 1);
  (player.recruitPlans ??= {})[String(plan.id)] = { lastOpenDate: today };
}

/**
 * A login on a new game day opens the next day of every bought recruit plan
 * (recruit-plan-data.ts: "log in for a total of N days").
 */
function reconcileRecruitPlans(player: Player, now: number): void {
  const today = dailySignUpOperationalDate(now);
  for (const plan of RecruitPlanCatalog.loadDefault().plans()) {
    if (!recruitPlanBought(player.taskValues, plan)) continue;
    if (player.recruitPlans?.[String(plan.id)]?.lastOpenDate === today) continue;
    openNextRecruitPlanDay(player, plan, today);
  }
}

function initialEnhanceLevel(genre: number): number {
  return genre === 1 || genre === 2 || genre === RUNE_GENRE ? 1 : 0;
}

function makeStarterRoster(
  createTime: number,
): Pick<Player, "inventory" | "girls" | "formations"> {
  const inventory: CharacterCardState[] = [
    {
      guid: 10_001,
      genre: 1,
      detail: 7,
      particular: 1,
      templateLevel: 1,
      count: 1,
      createTime,
      enhanceLevel: 1,
      enhanceExp: 0,
      breakLevel: 0,
      lockOn: 0,
    },
    {
      guid: 10_002,
      genre: 1,
      detail: 9,
      particular: 1,
      templateLevel: 3,
      count: 1,
      createTime,
      enhanceLevel: 1,
      enhanceExp: 0,
      breakLevel: 0,
      lockOn: 0,
    },
    {
      guid: 10_003,
      genre: 1,
      detail: 2,
      particular: 1,
      templateLevel: 1,
      count: 1,
      createTime,
      enhanceLevel: 1,
      enhanceExp: 0,
      breakLevel: 0,
      lockOn: 0,
    },
  ];
  const girls: GirlState[] = [7, 9, 2].map((girlId) => ({
    girlId,
    level: 1,
    exp: 0,
    modelId: 1,
    moodValue: 100,
    vigor: 100,
    flag: 0,
  }));
  const formations: FormationState[] = [
    {
      id: 1,
      title: "Initial Formation",
      fightCards: [
        {
          mainCardGuid: inventory[0]!.guid,
          secondaryCardGuids: [],
          usedCardGuid: inventory[0]!.guid,
          weaponGuid: 0,
          runeItemGuids: [],
        },
        {
          mainCardGuid: 0,
          secondaryCardGuids: [],
          usedCardGuid: 0,
          weaponGuid: 0,
          runeItemGuids: [],
        },
        {
          mainCardGuid: 0,
          secondaryCardGuids: [],
          usedCardGuid: 0,
          weaponGuid: 0,
          runeItemGuids: [],
        },
      ],
    },
  ];
  return { inventory, girls, formations };
}

export function makeLevelId(
  chapter: number,
  index: number,
  difficulty: number,
): number {
  return (chapter << 16) | (index << 8) | difficulty;
}

function addInventoryAward(
  player: Player,
  award: readonly [number, number, number, number, number],
  updatedItemGuids: Set<number>,
): void {
  const [genre, detail, particular, templateLevel, rawCount] = award;
  const count = Math.max(0, rawCount);
  if (count === 0) return;
  // Every item that enters the bag passes here: its codex entries unlock in the same write,
  // and the "obtain N items" missions (type 45) count it.
  markRikiCodex(player.taskValues, genre, detail, particular, templateLevel);
  recordItemGain(player, genre, detail, particular, templateLevel, count);
  if (INSTANCE_GENRES.has(genre)) {
    for (let index = 0; index < count; index++) {
      const item: InventoryEntryState = {
        guid: player.nextItemGuid++,
        genre,
        detail,
        particular,
        templateLevel,
        count: 1,
        createTime: unixTime(),
        enhanceLevel: initialEnhanceLevel(genre),
        enhanceExp: 0,
        breakLevel: 0,
        lockOn: 0,
      };
      player.inventory.push(item);
      updatedItemGuids.add(item.guid);
    }
    return;
  }

  let item = player.inventory.find(
    (candidate) =>
      !isInventoryInstance(candidate) &&
      candidate.genre === genre &&
      candidate.detail === detail &&
      candidate.particular === particular &&
      candidate.templateLevel === templateLevel,
  );
  if (!item) {
    item = {
      guid: player.nextItemGuid++,
      genre,
      detail,
      particular,
      templateLevel,
      count: 0,
      createTime: unixTime(),
      enhanceLevel: 0,
      enhanceExp: 0,
      breakLevel: 0,
      lockOn: 0,
    };
    player.inventory.push(item);
  }
  item.count += count;
  updatedItemGuids.add(item.guid);
}

function awardMoneyId(genre: number, detail: number): number | null {
  return genre === 15 && detail === 1
    ? MONEY_GOLD
    : genre === 15 && detail === 2
      ? MONEY_DIAMOND
      : genre === 15 && detail === 4
        ? MONEY_VIGOUR
        : genre === 15 && detail === 10
          ? MONEY_COFFEE_COIN
          : genre === 15 && detail === 11
            ? MONEY_CARD_DECOMPOSITION_TOKEN
            : genre === 15 && detail === 20
              ? MONEY_WEAPON_DECOMPOSITION_TOKEN
              : genre === 15 && detail === CLUB_COIN_ITEM_DETAIL
                ? MONEY_CLUB_COIN
                : genre === 15 && detail === YEN_ITEM_DETAIL
                  ? MONEY_YEN
                  : null;
}

/**
 * A claim must not pay an AutoUse item that this server has no rule for: it
 * would stay in the inventory as a stack that does nothing.
 */
export function isGrantableAward([
  genre,
  detail,
  particular,
  level,
]: BaseAward): boolean {
  if (awardMoneyId(genre, detail) !== null) return true;
  const effect = AutoUseItemCatalog.loadDefault().effect(
    genre,
    detail,
    particular,
    level,
  );
  return effect === null || effect.kind !== "none";
}

export function suitTaskId(girlId: number, modelId: number): number {
  return makeGirlTaskId(GIRL_SUIT_TASK_GROUP, girlId, fixGirlModelTaskOffset(modelId));
}

/**
 * Older saves hold costume and background items as dead inventory stacks
 * (they were AutoUse items without a rule). Applies the rule and drops the stack.
 */
function convertDeadAutoUseStacks(player: Player): void {
  const catalog = AutoUseItemCatalog.loadDefault();
  player.inventory = player.inventory.filter((item) => {
    const effect = catalog.effect(
      item.genre,
      item.detail,
      item.particular,
      item.templateLevel,
    );
    if (effect?.kind !== "suit" && effect?.kind !== "unlock-flag") return true;
    const isBackground = item.genre === 6 && item.detail === 25;
    if (effect.kind === "unlock-flag" && !isBackground) return true;
    applyAutoUseAward(
      player,
      [
        item.genre,
        item.detail,
        item.particular,
        item.templateLevel,
        Math.max(1, item.count),
      ],
      new Set<number>(),
    );
    return false;
  });
}

function addMoney(
  player: Player,
  moneyId: number,
  count: number,
  updatedMoneyIds: Set<number>,
): void {
  let money = player.money.find(({ id }) => id === moneyId);
  if (!money) {
    money = { id: moneyId, count: 0 };
    player.money.push(money);
  }
  money.count += count;
  updatedMoneyIds.add(moneyId);
}

/**
 * Uses up an AutoUse item on receipt, as ItemList asks: a currency goes to
 * its wallet, a profile decoration or gallery entry is unlocked through its
 * task value. Returns false when the item belongs in the inventory.
 */
function applyAutoUseAward(
  player: Player,
  [genre, detail, particular, level, count]: BaseAward,
  updatedMoneyIds: Set<number>,
): boolean {
  const effect = AutoUseItemCatalog.loadDefault().effect(
    genre,
    detail,
    particular,
    level,
  );
  switch (effect?.kind) {
    case "money":
      addMoney(player, effect.moneyId, count * effect.perItem, updatedMoneyIds);
      return true;
    case "unlock-time": {
      // A value in the future is a cosmetic bought for good (cosmetic-shop-data.ts):
      // a later reward of the same item must not make it run out again.
      const now = unixTime();
      for (const taskId of effect.taskIds) {
        const key = String(taskId);
        if ((player.taskValues[key] ?? 0) <= now) player.taskValues[key] = now;
      }
      return true;
    }
    case "unlock-flag":
      for (const taskId of effect.taskIds) player.taskValues[String(taskId)] = 1;
      return true;
    case "suit": {
      const key = String(suitTaskId(effect.girlId, effect.modelId));
      if ((player.taskValues[key] ?? 0) <= 0) player.taskValues[key] = 1;
      return true;
    }
    default:
      return false;
  }
}

function grantAwards(
  player: Player,
  awards: readonly BaseAward[],
  updatedItemGuids: Set<number>,
  updatedMoneyIds: Set<number>,
): void {
  for (const [genre, detail, particular, templateLevel, rawCount] of awards) {
    const count = Math.max(0, rawCount);
    if (count === 0) continue;

    const moneyId = awardMoneyId(genre, detail);
    if (moneyId !== null) {
      addMoney(player, moneyId, count, updatedMoneyIds);
      continue;
    }
    if (
      applyAutoUseAward(
        player,
        [genre, detail, particular, templateLevel, count],
        updatedMoneyIds,
      )
    ) {
      // Used up on receipt: still "obtained" for the type 45 missions.
      recordItemGain(player, genre, detail, particular, templateLevel, count);
      continue;
    }

    addInventoryAward(
      player,
      [genre, detail, particular, templateLevel, count],
      updatedItemGuids,
    );
  }
}

/** The period a gift pack's purchase count belongs to; null when it never resets. */
/**
 * The buy limit of a gift pack in a progress mode: the shop table's, except that
 * Whale sells a pack without a limit once per game month.
 */
function giftPackLimit(
  pack: GiftPack,
  mode: ProgressMode | null,
): { limitType: GiftPack["limitType"]; limitTimes: number } {
  if (mode === "whale" && (pack.limitType === 0 || pack.limitTimes <= 0))
    return { limitType: 3, limitTimes: 1 };
  return { limitType: pack.limitType, limitTimes: pack.limitTimes };
}

function giftPackPeriod(pack: Pick<GiftPack, "limitType">, now: number): string | null {
  switch (pack.limitType) {
    case 1:
      return shopOperationalDate(now);
    case 2:
      return shopOperationalWeek(now);
    case 3:
      return shopOperationalDate(now).slice(0, 7);
    default:
      return null;
  }
}

/**
 * Starts a new purchase count for each gift pack whose day, week or month has
 * passed. The client checks the count before it sends a purchase
 * (IBLogic:DoBuyBox), so the reset cannot wait for one.
 */
function reconcileGiftPackLimits(player: Player, now: number): void {
  const periods = player.ibShop?.packPeriods;
  // No pack bought yet: do not load the pack tables at login.
  if (!periods || Object.keys(periods).length === 0) return;
  const catalog = GiftPackCatalog.loadDefault();
  for (const [id, stored] of Object.entries(periods)) {
    const pack = catalog.pack(Number(id));
    if (!pack) continue;
    const period = giftPackPeriod(
      giftPackLimit(pack, progressModeOf(player.progress?.mode)),
      now,
    );
    if (period === null || period === stored) continue;
    periods[id] = period;
    player.taskValues[String(makeIBShopTaskId(pack.id))] = 0;
  }
}

/** Old saves (yen build of 2026-11) named ibShop.packPeriods yenPeriods. */
function renameYenPeriods(player: Player): void {
  const ibShop = player.ibShop;
  if (ibShop?.yenPeriods) {
    ibShop.packPeriods = { ...ibShop.yenPeriods, ...ibShop.packPeriods };
    delete ibShop.yenPeriods;
  }
}

/**
 * Progress mode at login and at the 04:00 mail refresh: writes the mode code
 * for the client (task 42/900, 0 = not picked), and in Monthly budget mails
 * ¥1000 for every pay date due (progress-mode-data.ts dueAllowanceDates).
 * Returns whether a task value or the mailbox changed.
 */
function reconcileProgress(player: Player, now: number): boolean {
  const taskKey = String(makeProgressModeTaskId());
  const mode = progressModeOf(player.progress?.mode);
  const code = mode ? PROGRESS_MODE_CODE[mode] : 0;
  let changed = false;
  if ((player.taskValues[taskKey] ?? 0) !== code) {
    player.taskValues[taskKey] = code;
    changed = true;
  }
  const progress = player.progress;
  if (mode !== "monthly" || !progress) return changed;
  const dates = dueAllowanceDates(
    progress.since,
    progress.allowanceThrough,
    progressToday(now),
  );
  for (const date of dates) {
    const mailbox = (player.mail ??= makeMailbox());
    mailbox.messages.unshift({
      id: mailbox.nextId++,
      operationalDate: dailySignUpOperationalDate(now),
      receivedAt: Math.floor(now / 1000),
      read: false,
      title: "Monthly Budget",
      sender: "Cafe Staff",
      content: `Your monthly budget of \u00a5${YEN_ALLOWANCE} for ${date.slice(0, 7)}.`,
      attachments: [[...YEN_ALLOWANCE_AWARD]],
    });
    progress.allowanceThrough = date;
    changed = true;
  }
  return changed;
}

/** The progress mode a purchase runs under; a save without one buys nothing. */
function purchaseMode(player: Player): ProgressMode {
  const mode = progressModeOf(player.progress?.mode);
  if (!mode) throw new IBShopError("not_in_mode");
  return mode;
}

function payYen(player: Player, amount: number, updatedMoneyIds: Set<number>): void {
  if (amount <= 0) return;
  const wallet = player.money.find(({ id }) => id === MONEY_YEN);
  if (!wallet || wallet.count < amount) throw new IBShopError("not_enough_yen");
  wallet.count -= amount;
  updatedMoneyIds.add(MONEY_YEN);
}

function payEarthCoins(
  player: Player,
  amount: number,
  updatedMoneyIds: Set<number>,
): void {
  if (amount <= 0) return;
  try {
    deductShopMoney(player, MONEY_DIAMOND, amount, updatedMoneyIds);
  } catch (error) {
    if (error instanceof ShopError) throw new IBShopError("insufficient_diamonds");
    throw error;
  }
}

/**
 * Mails the due days of every active cycle gift (cycle-gift-data.ts): one mail
 * per day with sent < Day <= days since the purchase. Then updates the saved
 * days mailed and the client's task 89/cycleId, and drops a cycle after its last
 * day. A second call on the same day changes nothing.
 */
function reconcileCycleGifts(player: Player, now: number): void {
  const cycles = player.ibShop?.cycles;
  if (!cycles || Object.keys(cycles).length === 0) return;
  const catalog = CycleGiftCatalog.loadDefault();
  const today = cycleGiftDayNumber(now);
  for (const [key, state] of Object.entries(cycles)) {
    const cycle = catalog.cycle(Number(key));
    if (!cycle) {
      delete cycles[key];
      continue;
    }
    const elapsed = today - state.start;
    for (const row of cycle.days) {
      if (row.day <= state.sent || row.day > elapsed) continue;
      const mailbox = (player.mail ??= makeMailbox());
      mailbox.messages.unshift({
        id: mailbox.nextId++,
        operationalDate: dailySignUpOperationalDate(now),
        receivedAt: Math.floor(now / 1000),
        read: false,
        title: `Cycle Gift: Day ${row.day}`,
        sender: "Cafe Staff",
        content: `Your daily reward from the cycle gift pack, day ${row.day}.`,
        attachments: row.awards.map((award) => [...award] as BaseAward),
      });
      state.sent = row.day;
    }
    const active = state.sent < cycle.maxDay;
    player.taskValues[String(makeCycleGiftTaskId(cycle.id))] =
      state.sent | (active ? CYCLE_GIFT_ACTIVE : 0);
    if (!active) delete cycles[key];
  }
}

// ================================================================ event towers

interface TowerOutcome {
  response: unknown;
  pushes?: { command: number; body: unknown }[];
  itemGuids: Set<number>;
  moneyIds: Set<number>;
  girlIds: Set<number>;
  experience: PlayerExperienceUpdate | null;
  /** Something the log should show (a walk cut short), not sent to the client. */
  note?: Record<string, unknown>;
  /** Domain events of the request, dispatched inside the store update. */
  events?: DomainEvent[];
  /** The mission page of the event played (Tower.txt NormalActivityId), for page-bound missions. */
  missionPage?: number;
}

/** War Chess 1 and 2 (ChessMap Id) and their mission pages (ActivityList dates 2022-02-23, 2022-04-27). */
const CHESS_MISSION_PAGES: ReadonlyMap<number, number> = new Map([
  [1, 276],
  [2, 285],
]);

/** The girls of the cards (a card's detail is its girl). */
function cardGirlIds(player: Player, guids: readonly number[]): number[] {
  const girlIds = new Set<number>();
  for (const guid of guids) {
    const card = player.inventory.find(
      (item) => item.guid === guid && item.genre === 1,
    );
    if (card) girlIds.add(card.detail);
  }
  return [...girlIds];
}

/**
 * A won, non-story tower stage counts for the birthday board missions (types 103,
 * 105 and 147). A resent pass answers from the cached reply and never gets here.
 */
function towerCleared(
  player: Player,
  outcome: TowerOutcome,
  run: { activityType: number; cardGuids: readonly number[] },
  clear: TowerClearDetail = {},
): void {
  const kill = clear.kill ?? null;
  const stat = (field: string): number => (kill ? (whole(kill[field]) ?? 0) : 0);
  const seconds =
    clear.seconds ?? (kill ? (whole(kill.useTime) ?? undefined) : undefined);
  (outcome.events ??= []).push({
    type: "tower.cleared",
    activityType: run.activityType,
    girlIds: cardGirlIds(player, run.cardGuids),
    ...(outcome.missionPage ? { page: outcome.missionPage } : {}),
    ...(clear.period !== undefined ? { period: clear.period } : {}),
    ...(clear.levelId !== undefined ? { levelId: clear.levelId } : {}),
    ...(clear.sp !== undefined ? { sp: clear.sp } : {}),
    ...(seconds !== undefined && seconds > 0 ? { seconds } : {}),
    ...(kill
      ? {
          kills: stat("totalkillMonster"),
          fainted: stat("playerDeath"),
          dashes: stat("moveSkillCount"),
        }
      : {}),
  });
}

/** What a won tower stage tells the missions besides its activity type (tower.cleared). */
interface TowerClearDetail {
  /** The tower id: the event's period (期数) as the missions name it. */
  period?: number;
  levelId?: number;
  /** Level type 1 (SP) or 3 (star-goal SP): true; 0 (Act): false. */
  sp?: boolean | undefined;
  /** LevelManager:PackKillMonster of the settlement. */
  kill?: Readonly<Record<string, unknown>> | null;
  seconds?: number;
}

/** Act (0), SP (1) and star-goal SP (3) levels; undefined for others. */
/** Card tower missions of type 115 name at most this many draws per round. */
const CARD_DRAW_LIMIT_MAX = 40;

function towerLevelSp(levelType: number): boolean | undefined {
  return levelType === 0
    ? false
    : levelType === 1 || levelType === 3
      ? true
      : undefined;
}

/** Adds to the one "mission.counted" event of a tower request (dispatched with outcome.events). */
function countTowerMissions(
  outcome: TowerOutcome,
  counts: Readonly<Record<string, number>>,
): void {
  const events = (outcome.events ??= []);
  let event = events.find(
    (entry): entry is Extract<DomainEvent, { type: "mission.counted" }> =>
      entry.type === "mission.counted",
  );
  if (!event) {
    event = {
      type: "mission.counted",
      counts: {},
      ...(outcome.missionPage ? { page: outcome.missionPage } : {}),
    };
    events.push(event);
  }
  const merged = event.counts as Record<string, number>;
  for (const [key, amount] of Object.entries(counts))
    if (Number.isSafeInteger(amount) && amount > 0)
      merged[key] = (merged[key] ?? 0) + amount;
}

function towerTask(player: Player, group: number, key: number): number {
  return player.taskValues[String(makeTowerTaskId(group, key))] ?? 0;
}

function setTowerTask(player: Player, group: number, key: number, value: number): void {
  if (key < 0 || key > 0xffff)
    throw new Error(`Task key out of range: ${group}/${key}`);
  player.taskValues[String(makeTowerTaskId(group, key))] = Math.min(
    Math.max(0, Math.trunc(value)),
    0x7fffffff,
  );
}

/**
 * Awards for an event tower. Score and exp items that ItemList marks AutoUse
 * add to a task value (TOWER_ITEM_TASKS); everything else is granted as usual.
 */
function grantTowerAwards(
  player: Player,
  awards: readonly (readonly number[])[],
  outcome: TowerOutcome,
): void {
  for (const award of awards) {
    const count = Math.max(0, award[4] ?? 0);
    if (count === 0) continue;
    const effect = towerItemTask(award);
    // Items that skip the bag still count for the "obtain N items" missions (type 45).
    if (effect || towerItemWallet(award) !== null)
      recordItemGain(player, award[0]!, award[1]!, award[2]!, award[3]!, count);
    // Event scores count for the "accumulate N Pt." missions (type 108 [activity type, points]).
    const pointType = TOWER_POINT_ITEMS.get(
      `${award[0]}-${award[1]}-${award[2]}-${award[3]}`,
    );
    if (pointType !== undefined)
      countTowerMissions(outcome, { [`108:${pointType}`]: count });
    if (effect) {
      setTowerTask(
        player,
        effect.group,
        effect.key,
        towerTask(player, effect.group, effect.key) + count,
      );
      continue;
    }
    const walletId = towerItemWallet(award);
    if (walletId !== null) {
      let wallet = player.money.find(({ id }) => id === walletId);
      if (!wallet) {
        wallet = { id: walletId, count: 0 };
        player.money.push(wallet);
      }
      wallet.count += count;
      outcome.moneyIds.add(walletId);
      continue;
    }
    grantAwards(
      player,
      [[award[0]!, award[1]!, award[2]!, award[3]!, count]],
      outcome.itemGuids,
      outcome.moneyIds,
    );
  }
}

function fightRoster(player: Player, formationId: number): number[] {
  const formation = player.formations.find((entry) => entry.id === formationId);
  if (!formation) return [];
  const owned = new Set(
    player.inventory.filter(isCharacterCard).map((card) => card.guid),
  );
  const guids = formation.fightCards
    .map((card) => card.mainCardGuid)
    .filter((guid) => guid > 0);
  if (guids.length === 0 || guids.some((guid) => !owned.has(guid))) return [];
  return [...new Set(guids)];
}

function spendTowerVigour(
  player: Player,
  cost: number,
  outcome: TowerOutcome,
  strict: boolean,
): void {
  let amount = cost;
  if (amount <= 0) return;
  let vigour = player.money.find(({ id }) => id === MONEY_VIGOUR);
  const available = vigour?.count ?? 0;
  if (available < amount) {
    if (strict) throw new EventTowerError(TOWER_ERROR.vigour, "insufficient_vigour");
    amount = available;
    if (amount <= 0) return;
  }
  if (!vigour) {
    vigour = { id: MONEY_VIGOUR, count: 0 };
    player.money.push(vigour);
  }
  vigour.count -= amount;
  outcome.moneyIds.add(MONEY_VIGOUR);
  incrementDailyMissionProgress(player, 109, amount);
}

function refuse(code: number, reason: string): EventTowerError {
  return new EventTowerError(code, reason);
}

/** Takes count of one item from its plain stacks; false (nothing taken) when the player has fewer. */
function takeTowerItem(
  player: Player,
  gdpl: readonly number[],
  count: number,
  outcome: TowerOutcome,
): boolean {
  const stacks = player.inventory.filter(
    (item) =>
      !isInventoryInstance(item) &&
      item.genre === gdpl[0] &&
      item.detail === gdpl[1] &&
      item.particular === gdpl[2] &&
      item.templateLevel === gdpl[3] &&
      item.count > 0,
  );
  if (stacks.reduce((total, item) => total + item.count, 0) < count) return false;
  let remaining = count;
  for (const item of stacks) {
    const take = Math.min(item.count, remaining);
    item.count -= take;
    remaining -= take;
    outcome.itemGuids.add(item.guid);
    if (remaining === 0) break;
  }
  return true;
}

/**
 * Draws left in a pond: a negative Count is unlimited (the client treats it so in GetPondLeftNum), so one such
 * slot makes the whole pond unlimited.
 */
function pondStockLeft(
  slots: readonly { count: number }[],
  records: readonly number[],
): number {
  let total = 0;
  for (const [index, slot] of slots.entries()) {
    if (slot.count < 0) return Number.POSITIVE_INFINITY;
    total += Math.max(0, slot.count - (records[index] ?? 0));
  }
  return total;
}

function pondSlotKey(tower: TowerInfo, pondId: number, slot: number): number {
  return tower.layout.offset + NODE_TASK.pondRecord + (pondId - 1) * POND_SIZE + slot;
}

function currentPond(player: Player, tower: TowerInfo): number {
  const pond = towerTask(
    player,
    tower.layout.group,
    tower.layout.offset + NODE_TASK.pondId,
  );
  return pond === 0 ? 1 : pond;
}

/**
 * Applies one event tower request to the player. Throws EventTowerError for a
 * refusal; the caller's store update then drops every change made here.
 */
function applyEventTowerRequest(
  player: Player,
  request: EventTowerRequest,
  catalog: EventTowerCatalog,
  random: (maxExclusive: number) => number,
): TowerOutcome {
  const outcome: TowerOutcome = {
    response: {},
    itemGuids: new Set(),
    moneyIds: new Set(),
    girlIds: new Set(),
    experience: null,
  };
  const cardTower = catalog.cardTowers.get(request.towerId);
  if (cardTower) {
    outcome.missionPage = cardTower.page;
    return applyCardTowerRequest(player, request, cardTower, catalog, random, outcome);
  }
  const tower = catalog.towers.get(request.towerId);
  if (!tower) throw refuse(TOWER_ERROR.invalid, "unknown_tower");
  outcome.missionPage = tower.page;
  const { group, offset } = tower.layout;

  const finishAwards = (): void => {
    const reconciliation = reconcileGirlAppearanceState(player, outcome.itemGuids);
    for (const girlId of reconciliation.updatedGirlIds) outcome.girlIds.add(girlId);
    reconcileGirlFetterUnlocks(player);
  };
  const awardList = (awards: readonly (readonly number[])[]): number[][] =>
    awards.map((award) => [...award.slice(0, 5), 100]);

  switch (request.command) {
    case LUA_COMMAND_TOWER_GET: {
      // Only SwimwearLogic and AbsorbPeakLogic read the server score from this reply.
      const personal =
        tower.layout.scoreTask && catalog.serverAwards.has(tower.id)
          ? towerTask(player, group, tower.layout.scoreTask)
          : null;
      outcome.response =
        personal === null
          ? { TowerId: tower.id }
          : {
              TowerId: tower.id,
              // The client shows round(100 * nSwimServerScore / nAllSwimServerScore) % and gives the event
              // buff that skill level; it keeps the highest score it was sent (SwimwearLogic:OnGetTower).
              tbExpParam: {
                nSwimServerScore: catalog.progressScore(tower.id, personal),
                nAllSwimServerScore: catalog.progressTarget(tower.id),
              },
            };
      return outcome;
    }

    case LUA_COMMAND_TOWER_ENTER: {
      const level = catalog.level(tower.id, request.levelId);
      if (!level) throw refuse(TOWER_ERROR.invalid, "unknown_level");
      let cardGuids: number[] = [];
      if (level.type !== 2) {
        if (
          request.formationId <= 0 ||
          !player.formations.some(({ id }) => id === request.formationId)
        )
          throw refuse(TOWER_ERROR.formation, "unknown_formation");
        const cost = towerEnergyCost(player, level.cost);
        const available =
          player.money.find(({ id }) => id === MONEY_VIGOUR)?.count ?? 0;
        if (available < cost) throw refuse(TOWER_ERROR.vigour, "insufficient_vigour");
        cardGuids = fightRoster(player, request.formationId);
      }
      // A resent request while the same fight is open keeps its run.
      const open = readEventTowerRun(player.eventTower);
      if (!open?.active || open.tower !== tower.id || open.level !== level.levelId) {
        player.eventTower = {
          run: {
            id: randomUUID(),
            tower: tower.id,
            level: level.levelId,
            active: true,
            activityType: request.activityType,
            node: request.node,
            formationId: request.formationId,
            cardGuids,
            resultCmd: 0,
            reply: null,
          },
        };
      }
      outcome.response = {
        tbData: [request.activityType, tower.id, request.node, level.levelId],
        tbDrop: [],
        tbDropItems: [],
      };
      return outcome;
    }

    case LUA_COMMAND_TOWER_PASS: {
      const level = catalog.level(tower.id, request.levelId);
      if (!level) throw refuse(TOWER_ERROR.invalid, "unknown_level");
      const run = readEventTowerRun(player.eventTower);
      if (!run || run.tower !== tower.id || run.level !== level.levelId)
        throw refuse(TOWER_ERROR.invalid, "no_matching_entry");
      if (!run.active) {
        // The client resends a settlement until it hears back: replay, never pay twice.
        if (run.resultCmd !== LUA_COMMAND_TOWER_PASS || run.reply === null)
          throw refuse(TOWER_ERROR.invalid, "entry_already_closed");
        outcome.response = structuredClone(run.reply);
        return outcome;
      }

      const cost = level.type === 2 ? 0 : towerEnergyCost(player, level.cost);
      spendTowerVigour(player, cost, outcome, true);

      const key = catalog.levelKey(tower, level.levelId);
      const before = towerTask(player, group, key);
      const score = reportScore(request.report);
      const awards: number[][] = rollTowerAwards(level, before <= 0, run.id);
      grantTowerAwards(player, awards, outcome);
      setTowerTask(
        player,
        group,
        key,
        nextLevelRecord(tower.layout.progress, before, score, request.stars),
      );

      if (tower.layout.progress === "stars") {
        if (level.type === 0 && score > 0) {
          setTowerTask(
            player,
            group,
            offset + NODE_TASK.score,
            towerTask(player, group, offset + NODE_TASK.score) + score,
          );
          // The node towers' ACT Pt. (nTaskNTScore): type 108 [4, points].
          countTowerMissions(outcome, { "108:4": score });
        }
        if (level.type === 1) {
          const spKey = offset + NODE_TASK.spLevelScore + level.levelId;
          setTowerTask(
            player,
            group,
            spKey,
            Math.max(towerTask(player, group, spKey), score),
          );
          const passKey = offset + NODE_TASK.spPassCount + level.levelId;
          setTowerTask(player, group, passKey, towerTask(player, group, passKey) + 1);
        }
        if (level.node > 0) {
          const complete = catalog
            .nodeLevels(tower.id, level.node)
            .every(
              (entry) =>
                towerTask(player, group, catalog.levelKey(tower, entry.levelId)) > 0,
            );
          const nodeKey = offset + NODE_TASK.nodePass + level.node;
          if (complete && towerTask(player, group, nodeKey) === 0)
            setTowerTask(player, group, nodeKey, 1);
        }
      }

      // Star goals: the level's score is the sum of the reached goals' points.
      const newGoalIds: number[] = [];
      const goals = catalog.goals.get(`${tower.id}:${level.levelId}`);
      if (level.type === 3 && tower.layout.goalBase > 0 && goals) {
        const base = tower.layout.goalBase;
        const previous = towerTask(player, group, base + level.levelId);
        for (const goal of goals) {
          const flag = base + level.levelId * 100 + goal.id;
          if (
            !reachedGoal(request.report, goal.id) ||
            towerTask(player, group, flag) > 0
          )
            continue;
          setTowerTask(player, group, flag, 1);
          newGoalIds.push(goal.id);
        }
        const reached = goals
          .filter(
            (goal) =>
              towerTask(player, group, base + level.levelId * 100 + goal.id) > 0,
          )
          .reduce((total, goal) => total + goal.points, 0);
        const total = Math.max(previous, reached);
        setTowerTask(player, group, base + level.levelId, total);
        // SP evaluation points (type 99 [points, activity type]): the goal points won now.
        countTowerMissions(outcome, {
          [`99:${request.activityType}`]: total - previous,
        });
        const thresholds =
          catalog.goalRewards.get(`${tower.id}:${level.levelId}`) ?? [];
        for (const threshold of thresholds) {
          if (threshold.points <= previous || threshold.points > total) continue;
          grantTowerAwards(player, threshold.rewards, outcome);
          awards.push(...awardList(threshold.rewards));
        }
      }

      // Variegated towers keep a lifetime score of the event currency earned.
      if (tower.layout.scoreTask && tower.money1 && !towerItemTask(tower.money1)) {
        const [g, d, p, l] = tower.money1;
        const earned = awards
          .filter((a) => a[0] === g && a[1] === d && a[2] === p && a[3] === l)
          .reduce((total, a) => total + (a[4] ?? 0), 0);
        if (earned > 0)
          setTowerTask(
            player,
            group,
            tower.layout.scoreTask,
            towerTask(player, group, tower.layout.scoreTask) + earned,
          );
      }

      if (level.masterExp > 0) {
        outcome.experience = applyPlayerExperience(player, level.masterExp);
        if (outcome.experience.vigourRecovery > 0) outcome.moneyIds.add(MONEY_VIGOUR);
      }
      if (level.type !== 2) {
        towerCleared(player, outcome, run, {
          period: tower.id,
          levelId: level.levelId,
          sp: towerLevelSp(level.type),
          kill: request.kill ?? null,
        });
        // The sixteenth tower's TSP stage (type 3) reports its time in the kill block
        // (type 232); its SP stages (type 1) are counted by the result popup (513).
        const useTime = whole(request.kill?.useTime);
        if (level.type === 3 && useTime !== null && useTime > 0)
          countTowerMissions(
            outcome,
            missionLimitCounts(
              232,
              ([period, type, levelId, limit]) =>
                period === tower.id &&
                type === request.activityType &&
                levelId === level.levelId &&
                limit !== undefined &&
                useTime < limit,
            ),
          );
      }
      if (level.type !== 2 && run.cardGuids.length > 0) {
        try {
          promiseFightProgress(
            player,
            {
              kind: "tower",
              runId: run.id,
              formationId: run.formationId,
              cardGuids: run.cardGuids,
              activityId: run.activityType,
            },
            Date.now(),
            PromiseCatalog.loadDefault(),
          );
        } catch (error) {
          if (!(error instanceof PromiseOperationError)) throw error;
        }
      }
      finishAwards();

      const response = {
        tbData: awards,
        nMasterExp: level.masterExp,
        nCardExp: level.cardExp,
        newGoalIds,
        nGetScore: score,
        nCardAddScore: 0,
        nPetAddScore: 0,
      };
      run.active = false;
      run.resultCmd = LUA_COMMAND_TOWER_PASS;
      run.reply = response;
      outcome.response = response;
      return outcome;
    }

    case LUA_COMMAND_TOWER_FAIL: {
      // The client shows defeat on its own and ignores the reply. Vigour stays
      // spent, as for a failed chapter.
      const run = readEventTowerRun(player.eventTower);
      const level = catalog.level(tower.id, request.levelId);
      if (
        run?.active &&
        level &&
        run.tower === tower.id &&
        run.level === level.levelId
      ) {
        const cost = level.type === 2 ? 0 : towerEnergyCost(player, level.cost);
        spendTowerVigour(player, cost, outcome, false);
        run.active = false;
        run.resultCmd = LUA_COMMAND_TOWER_FAIL;
        run.reply = {};
      }
      outcome.response = {};
      return outcome;
    }

    case LUA_COMMAND_SWIMWEAR_SERVER_SCORE: {
      // On a private server the whole server is this player.
      outcome.response = {
        nTowerId: tower.id,
        Score: tower.layout.scoreTask
          ? catalog.progressScore(
              tower.id,
              towerTask(player, group, tower.layout.scoreTask),
            )
          : 0,
      };
      return outcome;
    }

    case LUA_COMMAND_SWIMWEAR_SCORE_AWARD:
    case LUA_COMMAND_SWIMWEAR_SERVER_AWARD: {
      const personal = request.command === LUA_COMMAND_SWIMWEAR_SCORE_AWARD;
      const scoreTask = tower.layout.scoreTask;
      const list = (personal ? catalog.scoreAwards : catalog.serverAwards).get(
        tower.id,
      );
      if (!scoreTask || tower.layout.progress !== "passCount" || !list)
        throw refuse(TOWER_ERROR.noAward, "no_award_table");
      const flagBase =
        offset + (personal ? SWIMWEAR_TASK.scoreAward : SWIMWEAR_TASK.serverAward);
      const score = towerTask(player, group, scoreTask);
      // UI_SecondTowerReward: a server award shows when floor(1000 * serverScore / allServiceScore) >= Score,
      // with the offline target that the 53 reply sends as allServiceScore.
      const reached = (needed: number): boolean => {
        if (personal) return score >= needed;
        const all = catalog.progressTarget(tower.id);
        return all > 0 && Math.floor((1000 * score) / all) >= needed;
      };
      // Index 0 is the "claim all" button of the personal list.
      const wanted =
        request.index === 0 && personal
          ? list.filter(
              (entry) =>
                towerTask(player, group, flagBase + entry.order) === 0 &&
                reached(entry.score),
            )
          : list.filter((entry) => entry.order === request.index);
      if (wanted.length === 0) throw refuse(TOWER_ERROR.noAward, "no_such_award");
      const granted: number[][] = [];
      for (const entry of wanted) {
        if (towerTask(player, group, flagBase + entry.order) > 0)
          throw refuse(TOWER_ERROR.gotAward, "already_claimed");
        if (!reached(entry.score)) throw refuse(TOWER_ERROR.point, "score_too_low");
        grantTowerAwards(player, entry.awards, outcome);
        setTowerTask(player, group, flagBase + entry.order, 1);
        granted.push(...awardList(entry.awards));
      }
      finishAwards();
      outcome.response = { nTowerId: tower.id, tbAward: granted };
      return outcome;
    }

    case LUA_COMMAND_NODE_POINT_REWARD: {
      const list = catalog.pointRewards.get(tower.id);
      if (!list) throw refuse(TOWER_ERROR.invalid, "no_point_rewards");
      const score = towerTask(player, group, offset + NODE_TASK.score);
      const wanted = request.rewardIds ? new Set(request.rewardIds) : null;
      const due = list.filter(
        (entry) =>
          entry.goal <= score &&
          (!wanted || wanted.has(entry.id)) &&
          towerTask(player, group, offset + NODE_TASK.pointAward + entry.id) === 0,
      );
      if (due.length === 0) throw refuse(TOWER_ERROR.noAward, "nothing_to_claim");
      const granted: number[][] = [];
      for (const entry of due) {
        grantTowerAwards(player, entry.rewards, outcome);
        setTowerTask(player, group, offset + NODE_TASK.pointAward + entry.id, 1);
        granted.push(...awardList(entry.rewards));
      }
      finishAwards();
      // UI_TowerScoreInfo compares res with == true, so it must be a real boolean.
      outcome.response = { res: true, Reward: granted };
      return outcome;
    }

    case LUA_COMMAND_POND_DRAW: {
      const token = catalog.tokens.get(`${tower.id}:${request.type}`);
      const slots = catalog.pondSlots(tower.id, request.pondId);
      if (!token || !slots || currentPond(player, tower) !== request.pondId)
        throw refuse(TOWER_ERROR.invalid, "unknown_pond");
      const wallet = player.money.find(({ id }) => id === token.moneyId);
      if ((wallet?.count ?? 0) < token.cost)
        throw refuse(TOWER_ERROR.point, "not_enough_tokens");
      const records = slots.map((_, index) =>
        towerTask(player, group, pondSlotKey(tower, request.pondId, index + 1)),
      );
      const left = pondStockLeft(slots, records);
      if (left < Math.max(1, token.times))
        throw refuse(TOWER_ERROR.pondEmpty, "pond_exhausted");
      if (wallet) wallet.count -= token.cost;
      outcome.moneyIds.add(token.moneyId);
      const drawn: number[] = [];
      for (let n = 0; n < token.times; n++) {
        const slot = pickPondSlot(slots, records, random);
        if (slot < 0) throw refuse(TOWER_ERROR.pondEmpty, "pond_exhausted");
        records[slot] = records[slot]! + 1;
        drawn.push(slot + 1);
        grantTowerAwards(player, [slots[slot]!.award], outcome);
        setTowerTask(
          player,
          group,
          pondSlotKey(tower, request.pondId, slot + 1),
          records[slot]!,
        );
      }
      finishAwards();
      outcome.response = { nTowerId: tower.id, nPondId: request.pondId, tbItem: drawn };
      return outcome;
    }

    case LUA_COMMAND_POND_RESET: {
      const slots = catalog.pondSlots(tower.id, request.pondId);
      if (!slots || currentPond(player, tower) !== request.pondId)
        throw refuse(TOWER_ERROR.invalid, "unknown_pond");
      const records = slots.map((_, index) =>
        towerTask(player, group, pondSlotKey(tower, request.pondId, index + 1)),
      );
      const keyDrawn = slots.some((slot, index) => slot.key && records[index]! > 0);
      const emptied = slots.every((slot, index) => records[index]! >= slot.count);
      if (!keyDrawn && !emptied) throw refuse(TOWER_ERROR.invalid, "pond_not_finished");
      const resetsKey = offset + NODE_TASK.pondResets;
      if (slots[0]!.loop === 0) {
        // The last pool repeats (Loop 0): clear it in place; the title counts the resets.
        slots.forEach((_, index) =>
          setTowerTask(player, group, pondSlotKey(tower, request.pondId, index + 1), 0),
        );
        setTowerTask(player, group, resetsKey, towerTask(player, group, resetsKey) + 1);
        outcome.response = { nResult: 0, nPondId: request.pondId };
      } else if (catalog.pondSlots(tower.id, request.pondId + 1)) {
        setTowerTask(player, group, offset + NODE_TASK.pondId, request.pondId + 1);
        outcome.response = { nResult: 0, nPondId: request.pondId + 1 };
      } else {
        outcome.response = { nResult: 1, nPondId: request.pondId };
      }
      return outcome;
    }

    case LUA_COMMAND_UPGRADE_TOWER_SKILL: {
      // The reply is read by OnUpgradeRsp of UI_TwentiethSkill and UI_21sttowerSkill:
      // nError -> Tips<nError>, isOk 1 refresh, 3 "already at the top".
      const skill = catalog.skills.get(tower.id)?.get(request.skillId);
      if (!skill) throw refuse(TOWER_ERROR.invalid, "unknown_skill");
      const key = offset + SKILL_TASK_OFFSET + skill.id;
      const level = towerTask(player, group, key);
      const cost = skill.costs[level];
      if (cost === undefined) {
        outcome.response = { isOk: 3, skillId: skill.id };
        return outcome;
      }
      if (!takeTowerItem(player, skill.item, cost, outcome))
        throw refuse(TOWER_ERROR.point, "not_enough_upgrade_items");
      setTowerTask(player, group, key, level + 1);
      outcome.response = { isOk: 1, skillId: skill.id };
      return outcome;
    }

    // The boss rush SP stage (SixteenthTowerLogic): the client redraws on an empty reply.
    case LUA_COMMAND_BOSS_RUSH_SELECT: {
      const spLevels = catalog.bossRushSpLevels();
      if (
        !spLevels.some((entry) => entry.levelId === request.levelId) ||
        !catalog.bossRushBosses.has(request.boss)
      )
        throw refuse(TOWER_ERROR.invalid, "unknown_sp_boss");
      // The pick is locked once the teams are saved (the screen only offers it before).
      if (towerTask(player, group, BOSS_RUSH_TASK.saved) === 1)
        throw refuse(TOWER_ERROR.invalid, "teams_already_saved");
      setTowerTask(
        player,
        group,
        BOSS_RUSH_TASK.spLevel + request.levelId,
        request.boss,
      );
      return outcome;
    }

    case LUA_COMMAND_BOSS_RUSH_FORMATION: {
      const picked = catalog
        .bossRushSpLevels()
        .every(
          (entry) =>
            towerTask(player, group, BOSS_RUSH_TASK.spLevel + entry.levelId) > 0,
        );
      if (!picked) throw refuse(TOWER_ERROR.invalid, "sp_bosses_not_picked");
      // Saving the teams starts the gauntlet at full health; a resent request keeps the health.
      if (towerTask(player, group, BOSS_RUSH_TASK.saved) !== 1) {
        setTowerTask(player, group, BOSS_RUSH_TASK.saved, 1);
        fullTeamHealth(player, group);
      }
      return outcome;
    }

    case LUA_COMMAND_BOSS_RUSH_RESET: {
      setTowerTask(player, group, BOSS_RUSH_TASK.saved, 0);
      fullTeamHealth(player, group);
      // Only the SP levels: 60310 is the time of the TSP level, which is not part of the reset.
      for (const entry of catalog.bossRushSpLevels()) {
        setTowerTask(player, group, BOSS_RUSH_TASK.spLevel + entry.levelId, 0);
        setTowerTask(player, group, BOSS_RUSH_TASK.spTime + entry.levelId, 0);
      }
      return outcome;
    }

    case LUA_COMMAND_BOSS_RUSH_RESULT: {
      // SaveSpTeamBlood: the health carries on only when the player keeps the result.
      if (!request.save) return outcome;
      if (
        !catalog.bossRushSpLevels().some((entry) => entry.levelId === request.levelId)
      )
        throw refuse(TOWER_ERROR.invalid, "unknown_sp_level");
      const percent = (value: number): number =>
        Math.min(100, Math.max(0, Math.round(value)));
      // blood has one slot per saved team; a team that did not fight is a hole, not 0.
      request.blood.slice(0, BOSS_RUSH_TEAMS).forEach((blood, index) => {
        if (blood === null) return;
        setTowerTask(player, group, BOSS_RUSH_TASK.hp + index + 1, percent(blood));
        setTowerTask(
          player,
          group,
          BOSS_RUSH_TASK.shield + index + 1,
          percent(request.shield),
        );
      });
      // 0 means "not passed", so a clear shorter than a second still counts.
      const passTime = Math.max(1, Math.ceil(request.passTime));
      setTowerTask(player, group, BOSS_RUSH_TASK.spTime + request.levelId, passTime);
      // Missions of the boss rush (page 205): 231 [boss, SP level, count] the picked boss
      // beaten on that level, 232 [period, type, level, seconds, count] a level cleared
      // in less time, 233 [seconds, count] all SP levels cleared, their times adding up to
      // no more than that.
      const boss = towerTask(player, group, BOSS_RUSH_TASK.spLevel + request.levelId);
      if (boss > 0)
        countTowerMissions(outcome, { [`231:${boss}:${request.levelId}`]: 1 });
      countTowerMissions(
        outcome,
        missionLimitCounts(
          232,
          ([period, , levelId, limit]) =>
            period === tower.id &&
            levelId === request.levelId &&
            limit !== undefined &&
            passTime < limit,
        ),
      );
      const times = catalog
        .bossRushSpLevels()
        .map((entry) =>
          towerTask(player, group, BOSS_RUSH_TASK.spTime + entry.levelId),
        );
      if (times.length > 0 && times.every((time) => time > 0)) {
        const total = times.reduce((sum, time) => sum + time, 0);
        countTowerMissions(
          outcome,
          missionLimitCounts(233, ([limit]) => limit !== undefined && total <= limit),
        );
      }
      return outcome;
    }

    default:
      // The card run (64 to 69) belongs to the card towers only.
      throw refuse(TOWER_ERROR.invalid, "not_a_tower_call");
  }
}

/** Award rows as the client lists them (the sixth number is 100, 0 marks a first clear). */
function towerAwardRows(awards: readonly (readonly number[])[]): number[][] {
  return awards.map((award) => [...award.slice(0, 5), 100]);
}

/**
 * What the client charges for an event level: RewardActivityLogic:GetActivityEnergySale
 * cuts 50% below commander level 35 (the support plan; only the en_US and ko_KR
 * clients skip it, this client is zh_CN) and rounds up, then the card-buff
 * discount of the Animalize/Eighth towers comes off (`buffSale`).
 */
function towerEnergyCost(player: Player, cost: number, buffSale = 0): number {
  return levelEnergyCost(player.level, cost, buffSale);
}

function levelEnergyCost(playerLevel: number, cost: number, buffSale = 0): number {
  const sale = playerLevel < 35 ? 0.5 : 0;
  return Math.max(0, Math.ceil(cost - cost * sale) - buffSale);
}

function towerVigour(player: Player): number {
  return player.money.find(({ id }) => id === MONEY_VIGOUR)?.count ?? 0;
}

/** Counts a won tower fight for the oath tasks (a refusal there never fails the settlement). */
function recordTowerFight(player: Player, run: EventTowerRunState): void {
  if (run.cardGuids.length === 0) return;
  try {
    promiseFightProgress(
      player,
      {
        kind: "tower",
        runId: run.id,
        formationId: run.formationId,
        cardGuids: run.cardGuids,
        activityId: run.activityType,
      },
      Date.now(),
      PromiseCatalog.loadDefault(),
    );
  } catch (error) {
    if (!(error instanceof PromiseOperationError)) throw error;
  }
}

/**
 * The card towers, Animalize (4) and EighthTower (8): AnimalizeLogic.lua and
 * UI_Roguelike.lua / UI_EighthTower.lua of the 0.1.3 client. The whole run lives in
 * task values (CARD_TASK), so the screens rebuild themselves from them.
 *
 * A round: the opening story of its stage (difficulty 0 levels, LevelId = round), pick a
 * difficulty (64), then draw three cards at a time: choose one (65), open it (66).
 * Box and fate cards pay or add a buff and deal again; act and SP cards open a level
 * that is fought through 54 to 56, and a won act level deals again. Winning the SP
 * (boss) level ends the round: its difficulty award is paid, the next difficulty opens
 * and 67 starts the next round. 69 gives the round up for 5 vigour.
 *
 * [INFER] Nothing in the client or the tables says when the boss card turns up (see
 * pickCardChoices); the unlock bit, the story order and the buff turns are read from
 * what the screens do with the values.
 */
function applyCardTowerRequest(
  player: Player,
  request: EventTowerRequest,
  info: CardTowerInfo,
  catalog: EventTowerCatalog,
  random: (maxExclusive: number) => number,
  outcome: TowerOutcome,
): TowerOutcome {
  const { group, offset } = info.layout;
  const get = (field: number): number => towerTask(player, group, offset + field);
  const set = (field: number, value: number): void =>
    setTowerTask(player, group, offset + field, value);
  const cards = catalog.cardCards.get(info.id)!;
  const buffs = catalog.cardBuffs.get(info.id)!;

  const stage = (): number => Math.max(1, get(CARD_TASK.stage));
  const diff = (): number => Math.max(1, get(CARD_TASK.diff));
  const unlocked = (): number => Math.max(1, get(CARD_TASK.unlockDiff) >> 1);
  const epBit = (level: TowerLevelRef): boolean =>
    ((get(CARD_TASK.epLevelState + level.diff) >>> level.levelId) & 1) === 1;
  const setEpBit = (level: TowerLevelRef): void =>
    set(
      CARD_TASK.epLevelState + level.diff,
      get(CARD_TASK.epLevelState + level.diff) | (1 << level.levelId),
    );
  const storyDue = (round: number): boolean => {
    const story = catalog.cardLevel(info.id, 0, round);
    return story?.type === 2 && !epBit({ diff: 0, levelId: round });
  };

  const activeBuffs = () => {
    const list: { slot: number; value: number; buff: CardTowerBuff }[] = [];
    for (let slot = 0; slot < BUFF_SLOTS; slot++) {
      const value = get(CARD_TASK.buffs + slot);
      const buff = buffs.get(value & 0xffff);
      if (buff) list.push({ slot, value, buff });
    }
    return list;
  };
  const addBuff = (buffId: number): void => {
    const buff = buffs.get(buffId);
    if (!buff) return;
    for (let slot = 0; slot < BUFF_SLOTS; slot++)
      if (get(CARD_TASK.buffs + slot) === 0) {
        set(CARD_TASK.buffs + slot, encodeBuff(buff));
        return;
      }
  };
  /** Turns of the buffs that last "the next Count draws" (2) or "fights" (3). */
  const consumeBuffs = (effectTime: number): void => {
    for (const { slot, value, buff } of activeBuffs()) {
      if (buff.effectTime !== effectTime) continue;
      const left = (value >>> 16) - 1;
      set(CARD_TASK.buffs + slot, left > 0 ? buff.id | (left << 16) : 0);
    }
  };
  const energySale = (): number =>
    activeBuffs()
      .filter(({ buff }) => buff.effectType === BUFF_EFFECT.energy)
      .reduce((total, { buff }) => total + buff.energy, 0);

  const chosen = (): CardTowerCard | null => {
    for (let index = 0; index < CARD_CHOICES; index++) {
      const value = get(CARD_TASK.choices + index);
      if ((value & 1) === 1) return cards.get(value >> 1) ?? null;
    }
    return null;
  };
  /** Always three entries: the client reads all of them without a nil check. */
  const choicesJson = (): { CardId: number; Type: number }[] =>
    Array.from({ length: CARD_CHOICES }, (_, index) => {
      const value = get(CARD_TASK.choices + index);
      return { CardId: value >> 1, Type: value & 1 };
    });

  const deal = (): void => {
    const draws = get(CARD_TASK.drawCount) + 1;
    set(CARD_TASK.drawCount, draws);
    const forceSp = activeBuffs().some(
      ({ buff }) => buff.effectType === BUFF_EFFECT.forceSp,
    );
    const round = diff();
    const pool = [...cards.values()].filter(
      (card) =>
        (card.type !== CARD_TYPE.act && card.type !== CARD_TYPE.sp) ||
        catalog.cardLevel(info.id, round, card.levelId) !== null,
    );
    const picks = pickCardChoices(pool, { draws, forceSp }, random);
    for (let index = 0; index < CARD_CHOICES; index++)
      set(CARD_TASK.choices + index, picks[index] ? picks[index]!.id << 1 : 0);
    consumeBuffs(2);
    set(CARD_TASK.state, CARD_STATE.randCard);
  };
  const clearRun = (): void => {
    for (let index = 0; index < CARD_CHOICES; index++)
      set(CARD_TASK.choices + index, 0);
    for (let slot = 0; slot < CARD_SLOTS; slot++) set(CARD_TASK.cards + slot, 0);
    for (let slot = 0; slot < BUFF_SLOTS; slot++) set(CARD_TASK.buffs + slot, 0);
    set(CARD_TASK.drawCount, 0);
    set(CARD_TASK.energyCount, 0);
    set(CARD_TASK.moneyCount, 0);
    set(CARD_TASK.diffAwardFlag, 0);
    set(CARD_TASK.state, CARD_STATE.diff);
  };
  /** The score items of a payout also count as "tokens won this round". */
  const countMoney = (rows: readonly (readonly number[])[]): void => {
    const money = info.money1;
    if (!money) return;
    const earned = rows
      .filter((row) => money.every((part, index) => row[index] === part))
      .reduce((total, row) => total + (row[4] ?? 0), 0);
    if (earned > 0) set(CARD_TASK.moneyCount, get(CARD_TASK.moneyCount) + earned);
  };
  const closeOpenRun = (): void => {
    const run = readEventTowerRun(player.eventTower);
    if (run?.active && run.tower === info.id) {
      run.active = false;
      run.resultCmd = LUA_COMMAND_TOWER_FAIL;
      run.reply = {};
    }
  };
  const finishAwards = (): void => {
    const reconciliation = reconcileGirlAppearanceState(player, outcome.itemGuids);
    for (const girlId of reconciliation.updatedGirlIds) outcome.girlIds.add(girlId);
    reconcileGirlFetterUnlocks(player);
  };
  /** The boss level is won: pay the difficulty, open the next one, show the round's summary. */
  const endRound = (playedDiff: number): void => {
    // Round missions: 113 [rounds, difficulty], 114 [rounds], 112 [box cards, rounds]
    // (a round with at least N box cards), 115 [draws, rounds] (fewer than N draws).
    let boxes = 0;
    for (let slot = 0; slot < CARD_SLOTS; slot++) {
      const value = get(CARD_TASK.cards + slot);
      if (value > 0 && cards.get(value >> 1)?.type === CARD_TYPE.box) boxes++;
    }
    const draws = get(CARD_TASK.drawCount);
    const counts: Record<string, number> = { [`113:${playedDiff}`]: 1, "114": 1 };
    for (let need = 1; need <= boxes; need++) counts[`112:${need}`] = 1;
    // "在抽卡数少于X次": fewer than X draws (mission 546 [3, 2]: 少于三次).
    for (let limit = draws + 1; limit <= CARD_DRAW_LIMIT_MAX; limit++)
      counts[`115:${limit}`] = 1;
    countTowerMissions(outcome, counts);
    const award = catalog.cardDiffAwards.get(info.id)?.get(playedDiff) ?? [];
    grantTowerAwards(player, award, outcome);
    countMoney(towerAwardRows(award));
    if (playedDiff >= unlocked() && playedDiff < catalog.cardMaxDiff(info.id))
      set(CARD_TASK.unlockDiff, (playedDiff + 1) << 1);
    set(CARD_TASK.diffAwardFlag, 1);
    set(CARD_TASK.state, CARD_STATE.stageEnd);
  };

  switch (request.command) {
    case LUA_COMMAND_TOWER_GET:
      outcome.response = { TowerId: info.id };
      return outcome;

    case LUA_COMMAND_TOWER_ENTER: {
      const level = catalog.cardLevel(info.id, request.node, request.levelId);
      if (!level) throw refuse(TOWER_ERROR.invalid, "unknown_level");
      let cardGuids: number[] = [];
      if (level.type === 2) {
        // Only the story of the round that is due (the memory screen plays the others itself).
        if (
          get(CARD_TASK.state) !== CARD_STATE.ep ||
          level.node !== 0 ||
          level.levelId !== stage()
        )
          throw refuse(TOWER_ERROR.invalid, "story_not_due");
      } else {
        // A fight is reached only through the opened card.
        const card = chosen();
        if (
          get(CARD_TASK.state) !== CARD_STATE.cardDetails ||
          !card ||
          card.levelId !== level.levelId ||
          level.node !== diff()
        )
          throw refuse(TOWER_ERROR.invalid, "level_not_drawn");
        if (
          request.formationId <= 0 ||
          !player.formations.some(({ id }) => id === request.formationId)
        )
          throw refuse(TOWER_ERROR.formation, "unknown_formation");
        if (towerVigour(player) < towerEnergyCost(player, level.cost, energySale()))
          throw refuse(TOWER_ERROR.vigour, "insufficient_vigour");
        cardGuids = fightRoster(player, request.formationId);
      }
      const open = readEventTowerRun(player.eventTower);
      if (
        !open?.active ||
        open.tower !== info.id ||
        open.level !== level.levelId ||
        open.node !== level.node
      ) {
        player.eventTower = {
          run: {
            id: randomUUID(),
            tower: info.id,
            level: level.levelId,
            active: true,
            activityType: request.activityType,
            node: level.node,
            formationId: request.formationId,
            cardGuids,
            resultCmd: 0,
            reply: null,
          },
        };
      }
      outcome.response = {
        tbData: [request.activityType, info.id, level.node, level.levelId],
        tbDrop: [],
        tbDropItems: [],
      };
      return outcome;
    }

    case LUA_COMMAND_TOWER_PASS: {
      const level = catalog.cardLevel(info.id, request.node, request.levelId);
      if (!level) throw refuse(TOWER_ERROR.invalid, "unknown_level");
      const run = readEventTowerRun(player.eventTower);
      if (
        !run ||
        run.tower !== info.id ||
        run.level !== level.levelId ||
        run.node !== level.node
      )
        throw refuse(TOWER_ERROR.invalid, "no_matching_entry");
      if (!run.active) {
        if (run.resultCmd !== LUA_COMMAND_TOWER_PASS || run.reply === null)
          throw refuse(TOWER_ERROR.invalid, "entry_already_closed");
        outcome.response = structuredClone(run.reply);
        return outcome;
      }

      const awards: number[][] = [];
      const first = !epBit({ diff: level.node, levelId: level.levelId });
      if (level.type === 2) {
        awards.push(...rollTowerAwards(level, first, run.id));
        grantTowerAwards(player, awards, outcome);
        setEpBit({ diff: 0, levelId: level.levelId });
        // The story is seen: the difficulty screen follows.
        set(CARD_TASK.state, CARD_STATE.diff);
      } else {
        const cost = towerEnergyCost(player, level.cost, energySale());
        spendTowerVigour(player, cost, outcome, true);
        set(CARD_TASK.energyCount, get(CARD_TASK.energyCount) + cost);
        awards.push(...rollTowerAwards(level, first, run.id));
        for (const { buff } of activeBuffs())
          if (buff.effectType === BUFF_EFFECT.items)
            awards.push(...towerAwardRows(buff.items));
        grantTowerAwards(player, awards, outcome);
        countMoney(awards);
        setEpBit({ diff: level.node, levelId: level.levelId });
        consumeBuffs(3);
        towerCleared(player, outcome, run, {
          period: info.id,
          levelId: level.levelId,
          sp: chosen()?.type === CARD_TYPE.sp,
          kill: request.kill ?? null,
        });
        recordTowerFight(player, run);
        if (chosen()?.type === CARD_TYPE.sp) endRound(level.node);
        else deal();
      }
      if (level.masterExp > 0) {
        outcome.experience = applyPlayerExperience(player, level.masterExp);
        if (outcome.experience.vigourRecovery > 0) outcome.moneyIds.add(MONEY_VIGOUR);
      }
      finishAwards();

      const response = {
        tbData: awards,
        nMasterExp: level.masterExp,
        nCardExp: level.cardExp,
        newGoalIds: [],
        nGetScore: 0,
        nCardAddScore: 0,
        nPetAddScore: 0,
      };
      run.active = false;
      run.resultCmd = LUA_COMMAND_TOWER_PASS;
      run.reply = response;
      outcome.response = response;
      return outcome;
    }

    case LUA_COMMAND_TOWER_FAIL: {
      const run = readEventTowerRun(player.eventTower);
      const level = catalog.cardLevel(info.id, request.node, request.levelId);
      if (
        run?.active &&
        level &&
        run.tower === info.id &&
        run.level === level.levelId &&
        run.node === level.node
      ) {
        const before = towerVigour(player);
        spendTowerVigour(
          player,
          level.type === 2 ? 0 : towerEnergyCost(player, level.cost, energySale()),
          outcome,
          false,
        );
        set(
          CARD_TASK.energyCount,
          get(CARD_TASK.energyCount) + before - towerVigour(player),
        );
        consumeBuffs(3);
        run.active = false;
        run.resultCmd = LUA_COMMAND_TOWER_FAIL;
        run.reply = {};
      }
      outcome.response = {};
      return outcome;
    }

    case LUA_COMMAND_CARD_CHOOSE_DIFF: {
      if (
        get(CARD_TASK.state) !== CARD_STATE.diff ||
        request.diff < 1 ||
        request.diff > unlocked() ||
        request.diff > catalog.cardMaxDiff(info.id)
      )
        throw refuse(TOWER_ERROR.invalid, "difficulty_not_open");
      set(CARD_TASK.diff, request.diff);
      // Picking the newest difficulty shows its unlock as seen.
      set(CARD_TASK.unlockDiff, (unlocked() << 1) | 1);
      deal();
      outcome.response = { Error: 0, Diff: request.diff, tbRandom: choicesJson() };
      return outcome;
    }

    case LUA_COMMAND_CARD_CHOOSE_CARD: {
      const value = get(CARD_TASK.choices + request.index - 1);
      if (
        get(CARD_TASK.state) !== CARD_STATE.randCard ||
        request.index < 1 ||
        request.index > CARD_CHOICES ||
        value >> 1 === 0
      )
        throw refuse(TOWER_ERROR.invalid, "no_card_to_choose");
      set(CARD_TASK.choices + request.index - 1, value | 1);
      for (let slot = 0; slot < CARD_SLOTS; slot++)
        if (get(CARD_TASK.cards + slot) === 0) {
          set(CARD_TASK.cards + slot, value | 1);
          break;
        }
      set(CARD_TASK.state, CARD_STATE.cardDetails);
      outcome.response = choicesJson();
      return outcome;
    }

    case LUA_COMMAND_CARD_CLICK_CARD: {
      const card = chosen();
      if (get(CARD_TASK.state) !== CARD_STATE.cardDetails || !card)
        throw refuse(TOWER_ERROR.invalid, "no_card_opened");
      if (card.type === CARD_TYPE.act || card.type === CARD_TYPE.sp) {
        // The client opens the level panel; the fight goes through 54.
        outcome.response = { bNextRandom: false, cardId: card.id };
        return outcome;
      }
      const rows: number[][] = [];
      if (card.type === CARD_TYPE.box && card.award) {
        grantTowerAwards(player, [card.award], outcome);
        rows.push(...towerAwardRows([card.award]));
        countMoney(rows);
        finishAwards();
      }
      if (card.type === CARD_TYPE.fate)
        for (const buffId of card.buffIds) addBuff(buffId);
      deal();
      outcome.response = { bNextRandom: true, tbAward: rows };
      return outcome;
    }

    case LUA_COMMAND_CARD_NEXT_STAGE: {
      if (get(CARD_TASK.state) !== CARD_STATE.stageEnd)
        throw refuse(TOWER_ERROR.invalid, "round_not_over");
      const next = stage() + 1;
      set(CARD_TASK.stage, next);
      clearRun();
      set(CARD_TASK.state, storyDue(next) ? CARD_STATE.ep : CARD_STATE.diff);
      outcome.response = { nError: 0 };
      return outcome;
    }

    case LUA_COMMAND_CARD_ACHIEVE_AWARD: {
      // The memory screen's one button. The achievement table of the client is never loaded
      // (tbAnimalizeAchievement is not assigned), so only the score awards exist.
      const score = get(CARD_TASK.score);
      const granted: number[][] = [];
      for (const entry of catalog.cardScoreAwards.get(info.id) ?? []) {
        if (score < entry.score || get(CARD_TASK.scoreAward + entry.id) !== 0) continue;
        grantTowerAwards(player, entry.awards, outcome);
        set(CARD_TASK.scoreAward + entry.id, 1);
        granted.push(...towerAwardRows(entry.awards));
      }
      if (granted.length === 0) throw refuse(TOWER_ERROR.noAward, "nothing_to_claim");
      finishAwards();
      outcome.response = { tbAward: granted };
      return outcome;
    }

    case LUA_COMMAND_CARD_RESET: {
      const state = get(CARD_TASK.state);
      if (state !== CARD_STATE.randCard && state !== CARD_STATE.cardDetails)
        throw refuse(TOWER_ERROR.invalid, "no_round_to_give_up");
      spendTowerVigour(player, CARD_RESET_VIGOUR, outcome, true);
      closeOpenRun();
      clearRun();
      outcome.response = { nError: 0 };
      return outcome;
    }

    default:
      throw refuse(TOWER_ERROR.invalid, "not_a_card_tower_call");
  }
}

interface TowerLevelRef {
  diff: number;
  levelId: number;
}

// ================================================================ named-field event towers

/**
 * The micro tower, armed survey, mixed online, buff tower, linkage, second
 * anniversary tower and boss challenge (named-tower-data.ts): MicroClimbTower.lua,
 * CoopClientEvent.lua, MixOnlineLogic.lua, BuffTowerLogic.lua,
 * LinkageActivityLogic.lua, SecondAnniversaryTower.lua and BossChallengeLogic.lua
 * of the 0.1.3 client. Enter, Pass and Fail work like 54 to 56; the open run is
 * kept in player.namedTower.
 */
type NamedStep = Extract<NamedTowerRequest, { kind: "enter" | "pass" | "fail" }>;

function namedState(player: Player): NamedTowerState {
  return (player.namedTower ??= {});
}

/** The online events (online-events-data.ts); a 3P9C node of rising difficulty goes up to the solo table's top. */
function onlineEventCatalog(): OnlineEventCatalog {
  return OnlineEventCatalog.loadDefault((levelId) =>
    CoopSoloCatalog.loadDefault().highestDifficulty(levelId),
  );
}

/**
 * Task 1 of the 3P9C (65) or Rescue Operation (97) group names the event of
 * this week: the client reads the group's progress only for that event, so
 * the last event's progress does not show in the next one. -> true when a
 * task changed.
 */
export function reconcileOnlineEvents(player: Player, now = Date.now()): boolean {
  const event = onlineEventCatalog().current(now);
  if (!event) return false;
  const group =
    event.type === ONLINE_TYPE_3P9C
      ? COOP_EVENT_GROUP
      : event.type === ONLINE_TYPE_RESCUE
        ? RESCUE_GROUP
        : 0;
  if (group === 0) return false;
  const key = String((group << 16) | 1);
  if (player.taskValues[key] === event.id) return false;
  player.taskValues[key] = event.id;
  return true;
}

/**
 * A story file is paid once per save, by the mixed online cartoon node or by
 * the online 3P9C story node that plays it (the Darwin opening is in both).
 * Saves from before the online events hold the mix payment only as the node's
 * record bit.
 */
function storyPaid(player: Player, catalog: NamedTowerCatalog, story: string): boolean {
  if (story === "") return false;
  if (namedState(player).stories?.includes(story)) return true;
  const family = NAMED_FAMILIES.mix;
  for (const [key, file] of catalog.mixCartoonStory) {
    if (file !== story) continue;
    const [activity, node] = key.split(":").map(Number);
    const level = catalog.level("mix", activity!, node!, 0);
    if (level && !namedRecordFirst(player, family, level).first) return true;
  }
  return false;
}

function markStoryPaid(player: Player, story: string): void {
  if (story === "") return;
  const list = (namedState(player).stories ??= []);
  if (!list.includes(story)) list.push(story);
}

/** The mixed online event the server serves: task 68/1001, or the first one. */
function mixActivityId(player: Player, catalog: NamedTowerCatalog): number {
  const stored = towerTask(player, 68, MIX_TASK.currentId);
  return catalog.mixActivities.includes(stored)
    ? stored
    : (catalog.mixActivities[0] ?? 0);
}

/** The Railgun event the client opens: task 63/3001, or the first one. */
function linkageActivityId(player: Player, catalog: NamedTowerCatalog): number {
  const stored = towerTask(player, 63, LINKAGE_TASK.actId);
  return catalog.linkageIds.includes(stored) ? stored : (catalog.linkageIds[0] ?? 0);
}

function resolveNamedLevel(
  player: Player,
  catalog: NamedTowerCatalog,
  request: NamedStep,
): NamedLevel | null {
  if (request.family === "mix")
    return catalog.level("mix", mixActivityId(player, catalog), request.node, 0);
  const level = catalog.level(
    request.family,
    request.towerId,
    request.levelId,
    request.diff,
  );
  // The mission nodes of the linkage map (LevelType 3) are claimed, not fought.
  return level && !(request.family === "linkage" && level.type === 3) ? level : null;
}

function namedRecordFirst(
  player: Player,
  family: NamedFamily,
  level: NamedLevel,
): { first: boolean; before: number } {
  const before = towerTask(player, family.group, family.recordKey(level));
  const bit = family.recordBit(level);
  return {
    before,
    first: bit >= 0 ? ((before >>> bit) & 1) === 0 : before <= 0,
  };
}

/** Raises the stored progress of linkage missions (AchievementOther) from what the player state shows. */
function refreshLinkageMissions(
  player: Player,
  catalog: NamedTowerCatalog,
  bump: { clears?: number; vigour?: number } = {},
): void {
  const rows = catalog.linkageMissions.get(linkageActivityId(player, catalog));
  if (!rows) return;
  const achievements = ActivityAchievementCatalog.loadDefault();
  // The daily mission can be claimed once per day (04:00 Shanghai, like the rest of the game).
  const missions = missionState(player);
  const today = missionDay(Date.now());
  if (missions.linkageDay !== today) {
    // The first sight of a save only marks the day; later days start the mission again.
    if (missions.linkageDay !== undefined)
      delete player.taskValues[
        String(makeAchievementTaskId(ACTIVITY_ACHIEVEMENT_TASK_GROUP, rows.daily))
      ];
    missions.linkageDay = today;
  }
  const ids = [rows.daily, ...rows.states.flat(), ...catalog.linkageNodeMissions];
  for (const id of ids) {
    const config = achievements.achievement(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id);
    if (!config) continue;
    const key = String(makeAchievementTaskId(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id));
    const stored = player.taskValues[key] ?? 0;
    let progress = achievementProgress(stored);
    // Mission types 110 (clears of an activity, counts [n, activity type]) and 24 (vigour spent) have no
    // other source; [INFER] they count this event's fights.
    if (config.type === 110 && config.counts[1] === ACTIVITY_TYPE.linkage)
      progress += bump.clears ?? 0;
    if (config.type === 24) progress += bump.vigour ?? 0;
    // 135: affection level of one girl [level, girl]; 45: owning one card [genre, detail, particular, ...].
    if (config.type === 135) {
      const girl = player.girls.find(({ girlId }) => girlId === config.counts[1]);
      progress = Math.max(progress, girl?.level ?? 0);
    }
    if (config.type === 45) {
      // AchieveType 45: [count, genre, detail, particular, level]; the first number is the count wanted.
      const [, genre, detail, particular, level] = config.counts;
      const owned = player.inventory
        .filter(
          (item) =>
            item.genre === genre &&
            item.detail === detail &&
            item.particular === particular &&
            item.templateLevel === level,
        )
        .reduce((total, item) => total + Math.max(0, item.count), 0);
      progress = Math.max(progress, owned);
    }
    if (progress === achievementProgress(stored)) continue;
    player.taskValues[key] = makeAchievementTaskValue(
      progress,
      hasClaimedAchievement(stored),
    );
  }
}

/**
 * Seeds the tasks the client (or the family code) reads before any call: the
 * linkage event id 63/3001, without which the client never shows the tile, and
 * the mixed online event id 68/1001. Idempotent; does nothing when the tables
 * are not loaded.
 */
/**
 * Gives each Tower.txt tower with a PetId its pet and its guid in task 30/tower
 * (tower-pet-data.ts). Idempotent; does nothing when the tables are not loaded.
 */
function reconcileTowerPetSeeds(player: Player): void {
  const catalog = TowerPetCatalog.tryLoadDefault();
  if (!catalog) return;
  reconcileTowerPets((player.towerPets ??= []), player.taskValues, catalog);
}

function reconcileNamedTowerSeeds(player: Player): void {
  const catalog = NamedTowerCatalog.tryLoadDefault();
  if (!catalog) return;
  const linkage = catalog.linkageIds[0];
  if (linkage && towerTask(player, 63, LINKAGE_TASK.actId) === 0)
    setTowerTask(player, 63, LINKAGE_TASK.actId, linkage);
  const mix = catalog.mixActivities[0];
  if (mix && towerTask(player, 68, MIX_TASK.currentId) === 0)
    setTowerTask(player, 68, MIX_TASK.currentId, mix);
  refreshLinkageMissions(player, catalog);
  // The concert exchange season the client reads (task 74/1): the first, unless the page chose another.
  const exchange = [...catalog.exchangeSeasons.keys()][0];
  if (exchange && towerTask(player, 74, 1) === 0) setTowerTask(player, 74, 1, exchange);
  rollExchangeDay(player);
  refreshMissions(player);
}

function fieldRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function namedAwardRows(awards: readonly (readonly number[])[]): number[][] {
  return awards.map((award) => award.slice(0, 5));
}

// ---------------------------------------------------------------- event missions (374, 436), concert fights

/** The families whose fights feed the event missions. */
const EXCHANGE_TASK = {
  group: 74,
  season: 1,
  awardCount: 2,
  listingFlags: 3,
  listingCount: 4,
  rare: 10,
} as const;
/** ui.Error.20045 (event window) and 20043 (insufficient tokens). */
const EXCHANGE_ERROR = { window: 20045, tokens: 20043 } as const;

/** The listing counter 74/4 counts per day (04:00 Shanghai). */
function rollExchangeDay(player: Player): void {
  const mission = missionState(player);
  const day = missionDay(Date.now());
  if (mission.exchangeDay === day) return;
  mission.exchangeDay = day;
  // No entry is created for a counter that is already 0.
  if (towerTask(player, EXCHANGE_TASK.group, EXCHANGE_TASK.listingCount) !== 0)
    setTowerTask(player, EXCHANGE_TASK.group, EXCHANGE_TASK.listingCount, 0);
}

/** Only the first buff tower event is the concert challenge; the later ones have no missions here. */
function missionCounted(family: NamedFamily, level: NamedLevel): boolean {
  return (
    MISSION_FAMILIES.has(family.key) && (family.key !== "buff" || level.tower === 1)
  );
}

/**
 * The families whose fights feed the event missions, with the mission group that counts them: the concert
 * tower and the concert challenge (the buff tower, event 1) feed the concert missions, the second anniversary
 * tower and the boss challenge the anniversary missions.
 */
const MISSION_FAMILIES: ReadonlyMap<string, number> = new Map([
  ["music", EVENT_MISSION_GROUP.music],
  ["buff", EVENT_MISSION_GROUP.music],
  ["second", EVENT_MISSION_GROUP.month],
  ["boss", EVENT_MISSION_GROUP.month],
]);

function refreshMissions(player: Player): void {
  const missions = EventMissionCatalog.tryLoadDefault();
  if (missions) refreshEventMissions(player, missions);
}

/**
 * Counts one won fight for the missions. The "issue" of a concert level is the MusicTowerTotal row it
 * hangs under, that of the anniversary and boss challenge levels their event id (Id column).
 */
function recordMissionPass(
  player: Player,
  catalog: NamedTowerCatalog,
  family: NamedFamily,
  level: NamedLevel,
  body: Record<string, unknown>,
  vigour: number,
): void {
  const group = MISSION_FAMILIES.get(family.key) ?? 0;
  bumpMission(player, MISSION_COUNTER.vigour(group), vigour);
  const issue =
    family.key === "music"
      ? (catalog.musicIssueOfLevel.get(level.levelId) ?? 0)
      : level.tower;
  const type = family.activityType;
  if (level.type === 2) return;
  if (level.type === 0) {
    bumpMission(player, MISSION_COUNTER.clear(issue, type));
    const kills = whole(fieldRecord(body.tbKillMonster).totalkillMonster) ?? 0;
    bumpMission(player, MISSION_COUNTER.kills(group, issue), kills);
  }
  if (level.type === 1) bumpMission(player, MISSION_COUNTER.special(issue, type));
  bumpMission(player, MISSION_COUNTER.level(issue, type, level.levelId));
  bumpMission(player, MISSION_COUNTER.diff(group, level.levelId, level.diff));
}

/** Interest level 71 belongs to the first concert issue (tasks 1/554-556), 72 to the next (557-559). */
function interestTasks(levelId: number): {
  gained: number;
  played: number;
  best: number;
} {
  return levelId === 71
    ? { gained: 554, played: 555, best: 556 }
    : { gained: 557, played: 558, best: 559 };
}

function interestChances(player: Player, levelId: number): number {
  const tasks = interestTasks(levelId);
  return towerTask(player, 1, tasks.gained) - towerTask(player, 1, tasks.played);
}

/** One interest fight used up: the played counter, the mission counter and the best score. */
function settleInterest(player: Player, level: NamedLevel, score: number): void {
  const tasks = interestTasks(level.levelId);
  setTowerTask(player, 1, tasks.played, towerTask(player, 1, tasks.played) + 1);
  if (score > towerTask(player, 1, tasks.best))
    setTowerTask(player, 1, tasks.best, score);
  bumpMission(player, MISSION_COUNTER.interest(level.levelId === 71 ? 1 : 2));
}

/** FirstAward of an interest level: [g-d-p-l-n-score] paid every run for the score reached (LevelManager:GetScoreReward). */
function interestScoreAwards(level: NamedLevel, score: number): number[][] {
  const paid: number[][] = [];
  if (score <= 0) return paid;
  for (const award of level.firstScored) {
    if (score < award.score) break;
    const same = paid.find(
      (entry) => entry.slice(0, 4).join("-") === award.award.slice(0, 4).join("-"),
    );
    if (same) same[4]! += award.award[4];
    else paid.push([...award.award]);
  }
  return paid;
}

// ---------------------------------------------------------------- war chess board (539)

/**
 * The board of WarChessTower.lua lives in task group 97: the map and its cells (tasks 500-1000, one per
 * cell, GridStates), steps, round, boss moves, team health and boss health. The client finds the boss
 * paths itself and the server applies each move. [INFER] Nothing in the client or the tables says how
 * many steps a team gets in a round (one here, items add more), what a boss reaching the cafe costs (the
 * map is lost) or how the score of a hard map is worked out (1000 less 50 per round and 20 per item).
 */
const CHESS_CELL = {
  empty: 0,
  cafe: 1,
  team: [3, 4],
  boss: 5,
  wall: 11,
  obstacle: 12,
} as const;
const CHESS_PHASE = { shift: 29, boss: 1, won: 2, lost: 3 } as const;
/** WarChessTower.Error. */
const CHESS_ERROR = { lock: 1, init: 2, birth: 3, move: 4, team: 5 } as const;
const CHESS_FULL_TEAM = 100 | (100 << 8) | (100 << 16) | (100 << 24);

function chessGrid(map: ChessMap, x: number, y: number): number {
  return x + 1 + y * (map.columns + 1);
}

function chessCells(map: ChessMap): number {
  return (map.columns + 1) * (map.rows + 1);
}

function chessTask(player: Player, key: number): number {
  return towerTask(player, CHESS_TASK.group, key);
}

function chessSet(player: Player, key: number, value: number): void {
  setTowerTask(player, CHESS_TASK.group, key, value);
}

function chessCurrentMap(player: Player, catalog: NamedTowerCatalog): ChessMap | null {
  const value = chessTask(player, CHESS_TASK.map);
  return (
    catalog.chessMaps.get(
      `${value & 0x3ff}:${(value >> 10) & 0x3ff}:${(value >> 20) & 0xfff}`,
    ) ?? null
  );
}

function chessPhase(player: Player): number {
  return chessTask(player, CHESS_TASK.bossMove) >>> CHESS_PHASE.shift;
}

function chessClearBoard(player: Player): void {
  for (let key = CHESS_TASK.grid; key <= CHESS_TASK.gridEnd; key++)
    chessSet(player, key, 0);
  for (let boss = 1; boss <= 6; boss++) chessSet(player, CHESS_TASK.bossHp + boss, 0);
  for (const key of [
    CHESS_TASK.map,
    CHESS_TASK.steps,
    CHESS_TASK.fightCache,
    ...CHESS_TASK.teamHp,
    CHESS_TASK.bossMove,
    CHESS_TASK.round,
    CHESS_TASK.freeze,
  ])
    chessSet(player, key, 0);
}

function chessSteps(player: Player, team: number): number {
  const value = chessTask(player, CHESS_TASK.steps);
  return team === 1 ? value & 0xffff : value >>> 16;
}

function chessSetSteps(player: Player, team: number, steps: number): void {
  const value = chessTask(player, CHESS_TASK.steps);
  const other = team === 1 ? value >>> 16 : value & 0xffff;
  chessSet(
    player,
    CHESS_TASK.steps,
    team === 1 ? steps | (other << 16) : other | (steps << 16),
  );
}

function chessTeamAlive(player: Player, team: number): boolean {
  return chessTask(player, CHESS_TASK.teamHp[team - 1]!) !== 0;
}

function chessCellOf(player: Player, map: ChessMap, state: number): number {
  for (let cell = 1; cell <= chessCells(map); cell++)
    if (chessTask(player, CHESS_TASK.grid + cell) === state) return cell;
  return 0;
}

function chessMinRoundInfo(
  player: Player,
  catalog: NamedTowerCatalog,
): Record<string, number> {
  const info: Record<string, number> = {};
  for (const map of catalog.chessMaps.values()) {
    const best = chessTask(
      player,
      CHESS_TASK.minRound + map.mapId + (map.diff - 1) * CHESS_TASK.maxMaps,
    );
    if (best > 0) info[`${map.mapId}_${map.diff}`] = best;
  }
  return info;
}

function chessMapEnded(
  player: Player,
  catalog: NamedTowerCatalog,
  outcome: TowerOutcome,
): void {
  (outcome.pushes ??= []).push({
    command: NAMED_FAMILIES.chess.enter + 3,
    body: { nType: 6, tbInfo: chessMinRoundInfo(player, catalog) },
  });
}

function chessWin(player: Player, map: ChessMap): void {
  const round = chessTask(player, CHESS_TASK.round);
  const rounds = round & 0xffff;
  const items = round >>> 16;
  chessSet(player, CHESS_TASK.bossMove, CHESS_PHASE.won * 2 ** CHESS_PHASE.shift);
  const passKey = CHESS_TASK.mapPass + map.mapId;
  chessSet(player, passKey, (chessTask(player, passKey) | (1 << map.diff)) >>> 0);
  const bestKey = CHESS_TASK.minRound + map.mapId + (map.diff - 1) * CHESS_TASK.maxMaps;
  if (chessTask(player, bestKey) === 0 || rounds < chessTask(player, bestKey))
    chessSet(player, bestKey, rounds);
  if (map.diff > 1) {
    const scoreKey = CHESS_TASK.mapScore + map.mapId;
    const score = Math.max(0, 1000 - 50 * rounds - 20 * items);
    if (score > chessTask(player, scoreKey)) chessSet(player, scoreKey, score);
  }
}

function chessLose(player: Player): void {
  chessSet(player, CHESS_TASK.bossMove, CHESS_PHASE.lost * 2 ** CHESS_PHASE.shift);
}

/** The boss fight a move starts: 536 is pushed to the client, which loads the level with the team's formation. */
function chessStartFight(
  player: Player,
  catalog: NamedTowerCatalog,
  map: ChessMap,
  team: number,
  boss: number,
  byBoss: boolean,
  outcome: TowerOutcome,
): boolean {
  const bossRow = catalog.chessBosses.get(map.bosses[boss - 1]?.[2] ?? 0);
  const level = bossRow
    ? catalog.level("chess", bossRow.actId, bossRow.levelId, 0)
    : null;
  const formationId = CHESS_TEAM_FORMATION[team - 1];
  if (!level || !formationId || !player.formations.some(({ id }) => id === formationId))
    return false;
  chessSet(player, CHESS_TASK.fightCache, (byBoss ? 1 : 0) | (team << 1) | (boss << 6));
  namedState(player).run = {
    id: randomUUID(),
    family: "chess",
    tower: level.tower,
    level: level.levelId,
    diff: 0,
    node: 0,
    active: true,
    activityType: ACTIVITY_TYPE.warChess,
    formationId,
    cardGuids: fightRoster(player, formationId),
    resultCmd: 0,
    reply: null,
  };
  (outcome.pushes ??= []).push({
    command: NAMED_FAMILIES.chess.enter,
    body: {
      tbData: { nId: level.tower, nLevelId: level.levelId, nFormationId: formationId },
      tbDrop: [],
      tbDropItems: [],
    },
  });
  return true;
}

/** A won boss fight (537 of a type 1 level): the team takes the boss's cell, the boss is gone. */
function chessBossWon(
  player: Player,
  catalog: NamedTowerCatalog,
  body: Record<string, unknown>,
  outcome: TowerOutcome,
): void {
  const cache = chessTask(player, CHESS_TASK.fightCache);
  const team = (cache >> 1) & 0x1f;
  const boss = (cache >> 6) & 0x1f;
  const map = chessCurrentMap(player, catalog);
  if (!map || (team !== 1 && team !== 2) || boss === 0) return;
  const state = positional(body.tbTeamState);
  if (state && state.length >= 4) {
    const byte = (index: number): number =>
      Math.max(0, Math.min(100, whole(state[index]) ?? 0));
    chessSet(
      player,
      CHESS_TASK.teamHp[team - 1]!,
      byte(0) | (byte(1) << 8) | (byte(2) << 16) | (byte(3) << 24),
    );
  }
  chessSet(player, CHESS_TASK.bossHp + boss, 0);
  const mine = CHESS_CELL.team[team - 1]!;
  let bossesLeft = false;
  for (let cell = 1; cell <= chessCells(map); cell++) {
    const key = CHESS_TASK.grid + cell;
    const value = chessTask(player, key);
    if (value === CHESS_CELL.boss + boss) chessSet(player, key, mine);
    else if (value === mine) chessSet(player, key, CHESS_CELL.empty);
    else if (value > CHESS_CELL.boss && value <= CHESS_CELL.boss + 5) bossesLeft = true;
  }
  chessSet(player, CHESS_TASK.fightCache, 0);
  if (!bossesLeft) {
    const chessPage = CHESS_MISSION_PAGES.get(map.id);
    if (chessPage !== undefined) outcome.missionPage = chessPage;
    const scoreKey = CHESS_TASK.mapScore + map.mapId;
    const bestBefore = chessTask(player, scoreKey);
    chessWin(player, map);
    // A board won (type 261 [board, difficulty, count]) and its better score (type 99 [points, 29]).
    countTowerMissions(outcome, {
      [`261:${map.mapId}:${map.diff}`]: 1,
      "99:29": chessTask(player, scoreKey) - bestBefore,
    });
    chessMapEnded(player, catalog, outcome);
  }
}

/** A lost boss fight (538): the boss keeps the health it has left, the team is out. */
function chessBossFailed(
  player: Player,
  catalog: NamedTowerCatalog,
  body: Record<string, unknown>,
  outcome: TowerOutcome,
): void {
  const cache = chessTask(player, CHESS_TASK.fightCache);
  const team = (cache >> 1) & 0x1f;
  const boss = (cache >> 6) & 0x1f;
  if ((team !== 1 && team !== 2) || boss === 0) return;
  const left = Number(body.bossLeftHp);
  if (Number.isFinite(left))
    chessSet(player, CHESS_TASK.bossHp + boss, Math.max(0, Math.min(100, left)));
  chessSet(player, CHESS_TASK.teamHp[team - 1]!, 0);
  chessSet(player, CHESS_TASK.fightCache, 0);
  const map = chessCurrentMap(player, catalog);
  // The team is out: it leaves the grid, so no boss targets it again.
  if (map) {
    const cell = chessCellOf(player, map, CHESS_CELL.team[team - 1]!);
    if (cell > 0) chessSet(player, CHESS_TASK.grid + cell, CHESS_CELL.empty);
  }
  if (map && !chessTeamAlive(player, 1) && !chessTeamAlive(player, 2)) {
    chessLose(player);
    chessMapEnded(player, catalog, outcome);
  }
}

/** One LuaCall 539: the sub-command is nType. The reply is { nType, nError? } (WarChessTower:OnServerRsp). */
function applyChessBoard(
  player: Player,
  body: Record<string, unknown>,
  catalog: NamedTowerCatalog,
  outcome: TowerOutcome,
): void {
  const type = whole(body.nType) ?? 0;
  const reply: Record<string, unknown> = { nType: type };
  outcome.response = reply;
  const fail = (code: number): void => {
    reply.nError = code;
  };
  const map = type === 1 ? null : chessCurrentMap(player, catalog);
  const ended = (): boolean => chessPhase(player) >= CHESS_PHASE.won;

  switch (type) {
    case 1: {
      const id = whole(body.id) ?? 0;
      const mapId = whole(body.mapId) ?? 0;
      const diff = whole(body.diff) ?? 0;
      const team1 = whole(body.team1) ?? 0;
      const team2 = whole(body.team2) ?? 0;
      const config = catalog.chessMaps.get(`${id}:${mapId}:${diff}`);
      if (!config) return fail(CHESS_ERROR.init);
      if (
        diff > 1 &&
        ((chessTask(player, CHESS_TASK.mapPass + mapId) >>> (diff - 1)) & 1) === 0
      )
        return fail(CHESS_ERROR.lock);
      const births = config.birth.map(([x, y]) => chessGrid(config, x!, y!));
      if (team1 === team2 || !births.includes(team1) || !births.includes(team2))
        return fail(CHESS_ERROR.birth);
      chessClearBoard(player);
      chessSet(player, CHESS_TASK.map, id | (mapId << 10) | (diff << 20));
      for (const [x, y] of config.walls)
        chessSet(player, CHESS_TASK.grid + chessGrid(config, x!, y!), CHESS_CELL.wall);
      config.bosses.forEach(([x, y], index) => {
        chessSet(
          player,
          CHESS_TASK.grid + chessGrid(config, x!, y!),
          CHESS_CELL.boss + index + 1,
        );
        chessSet(player, CHESS_TASK.bossHp + index + 1, 100);
      });
      if (config.cafe.length >= 2)
        chessSet(
          player,
          CHESS_TASK.grid + chessGrid(config, config.cafe[0]!, config.cafe[1]!),
          CHESS_CELL.cafe,
        );
      chessSet(player, CHESS_TASK.grid + team1, CHESS_CELL.team[0]);
      chessSet(player, CHESS_TASK.grid + team2, CHESS_CELL.team[1]);
      chessSet(player, CHESS_TASK.teamHp[0]!, CHESS_FULL_TEAM);
      chessSet(player, CHESS_TASK.teamHp[1]!, CHESS_FULL_TEAM);
      chessSet(player, CHESS_TASK.round, 1);
      chessSet(player, CHESS_TASK.steps, 1 | (1 << 16));
      return;
    }
    case 2:
      chessClearBoard(player);
      return;
    case 3: {
      const team = whole(body.teamId) ?? 0;
      const cell = whole(body.gridId) ?? 0;
      if (!map || (team !== 1 && team !== 2) || ended() || chessPhase(player) !== 0)
        return fail(CHESS_ERROR.move);
      if (chessSteps(player, team) < 1 || cell < 1 || cell > chessCells(map))
        return fail(CHESS_ERROR.move);
      const from = chessCellOf(player, map, CHESS_CELL.team[team - 1]!);
      const width = map.columns + 1;
      const distance =
        Math.abs(((from - 1) % width) - ((cell - 1) % width)) +
        Math.abs(Math.floor((from - 1) / width) - Math.floor((cell - 1) / width));
      const target = chessTask(player, CHESS_TASK.grid + cell);
      const bossIndex = target - CHESS_CELL.boss;
      const attack = bossIndex >= 1 && bossIndex <= 5;
      if (from === 0 || distance !== 1 || (!attack && target !== CHESS_CELL.empty))
        return fail(CHESS_ERROR.move);
      if (attack) {
        if (!chessStartFight(player, catalog, map, team, bossIndex, false, outcome))
          return fail(CHESS_ERROR.team);
        chessSetSteps(player, team, chessSteps(player, team) - 1);
        return;
      }
      chessSetSteps(player, team, chessSteps(player, team) - 1);
      chessSet(player, CHESS_TASK.grid + from, CHESS_CELL.empty);
      chessSet(player, CHESS_TASK.grid + cell, CHESS_CELL.team[team - 1]!);
      return;
    }
    case 4:
      if (!map || ended() || chessPhase(player) !== 0) return fail(CHESS_ERROR.move);
      chessSet(player, CHESS_TASK.bossMove, CHESS_PHASE.boss * 2 ** CHESS_PHASE.shift);
      return;
    case 5: {
      if (!map || ended()) return fail(CHESS_ERROR.move);
      const move = body.tbMove;
      if (typeof move !== "object" || move === null) {
        // Every boss has moved: the next player round starts.
        chessSet(player, CHESS_TASK.bossMove, 0);
        chessSet(player, CHESS_TASK.freeze, 0);
        chessSet(player, CHESS_TASK.round, chessTask(player, CHESS_TASK.round) + 1);
        chessSet(
          player,
          CHESS_TASK.steps,
          (chessTeamAlive(player, 1) ? 1 : 0) |
            ((chessTeamAlive(player, 2) ? 1 : 0) << 16),
        );
        return;
      }
      const fields = move as Record<string, unknown>;
      const boss = whole(fields.bossIdx) ?? 0;
      const from = whole(fields.fromGrid) ?? 0;
      const aim = whole(fields.aimGrid) ?? 0;
      if (
        chessPhase(player) !== CHESS_PHASE.boss ||
        boss < 1 ||
        boss > 5 ||
        chessTask(player, CHESS_TASK.grid + from) !== CHESS_CELL.boss + boss ||
        aim < 1 ||
        aim > chessCells(map)
      )
        return fail(CHESS_ERROR.move);
      const target = chessTask(player, CHESS_TASK.grid + aim);
      const moved = chessTask(player, CHESS_TASK.bossMove) | (1 << boss);
      if (target === CHESS_CELL.cafe) {
        chessLose(player);
        reply.nType = 6;
        reply.tbInfo = chessMinRoundInfo(player, catalog);
        return;
      }
      const team = CHESS_CELL.team.indexOf(target as 3 | 4) + 1;
      if (team > 0) {
        // The boss catches a team: that fight is played before the round goes on.
        if (!chessStartFight(player, catalog, map, team, boss, true, outcome))
          return fail(CHESS_ERROR.team);
        chessSet(
          player,
          CHESS_TASK.bossMove,
          moved | (CHESS_PHASE.boss * 2 ** CHESS_PHASE.shift),
        );
        return;
      }
      // The client's path finder walks over other bosses, walls and obstacles (warchesstower.lua), and it
      // stops asking for boss moves after an error: such a move is answered as done and the boss stays put.
      if (target !== CHESS_CELL.empty) {
        chessSet(
          player,
          CHESS_TASK.bossMove,
          moved | (CHESS_PHASE.boss * 2 ** CHESS_PHASE.shift),
        );
        return;
      }
      chessSet(
        player,
        CHESS_TASK.bossMove,
        moved | (CHESS_PHASE.boss * 2 ** CHESS_PHASE.shift),
      );
      chessSet(player, CHESS_TASK.grid + from, CHESS_CELL.empty);
      chessSet(player, CHESS_TASK.grid + aim, CHESS_CELL.boss + boss);
      return;
    }
    case 7: {
      if (!map || ended() || chessPhase(player) !== 0) return fail(CHESS_ERROR.move);
      const item = catalog.chessItems.get(`${map.id}:${whole(body.itemId) ?? 0}`);
      const round = chessTask(player, CHESS_TASK.round);
      if (!item || (map.maxItems > 0 && round >>> 16 >= map.maxItems))
        return fail(CHESS_ERROR.team);
      const team = whole(body.teamIdx) ?? 0;
      const bossIdx = whole(body.bossIdx) ?? 0;
      const cell = whole(body.gridId) ?? 0;
      const bossCell = chessCellOf(player, map, CHESS_CELL.boss + bossIdx);
      if (
        (item.skill <= 2 && team !== 1 && team !== 2) ||
        (item.skill === 3 &&
          (cell < 1 ||
            cell > chessCells(map) ||
            chessTask(player, CHESS_TASK.grid + cell) !== CHESS_CELL.empty)) ||
        (item.skill === 4 && (bossIdx < 1 || bossCell === 0))
      )
        return fail(CHESS_ERROR.move);
      if (!takeTowerItem(player, item.gdpl, 1, outcome)) return fail(CHESS_ERROR.team);
      chessSet(player, CHESS_TASK.round, round + (1 << 16));
      if (item.skill <= 2)
        chessSetSteps(player, team, chessSteps(player, team) + item.skill);
      else if (item.skill === 3)
        chessSet(player, CHESS_TASK.grid + cell, CHESS_CELL.obstacle);
      else
        chessSet(
          player,
          CHESS_TASK.freeze,
          (chessTask(player, CHESS_TASK.freeze) | (1 << bossIdx)) >>> 0,
        );
      return;
    }
    case 8:
      reply.tbInfo = chessMinRoundInfo(player, catalog);
      return;
    default:
      return fail(CHESS_ERROR.init);
  }
}

/** Applies one request of these families. Throws EventTowerError for a refusal. */
function applyNamedTowerRequest(
  player: Player,
  request: NamedTowerRequest,
  catalog: NamedTowerCatalog,
  random: (maxExclusive: number) => number,
  now = Date.now(),
): TowerOutcome {
  const outcome: TowerOutcome = {
    response: {},
    itemGuids: new Set(),
    moneyIds: new Set(),
    girlIds: new Set(),
    experience: null,
  };
  const finishAwards = (): void => {
    const reconciliation = reconcileGirlAppearanceState(player, outcome.itemGuids);
    for (const girlId of reconciliation.updatedGirlIds) outcome.girlIds.add(girlId);
    reconcileGirlFetterUnlocks(player);
  };
  const state = namedState(player);
  // A call that names its event works on that event's own record (event-records-data.ts).
  if (
    (request.kind === "enter" ||
      request.kind === "pass" ||
      request.kind === "fail" ||
      request.kind === "scoreAward") &&
    isRecordFamily(request.family)
  )
    selectEventRecord(
      (state.records ??= {}),
      player.taskValues,
      request.family,
      request.towerId,
    );

  switch (request.kind) {
    case "echo":
      outcome.response = { [request.field]: request.value };
      return outcome;

    case "mixSpCount":
      // [INFER] no client code or table says what the SP count counts.
      outcome.response = { spCount: 0 };
      return outcome;

    case "secondBarrage":
      outcome.response = [];
      return outcome;

    case "coopEventReward": {
      // UI_CoopEventAward: the score goals of this week's 3P9C event reached and not paid.
      const event = onlineEventCatalog().current(now);
      const awards = event ? coopEventGoalReward(player, event) : [];
      grantTowerAwards(player, awards, outcome);
      finishAwards();
      outcome.response = namedAwardRows(awards);
      return outcome;
    }

    case "onlineStory": {
      // UI_CoopEventInfo played the current story node of this week's 3P9C event.
      const event = onlineEventCatalog().current(now);
      let paidStory = "";
      const awards = event
        ? coopEventStory(player, event, request.node, (story) => {
            if (storyPaid(player, catalog, story)) return false;
            paidStory = story;
            return true;
          })
        : null;
      if (!awards) {
        outcome.response = [];
        return outcome;
      }
      markStoryPaid(player, paidStory);
      grantTowerAwards(player, awards, outcome);
      finishAwards();
      outcome.response = namedAwardRows(awards);
      return outcome;
    }

    case "mixBarrage": {
      const sizes = catalog.barrageSizes;
      if (
        request.message &&
        request.message.every((index, column) => index <= (sizes[column] ?? 0))
      ) {
        const list = (state.barrage ??= []);
        list.push(request.message);
        if (list.length > 100) list.shift();
        // Comments sent in the Christmas tower (type 217).
        countTowerMissions(outcome, { "217": 1 });
      }
      outcome.response = (state.barrage ?? []).map((content) => ({
        roleid: player.roleId,
        rolename: player.name,
        content,
      }));
      return outcome;
    }

    case "mixCartoon": {
      // UI_CoopEventInfoSP plays a cartoon node of the mixed event itself and tells the server afterwards.
      const activity = mixActivityId(player, catalog);
      const level = catalog.level("mix", activity, request.node, 0);
      const family = NAMED_FAMILIES.mix;
      if (!level || !catalog.mixCartoons.has(`${activity}:${request.node}`)) {
        outcome.response = [];
        return outcome;
      }
      const { first, before } = namedRecordFirst(player, family, level);
      if (!first) {
        outcome.response = [];
        return outcome;
      }
      setTowerTask(
        player,
        family.group,
        family.recordKey(level),
        (before | (1 << family.recordBit(level))) >>> 0,
      );
      // The online 3P9C event may have paid this story already (storyPaid).
      const story = catalog.mixCartoonStory.get(`${activity}:${request.node}`) ?? "";
      if (namedState(player).stories?.includes(story)) {
        outcome.response = [];
        return outcome;
      }
      markStoryPaid(player, story);
      grantTowerAwards(player, level.firstAwards, outcome);
      finishAwards();
      outcome.response = namedAwardRows(level.firstAwards);
      return outcome;
    }

    case "coopSaveSp": {
      const run = readNamedRun(state);
      const sp = run?.family === "coop" ? run.sp : undefined;
      if (!sp || sp.settled) {
        outcome.response = [];
        return outcome;
      }
      sp.settled = true;
      const paid: number[][] = [];
      if (request.save) {
        if (sp.payout && sp.payout[4] > 0) {
          grantTowerAwards(player, [sp.payout], outcome);
          paid.push([...sp.payout]);
        }
        const best = towerTask(player, 68, COOP_TASK.maxScore);
        if (request.maxDamage > best)
          setTowerTask(player, 68, COOP_TASK.maxScore, request.maxDamage);
        // Damage dealt to the boss of one survey (type 203 [damage, period]); a result
        // the player does not keep is not sent.
        if (run && request.maxDamage > 0)
          countTowerMissions(outcome, { [`203:${run.tower}`]: request.maxDamage });
      }
      finishAwards();
      outcome.response = paid;
      return outcome;
    }

    case "scoreAward": {
      const awards = (
        request.family === "buff" ? catalog.buffAwards : catalog.bossAwards
      ).get(request.towerId);
      if (!awards) throw refuse(NAMED_ERROR.invalid, "no_score_awards");
      const group = NAMED_FAMILIES[request.family].group;
      const gotKey = request.family === "buff" ? BUFF_TASK.got : BOSS_TASK.got;
      let total: number;
      if (request.family === "buff") {
        total = towerTask(player, group, BUFF_TASK.total);
      } else {
        // BossChallengeLogic:GetTotalScore: the best score of each level over its difficulties, summed.
        const best = new Map<number, number>();
        for (const level of catalog.eventLevels("boss", request.towerId)) {
          const score = towerTask(
            player,
            group,
            BOSS_TASK.score + (level.levelId - 1) * BOSS_TASK.diffCount + level.diff,
          );
          best.set(level.levelId, Math.max(best.get(level.levelId) ?? 0, score));
        }
        total = [...best.values()].reduce((sum, score) => sum + score, 0);
      }
      const got = towerTask(player, group, gotKey);
      const due = awards.filter((row) => row.score > got && row.score <= total);
      if (due.length === 0)
        throw refuse(
          total <= got ? NAMED_ERROR.gotAward : NAMED_ERROR.point,
          total <= got ? "nothing_new" : "score_too_low",
        );
      const granted: number[][] = [];
      for (const row of due) {
        grantTowerAwards(player, row.awards, outcome);
        granted.push(...namedAwardRows(row.awards));
      }
      setTowerTask(player, group, gotKey, Math.max(...due.map((row) => row.score)));
      finishAwards();
      outcome.response = { tbAward: granted };
      return outcome;
    }

    case "linkageMission": {
      const rows = catalog.linkageMissions.get(linkageActivityId(player, catalog));
      const achievements = ActivityAchievementCatalog.loadDefault();
      const config = achievements.achievement(
        ACTIVITY_ACHIEVEMENT_TASK_GROUP,
        request.missionId,
      );
      const listed =
        rows &&
        (request.missionId === rows.daily ||
          (request.stateId >= 1 &&
            request.stateId <= 4 &&
            rows.states[request.stateId - 1]!.includes(request.missionId)));
      if (!rows || !config || !listed)
        throw refuse(NAMED_ERROR.invalid, "unknown_mission");
      // IsMissionStateComp: a state opens when every mission of the states before it is claimed.
      // The daily mission is not part of a state: the client lets every tab send it.
      for (
        let state = 1;
        state < request.stateId && request.missionId !== rows.daily;
        state++
      )
        for (const id of rows.states[state - 1]!) {
          const value =
            player.taskValues[
              String(makeAchievementTaskId(ACTIVITY_ACHIEVEMENT_TASK_GROUP, id))
            ] ?? 0;
          if (!hasClaimedAchievement(value))
            throw refuse(NAMED_ERROR.noAward, "state_locked");
        }
      refreshLinkageMissions(player, catalog);
      const key = String(
        makeAchievementTaskId(ACTIVITY_ACHIEVEMENT_TASK_GROUP, config.id),
      );
      const value = player.taskValues[key] ?? 0;
      if (hasClaimedAchievement(value))
        throw refuse(NAMED_ERROR.gotAward, "already_claimed");
      if (achievementProgress(value) < requiredAchievementCount(config))
        throw refuse(NAMED_ERROR.noAward, "not_completed");
      if (!config.awards) throw refuse(NAMED_ERROR.invalid, "unsupported_award");
      // 15-96 (richman points) has no AutoUse rule here and stays an inventory stack.
      grantTowerAwards(player, config.awards, outcome);
      player.taskValues[key] = makeAchievementTaskValue(
        achievementProgress(value),
        true,
      );
      finishAwards();
      outcome.response = { tbReward: namedAwardRows(config.awards) };
      return outcome;
    }

    case "linkageGacha": {
      // The pond draw of the Railgun gacha screen: one token per draw, slots of TowerPond.txt.
      const slots = catalog.linkagePonds.get(request.pondId);
      const token = catalog.linkageToken;
      if (!slots || !token) throw refuse(NAMED_ERROR.pondEmpty, "unknown_pond");
      const slotKey = (pond: number, position: number): number =>
        LINKAGE_TASK.gacha + (pond - 1) * LINKAGE_TASK.pondSize + position;
      const left = (pond: number, list: readonly LinkagePondSlot[]): number =>
        pondStockLeft(
          list,
          list.map((_, index) => towerTask(player, 63, slotKey(pond, index + 1))),
        );
      // LinkageActivityLogic:IsPondUnlock: the last pond opens when every earlier one is empty.
      const lastPond = Math.max(...catalog.linkagePonds.keys());
      if (request.pondId === lastPond)
        for (const [pond, list] of catalog.linkagePonds)
          if (pond !== lastPond && left(pond, list) > 0)
            throw refuse(NAMED_ERROR.pondEmpty, "pond_locked");
      const wallet = player.money.find(({ id }) => id === token.moneyId);
      if (left(request.pondId, slots) === 0)
        throw refuse(NAMED_ERROR.pondEmpty, "pond_exhausted");
      if ((wallet?.count ?? 0) < token.cost)
        throw refuse(NAMED_ERROR.point, "not_enough_tokens");
      if (wallet) wallet.count -= token.cost;
      outcome.moneyIds.add(token.moneyId);
      const records = slots.map((_, index) =>
        towerTask(player, 63, slotKey(request.pondId, index + 1)),
      );
      const items: number[][] = [];
      for (let draw = 0; draw < token.times; draw++) {
        const pick = pickPondSlot(slots, records, random);
        if (pick < 0) break;
        records[pick] = records[pick]! + 1;
        setTowerTask(player, 63, slotKey(request.pondId, pick + 1), records[pick]!);
        const slot = slots[pick]!;
        grantTowerAwards(player, [slot.award], outcome);
        // UI_RailgunGacha:OnGachaRsp treats a sixth value as "special" for its effect.
        items.push(slot.special ? [...slot.award, 1] : [...slot.award]);
      }
      finishAwards();
      outcome.response = { tbItem: items };
      return outcome;
    }

    case "fan":
      // The concert exchange hub opens through FanEvent_GetList (354) and waits for it: no idol vote here.
      outcome.response = namedTowerErrorReply(request, 0);
      return outcome;

    case "chess":
      applyChessBoard(player, request.body, catalog, outcome);
      return outcome;

    case "musicGame": {
      if (request.op === "friendRank") {
        // The client puts the player into the list itself (UI_MusicSelect:OnFriendRankDataResponse).
        outcome.response = { musicId: request.gameId, tbList: [] };
        return outcome;
      }
      if (request.op === "rank") {
        // Indexed by game id (the client reads tb[Id]); pos 0 shows "not ranked": no other players.
        const list: unknown[] = [];
        for (let id = 1; id <= MUSIC_GAME_TASK.maxGameId; id++) {
          const score = towerTask(
            player,
            MUSIC_GAME_TASK.group,
            MUSIC_GAME_TASK.score + id,
          );
          if (score > 0) list[id - 1] = { pos: 0, score };
        }
        outcome.response = Array.from(list, (entry) => entry ?? null);
        return outcome;
      }
      outcome.response = {};
      if (
        request.gameId < 1 ||
        request.gameId > MUSIC_GAME_TASK.maxGameId ||
        request.score <= 0
      )
        return outcome;
      const key = MUSIC_GAME_TASK.score + request.gameId;
      if (request.score > towerTask(player, MUSIC_GAME_TASK.group, key))
        setTowerTask(player, MUSIC_GAME_TASK.group, key, request.score);
      refreshMissions(player);
      bumpMission(player, MISSION_COUNTER.musicGame);
      // Ratings 1 C, 2 B, 3 A, 4 S: a play counts for every rating up to its own (AchieveType 191).
      for (let rating = 1; rating <= Math.min(4, request.rating); rating++)
        bumpMission(player, MISSION_COUNTER.rating(rating));
      refreshMissions(player);
      return outcome;
    }

    case "mission": {
      const missions = EventMissionCatalog.tryLoadDefault();
      if (!missions) throw refuse(MISSION_ERROR.missing, "no_mission_tables");
      refreshEventMissions(player, missions);
      const ids = [...new Set(request.ids)];
      const paid: number[][] = [];
      let claimedCount = 0;
      for (const id of ids) {
        const row = missions.mission(request.group, id);
        const alone = ids.length === 1;
        const value = row
          ? (player.taskValues[missionTaskKey(row.group, row.id)] ?? 0)
          : 0;
        // A single claim says why it fails; a claim of a list pays what is ready.
        if (!row) {
          if (alone) throw refuse(MISSION_ERROR.missing, "unknown_mission");
          continue;
        }
        if ((value & 1) === 1) {
          if (alone) throw refuse(MISSION_ERROR.claimed, "already_claimed");
          continue;
        }
        if (value >>> 1 < row.required) {
          if (alone) throw refuse(MISSION_ERROR.notDone, "not_completed");
          continue;
        }
        grantTowerAwards(player, row.awards, outcome);
        player.taskValues[missionTaskKey(row.group, row.id)] = missionTaskValue(
          value >>> 1,
          true,
        );
        paid.push(...namedAwardRows(row.awards));
        claimedCount++;
      }
      if (claimedCount === 0)
        throw refuse(
          ids.length === 0 ? MISSION_ERROR.missing : MISSION_ERROR.notDone,
          "nothing_to_claim",
        );
      refreshEventMissions(player, missions);
      finishAwards();
      outcome.response = { Type: request.type, tbItem: paid };
      return outcome;
    }

    case "exchange": {
      const group = EXCHANGE_TASK.group;
      const season = catalog.exchangeSeasons.get(
        towerTask(player, group, EXCHANGE_TASK.season),
      );
      switch (request.op) {
        case "refresh":
          // Nobody else lists collection pieces here: the board stays empty. The client stops sending 381 once
          // the day's count is at the limit, so the count starts again here as well (and at login).
          rollExchangeDay(player);
          outcome.response = { tbData: [] };
          return outcome;
        case "log":
          outcome.response = { tbList: [] };
          return outcome;
        case "give":
          // Unreachable with an empty board; the answer the client uses when a piece is gone.
          outcome.response = {
            Error: 20122,
            TypeId: request.typeId,
            RoleId: request.roleId,
          };
          return outcome;
        case "listing": {
          if (!season || request.typeId < 1 || request.typeId > 4)
            throw refuse(EXCHANGE_ERROR.window, "no_season");
          rollExchangeDay(player);
          const flags = towerTask(player, group, EXCHANGE_TASK.listingFlags);
          const bit = 1 << request.typeId;
          if (request.cancel) {
            setTowerTask(player, group, EXCHANGE_TASK.listingFlags, flags & ~bit);
          } else {
            const count = towerTask(player, group, EXCHANGE_TASK.listingCount);
            if ((flags & bit) !== 0 || count >= season.maxListing)
              throw refuse(EXCHANGE_ERROR.window, "cannot_list");
            setTowerTask(player, group, EXCHANGE_TASK.listingFlags, flags | bit);
            setTowerTask(player, group, EXCHANGE_TASK.listingCount, count + 1);
          }
          outcome.response = {
            Error: 0,
            Type: request.cancel ? 1 : 0,
            TypeId: request.typeId,
          };
          return outcome;
        }
        case "award": {
          // [INFER] A full set of the four collection currencies pays the first rare reward not yet
          // received (TaskId order) and one basic reward; the client holds no such rule.
          if (!season || season.collections.length === 0)
            throw refuse(EXCHANGE_ERROR.window, "no_season");
          const wallets = season.collections.map(([moneyId, count]) => ({
            money: player.money.find(({ id }) => id === moneyId),
            count: count!,
          }));
          if (wallets.some(({ money, count }) => (money?.count ?? 0) < count))
            throw refuse(EXCHANGE_ERROR.tokens, "incomplete_collection");
          for (const { money, count } of wallets) {
            money!.count -= count;
            outcome.moneyIds.add(money!.id);
          }
          const rewards = catalog.exchangeRewards.filter(({ id }) => id === season.id);
          const received = (taskId: number): boolean =>
            ((towerTask(player, group, EXCHANGE_TASK.rare + Math.floor(taskId / 30)) >>>
              (taskId % 30)) &
              1) ===
            1;
          const rare = rewards
            .filter(({ type }) => type === 1)
            .sort((left, right) => left.taskId - right.taskId)
            .find(({ taskId }) => !received(taskId));
          const basic = rewards.filter(({ type }) => type === 2);
          const items: BaseAward[] = [];
          if (rare) {
            items.push(rare.award);
            const key = EXCHANGE_TASK.rare + Math.floor(rare.taskId / 30);
            setTowerTask(
              player,
              group,
              key,
              (towerTask(player, group, key) | (1 << (rare.taskId % 30))) >>> 0,
            );
          }
          if (basic.length > 0) items.push(basic[random(basic.length)]!.award);
          grantTowerAwards(player, items, outcome);
          setTowerTask(
            player,
            group,
            EXCHANGE_TASK.awardCount,
            towerTask(player, group, EXCHANGE_TASK.awardCount) + 1,
          );
          refreshMissions(player);
          finishAwards();
          outcome.response = { Items: namedAwardRows(items) };
          return outcome;
        }
      }
      return outcome;
    }

    case "enter": {
      const family = NAMED_FAMILIES[request.family];
      const level = resolveNamedLevel(player, catalog, request);
      if (!level || (family.fought && !family.fought(level)))
        throw refuse(NAMED_ERROR.invalid, "unknown_level");
      // The concert interest levels (type 6) cost no vigour: the tickets of task 1/554-559 are the limit.
      if (
        family.key === "music" &&
        level.type === 6 &&
        interestChances(player, level.levelId) < 1
      )
        throw refuse(NAMED_ERROR.exhausted, "no_interest_fight_left");
      let cardGuids: number[] = [];
      if (level.type !== 2 && !family.noFormation?.(level)) {
        if (
          request.formationId <= 0 ||
          !player.formations.some(({ id }) => id === request.formationId)
        )
          throw refuse(NAMED_ERROR.formation, "unknown_formation");
        if (towerVigour(player) < towerEnergyCost(player, level.cost))
          throw refuse(NAMED_ERROR.vigour, "insufficient_vigour");
        const cost = level.otherCost;
        if (
          cost &&
          (player.money.find(({ id }) => id === cost.moneyId)?.count ?? 0) < cost.count
        )
          throw refuse(NAMED_ERROR.noToken, "insufficient_tokens");
        cardGuids = fightRoster(player, request.formationId);
      }
      // A resent request while the same fight is open keeps its run.
      const open = readNamedRun(state);
      if (
        !open?.active ||
        open.family !== family.key ||
        open.tower !== level.tower ||
        open.level !== level.levelId ||
        open.diff !== level.diff
      ) {
        state.run = {
          id: randomUUID(),
          family: family.key,
          tower: level.tower,
          level: level.levelId,
          diff: level.diff,
          node: level.node,
          active: true,
          activityType: family.activityType,
          formationId: request.formationId,
          cardGuids,
          resultCmd: 0,
          reply: null,
        };
      }
      const data: Record<string, number> = {};
      for (const field of family.echo) {
        data[field] =
          field === "nType"
            ? family.echoRequestType
              ? (whole(request.body.nType) ?? family.activityType)
              : family.activityType
            : (whole(request.body[field]) ?? (field === "nodeId" ? request.node : 0));
      }
      if (coopMultiClear(family.key, level)) {
        // Multi-Clear Fight: nTimes is the Continuous Fight box count; the Power caps it.
        const requested = Math.max(
          1,
          Math.min(COOP_MAX_CLEARS, whole(request.body.nTimes) ?? 1),
        );
        const times = Math.max(1, affordableCoopClears(player, level, requested));
        state.run!.times = times;
        data.nTimes = times;
      }
      outcome.response = { tbData: data, tbDrop: [], tbDropItems: [] };
      return outcome;
    }

    case "pass": {
      const family = NAMED_FAMILIES[request.family];
      const level = resolveNamedLevel(player, catalog, request);
      if (!level) throw refuse(NAMED_ERROR.invalid, "unknown_level");
      const run = readNamedRun(state);
      if (
        !run ||
        run.family !== family.key ||
        run.tower !== level.tower ||
        run.level !== level.levelId ||
        run.diff !== level.diff
      )
        throw refuse(NAMED_ERROR.invalid, "no_matching_entry");
      if (!run.active) {
        // The client resends a settlement until it hears back: replay, never pay twice.
        if (run.resultCmd !== family.pass || run.reply === null)
          throw refuse(NAMED_ERROR.invalid, "entry_already_closed");
        outcome.response = structuredClone(run.reply);
        return outcome;
      }

      // Start the mission day first: the roll clears the counters of the day, so it must not come after a count.
      const counted = missionCounted(family, level);
      if (counted) refreshMissions(player);
      const wallet = walletSnapshot(player);
      // Multi-Clear Fight (coopMultiClear): this one fight pays the clears Enter answered.
      const times = coopMultiClear(family.key, level)
        ? Math.max(1, Math.min(COOP_MAX_CLEARS, run.times ?? 1))
        : 1;
      let cost = 0;
      const multiExperience: PlayerExperienceUpdate[] = [];
      if (times > 1) {
        // Each clear costs the Power of the player's level at that time; its exp may level up and refill
        // Power, as Enter counted (affordableCoopClears) and the bounty charges.
        for (let clear = 0; clear < times; clear += 1) {
          const clearCost = towerEnergyCost(player, level.cost);
          spendTowerVigour(player, clearCost, outcome, true);
          cost += clearCost;
          multiExperience.push(applyPlayerExperience(player, level.masterExp));
        }
      } else {
        cost = level.type === 2 ? 0 : towerEnergyCost(player, level.cost);
        spendTowerVigour(player, cost, outcome, true);
      }
      if (level.otherCost) {
        const wallet = player.money.find(({ id }) => id === level.otherCost!.moneyId);
        if (!wallet || wallet.count < level.otherCost.count)
          throw refuse(NAMED_ERROR.noToken, "insufficient_tokens");
        wallet.count -= level.otherCost.count;
        outcome.moneyIds.add(wallet.id);
      }

      const { first, before } = namedRecordFirst(player, family, level);
      // An interest level (concert type 6) pays by score on every run, not by first clear.
      const interest = family.key === "music" && level.type === 6;
      const score = whole(request.body.nScore) ?? 0;
      const awards: number[][] = rollTowerAwards(
        interest ? { ...level, firstAwards: [] } : level,
        first,
        run.id,
      );
      if (interest) awards.push(...interestScoreAwards(level, score));
      if (times > 1) {
        // The other clears roll as single fights would; the first clear award comes once.
        const merged: Award[] = [];
        for (const award of awards) addMergedAward(merged, award as Award);
        for (let clear = 1; clear < times; clear += 1)
          for (const award of rollTowerAwards(level, false, `${run.id}:${clear}`))
            addMergedAward(merged, award);
        awards.splice(0, awards.length, ...merged);
      }
      grantTowerAwards(player, awards, outcome);
      const bit = family.recordBit(level);
      setTowerTask(
        player,
        family.group,
        family.recordKey(level),
        bit >= 0 ? (before | (1 << bit)) >>> 0 : before + times,
      );

      const reply: Record<string, unknown> = {
        nMasterExp: level.masterExp * times,
        nCardExp: level.cardExp,
        newGoalIds: [] as number[],
        isPass: true,
      };
      if (coopMultiClear(family.key, level)) reply.nTimes = times;

      switch (family.key) {
        case "micro": {
          // Goal flags are bits of 59/300 + level * 5 + diff; the level's score sums the reached goals' points.
          const slot = level.levelId * MICRO_DIFF_MAX + level.diff;
          const goals =
            catalog.microGoals.get(
              namedLevelKey(level.tower, level.levelId, level.diff),
            ) ?? [];
          let bits = towerTask(player, family.group, MICRO_TASK.goals + slot);
          let score = towerTask(player, family.group, MICRO_TASK.score + slot);
          const fresh: number[] = [];
          for (const goal of goals) {
            if (
              ((bits >>> goal.id) & 1) === 1 ||
              !reachedGoal(request.body.tbGoals, goal.id)
            )
              continue;
            bits = (bits | (1 << goal.id)) >>> 0;
            score += goal.points;
            grantTowerAwards(player, goal.rewards, outcome);
            awards.push(...goal.rewards.map((award) => [...award, 100]));
            fresh.push(goal.id);
          }
          setTowerTask(player, family.group, MICRO_TASK.goals + slot, bits);
          // The goal points won now count for "accumulate N Pt." (type 146 [points, period]).
          countTowerMissions(outcome, {
            [`146:${level.tower}`]:
              score - towerTask(player, family.group, MICRO_TASK.score + slot),
          });
          setTowerTask(player, family.group, MICRO_TASK.score + slot, score);
          reply.newGoalIds = fresh;
          break;
        }
        case "coop": {
          // OtherCost levels are the SP levels: the pass counts the kills, 339 pays them once.
          const kill = level.killAward;
          const kills = kill
            ? (whole(
                positional(fieldRecord(request.body.tbKillMonster).tbKillMonster)?.[
                  kill.attribute
                ],
              ) ?? 0)
            : 0;
          if (level.type === 3 && kill) {
            const count = Math.min(kills, kill.max);
            run.sp = {
              kills,
              payout:
                count > 0
                  ? [
                      kill.award[0],
                      kill.award[1],
                      kill.award[2],
                      kill.award[3],
                      kill.award[4] * count,
                    ]
                  : null,
              settled: false,
            };
          }
          reply.spKillNum = kills;
          reply.curScore = kills;
          break;
        }
        case "buff": {
          // A level's score is the points of the buffs chosen for the run (positions in BuffTowerBuff), kept at its best.
          const scores =
            catalog.buffScores.get(`${level.tower}:${level.levelId}:${level.diff}`) ??
            [];
          const chosen = positional(request.body.tbBuffs) ?? [];
          let score = 0;
          for (const entry of chosen) score += scores[(whole(entry) ?? 0) - 1] ?? 0;
          const key =
            BUFF_TASK.score + (level.levelId - 1) * BUFF_TASK.diffCount + level.diff;
          const best = towerTask(player, family.group, key);
          if (score > best) {
            setTowerTask(player, family.group, key, score);
            setTowerTask(
              player,
              family.group,
              BUFF_TASK.total,
              towerTask(player, family.group, BUFF_TASK.total) + score - best,
            );
          }
          break;
        }
        case "boss": {
          // [INFER] no client code holds the formula: half of MaxScore for a clear, the rest by the health left.
          const rate = Math.min(1, Math.max(0, Number(request.body.leftHpRate) || 0));
          const score = Math.round(level.maxScore * (0.5 + 0.5 * rate));
          const key =
            BOSS_TASK.score + (level.levelId - 1) * BOSS_TASK.diffCount + level.diff;
          const isNew = score > towerTask(player, family.group, key);
          if (isNew) setTowerTask(player, family.group, key, score);
          reply.tbRet = [Number(request.body.useTime) || 0, rate, score, isNew];
          break;
        }
        case "discovery": {
          // Star goals of the SP levels (type 1): the client reports them as tbScore[goalId]; the level's
          // points are the sum of the reached goals and the thresholds of AnniversaryTowerGoalReward pay once.
          const key = `${level.tower}:${level.levelId}`;
          const goals = level.type === 1 ? catalog.discoveryGoals.get(key) : undefined;
          if (!goals) break;
          const base = ANNIVERSARY_TASK.goalBase;
          const previous = towerTask(player, family.group, base + level.levelId);
          const fresh: number[] = [];
          for (const goal of goals) {
            const flag = base + level.levelId * 100 + goal.id;
            if (
              !reachedGoal(request.body.tbScore, goal.id) ||
              towerTask(player, family.group, flag) > 0
            )
              continue;
            setTowerTask(player, family.group, flag, 1);
            fresh.push(goal.id);
          }
          const reached = goals
            .filter(
              (goal) =>
                towerTask(player, family.group, base + level.levelId * 100 + goal.id) >
                0,
            )
            .reduce((total, goal) => total + goal.points, 0);
          const total = Math.max(previous, reached);
          setTowerTask(player, family.group, base + level.levelId, total);
          for (const threshold of catalog.discoveryGoalRewards.get(key) ?? []) {
            if (threshold.points <= previous || threshold.points > total) continue;
            grantTowerAwards(player, threshold.rewards, outcome);
            awards.push(...threshold.rewards.map((award) => [...award, 100]));
          }
          reply.newGoalIds = fresh;
          break;
        }
        case "linkage":
          if (level.type !== 2)
            refreshLinkageMissions(player, catalog, {
              clears: level.type === 0 ? 1 : 0,
              vigour: cost,
            });
          break;
        case "music":
          if (interest) settleInterest(player, level, score);
          break;
        case "chess":
          if (level.type === 1) chessBossWon(player, catalog, request.body, outcome);
          break;
        default:
          break;
      }
      if (counted) {
        bumpWalletChange(player, wallet);
        recordMissionPass(player, catalog, family, level, request.body, cost);
        refreshMissions(player);
      }

      if (multiExperience.length > 0) {
        outcome.experience = mergeExperienceUpdates(multiExperience);
        if (outcome.experience.vigourRecovery > 0) outcome.moneyIds.add(MONEY_VIGOUR);
      } else if (level.masterExp > 0) {
        outcome.experience = applyPlayerExperience(player, level.masterExp);
        if (outcome.experience.vigourRecovery > 0) outcome.moneyIds.add(MONEY_VIGOUR);
      }
      if (level.type !== 2) {
        const kill = killBlock(request.body.tbKillMonster);
        const seconds = whole(request.body.nUseTime) ?? 0;
        // A coop SP boss level (type 3) is also sent after a loss
        // (CoopClientEvent:FailTower): no level, time or stats for the missions then.
        const lost = family.key === "coop" && level.type === 3;
        // A Multi-Clear Fight counts as `times` clears of this fight for the missions.
        for (let clear = 0; clear < times; clear += 1)
          towerCleared(
            player,
            outcome,
            run,
            lost
              ? { period: level.tower }
              : {
                  period: level.tower,
                  levelId: level.levelId,
                  sp: towerLevelSp(level.type),
                  kill,
                  ...(seconds > 0 ? { seconds } : {}),
                },
          );
        const counts: Record<string, number> = {};
        if (family.key === "coop" && level.type !== 3) {
          // An Armed Survey stage is a co-op battle (type 104). Its SP boss level (type 3)
          // is also sent after a loss (CoopClientEvent:FailTower), so it does not count.
          counts["104"] = times;
        }
        if (family.key === "coop" && !lost)
          // Enemies defeated in one survey (type 202 [count, period]).
          counts[`202:${level.tower}`] = (whole(kill?.totalkillMonster) ?? 0) * times;
        if (family.key === "mix" && (level.type === 1 || level.type === 3))
          // [INFER] House rule as for 134: the secret stage "with N managers online"
          // (type 218) counts every clear, nobody joins offline.
          counts["218"] = 1;
        countTowerMissions(outcome, counts);
      }
      if (level.type !== 2 && run.cardGuids.length > 0)
        recordTowerFight(player, {
          id: run.id,
          tower: run.tower,
          level: run.level,
          active: false,
          activityType: run.activityType,
          node: run.node,
          formationId: run.formationId,
          cardGuids: run.cardGuids,
          resultCmd: family.pass,
          reply: null,
        });
      finishAwards();

      // Micro reads tbAwards, every other family tbData; both are always arrays.
      reply.tbData = awards;
      reply.tbAwards = awards;
      run.active = false;
      run.resultCmd = family.pass;
      run.reply = reply;
      outcome.response = reply;
      return outcome;
    }

    case "fail": {
      // Several Fail requests carry no event id, so the open run of the family decides.
      const family = NAMED_FAMILIES[request.family];
      const run = readNamedRun(state);
      if (run?.active && run.family === family.key) {
        const level = catalog.level(run.family, run.tower, run.level, run.diff);
        const cost =
          !level || level.type === 2 ? 0 : towerEnergyCost(player, level.cost);
        spendTowerVigour(player, cost, outcome, false);
        run.active = false;
        run.resultCmd = family.fail;
        run.reply = {};
        if (level && family.key === "music" && level.type === 6) {
          refreshMissions(player);
          settleInterest(player, level, 0);
        }
        if (level && family.key === "chess" && level.type === 1)
          chessBossFailed(player, catalog, request.body, outcome);
      }
      outcome.response = {};
      return outcome;
    }
  }
}

// ================================================================ first Anniversary side games

/** The longest path one 420 call may walk (the biggest map has 103 cells). */
const ANNIVERSARY_PATH_LIMIT = 400;

/** Wallet helpers of the side games: spending is all or nothing. */
function walletCount(player: Player, id: number): number {
  return player.money.find((entry) => entry.id === id)?.count ?? 0;
}

function spendWallet(
  player: Player,
  id: number,
  count: number,
  outcome: TowerOutcome,
): boolean {
  if (count <= 0) return true;
  const wallet = player.money.find((entry) => entry.id === id);
  if (!wallet || wallet.count < count) return false;
  wallet.count -= count;
  outcome.moneyIds.add(id);
  return true;
}

function bitSet(value: number, bit: number): boolean {
  return bit >= 0 && bit < 31 && ((value >>> bit) & 1) === 1;
}

function withBit(value: number, bit: number): number {
  return (value | (1 << bit)) >>> 0;
}

function gridVisitKey(map: DiscoveryMap, grid: number): number {
  return (map.id - 1) * GRID_TASK.visitStride + grid;
}

function gridVisited(player: Player, map: DiscoveryMap, grid: number): boolean {
  return towerTask(player, GRID_TASK.visitGroup, gridVisitKey(map, grid)) > 0;
}

/** GridActLogic:GetAttrLevel: exp / ExpCost + 1, attribute 1 strength, 2 spirit, 3 technique. */
function attributeLevel(player: Player, attribute: number): number {
  return (
    Math.floor(
      towerTask(player, GRID_TASK.group, GRID_TASK.attribute + attribute) /
        GRID_TASK.expCost,
    ) + 1
  );
}

/** GridActLogic:CheckLevelPass: a discovery level is passed once its clear counter is above 0. */
function discoveryLevelPassed(
  player: Player,
  eventId: number,
  levelId: number,
): boolean {
  return (
    towerTask(
      player,
      ANNIVERSARY_TASK.group,
      ANNIVERSARY_TASK.discoveryPass + eventId * 100 + levelId,
    ) > 0
  );
}

/** AnniversaryMainLogic:CheckLevelPass: bit (event - 1) of 1010 + LevelId. */
function towerLevelPassed(player: Player, eventId: number, levelId: number): boolean {
  return bitSet(
    towerTask(player, ANNIVERSARY_TASK.group, ANNIVERSARY_TASK.pass + levelId),
    eventId - 1,
  );
}

function anniversaryState(player: Player): AnniversaryState {
  return (player.anniversary ??= {});
}

/** The cell the team stands on: task 81/<map>, or the start cell on a map not walked yet. */
function gridPosition(player: Player, map: DiscoveryMap): number {
  const stored = towerTask(player, GRID_TASK.group, map.id);
  return map.cells.has(stored) ? stored : map.start;
}

function awardRows(awards: readonly (readonly number[])[]): number[][] {
  return awards.map((award) => award.slice(0, 5));
}

// Guess: the bout of the girl in play is one task (AnniversaryGuess:GetCurRoundInfo).
function guessEncode(
  girl: number,
  pos: number,
  count: number,
  results: number[],
): number {
  return (
    ((girl << 20) |
      (pos << 16) |
      (count << 6) |
      ((results[2] ?? 0) << 4) |
      ((results[1] ?? 0) << 2) |
      (results[0] ?? 0)) >>>
    0
  );
}

function guessDecode(value: number): {
  girl: number;
  pos: number;
  count: number;
  results: number[];
} {
  return {
    girl: (value >>> 20) & 0xfff,
    pos: (value >>> 16) & 0xf,
    count: (value >>> 6) & 0x3ff,
    results: [value & 3, (value >>> 2) & 3, (value >>> 4) & 3],
  };
}

function guessGirlKey(guess: GuessConfig, girl: number): number {
  const position = guess.girls.indexOf(girl) + 1;
  return position > 0 ? GUESS_TASK.girl + position : 0;
}

/** The free tries start again at 04:00 Shanghai (task 84/3 is the tries used today). */
function guessNewDay(player: Player, state: AnniversaryState, now: number): void {
  const day = missionDay(now);
  if (state.guessDay === day) return;
  state.guessDay = day;
  setTowerTask(player, GUESS_TASK.group, GUESS_TASK.daily, 0);
}

function guessStartRound(
  player: Player,
  state: AnniversaryState,
  guess: GuessConfig,
  random: (maxExclusive: number) => number,
): void {
  const pool = [...guess.girls];
  for (let index = pool.length - 1; index > 0; index--) {
    const swap = random(index + 1);
    [pool[index], pool[swap]] = [pool[swap]!, pool[index]!];
  }
  const picks = pool.slice(0, GUESS_ROUND_SIZE);
  state.guessGirls = picks;
  const turn = towerTask(player, GUESS_TASK.group, GUESS_TASK.turn) + 1;
  setTowerTask(player, GUESS_TASK.group, GUESS_TASK.phase, 1);
  setTowerTask(player, GUESS_TASK.group, GUESS_TASK.turn, turn);
  setTowerTask(
    player,
    GUESS_TASK.group,
    GUESS_TASK.current,
    guessEncode(picks[0] ?? 0, 1, 0, [0, 0, 0]),
  );
  // The high half of a girl's task counts how often she was drawn, the low half the matches won against her.
  for (const girl of picks) {
    const key = guessGirlKey(guess, girl);
    if (key > 0)
      setTowerTask(
        player,
        GUESS_TASK.group,
        key,
        towerTask(player, GUESS_TASK.group, key) + 0x10000,
      );
  }
  const log = (state.guessLog ??= []);
  log.push({ nRound: turn, tbGirls: [] });
  while (log.length > GUESS_LOG_ROUNDS) log.shift();
}

/** CheckCanAward: bouts played, matches won against one girl, or against every girl. */
function guessCanClaim(player: Player, guess: GuessConfig, award: GuessAward): boolean {
  const wins = (girl: number): number => {
    const key = guessGirlKey(guess, girl);
    return key > 0 ? towerTask(player, GUESS_TASK.group, key) & 0xffff : 0;
  };
  switch (award.type) {
    case 1:
      return (
        towerTask(player, GUESS_TASK.group, GUESS_TASK.join) >= (award.limit[0] ?? 1)
      );
    case 2:
      return award.limit.length >= 2 && wins(award.limit[0]!) >= award.limit[1]!;
    case 3:
      return (
        award.limit.length >= 1 &&
        guess.girls.every((girl) => wins(girl) >= award.limit[0]!)
      );
    default:
      return false;
  }
}

/** Closes the match with the girl in play: counters, record, then the next girl or the next round. */
function guessFinishMatch(
  player: Player,
  state: AnniversaryState,
  guess: GuessConfig,
  bout: { girl: number; pos: number; results: number[] },
  won: boolean,
  random: (maxExclusive: number) => number,
): void {
  setTowerTask(
    player,
    GUESS_TASK.group,
    GUESS_TASK.join,
    towerTask(player, GUESS_TASK.group, GUESS_TASK.join) + 1,
  );
  const key = guessGirlKey(guess, bout.girl);
  if (won && key > 0)
    setTowerTask(
      player,
      GUESS_TASK.group,
      key,
      towerTask(player, GUESS_TASK.group, key) + 1,
    );
  const entry = state.guessLog?.at(-1);
  entry?.tbGirls.push({ Girlid: bout.girl, tbResult: [...bout.results] });
  const girls = state.guessGirls ?? [];
  if (bout.pos < girls.length) {
    setTowerTask(
      player,
      GUESS_TASK.group,
      GUESS_TASK.current,
      guessEncode(girls[bout.pos]!, bout.pos + 1, 0, [0, 0, 0]),
    );
    return;
  }
  // The round is over: its win rate (percent of the decided bouts) is added to the sum behind the average.
  const results = (entry?.tbGirls ?? []).flatMap((girl) => girl.tbResult);
  const decided = results.filter((result) => result !== 0).length;
  if (decided > 0)
    setTowerTask(
      player,
      GUESS_TASK.group,
      GUESS_TASK.rateSum,
      towerTask(player, GUESS_TASK.group, GUESS_TASK.rateSum) +
        Math.floor((results.filter((result) => result === 2).length * 100) / decided),
    );
  guessStartRound(player, state, guess, random);
}

/** Applies one request of the Anniversary hub's side games. Throws EventTowerError for a refusal. */
function applyAnniversaryRequest(
  player: Player,
  request: AnniversaryRequest,
  catalog: AnniversaryCatalog,
  random: (maxExclusive: number) => number,
  now: number,
): TowerOutcome {
  const outcome: TowerOutcome = {
    response: {},
    itemGuids: new Set(),
    moneyIds: new Set(),
    girlIds: new Set(),
    experience: null,
  };
  const finishAwards = (): void => {
    const reconciliation = reconcileGirlAppearanceState(player, outcome.itemGuids);
    for (const girlId of reconciliation.updatedGirlIds) outcome.girlIds.add(girlId);
    reconcileGirlFetterUnlocks(player);
  };

  switch (request.kind) {
    case "ignored":
      // 418 and 419 are test commands (luacall.lua marks them): the C# build gave out power and let the
      // grid rewards pay again. Nothing changes here and the client has no handler.
      outcome.response = undefined;
      return outcome;

    case "fan":
    case "challengeAward":
      outcome.response = anniversaryErrorReply(request, 0);
      return outcome;

    case "move": {
      const map = catalog.maps.get(request.mapId);
      if (!map) throw refuse(2, "unknown_map");
      const levels = [1, 2, 3].map((attribute) => attributeLevel(player, attribute));
      let position = gridPosition(player, map);
      const entered: GridCell[] = [];
      const fresh = new Set<number>();
      const path = request.path.slice(0, ANNIVERSARY_PATH_LIMIT);
      const visited = (id: number): boolean =>
        fresh.has(id) || gridVisited(player, map, id);
      // GridActLogic.CheckFightPass: a cell without LevelInfo, or whose level is passed.
      const fightOpen = (id: number): boolean => {
        const [eventId, levelId] =
          catalog.events.get(map.cells.get(id)?.event ?? 0)?.levelInfo ?? [];
        return (
          eventId === undefined ||
          levelId === undefined ||
          discoveryLevelPassed(player, eventId, levelId)
        );
      };
      let cut: string | undefined;
      for (const grid of path) {
        const cell = map.cells.get(grid);
        if (!cell) throw refuse(2, "unknown_cell");
        if (cell.id === position) continue;
        // [INFER] The team walks between cells that share a side: the maps put hinders and fights on corners
        // that a diagonal step would skip (map 1 fight cell 57, map 2 hinder cell 28 and fight cell 88), and the
        // client's IL2CPP metadata names NeighborUp/Down/Left/Right and IsAdjoin for its path finder.
        const from = map.cells.get(position);
        if (!from || Math.abs(from.x - cell.x) + Math.abs(from.y - cell.y) !== 1) {
          cut = "not_adjacent";
          break;
        }
        // A fight cell whose level is not passed lets the team go back only: onto the start or a cell it has
        // been on.
        if (!fightOpen(position) && cell.id !== map.start && !visited(cell.id)) {
          cut = "unwon_fight";
          break;
        }
        if (!visited(cell.id)) {
          // A hinder (type 101) stops the team until the attributes reach what it needs
          // (GridActLogic:CheckAttr).
          const event = catalog.events.get(cell.event);
          if (
            event &&
            event.type > 100 &&
            !event.conditions.every(
              (need, attribute) => (levels[attribute] ?? 0) >= need,
            )
          ) {
            cut = "hinder";
            break;
          }
          fresh.add(cell.id);
          entered.push(cell);
        }
        position = cell.id;
      }
      // A step the rules refuse ends the walk where it is, with Err 0: MoveRsp moves the team only on Err 0,
      // so an error here would leave the client's walk without an answer it handles.
      if (cut)
        outcome.note = {
          event: "walk_cut",
          reason: cut,
          path,
          teamPos: position,
        };
      // One power per new cell. MoveRsp does not move the team on an error, so a path the power cannot pay
      // is refused whole.
      if (!spendWallet(player, GRID_TASK.power, entered.length, outcome))
        throw refuse(1, "no_power");
      for (const cell of entered) {
        setTowerTask(player, GRID_TASK.visitGroup, gridVisitKey(map, cell.id), 1);
        const event = catalog.events.get(cell.event);
        if (event) grantTowerAwards(player, event.awards, outcome);
      }
      if (position !== gridPosition(player, map))
        setTowerTask(player, GRID_TASK.group, map.id, position);
      finishAwards();
      outcome.response = {
        Err: 0,
        LastPower: walletCount(player, GRID_TASK.power),
        TeamPos: position,
      };
      return outcome;
    }

    case "strengthen": {
      if (request.attribute < 1 || request.attribute > 3)
        throw refuse(1, "unknown_attribute");
      const cap = catalog.attributeCap[request.attribute - 1] ?? 0;
      // [INFER] the client shows LevelMax on any error: the cap is the most a hinder or a story asks for.
      if (cap > 0 && attributeLevel(player, request.attribute) >= cap)
        throw refuse(1, "attribute_maxed");
      if (!spendWallet(player, GRID_TASK.points, 1, outcome))
        throw refuse(1, "no_skill_point");
      const key = GRID_TASK.attribute + request.attribute;
      setTowerTask(
        player,
        GRID_TASK.group,
        key,
        towerTask(player, GRID_TASK.group, key) + GRID_TASK.expAdd,
      );
      outcome.response = { nError: 0 };
      return outcome;
    }

    case "processReward": {
      const map = catalog.maps.get(request.mapId);
      const point = map?.processPoints[request.index - 1];
      const rewards = map?.rewards[request.index - 1];
      if (!map || point === undefined || !rewards || request.index < 1)
        throw refuse(1, "unknown_reward");
      const flag =
        GRID_TASK.processReward +
        (map.id - 1) * GRID_TASK.processStride +
        request.index;
      if (towerTask(player, GRID_TASK.group, flag) > 0)
        throw refuse(1, "already_taken");
      // GridActLogic:ProcessSatisfy: complete / total * 1000 >= ProcessPoint.
      const [total, done] = catalog.degree(map, (cell) =>
        gridVisited(player, map, cell.id),
      );
      if (total <= 0 || done * 1000 < point * total)
        throw refuse(1, "not_explored_enough");
      grantTowerAwards(player, rewards, outcome);
      setTowerTask(player, GRID_TASK.group, flag, 1);
      finishAwards();
      outcome.response = { nError: 0, nMapId: map.id, nRewardIdx: request.index };
      return outcome;
    }

    case "boardOpen": {
      const day = missionDay(now);
      const unlocked = towerTask(player, BOARD_TASK.group, BOARD_TASK.photos);
      // The client never writes the letter flag: the first call marks it, so the letter plays once.
      if (towerTask(player, BOARD_TASK.group, BOARD_TASK.letterOpened) === 0)
        setTowerTask(player, BOARD_TASK.group, BOARD_TASK.letterOpened, 1);
      const lastDay = towerTask(player, BOARD_TASK.group, BOARD_TASK.lastDay);
      if (unlocked >= BOARD_TASK.photoCount || day <= lastDay) {
        // Nothing new today: no answer (an empty list would animate photo 1).
        outcome.response = undefined;
        return outcome;
      }
      setTowerTask(player, BOARD_TASK.group, BOARD_TASK.lastDay, day);
      setTowerTask(player, BOARD_TASK.group, BOARD_TASK.photos, unlocked + 1);
      // UnClockOne unlocks photo tb[1] + 1: the count before this one.
      outcome.response = [unlocked];
      return outcome;
    }

    case "boardAward": {
      if (
        towerTask(player, BOARD_TASK.group, BOARD_TASK.photos) <
          BOARD_TASK.photoCount ||
        towerTask(player, BOARD_TASK.group, BOARD_TASK.awardTaken) > 0
      )
        throw refuse(2, "board_award_unavailable");
      grantTowerAwards(player, [BOARD_AWARD], outcome);
      setTowerTask(player, BOARD_TASK.group, BOARD_TASK.awardTaken, 1);
      finishAwards();
      // GetAwardRsp shows the reward only for exactly five numbers: one flat tuple.
      outcome.response = [...BOARD_AWARD];
      return outcome;
    }

    case "love": {
      const stories = catalog.stories.get(request.girlId);
      if (!stories || stories.length === 0)
        throw refuse(ANNIVERSARY_ERROR.closed, "unknown_girl");
      const ownedOrNpc =
        request.girlId > 20 ||
        player.girls.some(({ girlId }) => girlId === request.girlId);
      if (!ownedOrNpc) throw refuse(ANNIVERSARY_ERROR.closed, "girl_not_owned");
      const loveKey = MAIN_TASK.love + request.girlId;
      const love = towerTask(player, MAIN_TASK.group, loveKey);
      if (request.type === 1) {
        if (stories[0]!.noGift || love >= MAIN_TASK.maxLove)
          throw refuse(ANNIVERSARY_ERROR.closed, "no_gift_possible");
        if (!takeTowerItem(player, LOVE_ITEM, 1, outcome))
          throw refuse(ANNIVERSARY_ERROR.short, "no_gift");
        setTowerTask(player, MAIN_TASK.group, loveKey, love + 1);
        outcome.response = { nType: 1, tbReward: [] };
        return outcome;
      }
      if (request.type !== 2)
        throw refuse(ANNIVERSARY_ERROR.closed, "unknown_love_type");
      const story = stories[request.storyIdx - 1];
      if (!story) throw refuse(ANNIVERSARY_ERROR.closed, "unknown_story");
      const storyKey = MAIN_TASK.story + request.girlId;
      if (bitSet(towerTask(player, MAIN_TASK.group, storyKey), request.storyIdx))
        throw refuse(ANNIVERSARY_ERROR.short, "story_taken");
      // AnniversaryMainLogic:IsStoryUnlock without the date: love, the three skills and a tower level.
      const unlocked =
        love >= story.loveLevel &&
        (story.skillLevels.length < 3 ||
          story.skillLevels.every(
            (need, index) => attributeLevel(player, index + 1) >= need,
          )) &&
        (story.towerLevel.length < 2 ||
          towerLevelPassed(player, story.towerLevel[0]!, story.towerLevel[1]!));
      if (!unlocked) throw refuse(ANNIVERSARY_ERROR.short, "story_locked");
      grantTowerAwards(player, story.rewards, outcome);
      setTowerTask(
        player,
        MAIN_TASK.group,
        storyKey,
        withBit(towerTask(player, MAIN_TASK.group, storyKey), request.storyIdx),
      );
      finishAwards();
      outcome.response = { nType: 2, tbReward: awardRows(story.rewards) };
      return outcome;
    }

    case "gacha": {
      // One coin buys LimitCount draws from the current limited pond (counts by position in tasks 1902+)
      // and LimitlessCount draws from the endless one.
      const pool = catalog.pools.get(request.poolId);
      if (!pool || !pool.cost) throw refuse(ANNIVERSARY_ERROR.closed, "unknown_pool");
      if (!takeTowerItem(player, pool.cost, pool.cost[4], outcome))
        throw refuse(ANNIVERSARY_ERROR.short, "no_coin");
      const drawn: BaseAward[] = [];
      const asSlots = (items: readonly PondItem[], unlimited: boolean) =>
        items.map((item) => ({
          award: item.award,
          key: false,
          loop: 0,
          weight: item.weight,
          count: unlimited ? -1 : item.count,
        }));
      for (let draw = 0; draw < pool.limited; draw++) {
        const pond = Math.max(1, towerTask(player, MAIN_TASK.group, MAIN_TASK.pondId));
        const items = pool.ponds.get(pond) ?? [];
        if (items.length === 0) break;
        const records = items.map((_, index) =>
          towerTask(player, MAIN_TASK.group, MAIN_TASK.pondCount + index),
        );
        const pick = pickPondSlot(asSlots(items, false), records, random);
        if (pick >= 0) {
          drawn.push(items[pick]!.award);
          records[pick] = records[pick]! + 1;
          setTowerTask(
            player,
            MAIN_TASK.group,
            MAIN_TASK.pondCount + pick,
            records[pick]!,
          );
        }
        // An emptied pond starts the next one with clean counts.
        if (items.every((item, index) => records[index]! >= item.count)) {
          items.forEach((_, index) =>
            setTowerTask(player, MAIN_TASK.group, MAIN_TASK.pondCount + index, 0),
          );
          setTowerTask(player, MAIN_TASK.group, MAIN_TASK.pondId, pond + 1);
        }
      }
      for (let draw = 0; draw < pool.limitless; draw++) {
        const slots = asSlots(pool.endless, true);
        const pick = pickPondSlot(
          slots,
          slots.map(() => 0),
          random,
        );
        if (pick >= 0) drawn.push(pool.endless[pick]!.award);
      }
      grantTowerAwards(player, drawn, outcome);
      finishAwards();
      // The reply is the bare list of rewards (UI_AnniversaryGame passes it to UI_RewardNormal).
      outcome.response = awardRows(drawn);
      return outcome;
    }

    case "puzzle": {
      const board = catalog.puzzles.get(request.group);
      if (!board) throw refuse(-1, "unknown_board");
      const value = towerTask(player, PUZZLE_TASK.group, board.id);
      if (request.op === "open") {
        if (
          request.index < 1 ||
          request.index > PUZZLE_TASK.pieces ||
          bitSet(value, request.index)
        )
          throw refuse(-1, "piece_unavailable");
        if (!spendWallet(player, board.moneyId, 1, outcome))
          throw refuse(-5, "no_puzzle_token");
        setTowerTask(
          player,
          PUZZLE_TASK.group,
          board.id,
          withBit(value, request.index),
        );
      } else {
        const award = board.awards[request.index - 1];
        const bit = PUZZLE_TASK.awardBit + request.index - 1;
        if (!award || request.index < 1 || bitSet(value, bit))
          throw refuse(-1, "award_unavailable");
        let flipped = 0;
        for (let piece = 1; piece <= PUZZLE_TASK.pieces; piece++)
          if (bitSet(value, piece)) flipped++;
        if (flipped < award.count) throw refuse(-1, "board_not_far_enough");
        grantTowerAwards(player, award.rewards, outcome);
        setTowerTask(player, PUZZLE_TASK.group, board.id, withBit(value, bit));
        finishAwards();
      }
      // The server of these commands answers with the request and nRet set.
      outcome.response = { ...request.body, nRet: 0 };
      return outcome;
    }

    case "guessRefresh": {
      const guess = catalog.guess;
      if (!guess) throw refuse(ANNIVERSARY_ERROR.closed, "no_guess_tables");
      const state = anniversaryState(player);
      guessNewDay(player, state, now);
      const current = guessDecode(
        towerTask(player, GUESS_TASK.group, GUESS_TASK.current),
      );
      if (
        towerTask(player, GUESS_TASK.group, GUESS_TASK.turn) === 0 ||
        !state.guessGirls ||
        state.guessGirls.length === 0 ||
        current.girl <= 0
      )
        guessStartRound(player, state, guess, random);
      outcome.response = {
        Error: 0,
        tbGirl: (state.guessGirls ?? []).map((girl) => [girl]),
      };
      return outcome;
    }

    case "guessLog": {
      outcome.response = {
        Error: 0,
        tbLog: structuredClone(anniversaryState(player).guessLog ?? []),
      };
      return outcome;
    }

    case "guessFist": {
      const guess = catalog.guess;
      if (!guess) throw refuse(ANNIVERSARY_ERROR.closed, "no_guess_tables");
      const state = anniversaryState(player);
      guessNewDay(player, state, now);
      const bout = guessDecode(towerTask(player, GUESS_TASK.group, GUESS_TASK.current));
      if (bout.girl <= 0 || bout.pos < 1)
        throw refuse(ANNIVERSARY_ERROR.closed, "no_round");
      if (request.fist === null && !request.timeout)
        throw refuse(ANNIVERSARY_ERROR.closed, "no_fist");
      // A throw costs UseNum tries: the free ones of the day first, then the extra tries.
      const used = towerTask(player, GUESS_TASK.group, GUESS_TASK.daily);
      if (used + guess.useNum <= guess.dailyNum)
        setTowerTask(player, GUESS_TASK.group, GUESS_TASK.daily, used + guess.useNum);
      else if (!spendWallet(player, guess.moneyId, guess.useNum, outcome))
        throw refuse(ANNIVERSARY_ERROR.short, "no_tries");
      if (
        request.gold &&
        (request.fist === null || !spendWallet(player, guess.goldId, 1, outcome))
      )
        throw refuse(ANNIVERSARY_ERROR.short, "no_gold_finger");

      const reply: Record<string, unknown> = { Error: 0 };
      let result: number;
      if (request.fist === null) {
        // The player did not throw: the bout is lost.
        result = 1;
        reply.bTimeOut = true;
      } else {
        const decided = bout.results.filter((entry) => entry !== 0).length;
        const rule = guess.rules.get(bout.girl);
        let server: number;
        let refuses = false;
        if (request.gold) {
          // The gold finger: the girl throws what loses to the player's throw.
          server = (request.fist % 3) + 1;
        } else {
          const forced = guess.forced.get(`${decided + 1}:${bout.girl}`);
          if (forced !== undefined) server = forced;
          else if (rule?.type === 2 && request.hint !== null) server = request.hint;
          else if (rule?.type === 3 && request.hint !== null)
            server = [1, 2, 3].filter((fist) => fist !== request.hint)[random(2)]!;
          else {
            server = random(3) + 1;
            // RoundRate type 4: the girl sometimes does not throw at all.
            if (rule?.type === 4 && random(100) < rule.rate) refuses = true;
          }
        }
        reply.nType = request.fist;
        if (refuses) {
          // UI_AnniversaryGuessFight: a timeout that carries nType means the girl did not throw, the player wins.
          result = 2;
          reply.bTimeOut = true;
        } else {
          // The comparison of UI_AnniversaryGuessFight:OnReceiveUpdate: 1 the player lost, 2 won, 0 draw.
          result =
            request.fist === (server % 3) + 1
              ? 1
              : request.fist === ((server + 1) % 3) + 1
                ? 2
                : 0;
          reply.ServerFist = server;
          if (request.gold) reply.bGold = true;
        }
      }

      const results = [...bout.results];
      const count = bout.count + 1;
      if (result !== 0) {
        const slot = results.indexOf(0);
        if (slot >= 0) results[slot] = result;
      }
      const wins = results.filter((entry) => entry === 2).length;
      const losses = results.filter((entry) => entry === 1).length;
      // Best of three, draws do not count; a match that used its three tries without two wins is lost.
      if (wins >= 2 || losses >= 2 || count >= GUESS_MATCH_TRIES)
        guessFinishMatch(
          player,
          state,
          guess,
          { girl: bout.girl, pos: bout.pos, results },
          wins >= 2,
          random,
        );
      else
        setTowerTask(
          player,
          GUESS_TASK.group,
          GUESS_TASK.current,
          guessEncode(bout.girl, bout.pos, count, results),
        );
      outcome.response = reply;
      return outcome;
    }

    case "guessAward": {
      const guess = catalog.guess;
      const award = guess?.awards.find(
        (entry) => entry.type === request.type && entry.index === request.index,
      );
      if (!guess || !award) throw refuse(ANNIVERSARY_ERROR.closed, "unknown_award");
      const key = GUESS_TASK.awardFlags + request.type - 1;
      const flags = towerTask(player, GUESS_TASK.group, key);
      if (request.index < 0 || request.index > 30 || bitSet(flags, request.index))
        throw refuse(ANNIVERSARY_ERROR.short, "award_taken");
      if (!guessCanClaim(player, guess, award))
        throw refuse(ANNIVERSARY_ERROR.short, "award_not_reached");
      grantTowerAwards(player, award.items, outcome);
      setTowerTask(player, GUESS_TASK.group, key, withBit(flags, request.index));
      finishAwards();
      outcome.response = { Error: 0, Items: awardRows(award.items) };
      return outcome;
    }
  }
}

function fullTeamHealth(player: Player, group: number): void {
  for (let team = 1; team <= BOSS_RUSH_TEAMS; team++) {
    setTowerTask(player, group, BOSS_RUSH_TASK.hp + team, 100);
    setTowerTask(player, group, BOSS_RUSH_TASK.shield + team, 100);
  }
}

function reconcileMaximumFightPower(player: Player): boolean {
  const maximum = maximumFormationPower(player);
  if (maximum <= player.fightPower) return false;
  player.fightPower = maximum;
  return true;
}

/**
 * Takes the pull's price. Returns the diamond price that a ticket replaced (0 when
 * the pull was paid in money): the board's help text says that a Supply Permit or
 * Weapon Supply Request counts for the Earth Coin mission (type 149) at 150 / 1500
 * (character pools) and 90 / 900 (weapon pools); the tables give the same
 * ExchangeRate x 1 or x 10 (gacha.txt).
 */
function deductGachaCost(
  player: Player,
  pool: GachaPool,
  ten: boolean,
  updatedItemGuids: Set<number>,
  updatedMoneyIds: Set<number>,
): number {
  const itemCost = ten ? pool.costTen : pool.costOne;
  if (itemCost) {
    const [genre, detail, particular, templateLevel, count] = itemCost;
    const ticket = player.inventory.find(
      (item) =>
        item.genre === genre &&
        item.detail === detail &&
        item.particular === particular &&
        item.templateLevel === templateLevel &&
        item.count >= count,
    );
    if (ticket) {
      ticket.count -= count;
      updatedItemGuids.add(ticket.guid);
      // A ticket stands for diamonds only in a pool that also sells the pull for
      // diamonds (CashType 0); ticket-only pools (CashType 1) count nothing.
      return pool.cashType === 0 ? pool.exchangeRate * (ten ? 10 : 1) : 0;
    }
    if (pool.cashType === 1) {
      throw new InsufficientGachaCurrencyError(pool.id);
    }
  }

  if (pool.cashType === 0) {
    const required = pool.exchangeRate * (ten ? 10 : 1);
    const free = player.money.find(({ id }) => id === MONEY_DIAMOND);
    const paid = player.money.find(({ id }) => id === MONEY_PAY_DIAMOND);
    const freeCost = pool.canUseFreeDiamond ? Math.min(free?.count ?? 0, required) : 0;
    const paidCost = required - freeCost;
    if ((paid?.count ?? 0) < paidCost) {
      throw new InsufficientGachaCurrencyError(pool.id);
    }
    if (freeCost > 0 && free) {
      free.count -= freeCost;
      updatedMoneyIds.add(MONEY_DIAMOND);
    }
    if (paidCost > 0 && paid) {
      paid.count -= paidCost;
      updatedMoneyIds.add(MONEY_PAY_DIAMOND);
    }
    return 0;
  }

  if (pool.cashType > 1) {
    const required = ten ? pool.moneyCostTen : pool.moneyCostOne;
    const money = player.money.find(({ id }) => id === pool.cashType);
    if (!money || money.count < required) {
      throw new InsufficientGachaCurrencyError(pool.id);
    }
    money.count -= required;
    updatedMoneyIds.add(pool.cashType);
    return 0;
  }

  throw new InsufficientGachaCurrencyError(pool.id);
}

/**
 * 客户端对钻石（免费 3 / 付费 12）与金币（免费 2 / 付费 17）按合并余额扣费，
 * 免费部分优先。其它货币只扣对应 id。
 */
const SHOP_MONEY_COMBOS: ReadonlyMap<number, readonly number[]> = new Map([
  [MONEY_GOLD, [MONEY_GOLD, MONEY_PAY_GOLD]],
  [MONEY_PAY_GOLD, [MONEY_GOLD, MONEY_PAY_GOLD]],
  [MONEY_DIAMOND, [MONEY_DIAMOND, MONEY_PAY_DIAMOND]],
  [MONEY_PAY_DIAMOND, [MONEY_DIAMOND, MONEY_PAY_DIAMOND]],
]);

function deductShopMoney(
  player: Player,
  moneyId: number,
  amount: number,
  updatedMoneyIds: Set<number>,
): void {
  const combo = SHOP_MONEY_COMBOS.get(moneyId) ?? [moneyId];
  const total = combo.reduce(
    (sum, id) => sum + (player.money.find((money) => money.id === id)?.count ?? 0),
    0,
  );
  if (total < amount) throw new ShopError("insufficient_funds");
  let remaining = amount;
  for (const id of combo) {
    if (remaining === 0) break;
    const money = player.money.find((entry) => entry.id === id);
    if (!money || money.count <= 0) continue;
    const taken = Math.min(money.count, remaining);
    money.count -= taken;
    remaining -= taken;
    updatedMoneyIds.add(id);
  }
}

/**
 * 随机货架：RefreshRule=1 的常驻商店，以及自动刷新（RefreshRule 2/3，
 * UI_ShopNew.lua:1215）的分组商店（20005、20006、20010）。其余规则直接全量
 * 上架；4/5 规则的分组商店每组只有一件，全量上架即每组一件，且货架期计数
 * 不能随货架重掷清零。
 */
function shopUsesShelf(catalog: ShopCatalog, tab: ShopTabConfig): boolean {
  if (tab.refreshRule === 1) return true;
  if (tab.refreshRule !== 2 && tab.refreshRule !== 3) return false;
  return isGroupedPool(catalog.goodsForShop(tab.shopId));
}

/** 按栏位号（pos）稳定排序，没有 pos 的排在最后；客户端按回包顺序展示。 */
function sortByPos(goodsList: ShopGoodsListEntry[]): ShopGoodsListEntry[] {
  return goodsList
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        (a.entry.pos ?? Number.MAX_SAFE_INTEGER) -
          (b.entry.pos ?? Number.MAX_SAFE_INTEGER) || a.index - b.index,
    )
    .map(({ entry }) => entry);
}

function rerollShelf(
  catalog: ShopCatalog,
  tab: ShopTabConfig,
  shopState: ShopState,
  now: number,
  manual: boolean,
): void {
  const nowSeconds = Math.floor(now / 1_000);
  const pool = catalog
    .goodsForShop(tab.shopId)
    .filter((config) => goodsOpenNow(config, nowSeconds));
  const stock = rollShelf(pool, tab.columns);
  shopState.shelf = stock.map((entry) => ({
    goodsId: entry.goodsId,
    discount: entry.discount,
    bought: 0,
  }));
  const baseKey = shopShelfKey(tab, now);
  shopState.shelfKey = manual ? `${baseKey}#m${shopState.refreshCount}` : baseKey;
}

/**
 * 使商店状态对齐当前时间：跨运营日重置手动刷新次数与每日计数，跨运营周重置
 * 每周计数，随机货架过槽位则重掷。
 */
function reconcileShopState(
  player: Player,
  catalog: ShopCatalog,
  tab: ShopTabConfig,
  now: number,
): ShopState {
  player.shops ??= {};
  const operationalDate = shopOperationalDate(now);
  const weekId = shopOperationalWeek(now);
  let shopState = player.shops[String(tab.shopId)];
  if (!shopState) {
    shopState = {
      operationalDate,
      weekId,
      refreshCount: 0,
      shelfKey: null,
      shelf: [],
      counters: {},
    };
    player.shops[String(tab.shopId)] = shopState;
  }
  if (shopState.operationalDate !== operationalDate) {
    shopState.operationalDate = operationalDate;
    shopState.refreshCount = 0;
    for (const counters of Object.values(shopState.counters)) {
      counters.daily = 0;
    }
  }
  if (shopState.weekId !== weekId) {
    shopState.weekId = weekId;
    for (const counters of Object.values(shopState.counters)) {
      counters.week = 0;
    }
  }
  if (shopUsesShelf(catalog, tab)) {
    const baseKey = shopShelfKey(tab, now);
    const currentBase = shopState.shelfKey?.split("#")[0] ?? null;
    if (currentBase !== baseKey) {
      rerollShelf(catalog, tab, shopState, now, false);
    }
  }
  return shopState;
}

function buildShopGoodsEntry(
  config: GoodsConfig,
  shopState: ShopState,
  shelfEntry: ShopShelfEntry | null,
): ShopGoodsListEntry {
  const counters = shopState.counters[String(config.goodsId)];
  const entry: ShopGoodsListEntry = {
    goodsid: config.goodsId,
    buynum: counters?.total ?? 0,
  };
  // pos = Group 号（栏位）。社团商店 20006 没有 pos 时整店锁住
  // （GoodsLogicC.lua:227-252）。
  const pos = goodsPos(config);
  if (pos !== null) entry.pos = pos;
  if (config.refreshLimitNum !== null) {
    entry.refreshbuynum = shelfEntry?.bought ?? 0;
  }
  if (config.dailyLimitNum !== null) {
    entry.dailybuynum = counters?.daily ?? 0;
  }
  if (config.weekLimitNum !== null) {
    entry.weekbuynum = counters?.week ?? 0;
  }
  if (config.totalLimitNum !== null) {
    entry.totalbuynum = counters?.total ?? 0;
  }
  if (config.shelfLifeLmt !== null) {
    entry.shelfbuynum = shelfEntry?.bought ?? counters?.shelf ?? 0;
  }
  // 客户端对未下发 discount 的商品回退到 DiscountList 第一条，而该列为空时
  // 解析结果是 0（显示免费）；为避免客户端价格与服务端扣费不一致，所有商品
  // 都显式下发折扣：货架商品用货架掷出的折扣，其余用配置第一条（无配置时
  // parseDiscountList 已兜底 100）。
  entry.discount = shelfEntry?.discount ?? config.discountList[0]!.discount;
  return entry;
}

function buildShopGoodsList(
  player: Player,
  catalog: ShopCatalog,
  shopId: number,
  now: number,
): ShopGoodsListResult {
  const tab = catalog.getTab(shopId);
  const nowSeconds = Math.floor(now / 1_000);
  if (!tab || !shopOpenNow(tab, nowSeconds)) {
    return {
      shopId,
      isOpen: false,
      refreshCount: 0,
      goodsList: [],
      beginTime: tab?.begin ?? 0,
      endTime: tab?.end ?? 0,
      nextRefreshTime: 0,
    };
  }
  const shopState = reconcileShopState(player, catalog, tab, now);
  const goodsList: ShopGoodsListEntry[] = [];
  if (shopUsesShelf(catalog, tab)) {
    for (const shelfEntry of shopState.shelf) {
      const config = catalog.getGoods(shelfEntry.goodsId);
      if (!config || !goodsOpenNow(config, nowSeconds)) continue;
      goodsList.push(buildShopGoodsEntry(config, shopState, shelfEntry));
    }
  } else {
    for (const config of catalog.goodsForShop(shopId)) {
      if (!goodsOpenNow(config, nowSeconds)) continue;
      goodsList.push(buildShopGoodsEntry(config, shopState, null));
    }
  }
  return {
    shopId,
    isOpen: true,
    refreshCount: shopState.refreshCount,
    goodsList: sortByPos(goodsList),
    // An open shop has begun: the shop entry tile shows the countdown and opens the shop only
    // while GetTime() - begintime > 0 (UI_ShopEntry.lua:109-111). An event shop of
    // OPEN_EVENT_SHOPS opens before its Begin (30012: 2030), so the minimum matters here.
    beginTime: Math.min(tab.begin ?? 0, nowSeconds),
    endTime: shopEndTime(tab, nowSeconds),
    nextRefreshTime: shopNextRefreshTime(tab, nowSeconds),
  };
}

/** Oath data is separate from UI task groups44 and exchange counters60. */
export interface PromiseGirlProgress extends PromiseGirlData {
  enteredAtMs: number;
  timeCarryMs: Record<string, number>;
}
export interface PromiseState {
  version: 1;
  girls: Record<string, PromiseGirlProgress>;
  assignments: Record<string, "work" | "rest">;
  clockMs: number;
  seenFightRuns: string[];
}
export interface PromiseFightEvent {
  kind: "chapter" | "bounty" | "pvp" | "tower";
  runId: string;
  formationId: number;
  cardGuids: readonly number[];
  chapter?: number;
  index?: number;
  difficulty?: number;
  eventType?: number;
  activityId?: number;
  mapId?: number;
}
export interface PromiseOperationResult {
  player: Player;
  response: unknown;
  updatedItems: InventoryEntryState[];
  updatedMoney: MoneyState[];
  updatedGirls: GirlState[];
  completedTaskIds: number[];
  /** Event page achievements moved: the client needs the task values again. */
  achievementsChanged?: boolean;
  /** The call changed task values (card, suit, head frame flags): sync them. */
  taskValuesChanged?: boolean;
}
export class PromiseOperationError extends Error {
  constructor(
    readonly reason: string,
    readonly clientError = 29998,
  ) {
    super(`Fantasy Oath: ${reason}`);
    this.name = "PromiseOperationError";
  }
}
function promiseState(player: Player, now: number): PromiseState {
  return (player.promise ??= {
    version: 1,
    girls: {},
    assignments: {},
    clockMs: now,
    seenFightRuns: [],
  });
}
function promiseUnlocked(player: Player): boolean {
  return (
    (player.levels.find((level) => level.id === makeLevelId(6, 12, 1))?.star ?? 0) > 0
  );
}
function promiseDto(girl: PromiseGirlProgress): PromiseGirlData {
  return {
    girlid: girl.girlid,
    step: girl.step,
    cardguid: girl.cardguid,
    rewardstep: girl.rewardstep,
    rewardlist: [...girl.rewardlist],
    taskdatas: girl.taskdatas.map((task) => ({ ...task })),
  };
}
function promiseSetStage(
  girl: PromiseGirlProgress,
  step: number,
  catalog: PromiseCatalog,
  now: number,
): void {
  const config = catalog.getStep(girl.girlid, step);
  if (!config) throw new PromiseOperationError("invalid_stage");
  girl.step = step;
  girl.enteredAtMs = now;
  girl.timeCarryMs = {};
  girl.taskdatas = config.tasklist.map((id) => ({ id, count: 0, status: 0 }));
}
function promiseItemCount(player: Player, gdpl: readonly number[]): number {
  return player.inventory
    .filter(
      (item) =>
        item.genre === gdpl[0] &&
        item.detail === gdpl[1] &&
        item.particular === gdpl[2] &&
        item.templateLevel === gdpl[3],
    )
    .reduce((sum, item) => sum + Math.max(0, item.count), 0);
}
function promiseConsume(
  player: Player,
  gdpl: readonly number[],
  count: number,
  updated: Set<number>,
): void {
  if (
    !Number.isSafeInteger(count) ||
    count < 0 ||
    gdpl.length < 4 ||
    promiseItemCount(player, gdpl) < count
  )
    throw new PromiseOperationError("insufficient_items");
  let remaining = count;
  for (const item of player.inventory) {
    if (remaining === 0) break;
    if (
      item.genre !== gdpl[0] ||
      item.detail !== gdpl[1] ||
      item.particular !== gdpl[2] ||
      item.templateLevel !== gdpl[3] ||
      item.count <= 0
    )
      continue;
    const take = Math.min(item.count, remaining);
    item.count -= take;
    remaining -= take;
    updated.add(item.guid);
  }
}
function promiseReady(
  task: PromiseTaskData,
  config: PromiseTaskConfig,
  count: number,
): void {
  if (task.status === 2) return;
  task.count = Math.min(config.count, Math.max(0, Math.floor(count)));
  task.status = task.count >= config.count ? 1 : 0;
}
/** Accrue only the interval during which an assignment was actually active. */
function reconcilePromise(player: Player, catalog: PromiseCatalog, now: number): void {
  const state = player.promise;
  if (!state) return;
  const effectiveNow = Math.max(state.clockMs, now);
  const elapsed = effectiveNow - state.clockMs;
  const timeBuffs = new Map<number, { weight: number; multiplier: number }>();
  for (const buff of CafePetCatalog.loadDefault().petBuffs()) {
    if (
      buff.System !== 1 ||
      ![2, 3, 4].includes(buff.BuffType) ||
      player.taskValues[String((49 << 16) | (1410 + buff.Id))] !== 1
    )
      continue;
    const previous = timeBuffs.get(buff.BuffType);
    if (!previous || buff.Weight > previous.weight)
      timeBuffs.set(buff.BuffType, {
        weight: buff.Weight,
        multiplier: buff.Param1 / 100,
      });
  }
  for (const girl of Object.values(state.girls)) {
    if (catalog.isSimple(girl.girlid)) continue;
    for (const task of girl.taskdatas) {
      const config = catalog.task(task.id);
      if (!config || task.status === 2) continue;
      switch (config.strtype) {
        case "FriendLevel":
          promiseReady(
            task,
            config,
            player.girls.find((entry) => entry.girlId === config.girlid)?.level ?? 0,
          );
          break;
        case "CardCount": {
          const suits = new Set(
            player.inventory
              .filter(
                (entry) =>
                  entry.genre === 1 &&
                  entry.detail === config.girlid &&
                  entry.count > 0 &&
                  entry.enhanceLevel >= (config.lvlmt ?? 0),
              )
              .map((entry) => entry.particular),
          );
          promiseReady(task, config, suits.size);
          break;
        }
        case "ReduceItem":
          promiseReady(task, config, promiseItemCount(player, config.gdpl ?? []));
          break;
        case "ReduceMoney":
          promiseReady(
            task,
            config,
            player.money.find((entry) => entry.id === config.moneytype)?.count ?? 0,
          );
          break;
        case "GreeterTime":
        case "CafeTime":
        case "RestTime": {
          const active =
            config.strtype === "GreeterTime"
              ? player.taskValues[String(MAIN_GIRL_TASK_ID)] === config.girlid
              : state.assignments[String(config.girlid)] ===
                (config.strtype === "CafeTime" ? "work" : "rest");
          if (active && elapsed > 0) {
            const kind =
              config.strtype === "GreeterTime"
                ? 2
                : config.strtype === "RestTime"
                  ? 3
                  : 4;
            const multiplier = timeBuffs.get(kind)?.multiplier ?? 1;
            const total =
              (girl.timeCarryMs[String(task.id)] ?? 0) + elapsed * multiplier;
            girl.timeCarryMs[String(task.id)] = total % 60_000;
            promiseReady(task, config, task.count + Math.floor(total / 60_000));
          }
          break;
        }
      }
    }
  }
  state.clockMs = effectiveNow;
}
function promiseIncrement(
  player: Player,
  type: string,
  girlId: number,
  amount: number,
  accepts: (config: PromiseTaskConfig) => boolean = () => true,
): number[] {
  if (!player.promise || amount <= 0) return [];
  const catalog = PromiseCatalog.loadDefault();
  const completed: number[] = [];
  for (const girl of Object.values(player.promise.girls))
    for (const task of girl.taskdatas) {
      const config = catalog.task(task.id);
      if (
        !config ||
        config.strtype !== type ||
        config.girlid !== girlId ||
        task.status === 2 ||
        !accepts(config)
      )
        continue;
      const before = task.status;
      promiseReady(task, config, task.count + amount);
      if (before === 0 && task.status === 1) completed.push(task.id);
    }
  return completed;
}
/** Snapshot the owned combat roster before a run, so later team changes and
 * duplicate settlement retries cannot manufacture oath progress. */
export function promiseFightRoster(
  player: Player,
  formationId: number,
): number[] | null {
  const formation = player.formations.find((entry) => entry.id === formationId);
  if (!formation) return null;
  const owned = new Set(
    player.inventory.filter(isCharacterCard).map((card) => card.guid),
  );
  const guids = formation.fightCards
    .map((card) => card.mainCardGuid)
    .filter((guid) => guid > 0);
  if (guids.length === 0 || guids.some((guid) => !owned.has(guid))) return null;
  return [...new Set(guids)];
}
function promiseFightProgress(
  player: Player,
  event: PromiseFightEvent,
  now: number,
  catalog: PromiseCatalog,
): number[] {
  if (!player.promise) return [];
  if (
    !event.runId ||
    event.runId.length > 160 ||
    !Number.isSafeInteger(event.formationId) ||
    !event.cardGuids.length
  )
    throw new PromiseOperationError("invalid_fight_context");
  const state = player.promise;
  if (state.seenFightRuns.includes(event.runId)) return [];
  // Gateway validated these main-card GUIDs at entry. Formation edits during a
  // run must not roll back otherwise valid combat settlement.
  const cards = event.cardGuids.map((guid) =>
    player.inventory.find(
      (item) => item.guid === guid && item.genre === 1 && item.count > 0,
    ),
  );
  if (cards.some((card) => !card))
    throw new PromiseOperationError("fight_card_not_owned");
  reconcilePromise(player, catalog, now);
  state.seenFightRuns.push(event.runId);
  // Identifiers are server-issued and unique. Persist the bounded replay window across restarts.
  if (state.seenFightRuns.length > 4096)
    state.seenFightRuns.splice(0, state.seenFightRuns.length - 4096);
  const main = new Set(event.cardGuids);
  const completed: number[] = [];
  const matches = (
    expected: readonly number[] | undefined,
    values: readonly (number | undefined)[],
  ) => !expected || expected.every((v, i) => v < 0 || v === values[i]);
  for (const girl of Object.values(state.girls))
    for (const task of girl.taskdatas) {
      const config = catalog.task(task.id);
      if (!config || task.status === 2) continue;
      const infight = config.infight ?? -1;
      if (
        !cards.some(
          (card) =>
            card &&
            card.detail === config.girlid &&
            (infight < 0 || main.has(card.guid)) &&
            (infight <= 1 || card.particular === 17),
        )
      )
        continue;
      const match =
        config.strtype === "ArbitraryFight" ||
        (config.strtype === "ChapterFight" &&
          event.kind === "chapter" &&
          matches(config.lvpara, [event.chapter, event.index, event.difficulty])) ||
        (config.strtype === "EventFight" &&
          event.kind === "bounty" &&
          matches(config.lvpara, [event.eventType, event.difficulty])) ||
        (config.strtype === "PvpFight" &&
          event.kind === "pvp" &&
          matches(config.lvpara, [event.activityId, event.difficulty])) ||
        (config.strtype === "TowerFight" &&
          event.kind === "tower" &&
          matches(config.lvpara, [event.activityId]));
      if (match) {
        const previous = task.status;
        promiseReady(task, config, task.count + 1);
        if (previous === 0 && task.status === 1) completed.push(task.id);
      }
    }
  return completed;
}
function promiseCardReward(
  player: Player,
  girl: PromiseGirlProgress,
  catalog: PromiseCatalog,
  items: Set<number>,
  girls: Set<number>,
): Player["inventory"][number] | null {
  const step = catalog.getStep(girl.girlid, girl.step);
  if (!step || step.cardgdpl.length !== 4) return null;
  let card = player.inventory.find(
    (item) =>
      item.guid === girl.cardguid &&
      item.count > 0 &&
      item.genre === 1 &&
      item.detail === girl.girlid &&
      item.particular === 17,
  );
  card ??= player.inventory
    .filter(
      (item) =>
        item.genre === 1 &&
        item.detail === girl.girlid &&
        item.particular === 17 &&
        item.count > 0,
    )
    .sort(
      (a, b) =>
        b.templateLevel - a.templateLevel ||
        b.enhanceLevel - a.enhanceLevel ||
        a.guid - b.guid,
    )[0];
  if (!card) {
    const guid = player.nextItemGuid;
    addInventoryAward(
      player,
      [step.cardgdpl[0]!, step.cardgdpl[1]!, step.cardgdpl[2]!, step.cardgdpl[3]!, 1],
      items,
    );
    card = player.inventory.find((entry) => entry.guid === guid)!;
  }
  // A development grant or legitimate prior upgrade must never be downgraded.
  card.templateLevel = Math.max(card.templateLevel, step.cardgdpl[3]!);
  card.enhanceLevel = Math.max(card.enhanceLevel, step.cardlv);
  card.breakLevel = Math.max(card.breakLevel, step.cardbreaklv);
  const alreadyOwnedStage = catalog
    .getSteps(girl.girlid)
    .filter(
      (config) =>
        config.cardgdpl.length === 4 &&
        config.cardgdpl[3]! <= card!.templateLevel &&
        config.cardlv <= card!.enhanceLevel &&
        config.cardbreaklv <= card!.breakLevel,
    )
    .at(-1);
  card.cardSkillLevels = [0, 1, 2, 3].map((index) =>
    Math.max(
      card!.cardSkillLevels?.[index] ?? 1,
      step.cardskilllv[index] ?? 1,
      alreadyOwnedStage?.cardskilllv[index] ?? 1,
    ),
  ) as [number, number, number, number];
  girl.cardguid = card.guid;
  items.add(card.guid);
  const changed = reconcileGirlAppearanceState(player, items);
  for (const id of changed.updatedGirlIds) girls.add(id);
  return card;
}
function promiseResult(
  player: Player,
  response: unknown,
  items = new Set<number>(),
  money = new Set<number>(),
  girls = new Set<number>(),
  completedTaskIds: number[] = [],
): PromiseOperationResult {
  const snapshot = structuredClone(player);
  return {
    player: snapshot,
    response,
    updatedItems: snapshot.inventory.filter((item) => items.has(item.guid)),
    updatedMoney: snapshot.money.filter((entry) => money.has(entry.id)),
    updatedGirls: snapshot.girls.filter((entry) => girls.has(entry.girlId)),
    completedTaskIds,
  };
}

function cafePetHooks(
  player: Player,
  items: Set<number>,
  money: Set<number>,
  now: number,
): CafePetRuntimeHooks {
  return {
    beforeBuffChange: () => reconcilePromise(player, PromiseCatalog.loadDefault(), now),
    chargeMoney: (id, count) => {
      if (count > 0) deductShopMoney(player, id, count, money);
    },
    consumeItem: (gdpl, count) => promiseConsume(player, gdpl, count, items),
    inventory: (gdpl) => promiseItemCount(player, gdpl),
    itemByGuid: (guid) => {
      const item = player.inventory.find((entry) => entry.guid === guid);
      return item
        ? {
            gdpl: [item.genre, item.detail, item.particular, item.templateLevel],
            count: item.count,
          }
        : undefined;
    },
    grant: (awards) => grantAwards(player, awards, items, money),
  };
}

function applyCafeStaff(player: Player, rows: unknown, now: number): number[][][] {
  if (
    !Array.isArray(rows) ||
    rows.length !== 3 ||
    rows.some((row) => !Array.isArray(row))
  )
    throw new PromiseOperationError("invalid_waiter_list");
  const seen = new Set<number>();
  const assignments: Record<string, "work" | "rest"> = {};
  const normalized = (rows as unknown[][]).map((row, index) =>
    row.map((value) => {
      if (
        !value ||
        typeof value !== "object" ||
        (Array.isArray(value) && value.length !== 2)
      )
        throw new PromiseOperationError("invalid_waiter");
      // Active NCafeNet sends { {girlId, modelId}, ... } Lua tuples.
      // Keep accepting prior local-server object saves/requests for migration.
      const entry: Record<string, unknown> = Array.isArray(value)
        ? { girlId: value[0], modelId: value[1] }
        : (value as Record<string, unknown>);
      const girlId = entry.girlId;
      // Neptune has no supported cafe worker model in the release client.
      if (girlId === 27) throw new PromiseOperationError("invalid_waiter");
      if (
        typeof girlId !== "number" ||
        !Number.isSafeInteger(girlId) ||
        seen.has(girlId)
      )
        throw new PromiseOperationError("invalid_waiter");
      const girl = player.girls.find((candidate) => candidate.girlId === girlId);
      if (!girl) throw new PromiseOperationError("girl_not_owned");
      const requestedModel =
        entry.modelId === undefined || entry.modelId === 0
          ? girl.modelId
          : entry.modelId;
      if (
        typeof requestedModel !== "number" ||
        !Number.isSafeInteger(requestedModel) ||
        requestedModel <= 0
      )
        throw new PromiseOperationError("invalid_waiter_model");
      if (requestedModel === RETIRED_SILVER_DISCIPLINE_MODEL_ID)
        throw new PromiseOperationError("waiter_model_not_owned");
      let modelId = requestedModel;
      const outfit = CUSTOM_GIRL_OUTFITS.get(modelId);
      if (outfit) {
        if (!ownsCustomGirlOutfit(player, girlId, outfit))
          throw new PromiseOperationError("waiter_model_not_owned");
        // The café roster uses the stock 3D model.
        modelId = outfit.stockModelId;
      } else {
        const modelTask = String(
          makeGirlTaskId(GIRL_SUIT_TASK_GROUP, girlId, fixGirlModelTaskOffset(modelId)),
        );
        if (modelId !== girl.modelId && !(player.taskValues[modelTask]! > 0))
          throw new PromiseOperationError("waiter_model_not_owned");
      }
      if (
        (player.taskValues[
          String(
            makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_POSITION_OFFSET),
          )
        ] ?? 0) > 0
      )
        throw new PromiseOperationError("girl_already_training");
      seen.add(girlId);
      assignments[String(girlId)] = index === 0 ? "work" : "rest";
      return { girlId, modelId };
    }),
  );
  promiseState(player, now);
  reconcilePromise(player, PromiseCatalog.loadDefault(), now);
  player.promise!.assignments = assignments;
  const waitersBefore = cafeWaiterIds(player);
  player.cafe.roomGirlsList = normalized;
  player.cafe.rooms = completeHouseRooms(player.cafe.rooms);
  // The three staff rows are Cafe, Rest and Dorm (rooms 1, 2, 6, the first three); the backyard (room 5) has none.
  for (const [index, room] of player.cafe.rooms.entries())
    room.girlIds = (normalized[index] ?? []).map((girl) => girl.girlId);
  for (const girlId of cafeWaiterIds(player))
    if (!waitersBefore.has(girlId)) girlMissionProgress(player, "waiter", girlId, now);
  return normalized.map((row) => row.map(({ girlId, modelId }) => [girlId, modelId]));
}

/** Row 0 of the café roster: the girls who work as waitresses (UI_CafeAssign). */
function cafeWaiterIds(player: Player): Set<number> {
  return new Set((player.cafe.roomGirlsList?.[0] ?? []).map(({ girlId }) => girlId));
}

/**
 * Picks the day's girl mission once per day (the daily-mission day: 04:00
 * UTC+8, `dailyMissionOperationalDate`). Without an eligible girl the day stays
 * unpicked, so a later call that day tries again.
 */
function reconcileGirlMission(player: Player, now = Date.now()): boolean {
  const operationalDate = dailyMissionOperationalDate(now);
  if (player.girlMission?.operationalDate === operationalDate) return false;
  // A main girl the player does not own becomes girls[0] at the next
  // reconcileGirlAppearanceState (a new save has none yet): count her as main.
  const storedMainGirl = player.taskValues[String(MAIN_GIRL_TASK_ID)] ?? 0;
  const mainGirl = player.girls.some(({ girlId }) => girlId === storedMainGirl)
    ? storedMainGirl
    : (player.girls[0]?.girlId ?? 0);
  const waiters = cafeWaiterIds(player);
  const pick = pickGirlMission(
    `${player.roleId}:${operationalDate}`,
    player.girls.map((girl) => ({
      girlId: girl.girlId,
      atMaxAffection: girl.level >= girlAffectionMaxLevel(girl.girlId),
      isMainGirl: girl.girlId === mainGirl,
      isWaiter: waiters.has(girl.girlId),
    })),
    ([chapter, index, difficulty]) => {
      const level = player.levels.find(
        ({ id }) => id === makeLevelId(chapter, index, difficulty),
      );
      return level !== undefined && level.star >>> 3 > 0;
    },
  );
  const before = GIRL_MISSION_TASK_KEYS.map((key) => player.taskValues[key] ?? 0);
  applyGirlMissionPick(player.taskValues, pick);
  if (pick) player.girlMission = { operationalDate };
  return GIRL_MISSION_TASK_KEYS.some(
    (key, index) => (player.taskValues[key] ?? 0) !== before[index],
  );
}

/**
 * A won stage counts for each girl whose character card led the team; the
 * card's detail is its girl (as in promiseFightProgress).
 */
function girlMissionFightProgress(
  player: Player,
  fight: PromiseFightEvent | undefined,
  now: number,
): void {
  if (!fight) return;
  for (const girlId of cardGirlIds(player, fight.cardGuids))
    girlMissionProgress(player, "fight", girlId, now);
}

/** Counts an action for the day's girl mission; true when a task value changed. */
function girlMissionProgress(
  player: Player,
  kind: GirlMissionKind,
  girlId: number,
  now: number,
): boolean {
  const rolledOver = reconcileGirlMission(player, now);
  return addGirlMissionProgress(player.taskValues, kind, girlId) || rolledOver;
}

export class GirlMissionError extends Error {
  constructor(
    readonly reason:
      | "invalid_request"
      | "player_not_found"
      | "not_current_mission"
      | "not_finished"
      | "already_claimed"
      | "girl_not_owned",
  ) {
    super(`Girl mission rejected: ${reason}`);
    this.name = "GirlMissionError";
  }
}

export interface GirlMissionRewardResponse {
  reward: string;
  love: {
    girlID: number;
    nOldLevel: number;
    nOldExp: number;
    nNewLevel: number;
    nNewExp: number;
    nAdd: number;
  };
}

export interface GirlMissionRewardResult extends PromiseOperationResult {
  response: GirlMissionRewardResponse;
}

export interface RandomEventResult {
  player: Player;
  row: RandomEventRow;
  updatedItems: InventoryItemState[];
  updatedMoney: MoneyState[];
}

export class HeadpatError extends Error {
  constructor(
    readonly reason: string,
    readonly clientError = 1,
  ) {
    super(`Headpat rejected: ${reason}`);
    this.name = "HeadpatError";
  }
}
export class HouseOperationError extends Error {
  constructor(readonly reason: string) {
    super(`House change rejected: ${reason}`);
    this.name = "HouseOperationError";
  }
}
export interface HouseMutationResult extends PromiseOperationResult {
  house: HouseData;
  updatedRooms: HouseRoomState[];
  updatedFurniture: CafeFurnitureState[];
  updatedThemes: HouseThemeState[];
}

export interface CafeOperationResult extends PromiseOperationResult {
  updatedFurniture: CafeFurnitureState[];
  updatedThemes: HouseThemeState[];
  notifications: CafeNotification[];
  taskValuesChanged: boolean;
}

export interface CafePetOperationResult extends PromiseOperationResult {
  notifications: CafeNotification[];
  taskValuesChanged: boolean;
}

export interface GirlHeadpatResult extends PromiseOperationResult {
  response: HeadpatResponse;
}

export class MomentSelectionError extends Error {
  constructor() {
    super("Invalid or already answered Moments topic");
    this.name = "MomentSelectionError";
  }
}

type RepositoryStore = Pick<JsonStore<PersistedState>, "read" | "update" | "snapshot">;

/** Free plus paid diamonds (money 3 and 12) of a player. */
function diamondTotal(player: Player): number {
  let total = 0;
  for (const { id, count } of player.money)
    if (id === MONEY_DIAMOND || id === MONEY_PAY_DIAMOND) total += count;
  return total;
}

export class PlayerRepository {
  readonly #store: RepositoryStore;
  readonly #defaults: AppConfig["playerDefaults"];
  readonly #logger: Logger;
  readonly #welcomeGifts: boolean;
  readonly #activities = createDefaultActivityEngine();
  readonly #cafePresence = new Map<string, number>();

  constructor({
    store,
    defaults,
    logger,
    welcomeGifts = false,
  }: PlayerRepositoryOptions) {
    // One place counts the diamonds spent (birthday board type 149, C#
    // `spent:FreeDiamond + spent:PayDiamond`): every update compares the
    // balance of each player before and after its mutator. A refused (thrown)
    // update dispatches nothing.
    this.#store = {
      read: (reader) => store.read(reader),
      snapshot: () => store.snapshot(),
      update: (mutator) =>
        store.update(async (draft) => {
          const before = new Map<string, number>();
          for (const [account, player] of Object.entries(draft.players))
            before.set(account, diamondTotal(player));
          const result = await mutator(draft);
          for (const [account, player] of Object.entries(draft.players)) {
            const spent =
              (before.get(account) ?? diamondTotal(player)) - diamondTotal(player);
            if (spent > 0)
              this.#activities.dispatch(
                player,
                [{ type: "diamonds.spent", amount: spent }],
                Date.now(),
              );
          }
          return result;
        }),
    };
    this.#defaults = defaults;
    this.#logger = logger;
    this.#welcomeGifts = welcomeGifts;
  }

  /** Pet time advances on requests; unchanged polling never writes the save. */
  async handleCafePetRequest(
    account: string,
    parameters: unknown,
    now = Date.now(),
    catalog = CafePetCatalog.loadDefault(),
  ): Promise<CafePetOperationResult> {
    const run = (player: Player): CafePetOperationResult => {
      const items = new Set<number>(),
        money = new Set<number>();
      const beforeTasks = JSON.stringify(player.taskValues);
      const pets = new CafePetRuntime(
        player,
        catalog,
        now,
        cafePetHooks(player, items, money, now),
      );
      const result = pets.operate(parameters);
      return {
        ...promiseResult(player, result.response, items, money),
        notifications: result.notifications,
        taskValuesChanged: beforeTasks !== JSON.stringify(player.taskValues),
      };
    };
    const current = this.get(account);
    if (!current) throw new Error("Unknown café pet account");
    const preview = structuredClone(current);
    let result = run(preview);
    if (JSON.stringify(preview) !== JSON.stringify(current)) {
      await this.#store.update((state) => {
        const player = state.players[account];
        if (!player) throw new Error("Unknown café pet account");
        result = run(player);
      });
    }
    return result;
  }

  async handlePromiseRequest(
    account: string,
    command: number,
    parameters: unknown,
    now = Date.now(),
    catalog = PromiseCatalog.loadDefault(),
  ): Promise<PromiseOperationResult> {
    const request = parsePromiseRequest(command, parameters);
    if (!request || !Number.isFinite(now))
      throw new PromiseOperationError("invalid_request");
    if (request.command === 230 || request.command === 232) {
      const player = this.get(account);
      if (!player) throw new PromiseOperationError("player_not_found");
      const released = catalog.releasedGirls(now);
      return promiseResult(
        player,
        request.command === 230
          ? { PromiseIsOpen: released.length > 0 }
          : { OpenGirlList: [...released] },
      );
    }
    let result: PromiseOperationResult | undefined;
    let achievementsChanged = false;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new PromiseOperationError("player_not_found");
      // Stage cards, step 7 costumes and head frames set card, suit and frame task
      // values (reconcileGirlAppearanceState, auto-use awards).
      const beforeTasks = JSON.stringify(player.taskValues);
      const promise = promiseState(player, now);
      reconcilePromise(player, catalog, now);
      const items = new Set<number>(),
        money = new Set<number>(),
        girls = new Set<number>();
      let response: unknown;
      const released = catalog.releasedGirls(now);
      if (request.command === 230) response = { PromiseIsOpen: released.length > 0 };
      else if (request.command === 231)
        response = Object.values(promise.girls)
          .sort((a, b) => a.girlid - b.girlid)
          .map(promiseDto);
      else if (request.command === 232) response = { OpenGirlList: [...released] };
      else {
        if (!promiseUnlocked(player)) throw new PromiseOperationError("chapter_locked");
        if (request.command === 229) {
          const config = catalog.exchange(request.Id);
          if (!config || request.Num > 1_000_000)
            throw new PromiseOperationError("invalid_exchange");
          const taskKey = String((60 << 16) | (100 + config.Id));
          const bought = player.taskValues[taskKey] ?? 0;
          if (config.LimitNum > 0 && bought + request.Num > config.LimitNum)
            throw new PromiseOperationError("exchange_limit");
          if (config.tbSubItem.length === 5)
            promiseConsume(
              player,
              config.tbSubItem,
              config.tbSubItem[4]! * request.Num,
              items,
            );
          else if (config.tbMoney.length === 2) {
            try {
              deductShopMoney(
                player,
                config.tbMoney[0]!,
                config.tbMoney[1]! * request.Num,
                money,
              );
            } catch {
              throw new PromiseOperationError("insufficient_money");
            }
          } else throw new PromiseOperationError("invalid_exchange_cost");
          const award = [...config.tbAwardItem] as BaseAward;
          award[4] *= request.Num;
          grantAwards(player, [award], items, money);
          player.taskValues[taskKey] = bought + request.Num;
          response = { Error: 0, tbAwardItem: [award] };
        } else {
          const girlId =
            request.command === 228
              ? request.girlId
              : "girlid" in request
                ? request.girlid
                : 0;
          if (
            !released.includes(girlId) ||
            !player.girls.some((girl) => girl.girlId === girlId)
          )
            throw new PromiseOperationError("girl_not_available");
          let girl = promise.girls[String(girlId)];
          if (request.command === 233) {
            if (!girl) {
              const cost = catalog.activationCost(girlId);
              if (!cost) throw new PromiseOperationError("invalid_activation_cost");
              promiseConsume(player, cost, cost[4], items);
              const existing = player.inventory
                .filter(
                  (item) =>
                    item.genre === 1 &&
                    item.detail === girlId &&
                    item.particular === 17 &&
                    item.count > 0,
                )
                .sort(
                  (a, b) =>
                    b.templateLevel - a.templateLevel ||
                    b.enhanceLevel - a.enhanceLevel ||
                    a.guid - b.guid,
                )[0];
              girl = {
                girlid: girlId,
                step: 1,
                cardguid: existing?.guid ?? 0,
                rewardstep: 0,
                rewardlist: [0],
                taskdatas: [],
                enteredAtMs: now,
                timeCarryMs: {},
              };
              promise.girls[String(girlId)] = girl;
              promiseSetStage(girl, 1, catalog, now);
            }
            reconcilePromise(player, catalog, now);
            response = promiseDto(girl);
          } else {
            if (!girl) throw new PromiseOperationError("girl_not_activated");
            if (request.command === 228) {
              if (
                !catalog.isSimple(girlId) ||
                request.step > catalog.maxStep(girlId) + 1 ||
                request.step > girl.step + 1
              )
                throw new PromiseOperationError("invalid_simple_stage");
              if (request.step === girl.step + 1) {
                girl.rewardstep = girl.step;
                girl.step = request.step;
                girl.enteredAtMs = now;
              }
              response = promiseDto(girl);
            } else if (request.command === 234) {
              const task = girl.taskdatas.find((entry) => entry.id === request.taskid);
              const config = catalog.task(request.taskid);
              if (!task || !config || task.status === 0)
                throw new PromiseOperationError("task_not_ready");
              if (task.status !== 2) {
                if (config.strtype === "ReduceItem")
                  promiseConsume(player, config.gdpl ?? [], config.count, items);
                if (config.strtype === "ReduceMoney") {
                  try {
                    deductShopMoney(player, config.moneytype ?? 0, config.count, money);
                  } catch {
                    throw new PromiseOperationError("insufficient_money");
                  }
                }
                task.count = config.count;
                task.status = 2;
              }
              response = { ...task };
            } else if (request.command === 235) {
              if (
                catalog.isSimple(girlId) ||
                girl.taskdatas.some((task) => task.status !== 2)
              )
                throw new PromiseOperationError("stage_not_ready");
              if (girl.step <= 6 && girl.rewardstep < girl.step) {
                const card = promiseCardReward(player, girl, catalog, items, girls);
                girl.rewardstep = girl.step;
                if (card)
                  achievementsChanged =
                    this.#activities.dispatch(
                      player,
                      [
                        {
                          type: "card.progressed",
                          guid: card.guid,
                          level: card.enhanceLevel,
                          breakLevel: card.breakLevel,
                        },
                      ],
                      now,
                    ).changedTaskIds.length > 0;
              }
              if (girl.step < catalog.maxStep(girlId))
                promiseSetStage(girl, girl.step + 1, catalog, now);
              reconcilePromise(player, catalog, now);
              response = promiseDto(girl);
            } else if (request.command === 239) {
              if (request.step !== 7 || girl.step !== 7 || catalog.isSimple(girlId))
                throw new PromiseOperationError("invalid_reward_stage");
              const config = catalog.getStep(girlId, request.step)!;
              const claimed = girl.rewardlist[0] ?? 0;
              const completed = girl.taskdatas.filter(
                (task) => task.status === 2,
              ).length;
              const awards: BaseAward[] = config.rewards
                .filter((award) => award[5] > claimed && award[5] <= completed)
                .map((award) => [award[0], award[1], award[2], award[3], award[4]]);
              grantAwards(player, awards, items, money);
              girl.rewardlist[0] = Math.max(claimed, completed);
              if (completed === girl.taskdatas.length) girl.rewardstep = 7;
              const changed = reconcileGirlAppearanceState(player, items);
              for (const id of changed.updatedGirlIds) girls.add(id);
              response = {
                girlid: girlId,
                step: 7,
                ncompletedtasknum: girl.rewardlist[0],
                errid: 0,
                tbaward: awards,
              };
            }
          }
        }
      }
      result = {
        ...promiseResult(player, response, items, money, girls),
        achievementsChanged,
        taskValuesChanged: beforeTasks !== JSON.stringify(player.taskValues),
      };
    });
    return result!;
  }

  async recordPromiseFight(
    account: string,
    event: PromiseFightEvent,
    now = Date.now(),
  ): Promise<PromiseOperationResult> {
    const current = this.get(account);
    if (!current) throw new PromiseOperationError("player_not_found");
    if (!current.promise || Object.keys(current.promise.girls).length === 0)
      return promiseResult(current, undefined);
    let result: PromiseOperationResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new PromiseOperationError("player_not_found");
      const completed = promiseFightProgress(
        player,
        event,
        now,
        PromiseCatalog.loadDefault(),
      );
      result = promiseResult(
        player,
        undefined,
        undefined,
        undefined,
        undefined,
        completed,
      );
    });
    return result!;
  }

  /** One accepted gameplay interaction commits stock, affection and missions together. */
  async headpatGirl(
    account: string,
    girlId: number,
    nType: number,
    now = Date.now(),
  ): Promise<GirlHeadpatResult> {
    if (
      !Number.isSafeInteger(girlId) ||
      girlId <= 0 ||
      !isHeadpatInteractionType(nType) ||
      !Number.isSafeInteger(now) ||
      now < 0
    )
      throw new HeadpatError("invalid_request");
    let result: GirlHeadpatResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      const girl = player?.girls.find((candidate) => candidate.girlId === girlId);
      if (!player || !girl) throw new HeadpatError("girl_not_owned");
      // The tutorial forcibly enables its gesture even with zero stock. Its
      // callback advances CartoonMgr. No original reward/consumption rule was
      // recovered, so preserve the narrative ACK without gameplay credit.
      if (nType === 2) {
        result = {
          ...promiseResult(player, undefined),
          response: { sCmd: "HeadTouched", nId: girlId, nType },
        };
        return;
      }
      if (!consumeHeadpatCharge(player.taskValues, now))
        throw new HeadpatError("no_charges", 2);
      const alreadyAtCap = girl.level >= girlAffectionMaxLevel(girlId);
      const oldLevel = girl.level,
        oldExperience = girl.exp;
      const gain = addGirlAffection(
        girlId,
        oldLevel,
        oldExperience,
        HEADPAT_AFFECTION_EXPERIENCE,
      );
      const updatedGirlIds = new Set<number>();
      reconcilePromise(player, PromiseCatalog.loadDefault(), now);
      if (gain) {
        girl.level = gain.newLevel;
        girl.exp = gain.newExperience;
        unlockGirlLevelSecrets(player, girlId, gain.oldLevel, gain.newLevel);
        reconcileGirlFetterUnlocks(player, girlId);
        updatedGirlIds.add(girlId);
        this.#activities.dispatch(
          player,
          [{ type: "girl.affection_changed", girlId, level: girl.level }],
          now,
        );
      }
      // Birthday board type 51 counts every head pat, also at the affection cap.
      this.#activities.dispatch(player, [{ type: "girl.head_patted", girlId }], now);
      incrementDailyMissionProgress(player, 105, 1, now);
      girlMissionProgress(player, "headpat", girlId, now);
      const completedTaskIds = promiseIncrement(player, "TouchHead", girlId, 1);
      reconcilePromise(player, PromiseCatalog.loadDefault(), now);
      const response: HeadpatResponse = {
        sCmd: "HeadTouched",
        nId: girlId,
        nType,
        ...(alreadyAtCap ? { nIsMaxlevel: true } : {}),
        nAddExp: gain?.addedExperience ?? 0,
        nOldExp: oldExperience,
        nNewExp: girl.exp,
        nOldLevel: oldLevel,
        nNewLevel: girl.level,
      };
      result = {
        ...promiseResult(
          player,
          response,
          undefined,
          undefined,
          updatedGirlIds,
          completedTaskIds,
        ),
        response,
      };
    });
    return result!;
  }

  async recordPromiseHeadTouch(
    account: string,
    girlId: number,
    now = Date.now(),
  ): Promise<PromiseOperationResult> {
    const current = this.get(account);
    if (!current || !current.girls.some((girl) => girl.girlId === girlId))
      throw new PromiseOperationError("girl_not_owned");
    if (!current.promise || Object.keys(current.promise.girls).length === 0)
      return promiseResult(current, undefined);
    let result: PromiseOperationResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player || !player.girls.some((girl) => girl.girlId === girlId))
        throw new PromiseOperationError("girl_not_owned");
      reconcilePromise(player, PromiseCatalog.loadDefault(), now);
      result = promiseResult(
        player,
        undefined,
        undefined,
        undefined,
        undefined,
        promiseIncrement(player, "TouchHead", girlId, 1),
      );
    });
    return result!;
  }

  /** Preserve the client\'s three room rows; rows1/2 both accumulate rest time. */
  async persistHouseChanges(
    account: string,
    changes: HouseChanges,
    now = Date.now(),
    catalog = CafeCatalog.loadDefault(),
  ): Promise<HouseMutationResult> {
    let result: HouseMutationResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player || (changes.roleId !== 0 && changes.roleId !== player.roleId))
        throw new HouseOperationError("house_not_owned");
      const integer = (value: number) =>
        Number.isSafeInteger(value) && value >= 0 && value <= 0xffff_ffff;
      const comfortBefore = cafeComfort(player, catalog);
      const furniture = (player.cafe.furniture ??= []);
      const rooms = (player.cafe.rooms ??= HOUSE_ROOM_IDS.map((roomId) => ({
        roomId,
        girlIds: [],
        friendGirlId: 0,
        themeId: 0,
        furnitureIds: [],
      })));
      for (const roomId of HOUSE_ROOM_IDS)
        if (!rooms.some((room) => room.roomId === roomId))
          rooms.push({
            roomId,
            girlIds: [],
            friendGirlId: 0,
            themeId: 0,
            furnitureIds: [],
          });
      const themes = (player.cafe.themes ??= []);
      const seen = new Set<number>();
      for (const change of changes.furniture) {
        if (
          !integer(change.objId) ||
          change.objId === 0 ||
          seen.has(change.objId) ||
          !catalog.furniture(change.templateId)
        )
          throw new HouseOperationError("invalid_furniture");
        seen.add(change.objId);
        let current = furniture.find((item) => item.objId === change.objId);
        if (!current) {
          if (
            !isNativeFixedHouseObjectId(change.objId) ||
            change.templateId !== change.objId
          )
            throw new HouseOperationError("furniture_not_owned");
          current = {
            templateId: change.templateId,
            objId: change.objId,
            parentId: 0,
            roomId: 0,
            pose: {
              templateId: change.templateId,
              parentTemplateId: 0,
              place: 0,
              posX: 0,
              posY: 0,
              rotate: 0,
            },
            status: 0,
            isNew: false,
            bizcount: 0,
          };
          furniture.push(current);
        }
        if (current.templateId !== change.templateId)
          throw new HouseOperationError("furniture_identity_changed");
        for (const key of ["parentId", "roomId", "status", "bizcount"] as const)
          if (change[key] !== undefined) {
            if (!integer(change[key]!))
              throw new HouseOperationError("invalid_furniture_value");
            current[key] = change[key]!;
          }
        if (![0, 1, 2, 6].includes(current.roomId))
          throw new HouseOperationError("invalid_furniture_room");
        if (change.isNew !== undefined) current.isNew = change.isNew;
        if (change.pose) {
          for (const [key, value] of Object.entries(change.pose))
            if (!Number.isSafeInteger(value))
              throw new HouseOperationError(`invalid_pose_${key}`);
          current.pose = { ...current.pose, ...change.pose };
          if (current.pose.templateId !== current.templateId)
            throw new HouseOperationError("pose_template_mismatch");
        }
        if (current.parentId === 0) current.roomId = 0;
        else {
          const placement = catalog.furniture(current.templateId)!.DicPlace;
          if (placement.length === 1 && [1, 2, 6].includes(placement[0]!))
            current.roomId = placement[0]!;
        }
        if (current.roomId === 0) current.status = 0;
      }
      const known = new Map(furniture.map((item) => [item.objId, item]));
      for (const item of furniture) {
        if (!item.parentId) continue;
        if (
          item.parentId === item.objId ||
          (!known.has(item.parentId) && !isNativeFixedHouseObjectId(item.parentId))
        )
          throw new HouseOperationError("invalid_parent");
        let parent = known.get(item.parentId);
        const visited = new Set([item.objId]);
        while (parent) {
          if (visited.has(parent.objId)) throw new HouseOperationError("parent_cycle");
          visited.add(parent.objId);
          parent = known.get(parent.parentId);
        }
      }
      const changedRooms = new Set<number>();
      for (const change of changes.rooms) {
        if (!HOUSE_ROOM_IDS.includes(change.roomId) || changedRooms.has(change.roomId))
          throw new HouseOperationError("invalid_room");
        changedRooms.add(change.roomId);
        const room = rooms.find((room) => room.roomId === change.roomId)!;
        if (change.girlIds !== undefined) {
          if (
            new Set(change.girlIds).size !== change.girlIds.length ||
            change.girlIds.some(
              (id) => !player.girls.some((girl) => girl.girlId === id),
            )
          )
            throw new HouseOperationError("room_girl_not_owned");
          room.girlIds = [...change.girlIds];
        }
        if (change.friendGirlId !== undefined) room.friendGirlId = change.friendGirlId;
        if (change.themeId !== undefined) room.themeId = change.themeId;
        // Incoming furnitureIds describe changed members only. Never replace
        // the saved room membership with this partial client delta.
      }
      const changedThemes: HouseThemeState[] = [];
      for (const change of changes.themes) {
        let theme = change.themeId
          ? themes.find((theme) => theme.themeId === change.themeId)
          : undefined;
        if (!theme && change.newGenerate === false && !change.themeId) {
          const matches = themes.filter(
            (theme) => theme.name === change.name && theme.roomtype === change.roomtype,
          );
          if (matches.length !== 1)
            throw new HouseOperationError("ambiguous_theme_identity");
          theme = matches[0];
        }
        if (!theme) {
          if (change.themeId && change.newGenerate !== true)
            throw new HouseOperationError("theme_not_owned");
          const themeId = Math.max(0, ...themes.map((theme) => theme.themeId)) + 1;
          theme = {
            themeId,
            templateThemeId: 0,
            name: "",
            poses: [],
            newGenerate: true,
            roomtype: 1,
            createtime: Math.floor(now / 1_000),
          };
          themes.push(theme);
        }
        if (change.roomtype !== undefined) {
          if (![1, 2, 6].includes(change.roomtype))
            throw new HouseOperationError("invalid_theme_room");
          theme.roomtype = change.roomtype;
        }
        if (change.name !== undefined) {
          if (change.name.length > 256)
            throw new HouseOperationError("invalid_theme_name");
          theme.name = change.name;
        }
        if (change.templateThemeId !== undefined)
          theme.templateThemeId = change.templateThemeId;
        if (change.poses !== undefined) {
          for (const pose of change.poses)
            if (
              !catalog.furniture(pose.templateId) ||
              Object.values(pose).some((value) => !Number.isSafeInteger(value))
            )
              throw new HouseOperationError("invalid_theme_pose");
          theme.poses = structuredClone(change.poses);
        }
        changedThemes.push(theme);
      }
      for (const room of rooms)
        room.furnitureIds = furniture
          .filter((item) => item.roomId === room.roomId)
          .map((item) => item.objId)
          .sort((a, b) => a - b);
      const comfort = cafeComfort(player, catalog);
      if (comfort !== comfortBefore)
        this.#activities.dispatch(
          player,
          [{ type: "cafe.comfort_changed", comfort }],
          now,
        );
      const snapshot = structuredClone(player);
      result = {
        ...promiseResult(player, undefined),
        house: {
          rooms: snapshot.cafe.rooms!,
          furniture: snapshot.cafe.furniture!,
          themes: snapshot.cafe.themes!,
        },
        updatedRooms: snapshot.cafe.rooms!,
        updatedFurniture: snapshot.cafe.furniture!.filter((item) =>
          seen.has(item.objId),
        ),
        updatedThemes: snapshot.cafe.themes!.filter((theme) =>
          changedThemes.some((changed) => changed.themeId === theme.themeId),
        ),
      };
    });
    return result!;
  }

  async materializeCafeFurniture(
    account: string,
    templateIds: readonly number[],
    catalog = CafeCatalog.loadDefault(),
  ): Promise<CafeOperationResult> {
    let result: CafeOperationResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new HouseOperationError("player_not_found");
      const items = new Set<number>();
      const furniture = materializeOwnedCafeFurniture(player, templateIds, catalog, {
        consumeItem: (gdpl, count) => promiseConsume(player, gdpl, count, items),
      });
      result = {
        ...promiseResult(player, undefined, items),
        updatedFurniture: structuredClone(furniture),
        updatedThemes: [],
        notifications: [],
        taskValuesChanged: false,
      };
    });
    return result!;
  }

  async buyPredefinedCafeTheme(
    account: string,
    templateThemeId: number,
    templateIds?: readonly number[],
    now = Date.now(),
    catalog = CafeCatalog.loadDefault(),
  ): Promise<CafeOperationResult & { theme: HouseThemeState }> {
    let result: (CafeOperationResult & { theme: HouseThemeState }) | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new HouseOperationError("player_not_found");
      const items = new Set<number>(),
        money = new Set<number>();
      const beforeTasks = JSON.stringify(player.taskValues);
      let furnitureBought = 0;
      const commerce = new CafeFurnitureCommerce(player, catalog, now, {
        chargeMoney: (id, count) => {
          if (count > 0) deductShopMoney(player, id, count, money);
        },
        consumeItem: (gdpl, count) => promiseConsume(player, gdpl, count, items),
        grant: (awards) => grantAwards(player, awards, items, money),
        updatedGirl() {},
        furnitureBought: (count) => {
          furnitureBought += count;
        },
      });
      const purchase = commerce.buyPredefinedTheme(templateThemeId, templateIds);
      if (furnitureBought > 0)
        this.#activities.dispatch(
          player,
          [{ type: "cafe.furniture_bought", count: furnitureBought }],
          now,
        );
      result = {
        ...promiseResult(player, purchase.theme, items, money),
        theme: structuredClone(purchase.theme),
        updatedFurniture: structuredClone(commerce.updatedFurniture),
        updatedThemes: structuredClone(commerce.updatedThemes),
        notifications: [],
        taskValuesChanged: beforeTasks !== JSON.stringify(player.taskValues),
      };
    });
    return result!;
  }

  async deleteHouseTheme(
    account: string,
    themeId: number,
  ): Promise<HouseMutationResult> {
    let result: HouseMutationResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new HouseOperationError("player_not_found");
      const index = (player.cafe.themes ?? []).findIndex(
        (theme) => theme.themeId === themeId,
      );
      if (index < 0) throw new HouseOperationError("theme_not_owned");
      player.cafe.themes!.splice(index, 1);
      for (const room of player.cafe.rooms ?? [])
        if (room.themeId === themeId) room.themeId = 0;
      const snapshot = structuredClone(player);
      result = {
        ...promiseResult(player, undefined),
        house: {
          rooms: snapshot.cafe.rooms ?? [],
          furniture: snapshot.cafe.furniture ?? [],
          themes: snapshot.cafe.themes ?? [],
        },
        updatedRooms: snapshot.cafe.rooms ?? [],
        updatedFurniture: [],
        updatedThemes: [],
      };
    });
    return result!;
  }

  /** Cached-table, event-driven café commands. No write for unchanged polling reads. */
  async handleCafeRequest(
    account: string,
    command: number,
    parameters: unknown,
    now = Date.now(),
    catalog = CafeCatalog.loadDefault(),
  ): Promise<CafeOperationResult> {
    if (!Number.isSafeInteger(now) || now < 0)
      throw new CafeOperationError("invalid_clock", command);
    const values =
      parameters && typeof parameters === "object" && "tbParam" in parameters
        ? (parameters as { tbParam: unknown }).tbParam
        : parameters;
    const present = this.#cafePresence.get(account);
    const offline = present === undefined || now - present > 60_000;
    const run = (player: Player): CafeOperationResult => {
      const items = new Set<number>(),
        money = new Set<number>(),
        girls = new Set<number>();
      const beforeTasks = JSON.stringify(player.taskValues);
      const cafeLevelBefore = player.cafe.level ?? 1;
      let coffeesSold = 0,
        furnitureBought = 0;
      const automaticFurniture: number[] = [];
      const hooks: CafeRuntimeHooks = {
        chargeMoney: (id, count) => {
          if (count > 0) deductShopMoney(player, id, count, money);
        },
        consumeItem: (gdpl, count) => promiseConsume(player, gdpl, count, items),
        grant: (awards) => {
          grantAwards(player, awards, items, money);
          for (const award of awards)
            if (award[0] === 11 && award[4] > 0) {
              const config = catalog.furnitureForItem(award.slice(0, 4));
              if (!config)
                throw new CafeOperationError("unknown_furniture_award", command);
              for (let count = 0; count < award[4]; count++)
                automaticFurniture.push(config.Id);
            }
        },
        updatedGirl: (id) => {
          girls.add(id);
        },
        furnitureBought: (count) => {
          furnitureBought += count;
        },
        coffeeSold: (_id, count) => {
          coffeesSold += count;
          recordClubMissionProgress(player, CLUB_MISSION_COFFEE, count, Date.now());
          const mission = guideMission(40_017)!;
          const key = String(makeGuideTaskId(mission.id)),
            value = player.taskValues[key] ?? 0;
          const old = guideMissionProgress(value);
          player.taskValues[key] = makeGuideMissionTaskValue(
            Math.max(old, Math.min(mission.target, old + count)),
            hasClaimedGuideMission(value),
          );
        },
        isTraining: (id) =>
          (player.taskValues[
            String(
              makeGirlTaskId(GIRL_STATE_TASK_GROUP, id, GIRL_TRAIN_POSITION_OFFSET),
            )
          ] ?? 0) > 0,
      };
      const runtime = new CafeRuntime(player, catalog, now, hooks);
      if (command === 112) {
        const pets = new CafePetRuntime(
          player,
          CafePetCatalog.fromCafeCatalog(catalog),
          now,
          cafePetHooks(player, items, money, now),
        );
        pets.download();
      }
      const commerce = new CafeFurnitureCommerce(player, catalog, now, hooks);
      if (offline) runtime.reconcileOffline();
      else runtime.reconcileMood(runtime.now);
      if (player.promise && now - player.promise.clockMs >= 60_000) {
        const pendingTime = Object.values(player.promise.girls).some((girl) =>
          girl.taskdatas.some((task) => {
            if (task.status === 2) return false;
            const config = PromiseCatalog.loadDefault().task(task.id);
            if (!config) return false;
            if (config.strtype === "GreeterTime")
              return player.taskValues[String(MAIN_GIRL_TASK_ID)] === config.girlid;
            if (config.strtype === "CafeTime")
              return player.promise!.assignments[String(config.girlid)] === "work";
            if (config.strtype === "RestTime")
              return player.promise!.assignments[String(config.girlid)] === "rest";
            return false;
          }),
        );
        if (pendingTime) reconcilePromise(player, PromiseCatalog.loadDefault(), now);
      }
      let response: unknown;
      let commerceHandled = false;
      if (command === 113) {
        if (!Array.isArray(values) || values.length !== 3)
          throw new CafeOperationError("invalid_waiter_list", command, []);
        const limits = [
          runtime.level.CafeUnlockNum,
          runtime.level.RestUnlockNum,
          runtime.level.DormUnlockNum,
        ];
        for (let index = 0; index < 3; index++)
          if (
            !Array.isArray(values[index]) ||
            (values[index] as unknown[]).length > limits[index]!
          )
            throw new CafeOperationError("waiter_capacity", command, []);
        response = applyCafeStaff(player, values, now);
        for (const girl of player.girls) {
          const key = String(girl.girlId);
          runtime.business.moodAt[key] = runtime.now;
          runtime.business.moodCarry[key] = 0;
          const assignment = player.promise?.assignments[key];
          player.taskValues[String((41 << 16) | girl.girlId)] =
            assignment === "rest" ? runtime.now : 0;
          player.taskValues[String((41 << 16) | (10_000 + girl.girlId))] =
            assignment === "work" ? runtime.now : 0;
        }
      } else {
        const extra = commerce.operate(command, values);
        if (extra) {
          commerceHandled = true;
          response = extra.response;
          runtime.notifications.push(...extra.notifications);
          if (command === 14) incrementDailyMissionProgress(player, 108, 1, now);
        } else response = runtime.operate(command, values).response;
      }
      const pending = commerceHandled ? [] : automaticFurniture;
      if (pending.length)
        commerce.updatedFurniture.push(
          ...materializeOwnedCafeFurniture(player, pending, catalog, hooks),
        );
      // The offline catch-up sells coffee one cup at a time: count it once.
      const cafeEvents: DomainEvent[] = [];
      if (coffeesSold > 0) cafeEvents.push({ type: "coffee.sold", count: coffeesSold });
      const cafeLevel = player.cafe.level ?? 1;
      if (cafeLevel !== cafeLevelBefore)
        cafeEvents.push({ type: "cafe.level_changed", level: cafeLevel });
      if (furnitureBought > 0)
        cafeEvents.push({ type: "cafe.furniture_bought", count: furnitureBought });
      if (cafeEvents.length > 0) this.#activities.dispatch(player, cafeEvents, now);
      const result = promiseResult(player, response, items, money, girls);
      return {
        ...result,
        updatedFurniture: structuredClone(commerce.updatedFurniture),
        updatedThemes: structuredClone(commerce.updatedThemes),
        notifications: runtime.notifications,
        taskValuesChanged: beforeTasks !== JSON.stringify(player.taskValues),
      };
    };
    const current = this.get(account);
    if (!current) throw new CafeOperationError("player_not_found", command);
    try {
      const preview = structuredClone(current),
        before = JSON.stringify(current);
      const ready = run(preview);
      let result = ready;
      if (JSON.stringify(preview) !== before) {
        await this.#store.update((state) => {
          const player = state.players[account];
          if (!player) throw new CafeOperationError("player_not_found", command);
          result = run(player);
        });
      }
      if (command === 125) this.#cafePresence.delete(account);
      else this.#cafePresence.set(account, now);
      return result;
    } catch (error) {
      if (error instanceof CafeOperationError) throw error;
      throw new CafeOperationError(
        error instanceof Error ? error.message : "cafe_rejected",
        command,
        command === 113 ? [] : { nError: 1 },
      );
    }
  }

  async setCafeWaiterList(
    account: string,
    rows: unknown,
    now = Date.now(),
  ): Promise<PromiseOperationResult> {
    let result: PromiseOperationResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new PromiseOperationError("player_not_found");
      result = promiseResult(player, applyCafeStaff(player, rows, now));
    });
    return result!;
  }

  async setPromiseWaiters(
    account: string,
    assignments: readonly { girlId: number; position: "work" | "rest" }[],
    now = Date.now(),
  ): Promise<PromiseOperationResult> {
    let result: PromiseOperationResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new PromiseOperationError("player_not_found");
      const next: Record<string, "work" | "rest"> = {};
      for (const entry of assignments) {
        if (
          !player.girls.some((girl) => girl.girlId === entry.girlId) ||
          !["work", "rest"].includes(entry.position) ||
          next[String(entry.girlId)]
        )
          throw new PromiseOperationError("invalid_waiter");
        if (
          (player.taskValues[
            String(makeGirlTaskId(3, entry.girlId, GIRL_TRAIN_POSITION_OFFSET))
          ] ?? 0) > 0
        )
          throw new PromiseOperationError("girl_already_training");
        next[String(entry.girlId)] = entry.position;
      }
      promiseState(player, now);
      reconcilePromise(player, PromiseCatalog.loadDefault(), now);
      player.promise!.assignments = next;
      result = promiseResult(player, undefined);
    });
    return result!;
  }

  async getOrCreate(account: string, now = Date.now()): Promise<Player> {
    const safeAccount = account || "offline";
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[safeAccount];
      if (player) {
        if (this.#welcomeGifts) reconcileStarterCafe(player, now);
        reconcileEnergyActivity(player, now);
        renameYenPeriods(player);
        reconcileGiftPackLimits(player, now);
        reconcileCycleGifts(player, now);
        reconcileProgress(player, now);
        reconcileFreeGiftPack(player, now);
        reconcileDataDrill(player);
        reconcileVigourRecovery(player, MONEY_VIGOUR, now);
        if (this.#welcomeGifts) {
          reconcileWelcomeMail((player.mail ??= makeMailbox()), now);
        }
        reconcileCustomGirlOutfits(player);
        reconcileHeadpatCharges(player.taskValues, now);
        reconcileInventoryLockState(player);
        convertDeadAutoUseStacks(player);
        reconcileRuneState(player);
        reconcileRuneSkills(player);
        reconcileDailyMissions(player, now);
        reconcileGirlMission(player, now);
        reconcileDailySignUp(player, now);
        reconcileEightDaySignUp(player, now);
        reconcileBounty(player, now);
        reconcileCoopSoloDay(player, now);
        reconcileOnlineEvents(player, now);
        reconcileChapterStarTaskValues(player);
        reconcileRikiCodex(player);
        reconcileMaximumFightPower(player);
        reconcileGuideActionMissions(player);
        reconcileMainThemes(player.taskValues, unixTime());
        reconcileCosmeticShop(player.taskValues, unixTime());
        reconcileProfilePage(
          player,
          this.#defaults.name,
          dailyMissionOperationalDate(now),
        );
        this.#activities.reconcile(player);
        reconcileNamedTowerSeeds(player);
        reconcileTowerPetSeeds(player);
        if (player.cafe.pets)
          new CafePetRuntime(
            player,
            CafePetCatalog.loadDefault(),
            now,
            cafePetHooks(player, new Set(), new Set(), now),
          ).download();
        return;
      }

      const roleId = state.nextRoleId++;
      const registerTime = unixTime();
      player = {
        account: safeAccount,
        roleId,
        name: this.#defaults.name,
        level: this.#defaults.level,
        exp: this.#defaults.exp,
        fightPower: this.#defaults.fightPower,
        serverZone: this.#defaults.serverZone,
        registerTime,
        lastLoginAt: null,
        live2dEnableLevel: 3,
        live2dHX: false,
        taskValues: {
          ...INITIAL_COFFEE_TASK_VALUES,
          ...(this.#defaults.firstLevelComplete ? { [FIRST_LEVEL_TASK_ID]: 6 } : {}),
        },
        levels: [],
        nextItemGuid: 20_001,
        money: [
          { id: MONEY_VIGOUR, count: 28 },
          { id: MONEY_GOLD, count: 0 },
          { id: MONEY_DIAMOND, count: 0 },
        ],
        cafe: makeInitialCafeState(),
        phone: makeInitialPhoneState(),
        gacha: makeInitialGachaState(),
        dailySignUp: makeInitialDailySignUpState(),
        eightDaySignUp: makeInitialEightDaySignUpState(),
        bounty: makeInitialBountyState(now),
        headFrame: 0,
        ...makeStarterRoster(registerTime),
      };
      if (this.#welcomeGifts) reconcileStarterCafe(player, now);
      reconcileEnergyActivity(player, now);
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      reconcileInventoryLockState(player);
      reconcileRuneState(player);
      reconcileDailyMissions(player, now);
      reconcileGirlMission(player, now);
      reconcileGirlAppearanceState(player);
      reconcileGirlFetterUnlocks(player);
      reconcileBounty(player, now);
      reconcileCoopSoloDay(player, now);
      reconcileOnlineEvents(player, now);
      reconcileChapterStarTaskValues(player);
      reconcileRikiCodex(player);
      reconcileMaximumFightPower(player);
      reconcileMainThemes(player.taskValues, registerTime);
      reconcileProfilePage(
        player,
        this.#defaults.name,
        dailyMissionOperationalDate(now),
      );
      this.#activities.reconcile(player);
      reconcileNamedTowerSeeds(player);
      reconcileTowerPetSeeds(player);
      reconcileHeadpatCharges(player.taskValues, now);
      state.players[safeAccount] = player;
      if (this.#welcomeGifts) {
        reconcileWelcomeMail((player.mail ??= makeMailbox()), now, true);
      }
      this.#logger.info("player.created", { account: safeAccount, roleId });
    });
    if (!player) throw new Error(`Failed to create player: ${safeAccount}`);
    return structuredClone(player);
  }

  getByRoleId(roleId: number): Player | null {
    return this.#store.read((state) => {
      const player = Object.values(state.players).find(
        (candidate) => candidate.roleId === roleId,
      );
      return player ? structuredClone(player) : null;
    });
  }
  listLocalPlayers(): Player[] {
    return this.#store.read((state) =>
      Object.values(state.players).map((player) => structuredClone(player)),
    );
  }

  get(account: string): Player | null {
    return this.#store.read((state) => {
      const player = state.players?.[account];
      return player ? structuredClone(player) : null;
    });
  }

  async syncPhoneEvents(account: string, storyPath?: string, now = Date.now()) {
    const snapshot = this.get(account);
    if (!snapshot) throw new Error("Unknown player");
    const pending = reconcilePlayerPhoneEvents(snapshot, now, storyPath);
    if (
      !pending.recordedStory &&
      !pending.letters.length &&
      !pending.queuedLetters.length &&
      !pending.moments.newPosts.length &&
      !pending.moments.newPublishableIds.length
    ) {
      return { player: snapshot, ...pending };
    }
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error("Unknown player");
      const update = reconcilePlayerPhoneEvents(player, now, storyPath);
      return { player: structuredClone(player), ...update };
    });
  }

  async markLogin(account: string, now = Date.now()): Promise<Player> {
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileCustomGirlOutfits(player);
      reconcileHeadpatCharges(player.taskValues, now);
      reconcileInventoryLockState(player);
      convertDeadAutoUseStacks(player);
      reconcileRuneState(player);
      reconcileDailyMissions(player, now);
      reconcileGirlMission(player, now);
      reconcileDailySignUp(player, now);
      reconcileEnergyActivity(player, now);
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      reconcileEightDaySignUp(player, now, true);
      reconcileRecruitPlans(player, now);
      reconcileBounty(player, now);
      reconcileCoopSoloDay(player, now);
      reconcileOnlineEvents(player, now);
      reconcileChapterStarTaskValues(player);
      reconcileRikiCodex(player);
      reconcileMaximumFightPower(player);
      reconcileGirlFetterUnlocks(player);
      reconcileGuideActionMissions(player);
      reconcileMainThemes(player.taskValues, Math.floor(now / 1000));
      this.#activities.reconcile(player, now);
      reconcileNamedTowerSeeds(player);
      reconcileTowerPetSeeds(player);
      queueSurplusOpenLetters(player.phone);
      reconcilePlayerPhoneEvents(player, now, undefined, true);
      player.lastLoginAt = new Date(now).toISOString();
    });
    if (!player) throw new Error(`Failed to mark player login: ${account}`);
    return structuredClone(player);
  }

  /**
   * BuyRikiStory {Id}: unlocks an event story of the codex for its RatdisNum
   * Riki coins (riki-codex-data.ts, [INFER]). An unlocked story is not charged
   * again and answers "owned". A Dark Sphere Exploration story whose club boss
   * stage the main story has not opened yet answers "locked" (no reply: the
   * dialog closes; club-boss-data.ts CLUB_BOSS_STAGE_CHAPTERS).
   */
  async buyRikiStory(
    account: string,
    id: number,
  ): Promise<{
    status: "bought" | "owned" | "not_for_sale" | "locked" | "insufficient_funds";
    player: Player;
    updatedMoney: MoneyState[];
  }> {
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const updatedMoneyIds = new Set<number>();
      const finish = (
        status: "bought" | "owned" | "not_for_sale" | "locked" | "insufficient_funds",
      ) => {
        const snapshot = structuredClone(player);
        return {
          status,
          player: snapshot,
          updatedMoney: snapshot.money.filter(({ id: moneyId }) =>
            updatedMoneyIds.has(moneyId),
          ),
        };
      };
      const row = Number.isSafeInteger(id)
        ? RikiCodexCatalog.loadDefault().row(id)
        : null;
      if (!row?.eventStory || row.storyCost <= 0) return finish("not_for_sale");
      // Story gates of the event stories (riki-codex-data.ts RIKI_STORY_GATES, card gcg2#163),
      // before "owned": the "owned" reply would show Play on a row whose stage is not cleared.
      const gate = rikiStoryGate(row.story);
      if (gate && !isStageCleared(player.levels, gate[0], gate[1]))
        return finish("locked");
      if ((player.taskValues[rikiTaskKey(id)] ?? 0) > 0) return finish("owned");
      if (row.p === RIKI_DARK_SPHERE_GROUP && row.l > openClubBossStages(player.levels))
        return finish("locked");
      const wallet = player.money.find((money) => money.id === RIKI_STORY_MONEY_ID);
      if (!wallet || wallet.count < row.storyCost) return finish("insufficient_funds");
      wallet.count -= row.storyCost;
      updatedMoneyIds.add(RIKI_STORY_MONEY_ID);
      player.taskValues[rikiTaskKey(id)] = 1;
      return finish("bought");
    });
  }

  async updateMailbox(
    account: string,
    action: MailAction,
    dailyAwards: readonly BaseAward[],
    now = Date.now(),
  ) {
    if (action.kind === "list") {
      const player = this.get(account);
      const lastDailyDate = player?.mail?.lastDailyDate;
      if (
        player &&
        lastDailyDate &&
        lastDailyDate >= dailySignUpOperationalDate(now) &&
        player.energyActivity?.operationalDate === dailySignUpOperationalDate(now) &&
        (!player.profilePage ||
          player.profilePage.signDate === dailySignUpOperationalDate(now))
      ) {
        return {
          player,
          acceptedIds: [],
          updatedItems: [],
          updatedMoney: [],
          updatedGirls: [],
          taskValuesChanged: false,
        };
      }
    }
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const mailbox = (player.mail ??= makeMailbox());
      const energyTasksChanged = reconcileEnergyActivity(player, now);
      // The day's signature changes come with the rollover (user-page-data.ts).
      const signTasksChanged =
        player.profilePage !== undefined &&
        refillSignChanges(player, dailySignUpOperationalDate(now));
      // The daily draw mail is retired (progress modes, 2026-12-10): mark the day
      // done so the list fast path above works; mails already there stay.
      void dailyAwards;
      mailbox.lastDailyDate = dailySignUpOperationalDate(now);
      const progressChanged = reconcileProgress(player, now);
      const items = new Set<number>();
      const money = new Set<number>();
      const acceptedIds = applyMailAction(mailbox, action, (awards) =>
        grantAwards(player, awards, items, money),
      );
      const roster = reconcileGirlAppearanceState(player, items);
      reconcileGirlFetterUnlocks(player);
      // The 04:00 mail refresh of a running session also starts the next
      // girl mission day, so the café shows the new girl without a relogin.
      const girlMissionChanged = reconcileGirlMission(player, now);
      const snapshot = structuredClone(player);
      return {
        player: snapshot,
        acceptedIds,
        updatedItems: snapshot.inventory.filter(({ guid }) => items.has(guid)),
        updatedMoney: snapshot.money.filter(({ id }) => money.has(id)),
        updatedGirls: snapshot.girls.filter(({ girlId }) =>
          roster.updatedGirlIds.has(girlId),
        ),
        taskValuesChanged:
          roster.tasksChanged ||
          energyTasksChanged ||
          girlMissionChanged ||
          signTasksChanged ||
          progressChanged,
      };
    });
  }

  /**
   * Renames and counts the rename in task (1, 14). From the second rename on
   * it costs PlayerRename.txt Diamonds, free ones first (user-page-data.ts).
   */
  async rename(account: string, name: string): Promise<Player> {
    if (name.length === 0) throw new Error("Player name must not be empty");

    let player: Player | undefined;
    let cost = 0;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const key = String(RENAME_COUNT_TASK_ID);
      const count = Math.max(0, player.taskValues[key] ?? 0);
      cost = renameDiamondCost(count + 1);
      if (cost > 0) {
        const wallet = [MONEY_DIAMOND, MONEY_PAY_DIAMOND].map((id) =>
          player!.money.find((money) => money.id === id),
        );
        if (wallet.reduce((sum, money) => sum + (money?.count ?? 0), 0) < cost)
          throw new Error(`Rename needs ${cost} Diamonds`);
        let remaining = cost;
        for (const money of wallet) {
          if (!money || remaining === 0) continue;
          const taken = Math.min(money.count, remaining);
          money.count -= taken;
          remaining -= taken;
        }
      }
      player.name = name;
      player.taskValues[key] = count + 1;
    });
    this.#logger.info("player.renamed", { account, name, cost });
    if (!player) throw new Error(`Failed to rename player: ${account}`);
    return structuredClone(player);
  }

  /**
   * LuaCall 72: stores the signature and uses one of the day's changes
   * (task 1/29, the changes left). The day's allowance is refilled first when
   * the stored sign date is old, so a session that crosses 04:00 (UTC+8) gets
   * its changes. sign is null when the call holds no text or no change is left;
   * nothing changes and the reply carries the stored signature.
   */
  async setProfileSign(
    account: string,
    parameters: unknown,
    now = Date.now(),
  ): Promise<{ player: Player; sign: string | null }> {
    let sign = parseSign(parameters);
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (sign === null) return;
      reconcileProfilePage(
        player,
        this.#defaults.name,
        dailyMissionOperationalDate(now),
      );
      const key = String(SIGN_CHANGES_LEFT_TASK_ID);
      const left = player.taskValues[key] ?? 0;
      if (left <= 0) {
        sign = null;
        return;
      }
      (player.profilePage ??= makeProfilePage()).sign = sign;
      player.taskValues[key] = left - 1;
    });
    if (!player) throw new Error(`Failed to set signature: ${account}`);
    this.#logger.info("player.profile_sign", { account, length: sign?.length ?? null });
    return { player: structuredClone(player), sign };
  }

  /** The three show slots (cards or weapons) as the profile page draws them. */
  profileSlots(player: Player, kind: "cards" | "weapons"): number[] {
    return ownedSlots(
      player.profilePage?.[kind],
      player.inventory,
      kind === "cards" ? CARD_GENRE : WEAPON_GENRE,
    );
  }

  /** LuaCall 74 / 78: stores the three show slots and returns them as drawn. */
  async setProfileSlots(
    account: string,
    kind: "cards" | "weapons",
    parameters: unknown,
  ): Promise<{ player: Player; slots: number[] }> {
    const requested = parseSlots(parameters);
    const genre = kind === "cards" ? CARD_GENRE : WEAPON_GENRE;
    let player: Player | undefined;
    let slots: number[] = [0, 0, 0];
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (requested !== null)
        (player.profilePage ??= makeProfilePage())[kind] = ownedSlots(
          requested,
          player.inventory,
          genre,
        );
      slots = ownedSlots(player.profilePage?.[kind], player.inventory, genre);
    });
    if (!player) throw new Error(`Failed to set ${kind}: ${account}`);
    this.#logger.info("player.profile_slots", { account, kind, slots });
    return { player: structuredClone(player), slots };
  }

  async setMainGirl(
    account: string,
    girlId: number,
    now = Date.now(),
  ): Promise<Player> {
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (!player.girls.some((girl) => girl.girlId === girlId)) {
        throw new Error(`Player does not own girl ${girlId}`);
      }
      reconcilePromise(player, PromiseCatalog.loadDefault(), now);
      player.taskValues[String(MAIN_GIRL_TASK_ID)] = girlId;
      girlMissionProgress(player, "mainGirl", girlId, now);
    });
    if (!player) throw new Error(`Failed to set main girl: ${account}`);
    this.#logger.info("player.main_girl.updated", { account, girlId });
    return structuredClone(player);
  }

  async setHeadFrame(account: string, headFrame: number): Promise<Player> {
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      player.headFrame = headFrame;
    });
    if (!player) throw new Error(`Failed to set head frame: ${account}`);
    this.#logger.info("player.head_frame.updated", { account, headFrame });
    return structuredClone(player);
  }

  async changeGirlClothes(
    account: string,
    girlId: number,
    modelId: number,
  ): Promise<GirlAppearanceResult> {
    let player: Player | undefined;
    let girl: GirlState | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (modelId === RETIRED_SILVER_DISCIPLINE_MODEL_ID) {
        throw new CustomGirlOutfitUnavailableError(modelId, "has been retired");
      }
      const outfit = CUSTOM_GIRL_OUTFITS.get(modelId);
      if (outfit && !ownsCustomGirlOutfit(player, girlId, outfit)) {
        throw new CustomGirlOutfitUnavailableError(
          modelId,
          "requires its active character card",
        );
      }
      girl = player.girls.find((candidate) => candidate.girlId === girlId);
      if (!girl) throw new Error(`Player does not own girl ${girlId}`);
      if (outfit) {
        girl.modelId = modelId;
        return;
      }
      const suitTaskId = String(
        makeGirlTaskId(GIRL_SUIT_TASK_GROUP, girlId, fixGirlModelTaskOffset(modelId)),
      );
      if ((player.taskValues[suitTaskId] ?? 0) <= 0) {
        throw new Error(`Player does not own girl ${girlId} model ${modelId}`);
      }
      girl.modelId = modelId;
      player.taskValues[suitTaskId] = 2;
    });
    if (!player || !girl) throw new Error(`Failed to change girl clothes: ${account}`);
    this.#logger.info("player.girl_clothes.updated", { account, girlId, modelId });
    return { player: structuredClone(player), girl: structuredClone(girl) };
  }

  async setGirlFightModel(
    account: string,
    girlId: number,
    enabled: boolean,
  ): Promise<Player> {
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (
        girlId === 27 &&
        enabled &&
        !player.inventory.some(
          (item) =>
            item.count > 0 &&
            item.genre === 1 &&
            item.detail === 27 &&
            item.particular === 1 &&
            item.templateLevel === 1,
        )
      )
        throw new Error("Neptune's character card is required");
      if (!player.girls.some((girl) => girl.girlId === girlId)) {
        throw new Error(`Player does not own girl ${girlId}`);
      }
      const taskId = makeGirlTaskId(
        GIRL_STATE_TASK_GROUP,
        girlId,
        GIRL_FIGHT_MODEL_OFFSET,
      );
      player.taskValues[String(taskId)] = enabled ? 1 : 0;
    });
    if (!player) throw new Error(`Failed to set girl fight model: ${account}`);
    this.#logger.info("player.girl_fight_model.updated", {
      account,
      girlId,
      enabled,
    });
    return structuredClone(player);
  }

  async startGirlTraining(
    account: string,
    girlId: number,
    position: number,
    now = Date.now(),
  ): Promise<GirlTrainingResult> {
    const config = getGirlTrainingConfig(position);
    if (!config) throw new GirlTrainingError("invalid_position");

    let player: Player | undefined;
    let endTime = 0;
    let slot = position;
    let idempotent = false;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (!player.girls.some((girl) => girl.girlId === girlId)) {
        throw new GirlTrainingError("girl_not_owned");
      }

      const trainPositionKey = String(
        makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_POSITION_OFFSET),
      );
      const trainEndTimeKey = String(
        makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_END_TIME_OFFSET),
      );
      const currentPosition = player.taskValues[trainPositionKey] ?? 0;
      if (currentPosition > 0) {
        // A retried request: the girl already trains in a slot of this type.
        if (getGirlTrainingConfig(currentPosition)?.type !== config.type) {
          throw new GirlTrainingError("girl_already_training");
        }
        slot = currentPosition;
        endTime = player.taskValues[trainEndTimeKey] ?? 0;
        idempotent = true;
        return;
      }

      const occupied = new Set<number>();
      for (const girl of player.girls) {
        const candidatePosition =
          player.taskValues[
            String(
              makeGirlTaskId(
                GIRL_STATE_TASK_GROUP,
                girl.girlId,
                GIRL_TRAIN_POSITION_OFFSET,
              ),
            )
          ] ?? 0;
        if (candidatePosition > 0) occupied.add(candidatePosition);
      }
      // The client picks type * 10 + (girls of that type) + 1 and ignores girls
      // sent in the same second (ui_cafeassign.lua:1537), so a requested slot may
      // be taken: use the first free slot of the same type.
      let freeSlot = 0;
      if (!occupied.has(position)) freeSlot = position;
      else {
        for (let candidate = 1; candidate <= config.maximumPositions; candidate += 1) {
          if (!occupied.has(config.type * 10 + candidate)) {
            freeSlot = config.type * 10 + candidate;
            break;
          }
        }
      }
      if (freeSlot === 0) throw new GirlTrainingError("position_occupied");
      slot = freeSlot;
      // The client allows OpenTrain trainings at the cafe level
      // (ui_girltrain.lua:61, ui_cafeassign.lua:249, ui_cafeinfo.lua:151).
      const cafeOpenTrain =
        CafeCatalog.loadDefault().level(player.cafe.level ?? 1)?.OpenTrain ?? 0;
      const trainingLimit =
        cafeOpenTrain > 0 ? cafeOpenTrain : MAX_CONCURRENT_GIRL_TRAINING;
      if (occupied.size >= trainingLimit) {
        throw new GirlTrainingError("training_limit", 6);
      }

      reconcilePromise(player, PromiseCatalog.loadDefault(), now);
      if (player.promise) delete player.promise.assignments[String(girlId)];
      if (player.cafe.roomGirlsList)
        player.cafe.roomGirlsList = player.cafe.roomGirlsList.map((row) =>
          row.filter((entry) => entry.girlId !== girlId),
        );
      for (const room of player.cafe.rooms ?? [])
        room.girlIds = room.girlIds.filter((id) => id !== girlId);
      endTime = Math.floor(now / 1_000) + config.durationSeconds;
      player.taskValues[
        String(makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_CAFE_POSITION_OFFSET))
      ] = 0;
      player.taskValues[trainPositionKey] = slot;
      player.taskValues[trainEndTimeKey] = endTime;
      player.taskValues[
        String(
          makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_OUTDOOR_ID_OFFSET),
        )
      ] = DEFAULT_TRAINING_OUTDOOR_ID;
      incrementDailyMissionProgress(player, 106, 1, now);
      recordGuideTrainingTypes(player, [config.type]);
    });
    if (!player) throw new Error(`Failed to start girl training: ${account}`);
    this.#logger.info("player.girl_training.started", {
      account,
      girlId,
      position: slot,
      requestedPosition: position,
      trainingType: config.type,
      endTime,
      durationSeconds: config.durationSeconds,
      loveReward: config.loveReward,
      crystalReward: config.crystalReward,
      idempotent,
    });
    return {
      player: structuredClone(player),
      girlId,
      position: slot,
      endTime,
      outdoorId: DEFAULT_TRAINING_OUTDOOR_ID,
    };
  }

  async sendGirlGift(
    account: string,
    girlId: number,
    item: Gdpl,
    count: number,
    now = Date.now(),
  ): Promise<GirlGiftResult> {
    if (!Number.isSafeInteger(count) || count <= 0) {
      throw new GirlGiftError("invalid_request");
    }
    const perGiftExperience = girlGiftExperience(girlId, item);
    if (perGiftExperience === null) throw new GirlGiftError("gift_not_found");
    const handwork = handworkGiftState(item, now);

    let player: Player | undefined;
    let affection: GirlAffectionGain | undefined;
    const unlockedSecretIds: number[] = [];
    let fetterUnlocks: GirlFetterUnlock[] = [];
    let achievementsChanged = false;
    let guideMissionsChanged = false;
    let girlMissionChanged = false;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const girl = player.girls.find((candidate) => candidate.girlId === girlId);
      if (!girl) throw new GirlGiftError("girl_not_owned");

      const inventoryItem = player.inventory.find(
        (candidate) =>
          candidate.genre === item[0] &&
          candidate.detail === item[1] &&
          candidate.particular === item[2] &&
          candidate.templateLevel === item[3],
      );
      if (!inventoryItem || inventoryItem.count < count) {
        throw new GirlGiftError("insufficient_gift");
      }

      let gain = addGirlAffection(
        girlId,
        girl.level,
        girl.exp,
        perGiftExperience * count,
      );
      if (
        !gain &&
        player.promise &&
        Object.values(player.promise.girls).some((progress) =>
          progress.taskdatas.some((task) => {
            const config = PromiseCatalog.loadDefault().task(task.id);
            return (
              task.status !== 2 &&
              config?.strtype === "GiftCount" &&
              config.girlid === girlId &&
              item[3] >= (config.lvlmt ?? 0)
            );
          }),
        )
      )
        gain = {
          addedExperience: 0,
          oldExperience: girl.exp,
          newExperience: girl.exp,
          oldLevel: girl.level,
          newLevel: girl.level,
          reachedMaxLevel: true,
        };
      if (!gain) throw new GirlGiftError("max_level");
      affection = gain;

      reconcilePromise(player, PromiseCatalog.loadDefault(), now);
      promiseIncrement(
        player,
        "GiftCount",
        girlId,
        count,
        (task) => item[3] >= (task.lvlmt ?? 0),
      );
      inventoryItem.count -= count;
      recordClubMissionProgress(player, CLUB_MISSION_GIFTS, count, now);
      girl.level = gain.newLevel;
      girl.exp = gain.newExperience;
      achievementsChanged =
        this.#activities.dispatch(
          player,
          [
            { type: "girl.gift_sent", girlId, count },
            { type: "girl.affection_changed", girlId, level: girl.level },
          ],
          now,
        ).changedTaskIds.length > 0;
      const giftMissionKey = String(makeGuideTaskId(GUIDE_GIFT_MISSION_ID));
      const giftMissionBefore = player.taskValues[giftMissionKey];
      recordGuideGift(player);
      guideMissionsChanged = player.taskValues[giftMissionKey] !== giftMissionBefore;
      girlMissionChanged = girlMissionProgress(player, "gift", girlId, now);

      const taskValues = player.taskValues;
      unlockedSecretIds.push(
        ...unlockGirlLevelSecrets(player, girlId, gain.oldLevel, gain.newLevel),
      );
      fetterUnlocks = reconcileGirlFetterUnlocks(player, girlId);
      for (const { secretId, gdpl } of favoriteGiftSecretIds(girlId)) {
        if (
          gdpl[0] === item[0] &&
          gdpl[1] === item[1] &&
          gdpl[2] === item[2] &&
          gdpl[3] === item[3]
        ) {
          const key = String(
            makeGirlTaskId(
              GIRL_STATE_TASK_GROUP,
              girlId,
              GIRL_SECRET_OFFSET + secretId - 1,
            ),
          );
          if ((taskValues[key] ?? 0) === 0) {
            taskValues[key] = 1;
            unlockedSecretIds.push(secretId);
          }
        }
      }
    });
    if (!player || !affection) {
      throw new Error(`Failed to send girl gift: ${account}`);
    }
    this.#logger.info("player.girl_gift.sent", {
      account,
      girlId,
      item,
      count,
      addedExperience: affection.addedExperience,
      oldLevel: affection.oldLevel,
      newLevel: affection.newLevel,
      unlockedSecretIds,
    });
    const snapshot = structuredClone(player);
    const girl = snapshot.girls.find((candidate) => candidate.girlId === girlId);
    const consumedItem = snapshot.inventory.find(
      (candidate) =>
        candidate.genre === item[0] &&
        candidate.detail === item[1] &&
        candidate.particular === item[2] &&
        candidate.templateLevel === item[3],
    );
    if (!girl || !consumedItem) {
      throw new Error(`Girl gift state disappeared: ${account}`);
    }
    return {
      player: snapshot,
      girl,
      consumedItem,
      girlId,
      item,
      count,
      loved: isFavoriteGift(girlId, item),
      activityGift: handwork.active,
      specialActivityGift: handwork.special,
      addedExperience: affection.addedExperience,
      oldExperience: affection.oldExperience,
      newExperience: affection.newExperience,
      oldLevel: affection.oldLevel,
      newLevel: affection.newLevel,
      reachedMaxLevel: affection.reachedMaxLevel,
      unlockedSecretIds,
      fetterUnlocks,
      achievementsChanged,
      guideMissionsChanged,
      girlMissionChanged,
    };
  }

  /**
   * LuaCall 170: the café random event. No event below café level 4, the
   * same pending row while it is unclaimed, nothing for 30 minutes after a
   * completion. `lastAt` is when the last one was completed; a pending row
   * is re-sent as-is so the client can re-show it after a restart.
   */
  async requestRandomEvent(
    account: string,
    now = Date.now(),
    random: () => number = Math.random,
  ): Promise<RandomEventRow | null> {
    let row: RandomEventRow | null = null;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (
        CafeCatalog.loadDefault().level(player.cafe.level ?? 1)?.OpenRandomMission !== 1
      ) {
        row = null;
        return;
      }
      const pendingId = player.randomEvent?.pendingId;
      if (pendingId !== undefined && pendingId !== null) {
        const pending = randomEventRow(pendingId);
        if (pending) {
          row = pending;
          return;
        }
        // The row no longer exists: clear it and treat as none.
        player.randomEvent = {
          pendingId: null,
          lastAt: player.randomEvent?.lastAt ?? 0,
        };
      }
      const lastAt = player.randomEvent?.lastAt ?? 0;
      if (lastAt && now - lastAt < RANDOM_EVENT_COOLDOWN_MS) {
        row = null;
        return;
      }
      const picked = pickRandomEvent(
        player.girls.map(({ girlId }) => girlId),
        random,
      );
      if (picked) {
        player.randomEvent = {
          pendingId: picked.id,
          lastAt: player.randomEvent?.lastAt ?? 0,
        };
        row = picked;
        return;
      }
      row = null;
    });
    return row;
  }

  /**
   * LuaCall 171: completes the pending café random event, paying its award
   * once. Null when nothing is pending.
   */
  async completeRandomEvent(
    account: string,
    now = Date.now(),
  ): Promise<RandomEventResult | null> {
    let result: RandomEventResult | null = null;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const pendingId = player.randomEvent?.pendingId;
      if (pendingId === undefined || pendingId === null) return;
      const row = randomEventRow(pendingId);
      if (!row) {
        player.randomEvent = {
          pendingId: null,
          lastAt: player.randomEvent?.lastAt ?? 0,
        };
        return;
      }
      const items = new Set<number>();
      const money = new Set<number>();
      grantAwards(player, [randomEventAward(row)], items, money);
      player.randomEvent = { pendingId: null, lastAt: now };
      const snapshot = structuredClone(player);
      result = {
        player: snapshot,
        row,
        updatedItems: snapshot.inventory.filter((item) => items.has(item.guid)),
        updatedMoney: snapshot.money.filter((entry) => money.has(entry.id)),
      };
    });
    return result;
  }

  /**
   * LuaCall 174: the day's girl mission reward. `nId` is the mission id of task
   * (5, 20001), not a girl id. Pays the row's awardsList, adds AddGirlLove to
   * the day's girl and sets the claim bit, so CheckInfoState returns 2 and the
   * bubble goes. The reply is what GirlMissionManager:OnReward reads.
   */
  async claimGirlMissionReward(
    account: string,
    missionId: number,
    now = Date.now(),
  ): Promise<GirlMissionRewardResult> {
    if (!Number.isSafeInteger(missionId) || missionId <= 0)
      throw new GirlMissionError("invalid_request");
    // A day change is kept even when the claim below is refused, so the
    // refusal can send the new day's task values.
    if (
      this.get(account)?.girlMission?.operationalDate !==
      dailyMissionOperationalDate(now)
    )
      await this.#store.update((state) => {
        const player = state.players[account];
        if (player) reconcileGirlMission(player, now);
      });
    let result: GirlMissionRewardResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new GirlMissionError("player_not_found");
      reconcileGirlMission(player, now);
      const current = currentGirlMission(player.taskValues);
      if (!current || current.mission.id !== missionId)
        throw new GirlMissionError("not_current_mission");
      const key = girlMissionTaskKey(missionId);
      const value = player.taskValues[key] ?? 0;
      if (hasClaimedDailyMission(value)) throw new GirlMissionError("already_claimed");
      const progress = dailyMissionProgress(value);
      if (progress < current.mission.target) throw new GirlMissionError("not_finished");
      const girl = player.girls.find(({ girlId }) => girlId === current.girlId);
      if (!girl) throw new GirlMissionError("girl_not_owned");

      const items = new Set<number>(),
        money = new Set<number>(),
        girls = new Set<number>([girl.girlId]);
      grantAwards(player, current.mission.awards, items, money);
      reconcilePromise(player, PromiseCatalog.loadDefault(), now);
      const oldLevel = girl.level,
        oldExperience = girl.exp;
      const gain = addGirlAffection(
        girl.girlId,
        oldLevel,
        oldExperience,
        current.mission.affection,
      );
      if (gain) {
        girl.level = gain.newLevel;
        girl.exp = gain.newExperience;
        unlockGirlLevelSecrets(player, girl.girlId, gain.oldLevel, gain.newLevel);
        reconcileGirlFetterUnlocks(player, girl.girlId);
        this.#activities.dispatch(
          player,
          [{ type: "girl.affection_changed", girlId: girl.girlId, level: girl.level }],
          now,
        );
      }
      player.taskValues[key] = makeDailyMissionTaskValue(progress, true);
      const response: GirlMissionRewardResponse = {
        reward: girlMissionRewardText(current.mission.awards),
        love: {
          girlID: girl.girlId,
          nOldLevel: oldLevel,
          nOldExp: oldExperience,
          nNewLevel: girl.level,
          nNewExp: girl.exp,
          nAdd: gain?.addedExperience ?? 0,
        },
      };
      result = {
        ...promiseResult(player, response, items, money, girls),
        response,
      };
    });
    if (!result) throw new Error(`Failed to claim girl mission: ${account}`);
    this.#logger.info("player.girl_mission.claimed", {
      account,
      missionId,
      girlId: result.response.love.girlID,
      affection: result.response.love.nAdd,
    });
    return result;
  }

  /**
   * LuaCall 203: Girl Trial level clear. Stores the goal digits the client
   * sends (0/1/2) in task group 33; the first clear of a level pays the
   * FirstAward ([15, 2, 1, 1, 10]).
   */
  async girlTestLevelPass(
    account: string,
    call: { levelId: number; passType: number; info: unknown },
  ): Promise<{
    player: Player;
    awards: BaseAward[];
    updatedItems: Player["inventory"];
    updatedMoney: Player["money"];
  }> {
    let result:
      | {
          player: Player;
          awards: BaseAward[];
          updatedItems: Player["inventory"];
          updatedMoney: Player["money"];
        }
      | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const change = girlTestLevelPass(player.taskValues, call);
      for (const [key, value] of Object.entries(change.values))
        player.taskValues[key] = value;
      const items = new Set<number>(),
        money = new Set<number>();
      grantAwards(player, change.awards, items, money);
      const snapshot = structuredClone(player);
      result = {
        player: snapshot,
        awards: change.awards,
        updatedItems: snapshot.inventory.filter((item) => items.has(item.guid)),
        updatedMoney: snapshot.money.filter((entry) => money.has(entry.id)),
      };
    });
    if (!result) throw new Error(`Failed to girl test level pass: ${account}`);
    return result;
  }

  /**
   * LuaCall 204/205: claims the star rewards that meet their goal. Each id is
   * checked in order against the task values written by the previous ids.
   */
  async claimGirlTestRewards(
    account: string,
    rewardIds: readonly number[],
  ): Promise<{
    player: Player;
    paid: { rewardId: number; awards: BaseAward[] }[];
    updatedItems: Player["inventory"];
    updatedMoney: Player["money"];
  }> {
    let result:
      | {
          player: Player;
          paid: { rewardId: number; awards: BaseAward[] }[];
          updatedItems: Player["inventory"];
          updatedMoney: Player["money"];
        }
      | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const items = new Set<number>(),
        money = new Set<number>();
      const paid: { rewardId: number; awards: BaseAward[] }[] = [];
      for (const rewardId of rewardIds) {
        const change = girlTestClaim(player.taskValues, rewardId);
        if (!change) continue;
        for (const [key, value] of Object.entries(change.values))
          player.taskValues[key] = value;
        grantAwards(player, change.awards, items, money);
        paid.push({ rewardId, awards: change.awards });
      }
      const snapshot = structuredClone(player);
      result = {
        player: snapshot,
        paid,
        updatedItems: snapshot.inventory.filter((item) => items.has(item.guid)),
        updatedMoney: snapshot.money.filter((entry) => money.has(entry.id)),
      };
    });
    if (!result) throw new Error(`Failed to claim girl test rewards: ${account}`);
    return result;
  }

  async claimGirlLevelAward(
    account: string,
    girlId: number,
    level: number,
  ): Promise<Player> {
    const index = girlLevelAwardIndex(level);
    if (index === null) throw new GirlLevelAwardError("invalid_level");

    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (!player.girls.some((girl) => girl.girlId === girlId)) {
        throw new GirlLevelAwardError("girl_not_owned");
      }
      player.taskValues[
        String(
          makeGirlTaskId(
            GIRL_STATE_TASK_GROUP,
            girlId,
            GIRL_LEVEL_AWARD_OFFSET + index - 1,
          ),
        )
      ] = 1;
    });
    this.#logger.info("player.girl_level_award.claimed", {
      account,
      girlId,
      level,
      index,
    });
    if (!player) {
      throw new Error(`Failed to claim girl level award: ${account}`);
    }
    return structuredClone(player);
  }

  // 关卡通关后（或登录兜底）重估羁绊支线节点解锁：SubCond 类型 1 要求通关
  // 指定章节关卡，通关后才补写 ELevel 任务位。
  async reconcileGirlFetter(
    account: string,
  ): Promise<{ player: Player; unlocks: GirlFetterUnlock[] }> {
    let player: Player | undefined;
    let unlocks: GirlFetterUnlock[] = [];
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      unlocks = reconcileGirlFetterUnlocks(player);
    });
    if (!player) throw new Error(`Failed to reconcile girl fetter: ${account}`);
    if (unlocks.length > 0) {
      this.#logger.info("player.girl_fetter.unlocked", { account, unlocks });
    }
    return { player: structuredClone(player), unlocks };
  }

  async viewGirlStory(
    account: string,
    girlId: number,
    storyType: number,
    storyIndex: number,
  ): Promise<GirlViewStoryResult> {
    if (
      !Number.isSafeInteger(girlId) ||
      girlId <= 0 ||
      !Number.isSafeInteger(storyIndex) ||
      storyIndex <= 0
    ) {
      throw new GirlViewStoryError("invalid_request");
    }
    let player: Player | undefined;
    let awards: BaseAward[] = [];
    let alreadyRead = false;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (!player.girls.some((girl) => girl.girlId === girlId)) {
        throw new GirlViewStoryError("girl_not_owned");
      }

      // nType=1：羁绊树节点（ELevel 偏移 300）；nType=3：卡面剧情
      // （ECard 偏移 400），只标记已读不发奖。
      const offset =
        storyType === 1
          ? GIRL_FETTER_EVENT_OFFSET + storyIndex - 1
          : storyType === 3
            ? GIRL_CARD_STORY_EVENT_OFFSET + storyIndex - 1
            : 0;
      if (offset === 0) throw new GirlViewStoryError("invalid_request");
      const key = String(makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, offset));

      if (storyType === 1) {
        const node = defaultGirlFetterCatalog().node(girlId, storyIndex);
        if (!node) throw new GirlViewStoryError("story_not_found");
        const value = player.taskValues[key] ?? 0;
        if (value === 0) throw new GirlViewStoryError("story_locked");
        alreadyRead = value >= 2;
        if (!alreadyRead) {
          awards = node.awards.map((award) => [...award] as BaseAward);
          grantAwards(player, awards, updatedItemGuids, updatedMoneyIds);
        }
      }
      player.taskValues[key] = 2;
      if (storyType === 1) reconcileGirlMainStoryProgress(player, girlId);
    });
    if (!player) throw new Error(`Failed to view girl story: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.girl_story.viewed", {
      account,
      girlId,
      storyType,
      storyIndex,
      alreadyRead,
      awards,
    });
    return {
      player: snapshot,
      awards,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      alreadyRead,
    };
  }

  /** Stock LuaCall 256 receipt, sent when an affection main story starts. */
  async setGirlMainStoryProgress(
    account: string,
    girlId: number,
    ordinal: number,
  ): Promise<Player> {
    if (!Number.isSafeInteger(girlId) || !Number.isSafeInteger(ordinal))
      throw new GirlViewStoryError("invalid_request");
    const linkGirl = isLinkGirl(girlId);
    if (!linkGirl && ordinal <= 0) throw new GirlViewStoryError("invalid_request");
    return this.#store.update((state) => {
      const player = state.players[account];
      const girl = player?.girls.find((entry) => entry.girlId === girlId);
      if (!player || !girl) throw new GirlViewStoryError("girl_not_owned");
      if (linkGirl) return structuredClone(player);
      const stories = defaultGirlFetterCatalog().mainStories(girlId);
      const story = stories[ordinal - 1];
      if (!story) throw new GirlViewStoryError("story_not_found");
      const progress = reconcileGirlMainStoryProgress(player, girlId);
      if (girl.level < story.requiredLevel || ordinal > progress + 1)
        throw new GirlViewStoryError("story_locked");
      const key = girlMainStoryTaskKey(girlId);
      player.taskValues[key] = Math.max(progress, ordinal);
      return structuredClone(player);
    });
  }

  async endGirlTraining(
    account: string,
    girlId: number,
    now = Date.now(),
  ): Promise<GirlTrainingEndResult> {
    let player: Player | undefined;
    let position = 0;
    let goldReward = 0;
    let gain: GirlAffectionGain | null | undefined;
    const unlockedSecretIds: number[] = [];
    let fetterUnlocks: GirlFetterUnlock[] = [];
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const girl = player.girls.find((candidate) => candidate.girlId === girlId);
      if (!girl) throw new GirlTrainingError("girl_not_owned");

      const positionKey = String(
        makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_POSITION_OFFSET),
      );
      const endTimeKey = String(
        makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_END_TIME_OFFSET),
      );
      position = player.taskValues[positionKey] ?? 0;
      if (position <= 0) throw new GirlTrainingError("not_training");
      const endTime = player.taskValues[endTimeKey] ?? 0;
      if (endTime > 0 && Math.floor(now / 1_000) < endTime) {
        throw new GirlTrainingError("training_not_finished");
      }
      const config = getGirlTrainingConfig(position);
      if (!config) throw new GirlTrainingError("invalid_position");

      gain = addGirlAffection(girlId, girl.level, girl.exp, config.loveReward);
      if (gain) {
        girl.level = gain.newLevel;
        girl.exp = gain.newExperience;
        unlockedSecretIds.push(
          ...unlockGirlLevelSecrets(player, girlId, gain.oldLevel, gain.newLevel),
        );
      }

      reconcilePromise(player, PromiseCatalog.loadDefault(), now);
      promiseIncrement(
        player,
        "Training",
        girlId,
        1,
        (task) => (task.traintype ?? -1) < 0 || task.traintype === config.type,
      );
      girlMissionProgress(player, "training", girlId, now);
      goldReward = config.crystalReward;
      let gold = player.money.find(({ id }) => id === MONEY_GOLD);
      if (!gold) {
        gold = { id: MONEY_GOLD, count: 0 };
        player.money.push(gold);
      }
      gold.count += goldReward;

      player.taskValues[positionKey] = 0;
      player.taskValues[endTimeKey] = 0;
      player.taskValues[
        String(
          makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_OUTDOOR_ID_OFFSET),
        )
      ] = 0;
      fetterUnlocks = reconcileGirlFetterUnlocks(player, girlId);
      this.#activities.dispatch(
        player,
        [
          { type: "girl.training_finished", girlId, trainingId: config.type },
          { type: "girl.affection_changed", girlId, level: girl.level },
        ],
        now,
      );
    });
    if (!player || gain === undefined) {
      throw new Error(`Failed to end girl training: ${account}`);
    }
    this.#logger.info("player.girl_training.ended", {
      account,
      girlId,
      position,
      gold: goldReward,
      addedExperience: gain?.addedExperience ?? 0,
      oldLevel: gain?.oldLevel,
      newLevel: gain?.newLevel,
      unlockedSecretIds,
    });
    const snapshot = structuredClone(player);
    const girl = snapshot.girls.find((candidate) => candidate.girlId === girlId);
    if (!girl) throw new Error(`Trained girl disappeared: ${account}`);
    return {
      player: snapshot,
      girl,
      girlId,
      position,
      gold: goldReward,
      updatedMoney: snapshot.money.filter(({ id }) => id === MONEY_GOLD),
      addedExperience: gain?.addedExperience ?? 0,
      oldExperience: gain?.oldExperience ?? girl.exp,
      newExperience: gain?.newExperience ?? girl.exp,
      oldLevel: gain?.oldLevel ?? girl.level,
      newLevel: gain?.newLevel ?? girl.level,
      unlockedSecretIds,
      fetterUnlocks,
    };
  }

  /**
   * Cancels a running training (client GirlLogic InterruptTrain,
   * girllogic.lua:274-293; C# GirlTrainFeature.OnInterruptTrain). No gold, no
   * affection. EndTrain leaves the girl out of the cafe rooms too: StartTrain
   * already removed her from them, so only the training task values change.
   */
  async interruptGirlTraining(
    account: string,
    girlId: number,
  ): Promise<{ player: Player; girlId: number; position: number }> {
    let player: Player | undefined;
    let position = 0;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (!player.girls.some((girl) => girl.girlId === girlId)) {
        throw new GirlTrainingError("girl_not_owned");
      }
      const positionKey = String(
        makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_POSITION_OFFSET),
      );
      position = player.taskValues[positionKey] ?? 0;
      if (position <= 0) throw new GirlTrainingError("not_training");
      player.taskValues[positionKey] = 0;
      player.taskValues[
        String(
          makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_END_TIME_OFFSET),
        )
      ] = 0;
      player.taskValues[
        String(
          makeGirlTaskId(GIRL_STATE_TASK_GROUP, girlId, GIRL_TRAIN_OUTDOOR_ID_OFFSET),
        )
      ] = 0;
    });
    if (!player) throw new Error(`Failed to interrupt girl training: ${account}`);
    this.#logger.info("player.girl_training.interrupted", {
      account,
      girlId,
      position,
    });
    return { player: structuredClone(player), girlId, position };
  }

  async setTaskValues(
    account: string,
    changes: readonly TaskChange[],
  ): Promise<Player> {
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      for (const { id, value } of changes) {
        if (isSkippedTaskWrite(id)) continue;
        player.taskValues[String(id)] = value;
      }
    });
    this.#logger.info("player.tasks.updated", { account, changes });
    if (!player) throw new Error(`Failed to update player tasks: ${account}`);
    return structuredClone(player);
  }

  /**
   * TASK_CHANGE_REQ from the client. Writes only the ids the client owns
   * (client-task-policy.ts); every other id keeps its stored value and is
   * returned in `refusedIds`, so the gateway can send the true value back.
   */
  async applyClientTaskChanges(
    account: string,
    changes: readonly TaskChange[],
  ): Promise<{ player: Player; refusedIds: number[] }> {
    const accepted: TaskChange[] = [];
    const refusedIds: number[] = [];
    for (const change of changes) {
      if (
        isClientWritableTaskId(change.id) &&
        !isSkippedTaskWrite(change.id) &&
        Number.isSafeInteger(change.value)
      ) {
        accepted.push(change);
      } else {
        refusedIds.push(change.id);
      }
    }
    if (refusedIds.length > 0) {
      this.#logger.warn("player.tasks.client_write_refused", {
        account,
        refused: changes.filter(({ id }) => refusedIds.includes(id)),
      });
    }
    if (accepted.length > 0) {
      return { player: await this.setTaskValues(account, accepted), refusedIds };
    }
    const player = this.get(account);
    if (!player) throw new Error(`Unknown player account: ${account}`);
    return { player: structuredClone(player), refusedIds };
  }

  /** LuaCall.ChangeDecorate / ChangeBackground on the main-screen theme screen. */
  async changeMainOrnament(
    account: string,
    kind: "decorate" | "background",
    parameters: unknown,
  ): Promise<{ player: Player; result: OrnamentChange }> {
    let player: Player | undefined;
    let result: OrnamentChange = { ok: false, reason: "unknown_player" };
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      result =
        kind === "decorate"
          ? changeDecorate(player.taskValues, parameters)
          : changeBackground(player.taskValues, parameters);
    });
    if (!player) throw new Error(`Failed to change main ornament: ${account}`);
    this.#logger.info("player.main_ornament", { account, kind, result });
    return { player: structuredClone(player), result };
  }

  /** LuaCall 91/92/93: one part of the profile look. */
  async changeProfileLook(
    account: string,
    command: Parameters<typeof changeProfileLook>[2],
    parameters: unknown,
  ): Promise<{ player: Player; result: ProfileLookChange }> {
    let player: Player | undefined;
    let result: ProfileLookChange = { ok: false, reason: "unknown_player" };
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      result = changeProfileLook(
        player.profileLook,
        player.taskValues,
        command,
        parameters,
      );
      if (result.ok) player.profileLook = result.look;
    });
    if (!player) throw new Error(`Failed to change profile look: ${account}`);
    this.#logger.info("player.profile_look", { account, command, result });
    return { player: structuredClone(player), result };
  }

  async recordDailyMissionProgress(
    account: string,
    missionId: number,
    amount = 1,
    now = Date.now(),
  ): Promise<Player> {
    if (!dailyMission(missionId)) {
      throw new DailyMissionError("unknown_mission");
    }

    let player: Player | undefined;
    let changed = false;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      changed = incrementDailyMissionProgress(player, missionId, amount, now);
    });
    if (!player) {
      throw new Error(`Failed to record daily mission progress: ${account}`);
    }
    if (changed) {
      this.#logger.info("player.daily_mission.progressed", {
        account,
        missionId,
        amount,
        progress: dailyMissionProgress(
          player.taskValues[String(makeDailyMissionTaskId(missionId))] ?? 0,
        ),
      });
    }
    return structuredClone(player);
  }

  async claimDailyMissionAwards(
    account: string,
    missionId: number,
    claimAll = false,
    now = Date.now(),
  ): Promise<DailyMissionClaimResult> {
    if (!claimAll && !dailyMission(missionId)) {
      throw new DailyMissionError("unknown_mission");
    }

    let player: Player | undefined;
    const claimedMissionIds: number[] = [];
    const claimedActiveAwardIds: number[] = [];
    const activeAwardItems: BaseAward[] = [];
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileDailyMissions(player, now);

      const missions = claimAll ? DAILY_MISSIONS : [dailyMission(missionId)!];
      const activePointTaskId = String(
        makeDailyMissionTaskId(DAILY_MISSION_ACTIVE_POINT_TASK_ID),
      );
      let activePoints = dailyMissionActivePoints(player);
      for (const mission of missions) {
        const taskId = String(makeDailyMissionTaskId(mission.id));
        const taskValue = player.taskValues[taskId] ?? 0;
        if (hasClaimedDailyMission(taskValue)) {
          if (!claimAll) throw new DailyMissionError("already_claimed");
          continue;
        }
        if (dailyMissionProgress(taskValue) < mission.target) {
          if (!claimAll) throw new DailyMissionError("not_completed");
          continue;
        }

        player.taskValues[taskId] = makeDailyMissionTaskValue(
          dailyMissionProgress(taskValue),
          true,
        );
        activePoints = Math.min(
          DAILY_MISSION_ACTIVE_POINT_MAX,
          activePoints + mission.activePoints,
        );
        player.taskValues[activePointTaskId] = activePoints;
        claimedMissionIds.push(mission.id);
      }

      if (claimAll) {
        for (const award of claimableDailyMissionActiveAwards(player)) {
          markDailyMissionActiveAwardClaimed(player, award.id);
          if (award.requiredPoints >= DAILY_MISSION_ACTIVE_POINT_MAX)
            recordClubMissionProgress(player, CLUB_MISSION_ACTIVE_100, 1, now);
          claimedActiveAwardIds.push(award.id);
          activeAwardItems.push(...activeAwardsWithoutBattlePass(award.awards));
        }
        if (activeAwardItems.length > 0) {
          grantAwards(player, activeAwardItems, updatedItemGuids, updatedMoneyIds);
        }
      }

      if (claimedMissionIds.length === 0 && claimedActiveAwardIds.length === 0) {
        throw new DailyMissionError("nothing_to_claim");
      }

      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
    });
    if (!player) throw new Error(`Failed to claim daily missions: ${account}`);

    const snapshot = structuredClone(player);
    this.#logger.info("player.daily_mission.claimed", {
      account,
      claimedMissionIds,
      claimedActiveAwardIds,
      activeAwardItems,
    });
    return {
      player: snapshot,
      claimedMissionIds,
      claimedActiveAwardIds,
      activeAwardItems,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  async claimDailyMissionActiveAward(
    account: string,
    awardId: number,
    now = Date.now(),
  ): Promise<DailyMissionClaimResult> {
    const award = dailyMissionActiveAward(awardId);
    if (!award) throw new DailyMissionError("unknown_active_award");

    let player: Player | undefined;
    const activeAwardItems = activeAwardsWithoutBattlePass(award.awards);
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileDailyMissions(player, now);
      if (hasClaimedDailyMissionActiveAward(player, award.id)) {
        throw new DailyMissionError("already_claimed");
      }
      if (dailyMissionActivePoints(player) < award.requiredPoints) {
        throw new DailyMissionError("insufficient_active_points");
      }

      markDailyMissionActiveAwardClaimed(player, award.id);
      if (award.requiredPoints >= DAILY_MISSION_ACTIVE_POINT_MAX)
        recordClubMissionProgress(player, CLUB_MISSION_ACTIVE_100, 1, now);
      grantAwards(player, activeAwardItems, updatedItemGuids, updatedMoneyIds);
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
    });
    if (!player) {
      throw new Error(`Failed to claim daily mission active award: ${account}`);
    }

    const snapshot = structuredClone(player);
    this.#logger.info("player.daily_mission.active_award_claimed", {
      account,
      awardId,
      activeAwardItems,
    });
    return {
      player: snapshot,
      claimedMissionIds: [],
      claimedActiveAwardIds: [award.id],
      activeAwardItems,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  async signUpDaily(account: string, now = Date.now()): Promise<DailySignUpResult> {
    let player: Player | undefined;
    const awards: BaseAward[] = [];
    let fresh = false;
    let cumulativeCount = 0;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileDailySignUp(player, now);

      const operationalDate = dailySignUpOperationalDate(now);
      const todayTaskId = String(makeDailySignUpTaskId(DAILY_SIGN_UP_TODAY_TASK));
      const totalTaskId = String(makeDailySignUpTaskId(DAILY_SIGN_UP_TOTAL_TASK));
      const monthDiamondTaskId = String(
        makeDailySignUpTaskId(DAILY_SIGN_UP_MONTH_DIAMOND_TASK),
      );
      const monthEnergyTaskId = String(
        makeDailySignUpTaskId(DAILY_SIGN_UP_MONTH_ENERGY_TASK),
      );
      cumulativeCount = Math.max(0, player.taskValues[totalTaskId] ?? 0);
      const alreadySigned =
        player.dailySignUp.lastOperationalDate === operationalDate ||
        player.taskValues[todayTaskId] === 1;

      if (!alreadySigned) {
        const award = dailySignUpReward(cumulativeCount, operationalDate);
        if (award) {
          awards.push(award);
          grantAwards(player, [award], updatedItemGuids, updatedMoneyIds);
          cumulativeCount += 1;
          player.taskValues[todayTaskId] = 1;
          player.taskValues[totalTaskId] = cumulativeCount;
          player.dailySignUp = {
            cycle: operationalDate.slice(0, 7),
            lastOperationalDate: operationalDate,
          };
          const girlReconciliation = reconcileGirlAppearanceState(
            player,
            updatedItemGuids,
          );
          for (const girlId of girlReconciliation.updatedGirlIds) {
            updatedGirlIds.add(girlId);
          }
          fresh = true;
        }
      }

      // 月卡持有者的每日钻石/体力签到（UI_SignActivity 读组20的11004/11005）。
      // 即使当天普通签到已完成也要补签月卡部分（先签到后购卡的边缘情况），
      // 否则客户端签到按钮常亮、登录弹窗反复出现。
      const nowSeconds = Math.floor(now / 1000);
      const monthCardEnd = player.taskValues[String(makeMonthCardTaskId())] ?? 0;
      if (monthCardEnd >= nowSeconds) {
        if ((player.taskValues[monthDiamondTaskId] ?? 0) === 0) {
          player.taskValues[monthDiamondTaskId] = 1;
          awards.push(MONTH_CARD_DAILY_DIAMOND_AWARD);
          grantAwards(
            player,
            [MONTH_CARD_DAILY_DIAMOND_AWARD],
            updatedItemGuids,
            updatedMoneyIds,
          );
        }
        if ((player.taskValues[monthEnergyTaskId] ?? 0) === 0) {
          player.taskValues[monthEnergyTaskId] = 1;
          awards.push(MONTH_CARD_DAILY_ENERGY_AWARD);
          grantAwards(
            player,
            [MONTH_CARD_DAILY_ENERGY_AWARD],
            updatedItemGuids,
            updatedMoneyIds,
          );
        }
      }
    });
    if (!player) throw new Error(`Failed to sign in player: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.daily_sign_up", {
      account,
      operationalDate: dailySignUpOperationalDate(now),
      cumulativeCount,
      fresh,
      awards,
    });
    return {
      player: snapshot,
      awards,
      fresh,
      cumulativeCount,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  /** UI_EnergyGet sends only nActivityId=8; the server chooses the live window. */
  async claimEnergyActivity(
    account: string,
    now = Date.now(),
  ): Promise<
    PromiseOperationResult & {
      energy: number;
      claimed: boolean;
      reason?: string;
    }
  > {
    if (!Number.isSafeInteger(now) || now < 0)
      throw new Error("Invalid energy activity clock");
    let result:
      | (PromiseOperationResult & { energy: number; claimed: boolean; reason?: string })
      | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error("Unknown energy activity player");
      reconcileEnergyActivity(player, now);
      const window = currentEnergyWindow(now);
      const task = window ? String(energyActivityTaskId(window.id)) : "";
      const reason =
        player.energyActivity!.operationalDate > dailySignUpOperationalDate(now)
          ? "clock_reversed"
          : !window
            ? "not_open"
            : (player.taskValues[task] ?? 0) > 0
              ? "already_claimed"
              : undefined;
      const items = new Set<number>(),
        money = new Set<number>();
      if (!reason && window) {
        grantAwards(player, [[15, 4, 1, 1, window.energy]], items, money);
        player.taskValues[task] = 1;
      }
      result = {
        ...promiseResult(player, undefined, items, money),
        claimed: !reason,
        energy: reason ? 0 : window!.energy,
        ...(reason ? { reason } : {}),
      };
    });
    return result!;
  }

  /**
   * One Data Drill call (LuaCall 53, 54, 55, 206, 207). The refresh of the day
   * and the week runs first in every one of them; a failed call keeps its
   * refresh. `reply` is what the client gets back (null for 207: the gateway
   * sends `{}`).
   */
  async handleDataDrill(
    account: string,
    request:
      | { kind: "get" }
      | { kind: "enter"; args: unknown[] | null }
      | { kind: "settle"; args: unknown[] | null }
      | { kind: "exit"; keep: boolean }
      | { kind: "claim" },
    now = Date.now(),
  ): Promise<
    PromiseOperationResult & {
      outcome: DataDrillOutcome | null;
      claimed: DataDrillAward[] | null;
    }
  > {
    const catalog = DataDrillCatalog.loadDefault();
    let result:
      | (PromiseOperationResult & {
          outcome: DataDrillOutcome | null;
          claimed: DataDrillAward[] | null;
        })
      | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error("Unknown Data Drill player");
      const items = new Set<number>();
      const money = new Set<number>();
      const grant = (awards: DataDrillAward[]): void =>
        grantAwards(player, awards, items, money);
      let outcome: DataDrillOutcome | null = null;
      let claimed: DataDrillAward[] | null = null;
      switch (request.kind) {
        case "get":
          refreshDataDrill(player, now, catalog);
          break;
        case "enter":
          outcome = enterDataDrill(player, request.args, now, catalog);
          break;
        case "settle": {
          // A resent result answers from the stored reply and counts once only.
          const resent = Boolean(player.dataDrill?.run?.reply);
          outcome = settleDataDrill(player, request.args, now, catalog, grant);
          const reply = outcome.ok
            ? (outcome.reply as { isPass?: unknown } | undefined)
            : undefined;
          const run = player.dataDrill?.run;
          // A won, non-story stage counts for the birthday board missions
          // (types 103, 105 and 147), as the event tower stages do.
          if (!resent && reply?.isPass === true && run && request.args?.[5] !== true) {
            const formation = player.formations.find(
              (entry) => entry.id === run.formation,
            );
            this.#activities.dispatch(
              player,
              [
                {
                  type: "tower.cleared",
                  activityType: 6,
                  girlIds: cardGirlIds(
                    player,
                    (formation?.fightCards ?? []).map((card) => card.mainCardGuid),
                  ),
                },
              ],
              now,
            );
          }
          break;
        }
        case "exit":
          exitSaveDataDrill(player, request.keep, now, catalog);
          break;
        case "claim":
          claimed = claimDataDrillRewards(player, now, catalog, grant);
          break;
      }
      result = { ...promiseResult(player, undefined, items, money), outcome, claimed };
    });
    return result!;
  }

  async claimEightDaySignUpAward(
    account: string,
    achievementId: number,
  ): Promise<EightDaySignUpAwardResult> {
    const reward = eightDaySignUpReward(achievementId);
    if (!reward) throw new EightDaySignUpError("unknown_achievement");

    let player: Player | undefined;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileEightDaySignUp(player);

      const taskId = String(makeEightDaySignUpTaskId(achievementId));
      const taskValue = player.taskValues[taskId] ?? 0;
      if (hasClaimedEightDaySignUpReward(taskValue)) {
        throw new EightDaySignUpError("already_claimed");
      }
      if (eightDaySignUpProgress(taskValue) < reward.requiredDays) {
        throw new EightDaySignUpError("not_completed");
      }

      player.taskValues[taskId] = makeEightDaySignUpTaskValue(
        eightDaySignUpProgress(taskValue),
        true,
      );
      grantAwards(player, reward.awards, updatedItemGuids, updatedMoneyIds);
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
    });
    if (!player) {
      throw new Error(`Failed to claim eight-day sign-up award: ${account}`);
    }
    const snapshot = structuredClone(player);
    this.#logger.info("player.eight_day_sign_up.claimed", {
      account,
      achievementId,
      awards: reward.awards,
    });
    return {
      player: snapshot,
      achievementId,
      awards: reward.awards,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  /**
   * Claims an event page achievement (NormalActivityGetAward nType 1). The
   * achievement must be listed by that activity in a NormalActivity table.
   */
  async claimActivityAchievementAward(
    account: string,
    activityId: number,
    achievementId: number,
  ): Promise<AchievementAwardResult> {
    const catalog = ActivityAchievementCatalog.loadDefault();
    if (!catalog.hasActivityAchievement(activityId, achievementId)) {
      throw new AchievementAwardError("not_in_activity");
    }
    return this.#claimAchievementAward(
      account,
      ACTIVITY_ACHIEVEMENT_TASK_GROUP,
      achievementId,
    );
  }

  /** Claims an achievement of the achievement panel (AchievementGetAward). */
  async claimAchievementAward(
    account: string,
    achievementId: number,
  ): Promise<AchievementAwardResult> {
    return this.#claimAchievementAward(account, ACHIEVEMENT_TASK_GROUP, achievementId);
  }

  /**
   * GetConverAchieveAward: a claim of Mission/AchievementOther by id from the
   * Railgun mission screen (and the cafe talk phone). The linkage missions are
   * brought up to date first (named tower counters).
   */
  async claimOtherAchievementAward(
    account: string,
    achievementId: number,
  ): Promise<AchievementAwardResult> {
    const catalog = NamedTowerCatalog.tryLoadDefault();
    if (catalog)
      await this.#store.update((state) => {
        const player = state.players[account];
        if (player) refreshLinkageMissions(player, catalog);
      });
    return this.#claimAchievementAward(
      account,
      ACTIVITY_ACHIEVEMENT_TASK_GROUP,
      achievementId,
    );
  }

  async #claimAchievementAward(
    account: string,
    group: number,
    achievementId: number,
  ): Promise<AchievementAwardResult> {
    const config = ActivityAchievementCatalog.loadDefault().achievement(
      group,
      achievementId,
    );
    if (!config) throw new AchievementAwardError("unknown_achievement");
    const awards = config.awards;
    if (!awards || !awards.every(isGrantableAward)) {
      throw new AchievementAwardError("unsupported_award");
    }
    if (awards.length === 0) throw new AchievementAwardError("no_award");

    let player: Player | undefined;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileEightDaySignUp(player);
      // A daily mission claimed before 04:00 can be claimed again after it.
      reconcileEventPageDailies(
        player,
        ActivityAchievementCatalog.loadDefault(),
        Date.now(),
      );

      const taskValue = projectAchievementProgress(
        player,
        config,
        playerAchievementSources(player),
      );
      if (hasClaimedAchievement(taskValue)) {
        throw new AchievementAwardError("already_claimed");
      }
      if (achievementProgress(taskValue) < requiredAchievementCount(config)) {
        throw new AchievementAwardError("not_completed");
      }

      player.taskValues[String(makeAchievementTaskId(group, achievementId))] =
        makeAchievementTaskValue(achievementProgress(taskValue), true);
      grantAwards(player, awards, updatedItemGuids, updatedMoneyIds);
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
    });
    if (!player) {
      throw new Error(`Failed to claim achievement award: ${account}`);
    }
    const snapshot = structuredClone(player);
    this.#logger.info("player.achievement.claimed", {
      account,
      group,
      achievementId,
      awards,
    });
    return {
      player: snapshot,
      group,
      achievementId,
      awards,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  /**
   * Claims lines of a sudoku board (NormalActivityGetAward with nIndex): the 15
   * girl birthday boards and Sandbox Deduction. A refusal leaves the save
   * unchanged and returns the reason.
   */
  async claimSudokuBoard(
    account: string,
    request: { activityId: number; index: number | undefined; getAll: boolean },
    now = Date.now(),
  ): Promise<SudokuBoardClaimResult> {
    const catalog = ActivityAchievementCatalog.loadDefault();
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    let player: Player | undefined;
    let claimed: SudokuBoardClaimResult["claimed"] = null;
    let refusal: SudokuClaimRefusal | null = null;
    const changedTaskIds: number[] = [];
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const before = { ...player.taskValues };
      reconcileEightDaySignUp(player);
      const result = claimSudokuBoard(
        player,
        catalog,
        request,
        now,
        (awards) => {
          grantAwards(player as Player, awards, updatedItemGuids, updatedMoneyIds);
          const reconciliation = reconcileGirlAppearanceState(
            player as Player,
            updatedItemGuids,
          );
          for (const girlId of reconciliation.updatedGirlIds)
            updatedGirlIds.add(girlId);
        },
        isGrantableAward,
      );
      if (result.ok) claimed = { indices: result.indices, awards: result.awards };
      else refusal = result.reason;
      for (const key of Object.keys(player.taskValues))
        if (player.taskValues[key] !== before[key]) changedTaskIds.push(Number(key));
      changedTaskIds.sort((left, right) => left - right);
    });
    if (!player) throw new Error(`Failed to claim sudoku board: ${account}`);
    const snapshot = structuredClone(player);
    return {
      player: snapshot,
      claimed,
      refusal,
      changedTaskIds,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  async claimGuideMissionAward(
    account: string,
    missionId: number,
  ): Promise<GuideAwardResult> {
    const mission = guideMission(missionId);
    if (!mission) throw new GuideMissionError("unknown_mission");

    let player: Player | undefined;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      this.#activities.reconcile(player);

      const taskId = String(makeGuideTaskId(mission.id));
      const taskValue = player.taskValues[taskId] ?? 0;
      if (hasClaimedGuideMission(taskValue)) {
        throw new GuideMissionError("already_claimed");
      }
      if (guideMissionProgress(taskValue) < mission.target) {
        throw new GuideMissionError("not_completed");
      }
      if (mission.prerequisiteId > 0) {
        const prerequisiteValue =
          player.taskValues[String(makeGuideTaskId(mission.prerequisiteId))] ?? 0;
        if (!hasClaimedGuideMission(prerequisiteValue)) {
          throw new GuideMissionError("prerequisite_not_claimed");
        }
      }

      player.taskValues[taskId] = makeGuideMissionTaskValue(
        guideMissionProgress(taskValue),
        true,
      );
      grantAwards(player, mission.awards, updatedItemGuids, updatedMoneyIds);
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
    });
    if (!player) {
      throw new Error(`Failed to claim guide mission award: ${account}`);
    }
    const snapshot = structuredClone(player);
    this.#logger.info("player.guide_mission.claimed", {
      account,
      missionId,
      awards: mission.awards,
    });
    return {
      player: snapshot,
      id: missionId,
      awards: mission.awards,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  async claimGuideProgressAward(
    account: string,
    awardId: number,
  ): Promise<GuideAwardResult> {
    const award = guideProgressAward(awardId);
    if (!award) throw new GuideMissionError("unknown_progress_award");

    let player: Player | undefined;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      this.#activities.reconcile(player);

      if (hasClaimedGuideProgressAward(player, awardId)) {
        throw new GuideMissionError("already_claimed");
      }
      if (completedGuideMissionCount(player) < award.requiredCompleted) {
        throw new GuideMissionError("not_completed");
      }

      markGuideProgressAwardClaimed(player, awardId);
      grantAwards(player, award.awards, updatedItemGuids, updatedMoneyIds);
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
    });
    if (!player) {
      throw new Error(`Failed to claim guide progress award: ${account}`);
    }
    const snapshot = structuredClone(player);
    this.#logger.info("player.guide_progress.claimed", {
      account,
      awardId,
      awards: award.awards,
    });
    return {
      player: snapshot,
      id: awardId,
      awards: award.awards,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  /**
   * Every LuaCall Club_* command: the club upkeep (weekly reset, dissolve
   * timer, clubmates' points for today) runs first, in the same save.
   */
  async handleClubRequest(
    account: string,
    command: number,
    parameters: unknown,
    now = Date.now(),
  ): Promise<ClubRequestResult> {
    let player: Player | undefined;
    let response: unknown;
    let tip: string | null = null;
    let dissolved = false;
    let rewardBox: BaseAward[] = [];
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    let refusal: ClubError | null = null;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      dissolved = reconcileClub(player, now) === "dissolved";
      // The clubmates' boss fights of today; their GridAwards are club exp.
      applyClubAwards(player, reconcileClubBoss(player, now), now);
      if (dissolved && command === LUA_COMMAND_CLUB_DISSOLVE) {
        // 10022 nError 1 = "the club is dissolved": the client shows it and goes home.
        response = { nError: 1 };
        return;
      }
      try {
        const outcome = this.#clubCommand(
          player,
          command,
          parameters,
          now,
          updatedItemGuids,
          updatedMoneyIds,
        );
        response = outcome.response;
        tip = outcome.tip;
        rewardBox = outcome.rewardBox ?? [];
      } catch (error) {
        if (!(error instanceof ClubError)) throw error;
        // The club functions check before they write, so a refusal changes
        // nothing; the upkeep above (weekly reset, dissolve) is kept.
        refusal = error;
        response = clubRefusalResponse(command, player);
        tip = error.tip;
        return;
      }
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
    });
    if (!player) throw new Error(`Failed to handle club request: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info(refusal ? "player.club.refused" : "player.club.request", {
      account,
      command,
      club: snapshot.club?.id ?? 0,
      dissolved,
      ...(refusal ? { reason: (refusal as ClubError).reason } : {}),
    });
    return {
      player: snapshot,
      response,
      tip,
      dissolved,
      rewardBox,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  #clubCommand(
    player: Player,
    command: number,
    parameters: unknown,
    now: number,
    updatedItemGuids: Set<number>,
    updatedMoneyIds: Set<number>,
  ): { response: unknown; tip: string | null; rewardBox?: BaseAward[] } {
    const club = player.club;
    const reply = (response: unknown, tip: string | null = null) => ({ response, tip });
    if (CLUB_BOSS_COMMANDS.has(command)) {
      const self = clubSelf(player);
      const outcome = clubBossCommand(
        player,
        self,
        command,
        parameters,
        () => (player.club ? clubMemberList(player.club, self, now) : []),
        now,
      );
      // Club exp and coin go to the club and the wallet; the rest to the bag.
      grantAwards(
        player,
        applyClubAwards(player, [...outcome.playerAwards, ...outcome.clubAwards], now),
        updatedItemGuids,
        updatedMoneyIds,
      );
      return reply(outcome.response);
    }
    switch (command) {
      case LUA_COMMAND_CLUB_INFO:
        return reply(club ? clubPayload(club, clubSelf(player), now) : {});
      case LUA_COMMAND_CLUB_CREATE: {
        if (club) throw new ClubError("has_club");
        const request = parseCreateClubRequest(parameters);
        try {
          deductShopMoney(player, MONEY_DIAMOND, CLUB_CREATE_FEE, updatedMoneyIds);
        } catch (error) {
          if (!(error instanceof ShopError)) throw error;
          throw new ClubError("insufficient_diamonds", "ui.Error.20011");
        }
        const created = createClubState(player, request, now);
        player.club = created;
        player.clubEverJoined = true;
        markClubAchievement(player);
        reconcileClub(player, now);
        // The boss upkeep ran before the club existed: its stage (or the lock) goes in this payload.
        applyClubAwards(player, reconcileClubBoss(player, now), now);
        return reply(clubPayload(created, clubSelf(player), now));
      }
      case LUA_COMMAND_CLUB_DISCOVER:
        return reply({ applyedlist: [], fx: [] });
      case LUA_COMMAND_CLUB_FIND:
        throw new ClubError("offline_search", "ui.Club.NoClubData");
      case LUA_COMMAND_CLUB_APPLY:
        throw new ClubError("offline_apply");
      case LUA_COMMAND_CLUB_CANCEL_APPLY:
      case LUA_COMMAND_CLUB_AGREE:
      case LUA_COMMAND_CLUB_IGNORE:
        throw new ClubError("no_applications", null);
      case LUA_COMMAND_CLUB_NOTICE:
        return reply([
          setClubNotice(player, clubParameters(parameters).newnotice, now),
        ]);
      case LUA_COMMAND_CLUB_CHANGE_POSITION:
        changeClubPosition(player, parameters, now);
        return reply(clubPayload(player.club!, clubSelf(player), now));
      case LUA_COMMAND_CLUB_HEADER_CHANGE:
        throw new ClubError("offline_header_change");
      case LUA_COMMAND_CLUB_KICK:
        kickClubMember(player, parameters, now);
        return reply(clubPayload(player.club!, clubSelf(player), now));
      case LUA_COMMAND_CLUB_QUIT:
        if (!club) return reply({});
        throw new ClubError("chief_cannot_quit");
      case LUA_COMMAND_CLUB_MODIFY_APPLY:
        setClubApplyLevels(player, parameters);
        return reply(clubPrimary(player.club!, clubSelf(player)));
      case LUA_COMMAND_CLUB_DAILY_AWARD: {
        const awards = claimClubDailyAward(player, now);
        if (awards) {
          grantAwards(
            player,
            applyClubAwards(player, awards, now),
            updatedItemGuids,
            updatedMoneyIds,
          );
        }
        // The original server showed what was received (LuaCall 75); that
        // popup is also what clears the clan screen's daily-reward marker
        // (ItemBox:OnOpenBox calls UI_Club:RefreshDailyNew).
        return { response: {}, tip: null, rewardBox: awards ?? [] };
      }
      case LUA_COMMAND_CLUB_DISSOLVE:
        requestClubDissolve(player, parameters, now);
        return reply(clubPayload(player.club!, clubSelf(player), now));
      case LUA_COMMAND_CLUB_SEND_MAIL:
        throw new ClubError(club ? "offline_mail" : "no_club");
      case LUA_COMMAND_CLUB_MEMBERS: {
        if (!club) return reply({});
        const strType = clubParameters(parameters).strType;
        const members: Record<string, unknown> = {
          memberlist: clubMemberList(club, clubSelf(player), now),
        };
        if (typeof strType === "string") members.strType = strType;
        return reply(members);
      }
      case LUA_COMMAND_CLUB_APPLY_LIST:
        return reply(club ? { applylist: [] } : {});
      case LUA_COMMAND_CLUB_LOG:
        return reply(club ? { actionloglist: clubLogPayload(club) } : {});
      default:
        throw new ClubError("unknown_command", null);
    }
  }

  /** ClubMissionGetAward (weekly mission) and ClubProgressGetAward (weekly tier). */
  async claimClubMissionAward(
    account: string,
    method: string,
    id: number,
    now = Date.now(),
  ): Promise<GuideAwardResult> {
    let player: Player | undefined;
    let awards: BaseAward[] = [];
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    let refusal: ClubError | null = null;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileClub(player, now);
      try {
        awards =
          method === CLUB_MISSION_CLAIM_METHOD
            ? claimClubMission(player, id, now)
            : claimClubTier(player, id, now);
      } catch (error) {
        if (!(error instanceof ClubError)) throw error;
        // Keep the upkeep (a weekly reset clears stale "claimable" marks).
        refusal = error;
        return;
      }
      grantAwards(
        player,
        applyClubAwards(player, awards, now),
        updatedItemGuids,
        updatedMoneyIds,
      );
      // A claimed club mission is a completed one (type 107): the client never sends
      // Club_FinishTask (LuaCall 10013), so the claim is the only sign.
      if (method === CLUB_MISSION_CLAIM_METHOD)
        this.#activities.dispatch(
          player,
          [{ type: "mission.counted", counts: { "107": 1 } }],
          now,
        );
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
    });
    if (!player) throw new Error(`Failed to claim club award: ${account}`);
    if (refusal) throw refusal;
    const snapshot = structuredClone(player);
    this.#logger.info("player.club.award_claimed", { account, method, id, awards });
    return {
      player: snapshot,
      id,
      awards,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id: moneyId }) =>
        updatedMoneyIds.has(moneyId),
      ),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  /**
   * The fight stats of a stage or bounty result (LevelManager:PackKillMonster) for
   * the achievement missions: 96 enemies, 97 elites, 98 bosses, 23 boss shields
   * broken (breakDown; the C# build read it so) and 33 the best kill streak
   * (killnum). Returns null when the result has none.
   */
  async recordBattleStats(
    account: string,
    parameters: Record<string, unknown>,
    now = Date.now(),
  ): Promise<Player | null> {
    const stat = (field: string): number => {
      const value = Number(parameters[field]);
      return Number.isSafeInteger(value) && value > 0 ? value : 0;
    };
    const counts = {
      "96": stat("totalkillMonster"),
      "97": stat("killElite"),
      "98": stat("killBoss"),
      "23": stat("breakDown"),
    };
    const streak = stat("killnum");
    if (streak === 0 && Object.values(counts).every((value) => value === 0))
      return null;
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const counters = (player.missionCounters ??= {});
      if (streak > (counters["33"] ?? 0)) counters["33"] = streak;
      this.#activities.dispatch(player, [{ type: "mission.counted", counts }], now);
    });
    return player ? structuredClone(player) : null;
  }

  /**
   * Kill counts of a stage or bounty result (totalkillMonster, killElite of
   * LevelManager:PackKillMonster). Returns null when nothing changed.
   */
  async recordClubBattle(
    account: string,
    monsters: number,
    elites: number,
    now = Date.now(),
  ): Promise<Player | null> {
    if (!this.get(account)?.club) return null;
    if (!(monsters > 0) && !(elites > 0)) return null;
    let player: Player | undefined;
    let changed = false;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const killsChanged = recordClubMissionProgress(
        player,
        CLUB_MISSION_KILLS,
        monsters,
        now,
      );
      const elitesChanged = recordClubMissionProgress(
        player,
        CLUB_MISSION_ELITES,
        elites,
        now,
      );
      changed = killsChanged || elitesChanged;
    });
    return changed && player ? structuredClone(player) : null;
  }

  async savePendingGacha(
    account: string,
    poolId: number,
    ten: boolean,
    roll: GachaRollResult,
    /**
     * The item that unlocks the pool. A roll does not use it up (re-rolls are
     * free until the result is saved), but without it the pool is closed: the
     * client hides it (GachaCommon.lua GetCurPools, JudgeType 2 checks nTen),
     * and the item is spent when the result is saved.
     */
    requiredItem: Gdpln | null = null,
  ): Promise<Player> {
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (requiredItem) {
        const [genre, detail, particular, templateLevel, count] = requiredItem;
        const held = player.inventory.some(
          (item) =>
            item.genre === genre &&
            item.detail === detail &&
            item.particular === particular &&
            item.templateLevel === templateLevel &&
            item.count >= count,
        );
        if (!held) throw new InsufficientGachaCurrencyError(poolId);
      }
      player.gacha.pending = {
        poolId,
        ten,
        awards: structuredClone(roll.awards),
        pity: roll.counters.pity,
        upPity: roll.counters.upPity,
        total: roll.counters.total,
      };
    });
    if (!player) throw new Error(`Failed to save pending gacha: ${account}`);
    return structuredClone(player);
  }

  async claimIBShopFreePack(
    account: string,
    now = Date.now(),
  ): Promise<IBShopFreePackResult> {
    let player: Player | undefined;
    let item: InventoryEntryState | undefined;
    let purchaseCount = 0;
    const updatedItemGuids = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const taskId = String(makeIBShopTaskId(FREE_GIFT_PACK_ID));
      player.ibShop ??= { operationalDate: bountyOperationalDate(now) };
      reconcileFreeGiftPack(player, now);
      purchaseCount = player.taskValues[taskId] ?? 0;
      if (purchaseCount >= FREE_GIFT_PACK_DAILY_LIMIT) {
        throw new IBShopError("limit_reached");
      }
      purchaseCount += 1;
      player.taskValues[taskId] = purchaseCount;
      addInventoryAward(player, FREE_GIFT_PACK_AWARD, updatedItemGuids);
      incrementDailyMissionProgress(player, 108, 1, now);
      item = player.inventory.find(({ guid }) => updatedItemGuids.has(guid));
    });
    if (!player || !item) {
      throw new Error(`Failed to claim IB shop free pack: ${account}`);
    }
    const itemGuid = item.guid;
    const snapshot = structuredClone(player);
    const claimedItem = snapshot.inventory.find(({ guid }) => guid === itemGuid);
    if (!claimedItem) {
      throw new Error(`Failed to claim IB shop free pack: ${account}`);
    }
    this.#logger.info("player.ib_shop.free_pack_claimed", {
      account,
      packId: FREE_GIFT_PACK_ID,
      purchaseCount,
      itemGuid,
    });
    return { player: snapshot, item: claimedItem, purchaseCount };
  }

  async buyCostumePack(
    account: string,
    packId: number,
    now = Date.now(),
  ): Promise<CostumePackResult> {
    const pack = costumePack(packId);
    if (!pack) throw new IBShopError("unknown_item");
    let player: Player | undefined;
    const updatedMoneyIds = new Set<number>();
    const updatedItemGuids = new Set<number>();
    const updatedTaskIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const ibTaskId = makeIBShopTaskId(pack.id);
      const suitKey = suitTaskId(pack.girlId, pack.modelId);
      if ((player.taskValues[String(ibTaskId)] ?? 0) >= 1) {
        throw new IBShopError("limit_reached");
      }
      if ((player.taskValues[String(suitKey)] ?? 0) > 0) {
        throw new IBShopError("limit_reached");
      }
      try {
        deductShopMoney(player, MONEY_DIAMOND, pack.cost, updatedMoneyIds);
      } catch (error) {
        if (error instanceof ShopError) throw new IBShopError("insufficient_diamonds");
        throw error;
      }
      const before = { ...player.taskValues };
      player.taskValues[String(ibTaskId)] = 1;
      grantAwards(player, pack.contents, updatedItemGuids, updatedMoneyIds);
      incrementDailyMissionProgress(player, 108, 1, now);
      for (const [key, value] of Object.entries(player.taskValues)) {
        if (before[key] !== value) updatedTaskIds.add(Number(key));
      }
    });
    if (!player) throw new Error(`Failed to buy costume pack: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.ib_shop.costume_pack_bought", {
      account,
      packId: pack.id,
      cost: pack.cost,
    });
    return {
      player: snapshot,
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedTaskIds: [...updatedTaskIds],
    };
  }

  /**
   * Buys an exterior pack of the "Ext. Setup" tab (PurchaseIBShop Id 10 or 20) for Earth Coins, once per
   * account: takes the Diamonds (free coins first), grants the opened box and unlocks its backyard exteriors
   * (exterior-shop-data.ts).
   */
  async buyExteriorPack(
    account: string,
    packId: number,
    now = Date.now(),
  ): Promise<ExteriorPackResult> {
    const pack = exteriorPack(packId);
    if (!pack) throw new IBShopError("unknown_item");
    const contents = pack.contents.map((award) => [...award] as BaseAward);
    let player: Player | undefined;
    let unlocked: number[] = [];
    let furniture: CafeFurnitureState[] = [];
    const updatedMoneyIds = new Set<number>();
    const updatedItemGuids = new Set<number>();
    const updatedTaskIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const ibTaskId = makeIBShopTaskId(pack.id);
      if ((player.taskValues[String(ibTaskId)] ?? 0) >= 1) {
        throw new IBShopError("limit_reached");
      }
      try {
        deductShopMoney(player, MONEY_DIAMOND, pack.cost, updatedMoneyIds);
      } catch (error) {
        if (error instanceof ShopError) throw new IBShopError("insufficient_diamonds");
        throw error;
      }
      const before = { ...player.taskValues };
      player.taskValues[String(ibTaskId)] = 1;
      grantAwards(player, contents, updatedItemGuids, updatedMoneyIds);
      furniture = unlockExteriorFurniture(player, contents, CafeCatalog.loadDefault(), {
        consumeItem: (gdpl, count) =>
          promiseConsume(player!, gdpl, count, updatedItemGuids),
      });
      unlocked = furniture.map((item) => item.templateId);
      incrementDailyMissionProgress(player, 108, 1, now);
      for (const [key, value] of Object.entries(player.taskValues)) {
        if (before[key] !== value) updatedTaskIds.add(Number(key));
      }
    });
    if (!player) throw new Error(`Failed to buy exterior pack: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.ib_shop.exterior_pack_bought", {
      account,
      packId: pack.id,
      cost: pack.cost,
      unlocked,
    });
    return {
      player: snapshot,
      contents,
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedTaskIds: [...updatedTaskIds],
      unlockedExteriors: unlocked,
      updatedFurniture: structuredClone(furniture),
    };
  }

  /**
   * LuaCall 9611: the player started the Concert event (named-tower-data.ts CONCERT_STARTED_TASK_ID). Sets the
   * mark once; it never clears.
   */
  async markConcertStarted(
    account: string,
  ): Promise<{ player: Player; changed: boolean }> {
    let player: Player | undefined;
    let changed = false;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const key = String(CONCERT_STARTED_TASK_ID);
      if ((player.taskValues[key] ?? 0) !== 1) {
        player.taskValues[key] = 1;
        changed = true;
      }
    });
    if (!player) throw new Error(`Failed to mark the Concert start: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.concert_started", { account, changed });
    return { player: snapshot, changed };
  }

  /**
   * LuaCall 9610: the player picks the save's progress mode, once
   * (progress-mode-data.ts). Monthly budget mails the first ¥1000 at once.
   * A second pick is refused: only the save editor changes the mode.
   */
  async setProgressMode(
    account: string,
    mode: ProgressMode,
    now = Date.now(),
  ): Promise<{ player: Player; picked: boolean }> {
    let player: Player | undefined;
    let picked = false;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (!progressModeOf(player.progress?.mode)) {
        player.progress = { mode, since: progressToday(now) };
        picked = true;
      }
      reconcileProgress(player, now);
    });
    if (!player) throw new Error(`Failed to set progress mode: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.progress_mode", {
      account,
      requested: mode,
      mode: snapshot.progress?.mode,
      picked,
    });
    return { player: snapshot, picked };
  }

  /**
   * Buys the recruit plan of a PurchaseIBShop pack (DoRecharge Type 1), once per
   * account: Earth Coins in Whale, yen in Monthly budget: sets the plan's bought flag and buy time,
   * the pack's purchase count, and opens day 1 (recruit-plan-data.ts).
   */
  async buyRecruitPlan(
    account: string,
    packId: number,
    now = Date.now(),
    catalog = RecruitPlanCatalog.loadDefault(),
  ): Promise<RecruitPlanPurchaseResult> {
    const plan = catalog.planForPack(packId);
    if (!plan) throw new IBShopError("unknown_item");
    let player: Player | undefined;
    const updatedMoneyIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const ibTaskId = String(makeIBShopTaskId(plan.packId));
      if (
        (player.taskValues[ibTaskId] ?? 0) >= 1 ||
        recruitPlanBought(player.taskValues, plan)
      ) {
        throw new IBShopError("limit_reached");
      }
      // plan.cost is the Whale price (CNY x 10 Earth Coins); Monthly pays the CNY in yen.
      const mode = purchaseMode(player);
      if (mode === "f2p") throw new IBShopError("not_in_mode");
      if (mode === "monthly")
        payYen(player, plan.cost / WHALE_COINS_PER_CNY, updatedMoneyIds);
      else payEarthCoins(player, plan.cost, updatedMoneyIds);
      player.taskValues[ibTaskId] = 1;
      player.taskValues[String(makeRecruitPlanTaskId(plan.buyFlagTask))] = 1;
      player.taskValues[String(makeRecruitPlanTaskId(plan.buyTimeTask))] = Math.floor(
        now / 1000,
      );
      openNextRecruitPlanDay(player, plan, dailySignUpOperationalDate(now));
      incrementDailyMissionProgress(player, 108, 1, now);
    });
    if (!player) throw new Error(`Failed to buy recruit plan: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.ib_shop.recruit_plan_bought", {
      account,
      packId: plan.packId,
      activityId: plan.id,
      cost: plan.cost,
    });
    return {
      player: snapshot,
      plan,
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
    };
  }

  /**
   * LuaCall 386: claims one open day of a bought recruit plan, or with
   * `all` every open day, and marks it claimed (flag 2).
   */
  async claimRecruitPlanDays(
    account: string,
    activityId: number,
    day: number,
    all: boolean,
    catalog = RecruitPlanCatalog.loadDefault(),
  ): Promise<RecruitPlanClaimResult> {
    const plan = catalog.plan(activityId);
    if (!plan) throw new RecruitPlanError("unknown_plan");
    let player: Player | undefined;
    const days: number[] = [];
    const awards: BaseAward[] = [];
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (!recruitPlanBought(player.taskValues, plan))
        throw new RecruitPlanError("not_bought");
      for (const entry of plan.days) {
        if (!all && entry.day !== day) continue;
        if (recruitDayFlag(player.taskValues, plan, entry.day) !== 1) continue;
        days.push(entry.day);
        awards.push(...entry.awards.map((award) => [...award] as BaseAward));
      }
      if (days.length === 0) throw new RecruitPlanError("not_claimable");
      for (const claimed of days)
        setRecruitDayFlag(player.taskValues, plan, claimed, 2);
      grantAwards(player, awards, updatedItemGuids, updatedMoneyIds);
      const girls = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girls.updatedGirlIds) updatedGirlIds.add(girlId);
    });
    if (!player) throw new Error(`Failed to claim recruit plan: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.recruit_plan.claimed", {
      account,
      activityId: plan.id,
      days,
    });
    return {
      player: snapshot,
      plan,
      days,
      awards,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  /**
   * Gives away a gift pack of PurchaseIBShop that the original sold for real
   * money (Currency -1; gift-pack-data.ts): checks level and limit, then grants
   * the opened box. A cycle gift pack grants its Day 0 award and starts the
   * cycle (ibShop.cycles, task 89); it is refused while that cycle is active.
   */
  async buyGiftPack(
    account: string,
    packId: number,
    now = Date.now(),
    catalog = GiftPackCatalog.loadDefault(),
  ): Promise<GiftPackResult> {
    const pack = catalog.pack(packId);
    if (!pack) throw new IBShopError("unknown_item");
    if (!pack.contents || !pack.whaleContents) throw new IBShopError("pack_offline");
    let contents: BaseAward[] = [];
    let price = 0;
    let player: Player | undefined;
    let purchaseCount = 0;
    let furniture: CafeFurnitureState[] = [];
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const mode = purchaseMode(player);
      // Free to play sells no real-money pack; only Monthly budget sells the ended offers.
      if (mode === "f2p" || (pack.ended && mode !== "monthly"))
        throw new IBShopError("not_in_mode");
      if (player.level < pack.level) throw new IBShopError("level_too_low");
      const limit = giftPackLimit(pack, mode);
      const taskId = String(makeIBShopTaskId(pack.id));
      const period = giftPackPeriod(limit, now);
      const ibShop = (player.ibShop ??= {
        operationalDate: bountyOperationalDate(now),
      });
      const periods = (ibShop.packPeriods ??= {});
      if (period !== null && periods[pack.id] !== period) {
        periods[pack.id] = period;
        player.taskValues[taskId] = 0;
      }
      purchaseCount = player.taskValues[taskId] ?? 0;
      if (
        limit.limitType > 0 &&
        limit.limitTimes > 0 &&
        purchaseCount >= limit.limitTimes
      )
        throw new IBShopError("limit_reached");
      const cycleTaskId =
        pack.cycleId === undefined ? null : String(makeCycleGiftTaskId(pack.cycleId));
      if (
        pack.cycleId !== undefined &&
        (ibShop.cycles?.[pack.cycleId] ||
          (player.taskValues[cycleTaskId!] ?? 0) >= CYCLE_GIFT_ACTIVE)
      )
        throw new IBShopError("limit_reached");
      if (mode === "monthly") {
        price = pack.cny;
        payYen(player, price, updatedMoneyIds);
        contents = pack.contents!.map((award) => [...award] as BaseAward);
      } else {
        // Whale: CNY x 10 Earth Coins less the coins inside; the pack keeps its coins.
        price = whalePrice(pack.cny, pack.earthCoins);
        payEarthCoins(player, price, updatedMoneyIds);
        contents = pack.whaleContents!.map((award) => [...award] as BaseAward);
      }
      grantAwards(player, contents, updatedItemGuids, updatedMoneyIds);
      reconcileGirlAppearanceState(player, updatedItemGuids);
      // A pack of the "Ext. Setup" tab holds backyard exteriors (items 11-19-N-1): they unlock at once.
      furniture = unlockExteriorFurniture(player, contents, CafeCatalog.loadDefault(), {
        consumeItem: (gdpl, count) =>
          promiseConsume(player!, gdpl, count, updatedItemGuids),
      });
      if (pack.cycleId !== undefined) {
        (ibShop.cycles ??= {})[pack.cycleId] = {
          start: cycleGiftDayNumber(now),
          sent: 0,
        };
        player.taskValues[cycleTaskId!] = CYCLE_GIFT_ACTIVE;
      }
      purchaseCount += 1;
      player.taskValues[taskId] = purchaseCount;
      incrementDailyMissionProgress(player, 108, 1, now);
    });
    if (!player) throw new Error(`Failed to buy gift pack: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.ib_shop.gift_pack_bought", {
      account,
      packId: pack.id,
      mode: snapshot.progress?.mode,
      price,
      purchaseCount,
      ...(pack.cycleId === undefined ? {} : { cycleId: pack.cycleId }),
    });
    return {
      player: snapshot,
      pack,
      contents,
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      purchaseCount,
      updatedFurniture: structuredClone(furniture),
    };
  }

  /** Buys a profile cosmetic of the dress shop's third tab for Diamonds (cosmetic-shop-data.ts). */
  async buyCosmeticPack(
    account: string,
    packId: number,
    now = Date.now(),
  ): Promise<CosmeticPackResult> {
    const pack = cosmeticShopRow(packId);
    if (!pack) throw new IBShopError("unknown_item");
    let player: Player | undefined;
    const updatedMoneyIds = new Set<number>();
    const updatedTaskIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const ibTaskId = makeIBShopTaskId(pack.id);
      const ownerKey = String(cosmeticOwnerTaskId(pack));
      // Owned as the client counts it: a bought one is owned for good, and a timed
      // cosmetic from an old reward that has run out can be bought.
      if (ownsCosmetic(pack, player.taskValues, Math.floor(now / 1000))) {
        throw new IBShopError("limit_reached");
      }
      try {
        deductShopMoney(player, MONEY_DIAMOND, pack.cost, updatedMoneyIds);
      } catch (error) {
        if (error instanceof ShopError) throw new IBShopError("insufficient_diamonds");
        throw error;
      }
      const before = { ...player.taskValues };
      player.taskValues[String(ibTaskId)] = 1;
      player.taskValues[ownerKey] = cosmeticOwnerValue(pack, Math.floor(now / 1000));
      incrementDailyMissionProgress(player, 108, 1, now);
      for (const [key, value] of Object.entries(player.taskValues)) {
        if (before[key] !== value) updatedTaskIds.add(Number(key));
      }
    });
    if (!player) throw new Error(`Failed to buy cosmetic pack: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.ib_shop.cosmetic_pack_bought", {
      account,
      packId: pack.id,
      cost: pack.cost,
    });
    return {
      player: snapshot,
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedTaskIds: [...updatedTaskIds],
    };
  }

  /**
   * Gives away a currency pack of PurchaseIB.txt (Type 0: the Earth Coin rows
   * and the hair clip rows; ib-shop-data.ts), once per game month. The bonus is
   * the row's FirstCharge while the lifetime count (task 42/Id) is 0, else its
   * NormalCharge. Task 42/(1000 + Id) holds the month of the last claim.
   */
  async buyFreeIBItem(
    account: string,
    itemId: number,
    now = Date.now(),
  ): Promise<FreeIBItemResult> {
    const item = FreeIBItemCatalog.loadDefault().item(itemId);
    if (!item) throw new IBShopError("unknown_item");
    const monthKey = shopOperationalDate(now).slice(0, 7);
    const month = Number(monthKey.replace("-", ""));
    let player: Player | undefined;
    let purchaseCount = 0;
    let awards: BaseAward[] = [];
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const mode = purchaseMode(player);
      if (mode === "f2p") throw new IBShopError("not_in_mode");
      const ibShop = (player.ibShop ??= {
        operationalDate: bountyOperationalDate(now),
      });
      const monthly = (ibShop.monthlyItems ??= {});
      // Whale: free once a game month. Monthly budget: the CNY price in yen, no limit.
      if (mode === "whale" && monthly[itemId] === monthKey)
        throw new IBShopError("limit_reached");
      if (mode === "monthly") payYen(player, item.cny, updatedMoneyIds);
      const taskId = String(makeIBItemTaskId(itemId));
      purchaseCount = player.taskValues[taskId] ?? 0;
      const bonus = purchaseCount === 0 ? item.firstBonus : item.normalBonus;
      const earthCoins = isPaidEarthCoinItem(item.main);
      // The Earth Coin rows pay paid Earth Coins (money 12); the reply lists them
      // as one Earth Coin entry together with a free-coin bonus (15-2-1-1).
      awards = mergeGiftAwards([
        earthCoins ? [15, 2, 1, 1, item.main[4]] : item.main,
        ...bonus,
      ]);
      if (earthCoins)
        addMoney(player, MONEY_PAY_DIAMOND, item.main[4], updatedMoneyIds);
      else grantAwards(player, [item.main], updatedItemGuids, updatedMoneyIds);
      grantAwards(player, bonus, updatedItemGuids, updatedMoneyIds);
      if (mode === "whale") {
        monthly[itemId] = monthKey;
        player.taskValues[String(makeIBItemMonthTaskId(itemId))] = month;
      }
      purchaseCount += 1;
      player.taskValues[taskId] = purchaseCount;
      incrementDailyMissionProgress(player, 108, 1, now);
    });
    if (!player) throw new Error(`Failed to buy IB item: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.ib_item.free_bought", {
      account,
      itemId,
      awards,
      month,
      purchaseCount,
    });
    return {
      player: snapshot,
      itemId,
      awards,
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      purchaseCount,
      month,
    };
  }

  async claimIBItemFree(
    account: string,
    itemId: number,
    now = Date.now(),
  ): Promise<IBItemFreeResult> {
    if (itemId !== MONTH_CARD_ITEM_ID) throw new IBShopError("unknown_item");
    let player: Player | undefined;
    let purchaseCount = 0;
    let monthCardEndTime = 0;
    const updatedMoneyIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      // The month card is free in this offline build, so it may not stack: a
      // claim is allowed only when no card is active, which gives one card and
      // 300 diamonds per 30 days. The client
      // table sets no limit (PurchaseIB.txt Id 1: MaxBuy empty, "Unlimited").
      const mode = purchaseMode(player);
      if (mode === "f2p") throw new IBShopError("not_in_mode");
      const monthTaskId = String(makeMonthCardTaskId());
      const nowSeconds = Math.floor(now / 1000);
      const endTime = player.taskValues[monthTaskId] ?? 0;
      if (mode === "whale") {
        // Whale: free, once a game month, and not while a card runs.
        const monthKey = shopOperationalDate(now).slice(0, 7);
        const monthly = ((player.ibShop ??= {
          operationalDate: bountyOperationalDate(now),
        }).monthlyItems ??= {});
        if (endTime > nowSeconds || monthly[itemId] === monthKey)
          throw new IBShopError("month_card_active");
        monthly[itemId] = monthKey;
      } else {
        // Monthly budget: the stock rule, days add up to MONTH_CARD_LIMIT_DAYS.
        const left = Math.max(0, endTime - nowSeconds);
        if (left + MONTH_CARD_DAYS * 86_400 > MONTH_CARD_LIMIT_DAYS * 86_400)
          throw new IBShopError("month_card_active");
        payYen(player, MONTH_CARD_CNY, updatedMoneyIds);
      }
      const taskId = String(makeIBItemTaskId(itemId));
      purchaseCount = (player.taskValues[taskId] ?? 0) + 1;
      player.taskValues[taskId] = purchaseCount;

      let diamond = player.money.find(({ id }) => id === MONEY_DIAMOND);
      if (!diamond) {
        diamond = { id: MONEY_DIAMOND, count: 0 };
        player.money.push(diamond);
      }
      diamond.count += MONTH_CARD_DIAMONDS;
      updatedMoneyIds.add(MONEY_DIAMOND);

      monthCardEndTime = Math.max(nowSeconds, endTime) + MONTH_CARD_DAYS * 86_400;
      player.taskValues[monthTaskId] = monthCardEndTime;
      incrementDailyMissionProgress(player, 108, 1, now);
    });
    if (!player) throw new Error(`Failed to claim IB item: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.ib_item.free_claimed", {
      account,
      itemId,
      purchaseCount,
      diamonds: MONTH_CARD_DIAMONDS,
      monthCardEndTime,
    });
    return {
      player: snapshot,
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      purchaseCount,
      monthCardEndTime,
      diamonds: MONTH_CARD_DIAMONDS,
    };
  }

  async getShopGoodsList(
    account: string,
    catalog: ShopCatalog,
    shopId: number,
    now = Date.now(),
  ): Promise<ShopGoodsListResult> {
    let result: ShopGoodsListResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      result = buildShopGoodsList(player, catalog, shopId, now);
    });
    if (!result) throw new Error(`Failed to build shop goods list: ${shopId}`);
    return result;
  }

  async refreshShop(
    account: string,
    catalog: ShopCatalog,
    shopId: number,
    now = Date.now(),
  ): Promise<{ result: ShopGoodsListResult; updatedMoney: MoneyState[] }> {
    const tab = catalog.getTab(shopId);
    if (!tab) throw new ShopError("unknown_shop");
    let player: Player | undefined;
    let result: ShopGoodsListResult | undefined;
    const updatedMoneyIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const nowSeconds = Math.floor(now / 1_000);
      if (!shopOpenNow(tab, nowSeconds)) throw new ShopError("shop_closed");
      const shopState = reconcileShopState(player, catalog, tab, now);
      if (shopState.refreshCount >= tab.refreshLimits) {
        throw new ShopError("limit_reached");
      }
      const fee = refreshFee(tab, shopState.refreshCount);
      if (fee > 0) {
        deductShopMoney(player, tab.refreshMoneyType, fee, updatedMoneyIds);
      }
      shopState.refreshCount += 1;
      rerollShelf(catalog, tab, shopState, now, true);
      result = buildShopGoodsList(player, catalog, shopId, now);
    });
    if (!player || !result) {
      throw new Error(`Failed to refresh shop: ${shopId}`);
    }
    const snapshot = structuredClone(player);
    this.#logger.info("player.shop.refreshed", {
      account,
      shopId,
      refreshCount: result.refreshCount,
    });
    return {
      result,
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
    };
  }

  async buyShopGoods(
    account: string,
    catalog: ShopCatalog,
    shopId: number,
    goodsId: number,
    buyNum: number,
    now = Date.now(),
  ): Promise<{
    result: ShopGoodsListResult;
    updatedItems: InventoryEntryState[];
    updatedMoney: MoneyState[];
    updatedFurniture: CafeFurnitureState[];
    price: number;
    taskValuesChanged: boolean;
  }> {
    const tab = catalog.getTab(shopId);
    if (!tab) throw new ShopError("unknown_shop");
    const config = catalog.getGoods(goodsId);
    if (!config || config.shopId !== shopId) throw new ShopError("unknown_goods");
    if (!Number.isInteger(buyNum) || buyNum <= 0 || buyNum > 99) {
      throw new ShopError("invalid_amount");
    }
    let player: Player | undefined;
    let result: ShopGoodsListResult | undefined;
    let price = 0;
    let taskValuesChanged = false;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedFurniture: CafeFurnitureState[] = [];
    let missionTasksChanged = false;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const beforeTasks = JSON.stringify(player.taskValues);
      const nowSeconds = Math.floor(now / 1_000);
      if (!shopOpenNow(tab, nowSeconds)) throw new ShopError("shop_closed");
      if (!goodsOpenNow(config, nowSeconds)) throw new ShopError("unknown_goods");
      const shopState = reconcileShopState(player, catalog, tab, now);
      const shelfEntry = shopState.shelf.find((entry) => entry.goodsId === goodsId);
      if (shopUsesShelf(catalog, tab) && !shelfEntry) {
        throw new ShopError("not_on_shelf");
      }
      const counters = shopState.counters[String(goodsId)] ?? {
        daily: 0,
        week: 0,
        total: 0,
        shelf: 0,
      };
      shopState.counters[String(goodsId)] = counters;
      const shelfBought = shelfEntry?.bought ?? counters.shelf;
      if (config.refreshLimitNum !== null) {
        if (!shelfEntry) throw new ShopError("not_on_shelf");
        if (shelfEntry.bought + buyNum > config.refreshLimitNum) {
          throw new ShopError("limit_reached");
        }
      }
      if (
        config.dailyLimitNum !== null &&
        counters.daily + buyNum > config.dailyLimitNum
      ) {
        throw new ShopError("limit_reached");
      }
      if (
        config.weekLimitNum !== null &&
        counters.week + buyNum > config.weekLimitNum
      ) {
        throw new ShopError("limit_reached");
      }
      if (
        config.totalLimitNum !== null &&
        counters.total + buyNum > config.totalLimitNum
      ) {
        throw new ShopError("limit_reached");
      }
      if (config.shelfLifeLmt !== null && shelfBought + buyNum > config.shelfLifeLmt) {
        throw new ShopError("limit_reached");
      }
      const discount = shelfEntry?.discount ?? config.discountList[0]!.discount;
      const priceIndex = nextPriceIndex(config, {
        shelfBuyNum: config.shelfLifeLmt ? shelfBought : undefined,
        totalBuyNum: config.totalLimitNum ? counters.total : undefined,
        weekBuyNum: config.weekLimitNum ? counters.week : undefined,
        dailyBuyNum: config.dailyLimitNum ? counters.daily : undefined,
        refreshBuyNum: config.refreshLimitNum ? shelfEntry?.bought : undefined,
        buyNum: counters.total,
      });
      price = unitPrice(config, priceIndex, discount) * buyNum;
      // Price2 is a second currency the goods costs too (UI_ShopTips shows both and caps the count by both).
      const price2 =
        config.moneyType2 === undefined
          ? 0
          : unitPrice2(config, priceIndex, discount) * buyNum;
      const spends: [number, number][] = [[config.moneyType, price]];
      if (price2 > 0) spends.push([config.moneyType2!, price2]);
      for (const [moneyType, amount] of spends) {
        if (amount <= 0) continue;
        deductShopMoney(player, moneyType, amount, updatedMoneyIds);
        // The anniversary missions of AchieveType 259 count the tokens spent in the event shops.
        const missionTables = EventMissionCatalog.tryLoadDefault();
        if (missionTables?.spentMoney.has(moneyType)) {
          // Roll the day first, count, and push the new progress now (tasks 85/18-20 follow the spending).
          refreshEventMissions(player, missionTables);
          bumpMission(player, MISSION_COUNTER.spent(moneyType), amount);
          if (refreshEventMissions(player, missionTables)) missionTasksChanged = true;
        }
      }
      grantAwards(
        player,
        [
          [
            config.genre,
            config.detail,
            config.particular,
            config.templateLevel,
            config.goodsNum * buyNum,
          ],
        ],
        updatedItemGuids,
        updatedMoneyIds,
      );
      if (config.genre === 11) {
        const cafeCatalog = CafeCatalog.loadDefault();
        const furniture = cafeCatalog.furnitureForItem([
          config.genre,
          config.detail,
          config.particular,
          config.templateLevel,
        ]);
        if (!furniture) throw new ShopError("unknown_goods");
        try {
          updatedFurniture.push(
            ...materializeOwnedCafeFurniture(
              player,
              Array.from({ length: config.goodsNum * buyNum }, () => furniture.Id),
              cafeCatalog,
              {
                consumeItem: (gdpl, count) =>
                  promiseConsume(player!, gdpl, count, updatedItemGuids),
              },
            ),
          );
        } catch (error) {
          if (!(error instanceof CafeOperationError)) throw error;
          throw new ShopError("limit_reached");
        }
      }
      counters.daily += buyNum;
      counters.week += buyNum;
      counters.total += buyNum;
      counters.shelf += buyNum;
      if (shelfEntry) shelfEntry.bought += buyNum;
      const missionChanged = incrementDailyMissionProgress(player, 108, 1, now);
      if (shopId === CAFE_FURNITURE_SHOP_ID && config.genre === 11)
        this.#activities.dispatch(
          player,
          [{ type: "cafe.furniture_bought", count: config.goodsNum * buyNum }],
          now,
        );
      taskValuesChanged =
        missionChanged ||
        missionTasksChanged ||
        beforeTasks !== JSON.stringify(player.taskValues);
      result = buildShopGoodsList(player, catalog, shopId, now);
    });
    if (!player || !result) {
      throw new Error(`Failed to buy goods ${goodsId} in shop ${shopId}`);
    }
    const snapshot = structuredClone(player);
    this.#logger.info("player.shop.goods_bought", {
      account,
      shopId,
      goodsId,
      buyNum,
      price,
      taskValuesChanged,
    });
    return {
      result,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedFurniture: structuredClone(updatedFurniture),
      price,
      taskValuesChanged,
    };
  }

  async openRotationSelector(
    account: string,
    gdpln: unknown,
    selection: unknown,
  ): Promise<RotationSelectorOpenResult> {
    const { definition, count, choice } = rotationSelectorCatalog().request(
      gdpln,
      selection,
    );
    const updated = new Set<number>();
    let awards: (number | boolean)[][] = [];
    const girlIds = new Set<number>();
    const player = await this.#store.update((state) => {
      const player = state.players[account];
      if (!player || promiseItemCount(player, definition.itemGdpl) < count)
        throw new RotationSelectorError("not_owned");
      const existing = player.inventory.filter(
        (item) => item.genre === choice[0] && item.count > 0,
      );
      const hasGirl = player.girls.some(({ girlId }) => girlId === choice[1]);
      const hasSuit = existing.some(
        (item) => item.detail === choice[1] && item.particular === choice[2],
      );
      const hasCard = existing.some(
        (item) =>
          item.detail === choice[1] &&
          item.particular === choice[2] &&
          item.templateLevel === choice[3],
      );
      promiseConsume(player, definition.itemGdpl, count, updated);
      const award: Gdpln = [
        choice[0],
        choice[1],
        choice[2],
        choice[3],
        choice[4] * count,
      ];
      addInventoryAward(player, award, updated);
      const reconciled = reconcileGirlAppearanceState(player, updated);
      for (const id of reconciled.updatedGirlIds) girlIds.add(id);
      awards = [choice[0] === 1 ? [...award, hasGirl, hasSuit, hasCard] : [...award]];
      return player;
    });
    const snapshot = structuredClone(player);
    return {
      player: snapshot,
      awards,
      updatedItems: snapshot.inventory.filter(({ guid }) => updated.has(guid)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => girlIds.has(girlId)),
    };
  }

  async openItemBox(
    account: string,
    request: ItemBoxOpenRequest,
    random: () => number = Math.random,
  ): Promise<ItemBoxOpenResult> {
    const catalog = ItemBoxCatalog.loadDefault();
    const boxId = catalog.boxId(request.gdpl);
    if (boxId === null || !catalog.has(boxId)) throw new ItemBoxError("unknown_box");

    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const girlIds = new Set<number>();
    let awards: BaseAward[] = [];
    let opened = 0;
    const player = await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new ItemBoxError("not_owned");
      const [genre, detail, particular, level] = request.gdpl;
      const stack = player.inventory.find(
        (item) =>
          item.genre === genre &&
          item.detail === detail &&
          item.particular === particular &&
          item.templateLevel === level &&
          item.lockOn === 0 &&
          item.count > 0,
      );
      if (!stack) throw new ItemBoxError("not_owned");

      let times = Math.min(
        ITEM_BOX_MAX_OPEN_PER_REQUEST,
        Math.max(1, request.times),
        Math.floor(stack.count),
      );
      if (request.select > 0 && ITEM_BOX_SELECT_ONCE_IDS.has(boxId)) times = 1;
      opened = times;
      awards = catalog.roll(boxId, times, request.select, random);
      if (!awards.length) throw new ItemBoxError("empty_roll");

      stack.count -= times;
      updatedItemGuids.add(stack.guid);
      grantAwards(player, awards, updatedItemGuids, updatedMoneyIds);
      const reconciled = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const id of reconciled.updatedGirlIds) girlIds.add(id);
      return player;
    });
    const snapshot = structuredClone(player);
    this.#logger.info("player.item_box.opened", {
      account,
      boxId,
      times: opened,
      select: request.select,
    });
    return {
      player: snapshot,
      awards,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => girlIds.has(girlId)),
    };
  }

  async performGacha(
    account: string,
    pool: GachaPool,
    ten: boolean,
    resolveRoll: GachaRollResult | ((player: Player) => GachaRollResult),
    fromPending = false,
    kind: "card" | "weapon" = "card",
  ): Promise<GachaCommitResult> {
    let player: Player | undefined;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    let getItem: Gdpln | null = null;
    const roll = await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const ticketDiamonds = deductGachaCost(
        player,
        pool,
        ten,
        updatedItemGuids,
        updatedMoneyIds,
      );
      // The balance wrapper sees no diamond leave for a ticket pull: count it here.
      if (ticketDiamonds > 0)
        this.#activities.dispatch(player, [
          { type: "diamonds.spent", amount: ticketDiamonds, ticket: true },
        ]);
      const roll =
        typeof resolveRoll === "function" ? resolveRoll(player) : resolveRoll;

      recordClubMissionProgress(
        player,
        kind === "weapon" ? CLUB_MISSION_WEAPON_DRAWS : CLUB_MISSION_CARD_DRAWS,
        ten ? 10 : 1,
        Date.now(),
      );
      // Weapon forging (type 20): one per forge, as the C# build counted it.
      if (kind === "weapon")
        this.#activities.dispatch(player, [
          { type: "mission.counted", counts: { "20": 1 } },
        ]);
      const pityTask = kind === "weapon" ? 1002 + pool.id : 2 + pool.id;
      player.taskValues[String(makeGachaTaskId(pityTask))] = roll.counters.pity;
      if (kind === "card" && pool.protectUpNum > 0) {
        player.taskValues[String(makeGachaTaskId(2001 + pool.id))] =
          roll.counters.upPity;
      }
      if (kind === "card") {
        player.taskValues[String(makeGachaTaskId(3001 + pool.id))] =
          roll.counters.total;
      }
      if (kind === "card" && pool.rotateVersion > 0) {
        player.taskValues[String(makeGachaTaskId(10_005))] = pool.rotateVersion;
      }
      const totalTask = kind === "weapon" ? 1001 : 1;
      player.taskValues[String(makeGachaTaskId(totalTask))] =
        (player.taskValues[String(makeGachaTaskId(totalTask))] ?? 0) +
        roll.awards.length;
      const operationTask =
        kind === "weapon" ? (ten ? 10_004 : 10_003) : ten ? 10_002 : 10_001;
      player.taskValues[String(makeGachaTaskId(operationTask))] =
        (player.taskValues[String(makeGachaTaskId(operationTask))] ?? 0) + 1;

      for (const award of roll.awards) {
        addInventoryAward(player, [...award.tbGDPL, 1], updatedItemGuids);
      }

      // Only new qualifying rotation draws advance these independent counters.
      // Progress survives lineup changes and never consults historical totals.
      if (pool.selectionMilestone) {
        const milestone = pool.selectionMilestone;
        const task = String(makeGachaTaskId(milestone.progressTask));
        const before = player.taskValues[task] ?? 0;
        const after = before + roll.awards.length;
        if (!Number.isSafeInteger(before) || before < 0 || !Number.isSafeInteger(after))
          throw new RotationSelectorError("invalid_request");
        const count =
          Math.floor(after / milestone.every) - Math.floor(before / milestone.every);
        player.taskValues[task] = after;
        if (count > 0)
          addInventoryAward(
            player,
            [...milestone.item.slice(0, 4), milestone.item[4] * count] as Gdpln,
            updatedItemGuids,
          );
      }

      if (pool.getItem) {
        getItem = [...pool.getItem] as Gdpln;
        getItem[4] *= roll.awards.length;
        addInventoryAward(player, getItem, updatedItemGuids);
      }

      const wonUpBox =
        pool.upBox &&
        pool.upBoxNum > 0 &&
        roll.awards.some(
          ({ nTotalTimes }) =>
            nTotalTimes === pool.upBoxNum ||
            (pool.rotateVersion > 0 && nTotalTimes % pool.upBoxNum === 0),
        );
      if (wonUpBox && pool.upBox) {
        addInventoryAward(player, pool.upBox, updatedItemGuids);
      }
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
      if (fromPending) player.gacha.pending = null;
      return roll;
    });
    if (!player) throw new Error(`Failed to perform gacha: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.gacha.completed", {
      account,
      poolId: pool.id,
      kind,
      ten,
      awards: roll.awards.map(({ nId, tbGDPL, isUp }) => ({
        nId,
        tbGDPL,
        isUp,
      })),
      counters: roll.counters,
      fromPending,
    });
    return {
      player: snapshot,
      awards: structuredClone(roll.awards),
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
      getItem,
    };
  }

  async setGachaCustomUp(
    account: string,
    poolId: number,
    itemIds: readonly number[],
  ): Promise<Player> {
    return this.#setCustomUp(account, 6001 + poolId, 7001 + poolId, itemIds);
  }

  async setWeaponGachaCustomUp(
    account: string,
    poolId: number,
    itemIds: readonly number[],
  ): Promise<Player> {
    return this.#setCustomUp(account, 4001 + poolId, 5001 + poolId, itemIds);
  }

  /**
   * Stores the packed custom-UP choice and adds one to its change count in one
   * store update. The count is read inside the update, so two changes sent
   * back to back both count.
   */
  async #setCustomUp(
    account: string,
    selectionTask: number,
    countTask: number,
    itemIds: readonly number[],
  ): Promise<Player> {
    const low = itemIds[0] ?? 0;
    const high = itemIds[1] ?? 0;
    const packed = ((low & 0xffff) | ((high & 0xffff) << 16)) >>> 0;
    const selectionId = makeGachaTaskId(selectionTask);
    const countId = makeGachaTaskId(countTask);
    let changes: TaskChange[] = [];
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      changes = [
        { id: selectionId, value: packed },
        { id: countId, value: (player.taskValues[String(countId)] ?? 0) + 1 },
      ];
      for (const { id, value } of changes) {
        if (isSkippedTaskWrite(id)) continue;
        player.taskValues[String(id)] = value;
      }
    });
    this.#logger.info("player.tasks.updated", { account, changes });
    if (!player) throw new Error(`Failed to update player tasks: ${account}`);
    return structuredClone(player);
  }

  async makeCoffee(
    account: string,
    coffeeType: number,
    count: number,
  ): Promise<Player> {
    if (!Number.isSafeInteger(coffeeType) || coffeeType <= 0) {
      throw new Error(`Invalid coffee type: ${coffeeType}`);
    }
    if (!Number.isSafeInteger(count) || count <= 0) {
      throw new Error(`Invalid coffee count: ${count}`);
    }

    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const coffee = player.cafe.coffees.find(
        (candidate) => candidate.coffeetype === coffeeType,
      );
      if (coffee) {
        coffee.count += count;
      } else {
        player.cafe.coffees.push({ coffeetype: coffeeType, count });
      }
      incrementDailyMissionProgress(player, 110);
    });
    this.#logger.info("player.cafe.coffee_made", {
      account,
      coffeeType,
      count,
    });
    if (!player) throw new Error(`Failed to make coffee for: ${account}`);
    return structuredClone(player);
  }

  async setItemLock(
    account: string,
    guid: number,
    lockOn: number,
  ): Promise<ItemLockResult> {
    if (!Number.isSafeInteger(guid) || guid <= 0 || (lockOn !== 0 && lockOn !== 1)) {
      throw new Error(`Invalid item lock request: ${guid}/${lockOn}`);
    }

    let player: Player | undefined;
    let item: InventoryItemState | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileInventoryLockState(player);
      item = player.inventory.find(
        (candidate) => candidate.guid === guid && candidate.count > 0,
      );
      if (!item) throw new Error(`Unknown inventory item: ${guid}`);
      item.lockOn = lockOn;
    });
    if (!player || !item) throw new Error(`Failed to update item lock: ${guid}`);

    const snapshot = structuredClone(player);
    const updatedItem = snapshot.inventory.find((candidate) => candidate.guid === guid);
    if (!updatedItem) throw new Error(`Locked item disappeared: ${guid}`);
    this.#logger.info("player.item.lock_updated", { account, guid, lockOn });
    return { player: snapshot, item: updatedItem };
  }

  async decomposeCharacterCards(
    account: string,
    guids: readonly number[],
    rarityOf: (gdpl: Gdpl) => number | null,
  ): Promise<CharacterCardDecompositionResult> {
    if (
      guids.length === 0 ||
      guids.length > MAX_CARD_DECOMPOSITION_COUNT ||
      guids.some((guid) => !Number.isSafeInteger(guid) || guid <= 0) ||
      new Set(guids).size !== guids.length
    ) {
      throw new CharacterCardDecompositionError("invalid_request", guids[0] ?? 0);
    }

    let player: Player | undefined;
    let removedCards: CharacterCardState[] = [];
    let gold = 0;
    let tokenCount = 0;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();

    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileInventoryLockState(player);

      const formationCardGuids = new Set(
        player.formations.flatMap(({ fightCards }) =>
          fightCards.flatMap(({ mainCardGuid, secondaryCardGuids, usedCardGuid }) => [
            mainCardGuid,
            usedCardGuid,
            ...secondaryCardGuids,
          ]),
        ),
      );
      const cards: CharacterCardState[] = [];
      for (const guid of guids) {
        const card = player.inventory.find(
          (candidate) =>
            candidate.guid === guid &&
            candidate.count > 0 &&
            isCharacterCard(candidate),
        );
        if (!card) {
          throw new CharacterCardDecompositionError("card_not_owned", guid);
        }
        if (card.lockOn === 1) {
          throw new CharacterCardDecompositionError("card_locked", guid);
        }
        if (formationCardGuids.has(guid)) {
          throw new CharacterCardDecompositionError("card_in_formation", guid);
        }
        if (card.particular === 17) {
          throw new CharacterCardDecompositionError("oath_card", guid);
        }
        const rarity = rarityOf([
          card.genre,
          card.detail,
          card.particular,
          card.templateLevel,
        ]);
        const reward =
          rarity === null
            ? null
            : characterCardDecompositionReward(card.enhanceLevel, rarity);
        if (!reward) {
          throw new CharacterCardDecompositionError("unknown_rarity", guid);
        }
        gold += reward.gold;
        tokenCount += reward.tokenCount;
        cards.push(card);
      }

      const removedGuidSet = new Set(guids);
      removedCards = cards.map((card) => ({ ...card, count: 0 }));
      player.inventory = player.inventory.filter(
        ({ guid }) => !removedGuidSet.has(guid),
      );
      // Cards decomposed (type 55 [count, 1]).
      this.#activities.dispatch(player, [
        { type: "mission.counted", counts: { "55:1": cards.length } },
      ]);
      for (const girl of reconcileCustomGirlOutfits(player)) {
        updatedGirlIds.add(girl.girlId);
      }

      grantAwards(
        player,
        [
          [15, 1, 1, 1, gold],
          [15, 11, 1, 1, tokenCount],
        ],
        updatedItemGuids,
        updatedMoneyIds,
      );
    });
    if (!player) throw new Error(`Failed to decompose character cards: ${account}`);

    const snapshot = structuredClone(player);
    const itemList: Gdpln[] = tokenCount > 0 ? [[15, 11, 1, 1, tokenCount]] : [];
    this.#logger.info("player.card.decomposed", {
      account,
      guids,
      gold,
      tokenCount,
    });
    return {
      player: snapshot,
      removedCards: structuredClone(removedCards),
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
      itemList,
      gold,
    };
  }

  async decomposeWeapons(
    account: string,
    guids: readonly number[],
    rarityOf: (gdpl: Gdpl) => number | null,
  ): Promise<WeaponDecompositionResult> {
    if (
      guids.length === 0 ||
      guids.length > MAX_WEAPON_DECOMPOSITION_COUNT ||
      guids.some((guid) => !Number.isSafeInteger(guid) || guid <= 0) ||
      new Set(guids).size !== guids.length
    ) {
      throw new WeaponDecompositionError("invalid_request", guids[0] ?? 0);
    }

    let player: Player | undefined;
    let removedWeapons: InventoryItemState[] = [];
    let gold = 0;
    let tokenCount = 0;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();

    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileInventoryLockState(player);

      const equippedWeaponGuids = new Set(
        player.formations.flatMap(({ fightCards }) =>
          fightCards.map(({ weaponGuid }) => weaponGuid),
        ),
      );
      const weapons: InventoryItemState[] = [];
      for (const guid of guids) {
        const weapon = player.inventory.find(
          (candidate) =>
            candidate.guid === guid && candidate.count > 0 && isWeapon(candidate),
        );
        if (!weapon) {
          throw new WeaponDecompositionError("weapon_not_owned", guid);
        }
        if (weapon.lockOn === 1) {
          throw new WeaponDecompositionError("weapon_locked", guid);
        }
        if (equippedWeaponGuids.has(guid)) {
          throw new WeaponDecompositionError("weapon_equipped", guid);
        }
        const rarity = weaponRarityOf(
          [weapon.genre, weapon.detail, weapon.particular, weapon.templateLevel],
          rarityOf,
        );
        const reward =
          rarity === null
            ? null
            : weaponDecompositionReward(weapon.enhanceLevel, rarity);
        if (!reward) {
          throw new WeaponDecompositionError("unknown_rarity", guid);
        }
        gold += reward.gold;
        tokenCount += reward.tokenCount;
        weapons.push(weapon);
      }

      const removedGuidSet = new Set(guids);
      removedWeapons = weapons.map((weapon) => ({ ...weapon, count: 0 }));
      player.inventory = player.inventory.filter(
        ({ guid }) => !removedGuidSet.has(guid),
      );
      // Weapons decomposed (type 55 [count, 2]).
      this.#activities.dispatch(player, [
        { type: "mission.counted", counts: { "55:2": weapons.length } },
      ]);
      grantAwards(
        player,
        [
          [15, 1, 1, 1, gold],
          [15, 20, 1, 1, tokenCount],
        ],
        updatedItemGuids,
        updatedMoneyIds,
      );
    });
    if (!player) throw new Error(`Failed to decompose weapons: ${account}`);

    const snapshot = structuredClone(player);
    const itemList: Gdpln[] = tokenCount > 0 ? [[15, 20, 1, 1, tokenCount]] : [];
    this.#logger.info("player.weapon.decomposed", {
      account,
      guids,
      gold,
      tokenCount,
    });
    return {
      player: snapshot,
      removedWeapons: structuredClone(removedWeapons),
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      itemList,
      gold,
    };
  }

  /**
   * Warehouse break-down: LuaCall 25 (by template), 26 (Stuff tab, by guid)
   * and 32 (modules). One bad entry rejects the whole request, as weapon and
   * card decomposition do; nothing changes then.
   */
  async sellBagItems(account: string, request: BagSellRequest): Promise<BagSellResult> {
    let player: Player | undefined;
    let removedItems: InventoryItemState[] = [];
    let gold = 0;
    let recycleStuff = 0;
    const returned = new Map<string, Gdpln>();
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const addReturned = ([genre, detail, particular, level, count]: Gdpln) => {
      const key = [genre, detail, particular, level].join(":");
      const entry = returned.get(key);
      if (entry) entry[4] += count;
      else returned.set(key, [genre, detail, particular, level, count]);
    };

    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const owner = player;
      reconcileInventoryLockState(owner);
      const takes: [InventoryItemState, number][] = [];

      if (request.command === LUA_COMMAND_ITEM_SELL_ITEM) {
        const prices = itemSellPriceCatalog();
        for (const { gdpl, count } of request.items) {
          const price = prices.price(gdpl);
          if (price === undefined || INSTANCE_GENRES.has(gdpl[0])) {
            throw new BagSellError("not_sellable", 0);
          }
          const stacks = owner.inventory
            .filter(
              (item) =>
                item.count > 0 &&
                item.genre === gdpl[0] &&
                item.detail === gdpl[1] &&
                item.particular === gdpl[2] &&
                item.templateLevel === gdpl[3],
            )
            .sort((a, b) => a.createTime - b.createTime || a.guid - b.guid);
          const unlocked = stacks.filter((item) => item.lockOn !== 1);
          let left = count;
          for (const stack of unlocked) {
            if (left === 0) break;
            const used = Math.min(left, stack.count);
            takes.push([stack, used]);
            left -= used;
          }
          if (left > 0) {
            throw new BagSellError(
              stacks.length === 0
                ? "item_not_owned"
                : unlocked.length < stacks.length
                  ? "item_locked"
                  : "not_enough",
              stacks[0]?.guid ?? 0,
            );
          }
          gold += price * count;
        }
      } else if (request.command === LUA_COMMAND_ITEM_SELL_STUFF) {
        for (const { guid, count } of request.items) {
          const item = owner.inventory.find(
            (candidate) => candidate.guid === guid && candidate.count > 0,
          );
          if (!item) throw new BagSellError("item_not_owned", guid);
          if (isInventoryInstance(item)) throw new BagSellError("not_sellable", guid);
          if (item.lockOn === 1) throw new BagSellError("item_locked", guid);
          const reward = stuffSellReward([
            item.genre,
            item.detail,
            item.particular,
            item.templateLevel,
          ]);
          if (!reward) throw new BagSellError("not_sellable", guid);
          if (item.count < count) throw new BagSellError("not_enough", guid);
          gold += reward.gold * count;
          recycleStuff += reward.recycleStuff * count;
          takes.push([item, count]);
        }
      } else {
        const catalog = runeProgressionCatalog();
        const equipped = new Set(
          owner.formations.flatMap(({ fightCards }) =>
            fightCards.flatMap(({ runeItemGuids }) => runeItemGuids),
          ),
        );
        const runes: InventoryItemState[] = [];
        for (const guid of request.guids) {
          const rune = owner.inventory.find(
            (candidate) =>
              candidate.guid === guid &&
              candidate.count > 0 &&
              candidate.genre === RUNE_GENRE,
          );
          if (!rune) throw new BagSellError("item_not_owned", guid);
          if (rune.lockOn === 1) throw new BagSellError("item_locked", guid);
          if (equipped.has(guid)) throw new BagSellError("item_equipped", guid);
          const template = catalog.template(rune);
          const reward =
            template &&
            runeSellReward(
              template.rarity,
              rune.enhanceLevel,
              rune.breakLevel,
              (level) => catalog.data.costs[level]?.[template.rarity - 1],
            );
          if (!reward) throw new BagSellError("not_sellable", guid);
          gold += reward.gold;
          reward.items.forEach(addReturned);
          runes.push(rune);
        }
        const removedGuids = new Set(request.guids);
        removedItems = runes.map((rune) => ({ ...rune, count: 0 }));
        owner.inventory = owner.inventory.filter(({ guid }) => !removedGuids.has(guid));
      }

      for (const [item, count] of takes) {
        item.count -= count;
        updatedItemGuids.add(item.guid);
      }
      grantAwards(
        owner,
        [[15, 1, 1, 1, gold], ...returned.values()],
        updatedItemGuids,
        updatedMoneyIds,
      );
      if (recycleStuff > 0) {
        // 15-38 has no wallet rule in awardMoneyId; pay money 22 directly.
        addMoney(owner, MONEY_RECYCLE_STUFF, recycleStuff, updatedMoneyIds);
        addReturned([...RECYCLE_STUFF_ITEM, recycleStuff]);
      }
    });
    if (!player) throw new Error(`Failed to sell bag items: ${account}`);

    const snapshot = structuredClone(player);
    const itemList = [...returned.values()];
    this.#logger.info("player.bag.sold", {
      account,
      command: request.command,
      request,
      gold,
      itemList,
    });
    return {
      player: snapshot,
      removedItems: structuredClone(removedItems),
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      itemList,
      gold,
    };
  }

  async enhanceCard(
    account: string,
    guid: number,
    materials: readonly CardEnhancementMaterial[],
    random: () => number = Math.random,
  ): Promise<CardEnhancementResult> {
    let player: Player | undefined;
    let enhancedCard: CharacterCardState | undefined;
    let addedExperience = 0;
    let addedSkillPoints = 0;
    let coinCost = 0;
    const consumedItemGuids = new Set<number>();
    const removedCards: InventoryItemState[] = [];
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const target = player.inventory.find(
        (entry) => entry.guid === guid && entry.count > 0 && isCharacterCard(entry),
      );
      if (!target) {
        throw new CardEnhancementError("card_not_owned", CARD_ERROR_GENERIC, guid);
      }
      enhancedCard = target;
      // Oath cards grow through their pledge stages, never through materials.
      if (target.particular === 17) {
        throw new CardEnhancementError("oath_card", CARD_ERROR_GENERIC, guid);
      }
      reconcileInventoryLockState(player);
      const cards = CharacterCardCatalog.loadDefault();
      const targetTemplate = cards.get(target);
      const maximumLevel = targetTemplate
        ? cardMaximumLevel(targetTemplate.breakType, target.breakLevel)
        : CARD_MAXIMUM_ENHANCE_LEVEL;
      const formationCardGuids = new Set(
        player.formations.flatMap(({ fightCards }) =>
          fightCards.flatMap(({ mainCardGuid, secondaryCardGuids, usedCardGuid }) => [
            mainCardGuid,
            usedCardGuid,
            ...secondaryCardGuids,
          ]),
        ),
      );

      let skillPoints = 0;
      let hasSkillMaterial = false;
      const donors = new Set<number>();
      for (const material of materials) {
        if (material.kind === 2) {
          const donor = player.inventory.find(
            (candidate) =>
              candidate.guid === material.reference &&
              candidate.count > 0 &&
              isCharacterCard(candidate),
          );
          // A card entry is one card whatever its count says: the Awaken tab
          // shows the copy total on its first card slot by raising that
          // entry's count (UI_CardMain:UpdateSkillItem, card[3] = card[3] + 1)
          // and sends it as is, so four copies arrive as [2, guid, 4] plus
          // three [2, guid, 1]. The C# build ignored the count too.
          if (
            !donor ||
            donor.guid === guid ||
            donors.has(donor.guid) ||
            donor.particular === 17
          ) {
            throw new CardEnhancementError(
              "invalid_material",
              CARD_ERROR_NOT_ENOUGH,
              material.reference,
            );
          }
          if (donor.lockOn === 1) {
            throw new CardEnhancementError(
              "card_locked",
              CARD_ERROR_LOCKED,
              donor.guid,
            );
          }
          if (formationCardGuids.has(donor.guid)) {
            throw new CardEnhancementError(
              "card_in_formation",
              CARD_ERROR_IN_FORMATION,
              donor.guid,
            );
          }
          const donorTemplate = cards.get(donor);
          if (!donorTemplate) {
            throw new CardEnhancementError(
              "unknown_card",
              CARD_ERROR_NOT_ENOUGH,
              donor.guid,
            );
          }
          const value = characterCardFeedValue(
            donor.enhanceLevel,
            donorTemplate.rarity,
          );
          if (!value) {
            throw new CardEnhancementError(
              "unknown_rarity",
              CARD_ERROR_NOT_ENOUGH,
              donor.guid,
            );
          }
          donors.add(donor.guid);
          coinCost += value.coinCost;
          if (
            donor.detail === target.detail &&
            donor.particular === target.particular &&
            donor.templateLevel === target.templateLevel
          ) {
            // A copy of the same card adds skill levels, never character experience.
            hasSkillMaterial = true;
            if (targetTemplate) {
              skillPoints += cardSkillFeedPoints(donor, targetTemplate);
            }
          } else {
            addedExperience += value.experience;
          }
          continue;
        }
        if (material.kind !== 1) {
          throw new CardEnhancementError(
            "unsupported_material_kind",
            CARD_ERROR_NOT_ENOUGH,
            material.reference,
          );
        }
        const skillDefinition = CARD_SKILL_MATERIALS.get(material.reference);
        const definition =
          skillDefinition ?? CARD_EXP_MATERIALS.get(material.reference);
        if (!definition) {
          throw new CardEnhancementError(
            "unknown_material_index",
            CARD_ERROR_NOT_ENOUGH,
            material.reference,
          );
        }
        const item = player.inventory.find(
          (candidate) =>
            candidate.genre === definition.genre &&
            candidate.detail === definition.detail &&
            candidate.particular === definition.particular &&
            candidate.templateLevel === definition.templateLevel &&
            candidate.count >= material.count,
        );
        if (!item) {
          throw new CardEnhancementError(
            "insufficient_material",
            CARD_ERROR_NOT_ENOUGH,
            material.reference,
          );
        }
        item.count -= material.count;
        consumedItemGuids.add(item.guid);
        coinCost += definition.coinCost * material.count;
        if (skillDefinition) {
          hasSkillMaterial = true;
          skillPoints += material.count;
        } else {
          addedExperience +=
            (definition as ExpMaterialDefinition).experience * material.count;
        }
      }

      if (hasSkillMaterial && cardSkillPointsRemaining(target, targetTemplate) === 0) {
        throw new CardEnhancementError("skill_maxed", CARD_ERROR_SKILL_MAXED, guid);
      }
      if (addedExperience > 0 && target.enhanceLevel >= maximumLevel) {
        throw new CardEnhancementError("level_cap", CARD_ERROR_MAXIMUM_LEVEL, guid);
      }

      const gold = player.money.find(({ id }) => id === MONEY_GOLD);
      const availableGold = gold?.count ?? 0;
      if (availableGold < coinCost) {
        throw new InsufficientGoldError(coinCost, availableGold);
      }
      if (gold) gold.count -= coinCost;

      // Consumed cards leave the inventory, as in card decomposition, so they
      // no longer count as owned copies; the client gets them at count 0.
      for (const donor of player.inventory) {
        if (donors.has(donor.guid)) removedCards.push({ ...donor, count: 0 });
      }
      if (donors.size > 0) {
        player.inventory = player.inventory.filter(({ guid }) => !donors.has(guid));
        for (const girl of reconcileCustomGirlOutfits(player)) {
          updatedGirlIds.add(girl.girlId);
        }
      }

      const enhanced = addCardExperience(
        target.enhanceLevel,
        target.enhanceExp,
        addedExperience,
        maximumLevel,
      );
      target.enhanceLevel = enhanced.level;
      target.enhanceExp = enhanced.experience;
      if (skillPoints > 0 && targetTemplate) {
        addedSkillPoints = applyCardSkillPoints(
          target,
          targetTemplate,
          skillPoints,
          random,
        );
      }
      const cardEvents: DomainEvent[] = [
        {
          type: "card.progressed",
          guid,
          level: target.enhanceLevel,
          breakLevel: target.breakLevel,
        },
      ];
      if (reconcileMaximumFightPower(player)) {
        cardEvents.push({ type: "fight_power.changed", value: player.fightPower });
      }
      // The Awaken tab raises card skills: "Awaken any character card" (type 41).
      if (addedSkillPoints > 0)
        cardEvents.push({ type: "mission.counted", counts: { "41": 1 } });
      this.#activities.dispatch(player, cardEvents);
      incrementDailyMissionProgress(player, 107);
    });
    if (!player || !enhancedCard) {
      throw new Error(`Failed to enhance character card: ${guid}`);
    }

    this.#logger.info("player.card.enhanced", {
      account,
      guid,
      addedExperience,
      addedSkillPoints,
      coinCost,
      level: enhancedCard.enhanceLevel,
      experience: enhancedCard.enhanceExp,
    });
    const snapshot = structuredClone(player);
    const card = snapshot.inventory.find(
      (candidate) => candidate.guid === guid && isCharacterCard(candidate),
    );
    if (!card) throw new Error(`Enhanced card disappeared: ${guid}`);
    return {
      player: snapshot,
      card,
      consumedItems: [
        ...snapshot.inventory.filter(({ guid: itemGuid }) =>
          consumedItemGuids.has(itemGuid),
        ),
        ...structuredClone(removedCards),
      ],
      addedExperience,
      addedSkillPoints,
      coinCost,
      updatedMoney: snapshot.money.filter(({ id }) => id === MONEY_GOLD),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  async breakCard(account: string, guid: number): Promise<CardBreakResult> {
    let result: CardBreakResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileInventoryLockState(player);
      const card = player.inventory.find(
        (entry) => entry.guid === guid && entry.count > 0 && isCharacterCard(entry),
      );
      // Oath cards grow through their pledge stages, never through materials.
      if (!card || card.particular === 17) {
        throw new CardBreakError("card_not_owned", CARD_ERROR_GENERIC, guid);
      }
      const template = CharacterCardCatalog.loadDefault().get(card);
      const stage = template
        ? CardBreakCatalog.loadDefault().stage(template.breakType, card.breakLevel + 1)
        : null;
      if (!stage) {
        throw new CardBreakError("maximum_break", CARD_ERROR_MAXIMUM_BREAK, guid);
      }
      const money = player.money.find((entry) => entry.id === stage.currencyId);
      const consumedGuids = new Set<number>();
      for (const need of stage.items) {
        let remaining = need.count;
        for (const item of player.inventory) {
          if (remaining === 0) break;
          if (
            item.count <= 0 ||
            item.lockOn === 1 ||
            item.genre !== need.genre ||
            item.detail !== need.detail ||
            item.particular !== need.particular ||
            item.templateLevel !== need.templateLevel
          ) {
            continue;
          }
          const taken = Math.min(item.count, remaining);
          item.count -= taken;
          remaining -= taken;
          consumedGuids.add(item.guid);
        }
        if (remaining > 0) {
          throw new CardBreakError(
            "insufficient_items",
            CARD_ERROR_NOT_ENOUGH_BREAK_ITEMS,
            guid,
          );
        }
      }
      if (!money || money.count < stage.currencyCount) {
        throw new CardBreakError(
          "insufficient_money",
          CARD_ERROR_NOT_ENOUGH_BREAK_GOLD,
          guid,
        );
      }
      money.count -= stage.currencyCount;
      card.breakLevel = stage.breakLevel;
      const breakEvents: DomainEvent[] = [
        {
          type: "card.progressed",
          guid,
          level: card.enhanceLevel,
          breakLevel: card.breakLevel,
        },
      ];
      if (reconcileMaximumFightPower(player)) {
        breakEvents.push({ type: "fight_power.changed", value: player.fightPower });
      }
      // Card limit breaks (type 28).
      breakEvents.push({ type: "mission.counted", counts: { "28": 1 } });
      this.#activities.dispatch(player, breakEvents);
      const snapshot = structuredClone(player);
      result = {
        player: snapshot,
        card: snapshot.inventory.find((entry) => entry.guid === guid)!,
        consumedItems: snapshot.inventory.filter((entry) =>
          consumedGuids.has(entry.guid),
        ),
        coinCost: stage.currencyCount,
        updatedMoney: snapshot.money.filter((entry) => entry.id === stage.currencyId),
      };
    });
    if (!result) throw new CardBreakError("not_committed", CARD_ERROR_GENERIC, guid);
    this.#logger.info("player.card.break", {
      account,
      guid,
      breakLevel: result.card.breakLevel,
      coinCost: result.coinCost,
    });
    return result;
  }

  /**
   * LuaCall 8 Card_Refit: refit step `step` of a card, with the checks of
   * UI_CardMain:RefreshRefitInfo (card-refit-data.ts). A refusal changes nothing.
   */
  async refitCard(
    account: string,
    guid: number,
    step: number,
    now = Date.now(),
  ): Promise<CardRefitResult> {
    let result: CardRefitResult | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileInventoryLockState(player);
      const card = player.inventory.find(
        (entry) => entry.guid === guid && entry.count > 0 && isCharacterCard(entry),
      );
      if (!card) throw new CardRefitError("card_not_owned", guid);
      const row = CardRefitCatalog.loadDefault().row(card, Math.floor(now / 1_000));
      if (!row) throw new CardRefitError("not_refittable", guid);
      const done = card.refitNum ?? 0;
      const stage = row.steps[done];
      if (!stage) throw new CardRefitError("maximum_refit", guid);
      if (step !== done + 1) throw new CardRefitError("wrong_step", guid);
      if ((card.syncRate ?? 0) < stage.requiredSync) {
        throw new CardRefitError("insufficient_sync", guid);
      }
      if (stage.missionId > 0) {
        // The client checks the stored task value; bring it up to date first.
        const config = ActivityAchievementCatalog.loadDefault().achievement(
          ACTIVITY_ACHIEVEMENT_TASK_GROUP,
          stage.missionId,
        );
        const value = config
          ? projectAchievementProgress(player, config, playerAchievementSources(player))
          : 0;
        if (!config || achievementProgress(value) < requiredAchievementCount(config)) {
          throw new CardRefitError("mission_not_done", guid);
        }
      }
      const consumedGuids = new Set<number>();
      for (const need of stage.items) {
        let remaining = need.count;
        for (const item of player.inventory) {
          if (remaining === 0) break;
          if (
            item.count <= 0 ||
            item.lockOn === 1 ||
            item.genre !== need.genre ||
            item.detail !== need.detail ||
            item.particular !== need.particular ||
            item.templateLevel !== need.templateLevel
          ) {
            continue;
          }
          const taken = Math.min(item.count, remaining);
          item.count -= taken;
          remaining -= taken;
          consumedGuids.add(item.guid);
        }
        if (remaining > 0) throw new CardRefitError("insufficient_items", guid);
      }
      const money = player.money.find((entry) => entry.id === stage.currencyId);
      if (stage.currencyCount > 0) {
        if (!money || money.count < stage.currencyCount) {
          throw new CardRefitError("insufficient_money", guid);
        }
        money.count -= stage.currencyCount;
      }
      card.refitNum = stage.step;
      if (stage.step === row.steps.length) {
        // CardCommon:HasRefitMax: the album keeps the refitted art.
        const mark = refitCollectionTask(card);
        if (mark) {
          player.taskValues[mark.taskId] =
            (player.taskValues[mark.taskId] ?? 0) | mark.mask;
        }
      }
      // Card refits (type 171).
      const refitEvents: DomainEvent[] = [
        { type: "mission.counted", counts: { "171": 1 } },
      ];
      if (reconcileMaximumFightPower(player)) {
        refitEvents.push({ type: "fight_power.changed", value: player.fightPower });
      }
      this.#activities.dispatch(player, refitEvents);
      const snapshot = structuredClone(player);
      result = {
        player: snapshot,
        card: snapshot.inventory.find((entry) => entry.guid === guid)!,
        consumedItems: snapshot.inventory.filter((entry) =>
          consumedGuids.has(entry.guid),
        ),
        coinCost: stage.currencyCount,
        updatedMoney: snapshot.money.filter((entry) => entry.id === stage.currencyId),
      };
    });
    if (!result) throw new CardRefitError("not_committed", guid);
    this.#logger.info("player.card.refit", {
      account,
      guid,
      refitNum: result.card.refitNum,
      syncRate: result.card.syncRate ?? 0,
      coinCost: result.coinCost,
    });
    return result;
  }

  async enhanceWeapon(
    account: string,
    guid: number,
    materials: readonly WeaponEnhancementMaterial[],
    rarityOf: (gdpl: Gdpl) => number | null,
  ): Promise<WeaponEnhancementResult> {
    let player: Player | undefined;
    let enhancedWeapon: InventoryItemState | undefined;
    let addedExperience = 0;
    let coinCost = 0;
    const consumedItemGuids = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      enhancedWeapon = player.inventory.find(
        (entry) => entry.guid === guid && entry.count > 0 && isWeapon(entry),
      );
      if (!enhancedWeapon) throw new Error(`Unknown weapon: ${guid}`);

      const targetRarity = weaponRarityOf(
        [
          enhancedWeapon.genre,
          enhancedWeapon.detail,
          enhancedWeapon.particular,
          enhancedWeapon.templateLevel,
        ],
        rarityOf,
      );
      if (!targetRarity) throw new Error(`Unknown weapon rarity: ${guid}`);
      const maximumLevel = weaponMaximumLevel(targetRarity, enhancedWeapon.breakLevel);
      if (enhancedWeapon.enhanceLevel >= maximumLevel) {
        throw new Error(`Weapon is already at its level cap: ${guid}`);
      }

      const equippedWeapons = new Set(
        player.formations.flatMap(({ fightCards }) =>
          fightCards.map(({ weaponGuid }) => weaponGuid),
        ),
      );
      const evaluatedMaterials: Array<{
        item: InventoryItemState;
        count: number;
        experience: number;
        cost: number;
      }> = [];
      for (const material of materials) {
        const item = player.inventory.find(
          (candidate) => candidate.guid === material.guid,
        );
        if (!item || item.guid === guid || item.count < material.count) {
          throw new Error(`Invalid weapon enhancement material: ${material.guid}`);
        }

        if (isWeapon(item)) {
          if (
            material.count !== 1 ||
            item.lockOn === 1 ||
            equippedWeapons.has(item.guid)
          ) {
            throw new Error(`Weapon cannot be consumed: ${material.guid}`);
          }
          const rarity = weaponRarityOf(
            [item.genre, item.detail, item.particular, item.templateLevel],
            rarityOf,
          );
          const value = rarity
            ? sacrificedWeaponValue(item.enhanceLevel, rarity)
            : null;
          if (!value) throw new Error(`Unknown donor weapon: ${material.guid}`);
          evaluatedMaterials.push({
            item,
            count: 1,
            experience: value.experience,
            cost: value.coinCost,
          });
          addedExperience += value.experience;
          coinCost += value.coinCost;
          continue;
        }

        const definition = weaponExperienceMaterial(item);
        if (!definition) {
          throw new Error(`Unsupported weapon material: ${material.guid}`);
        }
        evaluatedMaterials.push({
          item,
          count: material.count,
          experience: definition.experience * material.count,
          cost: definition.coinCost * material.count,
        });
        addedExperience += definition.experience * material.count;
        coinCost += definition.coinCost * material.count;
      }

      const gold = player.money.find(({ id }) => id === MONEY_GOLD);
      const availableGold = gold?.count ?? 0;
      if (availableGold < coinCost) {
        throw new InsufficientGoldError(coinCost, availableGold);
      }
      for (const material of evaluatedMaterials) {
        material.item.count -= material.count;
        consumedItemGuids.add(material.item.guid);
      }
      if (gold) gold.count -= coinCost;

      const enhanced = addWeaponExperience(
        enhancedWeapon.enhanceLevel,
        enhancedWeapon.enhanceExp,
        addedExperience,
        maximumLevel,
      );
      enhancedWeapon.enhanceLevel = enhanced.level;
      enhancedWeapon.enhanceExp = enhanced.experience;
      const events: DomainEvent[] = [
        {
          type: "weapon.enhanced",
          guid,
          level: enhancedWeapon.enhanceLevel,
        },
      ];
      if (reconcileMaximumFightPower(player)) {
        events.push({ type: "fight_power.changed", value: player.fightPower });
      }
      this.#activities.dispatch(player, events);
      incrementDailyMissionProgress(player, 107);
    });
    if (!player || !enhancedWeapon) {
      throw new Error(`Failed to enhance weapon: ${guid}`);
    }

    this.#logger.info("player.weapon.enhanced", {
      account,
      guid,
      addedExperience,
      coinCost,
      level: enhancedWeapon.enhanceLevel,
      experience: enhancedWeapon.enhanceExp,
    });
    const snapshot = structuredClone(player);
    const weapon = snapshot.inventory.find(
      (candidate) => candidate.guid === guid && isWeapon(candidate),
    );
    if (!weapon) throw new Error(`Enhanced weapon disappeared: ${guid}`);
    return {
      player: snapshot,
      weapon,
      consumedItems: snapshot.inventory.filter(({ guid: itemGuid }) =>
        consumedItemGuids.has(itemGuid),
      ),
      addedExperience,
      coinCost,
      updatedMoney: snapshot.money.filter(({ id }) => id === MONEY_GOLD),
    };
  }

  async breakthroughWeapon(
    account: string,
    guid: number,
    materials: readonly WeaponEnhancementMaterial[],
  ): Promise<Omit<WeaponEnhancementResult, "addedExperience">> {
    if (
      !Number.isSafeInteger(guid) ||
      guid <= 0 ||
      materials.length === 0 ||
      materials.length > 4 ||
      new Set(materials.map((item) => item.guid)).size !== materials.length ||
      materials.some(
        (item) =>
          !Number.isSafeInteger(item.guid) ||
          item.guid <= 0 ||
          !Number.isSafeInteger(item.count) ||
          item.count <= 0,
      )
    )
      throw new WeaponBreakthroughError("invalid_request", guid);
    let result: Omit<WeaponEnhancementResult, "addedExperience"> | undefined;
    await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new WeaponBreakthroughError("unknown_account", guid);
      reconcileInventoryLockState(player);
      const weapon = player.inventory.find(
        (item) => item.guid === guid && item.count > 0 && isWeapon(item),
      );
      if (!weapon) throw new WeaponBreakthroughError("weapon_not_owned", guid);
      const rarity = weaponRarityOf([
        weapon.genre,
        weapon.detail,
        weapon.particular,
        weapon.templateLevel,
      ]);
      const stage =
        rarity === null
          ? null
          : WeaponBreakthroughCatalog.loadDefault().stage(
              rarity,
              weapon.breakLevel + 1,
            );
      if (!stage) throw new WeaponBreakthroughError("maximum_breakthrough", guid);
      if (materials.reduce((sum, item) => sum + item.count, 0) !== stage.materialCount)
        throw new WeaponBreakthroughError("invalid_material_count", guid);
      const equipped = new Set(
        player.formations.flatMap((formation) =>
          formation.fightCards.map((card) => card.weaponGuid),
        ),
      );
      const donors = materials.map((material) => {
        const donor = player.inventory.find((item) => item.guid === material.guid);
        if (
          !donor ||
          donor.guid === guid ||
          donor.count < material.count ||
          !isWeaponBreakthroughMaterial(weapon, donor, rarity!)
        )
          throw new WeaponBreakthroughError("invalid_material", material.guid);
        if (donor.lockOn === 1)
          throw new WeaponBreakthroughError("weapon_locked", material.guid);
        if (equipped.has(donor.guid))
          throw new WeaponBreakthroughError("weapon_equipped", material.guid);
        return { donor, count: material.count };
      });
      const money = player.money.find((entry) => entry.id === stage.currencyId);
      if (!money || money.count < stage.currencyCount)
        throw new WeaponBreakthroughError("insufficient_money", guid);
      for (const { donor, count } of donors) donor.count -= count;
      money.count -= stage.currencyCount;
      weapon.breakLevel = stage.breakLevel;
      const breakEvents: DomainEvent[] = [
        { type: "weapon.broken", guid, breakLevel: weapon.breakLevel },
      ];
      if (reconcileMaximumFightPower(player))
        breakEvents.push({ type: "fight_power.changed", value: player.fightPower });
      this.#activities.dispatch(player, breakEvents);
      const snapshot = structuredClone(player);
      result = {
        player: snapshot,
        weapon: snapshot.inventory.find((item) => item.guid === guid)!,
        consumedItems: snapshot.inventory.filter((item) =>
          materials.some((material) => material.guid === item.guid),
        ),
        coinCost: stage.currencyCount,
        updatedMoney: snapshot.money.filter((entry) => entry.id === stage.currencyId),
      };
    });
    if (!result) throw new WeaponBreakthroughError("not_committed", guid);
    this.#logger.info("player.weapon.breakthrough", {
      account,
      guid,
      breakLevel: result.weapon.breakLevel,
      coinCost: result.coinCost,
    });
    return result;
  }

  /** WeaponLogicMsg nCmd 4 (select null) and nCmd 5 (select 1 or 2). Throws WeaponCalibrationError. */
  async calibrateWeapon(
    account: string,
    guid: number,
    select: number | null,
    draw?: (max: number) => number,
  ) {
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const changes =
        select === null
          ? startWeaponCalibration(player, guid, draw)
          : chooseWeaponCalibration(player, guid, select);
      const snapshot = structuredClone(player);
      return {
        player: snapshot,
        weapon: snapshot.inventory.find((item) => item.guid === guid)!,
        updatedItems: snapshot.inventory.filter((item) =>
          changes.itemGuids.has(item.guid),
        ),
        updatedMoney: snapshot.money.filter((entry) => changes.moneyIds.has(entry.id)),
      };
    });
  }

  async handleRuneRequest(
    account: string,
    command: number,
    parameters: unknown,
    random = Math.random,
  ) {
    const request = parseRuneRequest(command, parameters);
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const changes = mutateRune(player, request, random);
      const runeEvents: DomainEvent[] = [];
      if (reconcileMaximumFightPower(player))
        runeEvents.push({ type: "fight_power.changed", value: player.fightPower });
      // Module calibration (Rune_Enhance, 31: type 161) and breakthrough (Rune_Break, 35: type 162);
      // the module level missions (160, 199) read the runes themselves.
      if (command === 31 || command === 35)
        runeEvents.push({
          type: "mission.counted",
          counts: { [command === 31 ? "161" : "162"]: 1 },
        });
      this.#activities.dispatch(player, runeEvents);
      const snapshot = structuredClone(player);
      return {
        player: snapshot,
        rune: snapshot.inventory.find((item) => item.guid === changes.runeGuid)!,
        updatedItems: snapshot.inventory.filter((item) =>
          changes.itemGuids.has(item.guid),
        ),
        updatedMoney: snapshot.money.filter((entry) => changes.moneyIds.has(entry.id)),
      };
    });
  }

  /**
   * Sets the title of a saved team (LuaCall 24 Formation_Change_Name).
   * Returns null when the player has no team with this id.
   */
  async renameFormation(
    account: string,
    formationId: number,
    title: string,
  ): Promise<{ player: Player; formation: FormationState } | null> {
    let player: Player | undefined;
    let formation: FormationState | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      formation = player.formations.find(({ id }) => id === formationId);
      if (formation) formation.title = title;
    });
    if (!player || !formation) return null;
    this.#logger.info("player.formation.renamed", { account, formationId, title });
    return { player: structuredClone(player), formation: structuredClone(formation) };
  }

  async updateFormation(account: string, formation: FormationState): Promise<Player> {
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);

      // Consumed equipment remains as count-zero tombstones for item updates;
      // it no longer establishes ownership for a new formation request.
      const activeInventory = player.inventory.filter((item) => item.count > 0);
      const ownedCards = new Set(
        activeInventory.filter(isCharacterCard).map(({ guid }) => guid),
      );
      const ownedInventory = new Set(activeInventory.map(({ guid }) => guid));
      const inventory = new Map(activeInventory.map((item) => [item.guid, item]));
      const runeCatalog = runeTemplateCatalog();
      for (const fightCard of formation.fightCards) {
        fightCard.runeItemGuids = Array.from(
          { length: RUNE_SLOT_COUNT },
          (_, index) => fightCard.runeItemGuids[index] ?? 0,
        );
        const referencedCards = [
          fightCard.mainCardGuid,
          fightCard.usedCardGuid,
          ...fightCard.secondaryCardGuids,
        ].filter((guid) => guid > 0);
        if (referencedCards.some((guid) => !ownedCards.has(guid))) {
          throw new Error(`Formation ${formation.id} references an unknown card`);
        }
        const referencedEquipment = [
          fightCard.weaponGuid,
          ...fightCard.runeItemGuids,
        ].filter((guid) => guid > 0);
        if (referencedEquipment.some((guid) => !ownedInventory.has(guid))) {
          throw new Error(`Formation ${formation.id} references unknown equipment`);
        }
        const weapon = inventory.get(fightCard.weaponGuid);
        if (weapon && weapon.genre !== 2) {
          throw new Error(`Formation ${formation.id} weapon slot is not a weapon`);
        }
        for (let slot = 0; slot < RUNE_SLOT_COUNT; slot += 1) {
          const guid = fightCard.runeItemGuids[slot]!;
          if (guid === 0) continue;
          const rune = inventory.get(guid);
          if (!rune || !runeCatalog.acceptsSlot(rune, slot)) {
            throw new Error(
              `Formation ${formation.id} rune ${guid} is incompatible with slot ${slot}`,
            );
          }
        }
      }

      const index = player.formations.findIndex(({ id }) => id === formation.id);
      if (index >= 0) {
        player.formations[index] = structuredClone(formation);
      } else {
        player.formations.push(structuredClone(formation));
      }
      const events: DomainEvent[] = [
        {
          type: "formation.updated",
          formationId: formation.id,
          hasEquippedWeapon: formation.fightCards.some(
            ({ weaponGuid }) => weaponGuid > 0,
          ),
        },
      ];
      if (reconcileMaximumFightPower(player)) {
        events.push({ type: "fight_power.changed", value: player.fightPower });
      }
      this.#activities.dispatch(player, events);
    });
    this.#logger.info("player.formation.updated", {
      account,
      formationId: formation.id,
    });
    if (!player) throw new Error(`Failed to update player formation: ${account}`);
    return structuredClone(player);
  }

  async updatePhoneMoments(
    account: string,
    topicId: number,
    selectionId: number,
    now = Date.now(),
  ) {
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const definition = applyMomentSelection(player.phone, topicId, selectionId, now);
      if (!definition) throw new MomentSelectionError();

      const girl = player.girls.find(({ girlId }) => girlId === definition.initiator);
      const amount = definition.awards[selectionId - 1] ?? 0;
      const affection =
        girl && amount > 0
          ? addGirlAffection(girl.girlId, girl.level, girl.exp, amount)
          : null;
      if (girl && affection) {
        girl.level = affection.newLevel;
        girl.exp = affection.newExperience;
        unlockGirlLevelSecrets(
          player,
          girl.girlId,
          affection.oldLevel,
          affection.newLevel,
        );
        reconcileGirlFetterUnlocks(player, girl.girlId);
        this.#activities.dispatch(
          player,
          [{ type: "girl.affection_changed", girlId: girl.girlId, level: girl.level }],
          now,
        );
      }
      return {
        player: structuredClone(player),
        initiator: definition.initiator,
        updatedGirl: affection && girl ? structuredClone(girl) : null,
        affection,
      };
    });
  }

  async choosePhoneLetterReply(
    account: string,
    topicId: number,
    selectionId: number,
  ): Promise<{ player: Player; replyId: number | null }> {
    const result = await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const letter = player.phone?.letters.find((entry) => entry.topicId === topicId);
      const definition = getPhoneLetterDefinition(topicId);
      const replyId =
        letter && definition
          ? makePhoneReplyId(definition, selectionId, letter.replyIds)
          : null;
      if (letter && replyId !== null) letter.replyIds.push(replyId);
      return { player, replyId };
    });
    return structuredClone(result);
  }

  async setPhoneLetterTitle(
    account: string,
    initiator: number,
    title: string,
  ): Promise<{ player: Player; title: string } | null> {
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (
        initiator === 111 ||
        !player.phone?.letters.some((letter) => letter.initiator === initiator)
      )
        return null;
      const displayTitle =
        title === "ClearLetterTitle" ? "" : title.trim().slice(0, 64);
      const titles = (player.phone.letterTitles ??= {});
      if (displayTitle) titles[String(initiator)] = displayTitle;
      else delete titles[String(initiator)];
      return { player: structuredClone(player), title: displayTitle };
    });
  }

  async claimPhoneLetterAward(
    account: string,
    topicId: number,
  ): Promise<{
    player: Player;
    affection?: GirlAffectionGain;
    girl?: GirlState;
  } | null> {
    const result = await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const letter = player.phone?.letters.find((entry) => entry.topicId === topicId);
      const definition = getPhoneLetterDefinition(topicId);
      if (!letter || !definition || !isPhoneLetterComplete(letter)) return null;
      if (letter.awardClaimed) return { player };

      letter.awardClaimed = true;
      const girl = player.girls.find((entry) => entry.girlId === definition.initiator);
      const exp = phoneLetterAffection(definition, letter.replyIds);
      if (!girl || exp === 0) return { player };
      const affection = addGirlAffection(girl.girlId, girl.level, girl.exp, exp);
      if (!affection) return { player };
      girl.exp = affection.newExperience;
      girl.level = affection.newLevel;
      unlockGirlLevelSecrets(
        player,
        girl.girlId,
        affection.oldLevel,
        affection.newLevel,
      );
      reconcileGirlFetterUnlocks(player, girl.girlId);
      this.#activities.dispatch(player, [
        { type: "girl.affection_changed", girlId: girl.girlId, level: girl.level },
      ]);
      return { player, affection, girl };
    });
    return structuredClone(result);
  }

  async deliverPhoneLetter(
    account: string,
    topicId: number,
  ): Promise<{ player: Player; added: boolean }> {
    const result = await this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      player.phone ??= makeInitialPhoneState();
      return {
        player,
        added: reconcilePhoneLetters(player.phone, [topicId], Date.now()).length !== 0,
      };
    });
    return structuredClone(result);
  }

  async replyToPhoneLetter(
    account: string,
    topicId: number,
    replyId: number,
  ): Promise<Player> {
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const letter = player.phone.letters.find(
        (candidate) => candidate.topicId === topicId,
      );
      if (letter && !letter.replyIds.includes(replyId)) {
        letter.replyIds.push(replyId);
      }
    });
    if (!player) throw new Error(`Failed to reply to phone letter: ${account}`);
    return structuredClone(player);
  }

  async removePhoneLetter(account: string, topicId: number): Promise<Player> {
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const phone = player.phone;
      const letter = phone?.letters.find((entry) => entry.topicId === topicId);
      if (!letter) return;
      (phone.deletedLetterTopicIds ??= []).push(topicId);
      if (isPhoneLetterComplete(letter))
        (phone.completedDeletedLetterTopicIds ??= []).push(topicId);
      phone.letters = phone.letters.filter((entry) => entry !== letter);
      if (!phone.letters.some((entry) => entry.initiator === letter.initiator))
        delete phone.letterTitles?.[String(letter.initiator)];
    });
    if (!player) throw new Error(`Failed to remove phone letter: ${account}`);
    return structuredClone(player);
  }

  async addPhoneLetter(
    account: string,
    letter: Omit<PhoneLetterState, "createTime" | "replyIds">,
  ): Promise<Player> {
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      if (
        !player.phone.letters.some((candidate) => candidate.topicId === letter.topicId)
      ) {
        player.phone.letters.push({
          ...letter,
          createTime: unixTime(),
          replyIds: [],
        });
      }
    });
    if (!player) throw new Error(`Failed to add phone letter: ${account}`);
    return structuredClone(player);
  }

  async claimChapterStarAward(
    account: string,
    chapter: number,
    difficulty: number,
    position: number,
  ): Promise<ChapterStarAwardResult> {
    const reward = chapterStarAward(chapter, difficulty, position);
    if (!reward) throw new ChapterStarAwardError("unknown_award");

    let player: Player | undefined;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileChapterStarTaskValues(player);

      const taskId = String(makeChapterStarTaskId(chapter, difficulty));
      const taskValue = player.taskValues[taskId] ?? 0;
      if (hasClaimedChapterStarAward(taskValue, position)) {
        throw new ChapterStarAwardError("already_claimed");
      }
      if (chapterStarTaskProgress(taskValue) < reward.requiredStars) {
        throw new ChapterStarAwardError("not_completed");
      }

      player.taskValues[taskId] = markChapterStarAwardClaimed(taskValue, position);
      grantAwards(player, reward.awards, updatedItemGuids, updatedMoneyIds);
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
      this.#activities.reconcile(player);
    });
    if (!player) throw new Error(`Failed to claim chapter star award: ${account}`);

    const snapshot = structuredClone(player);
    this.#logger.info("player.chapter_star_award.claimed", {
      account,
      chapter,
      difficulty,
      position,
      awards: reward.awards,
    });
    return {
      player: snapshot,
      awards: reward.awards,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
    };
  }

  async syncVigourRecovery(
    account: string,
    now = Date.now(),
  ): Promise<{
    player: Player;
    recoveredVigour: number;
    taskChanged: boolean;
    updatedMoney: MoneyState[];
  }> {
    const snapshot = this.get(account);
    if (!snapshot) throw new Error(`Unknown player account: ${account}`);
    const probe = reconcileVigourRecovery(
      {
        level: snapshot.level,
        money: snapshot.money.map((entry) => ({ ...entry })),
        taskValues: { ...snapshot.taskValues },
      },
      MONEY_VIGOUR,
      now,
    );
    if (probe.recoveredVigour === 0 && !probe.taskChanged) {
      return {
        player: snapshot,
        recoveredVigour: 0,
        taskChanged: false,
        updatedMoney: [],
      };
    }
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const update = reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      const updated = structuredClone(player);
      const updatedMoney =
        update.recoveredVigour > 0
          ? updated.money.filter(({ id }) => id === MONEY_VIGOUR)
          : [];
      return {
        player: updated,
        recoveredVigour: update.recoveredVigour,
        taskChanged: update.taskChanged,
        updatedMoney,
      };
    });
  }

  async useEnergyItem(
    account: string,
    guid: number,
    now = Date.now(),
  ): Promise<{
    error: number;
    addedVigour: number;
    player: Player;
    updatedItems: InventoryEntryState[];
    updatedMoney: MoneyState[];
    taskChanged: boolean;
  } | null> {
    if (!Number.isSafeInteger(guid) || guid <= 0) return null;
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const item = player.inventory.find(
        (candidate) =>
          candidate.guid === guid &&
          candidate.count > 0 &&
          candidate.genre === 10 &&
          candidate.detail === 1 &&
          candidate.particular === 1,
      );
      if (!item) return null;
      const gain = ENERGY_ITEM_VIGOUR_BY_LEVEL[item.templateLevel];
      if (!gain) return null;

      const beforeRecovery = reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      let vigour = player.money.find(({ id }) => id === MONEY_VIGOUR);
      if (!vigour) {
        vigour = { id: MONEY_VIGOUR, count: 0 };
        player.money.push(vigour);
      }
      const addedVigour = Math.min(gain, Math.max(0, MAX_VIGOUR - vigour.count));
      if (addedVigour <= 0) {
        const snapshot = structuredClone(player);
        return {
          error: MONEY_EXCHANGE_ERROR_VIGOUR_MAX,
          addedVigour: 0,
          player: snapshot,
          updatedItems: [],
          updatedMoney:
            beforeRecovery.recoveredVigour > 0
              ? snapshot.money.filter(({ id }) => id === MONEY_VIGOUR)
              : [],
          taskChanged: beforeRecovery.taskChanged,
        };
      }

      item.count -= 1;
      vigour.count += addedVigour;
      const afterRecovery = reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      const snapshot = structuredClone(player);
      return {
        error: MONEY_EXCHANGE_ERROR_NONE,
        addedVigour,
        player: snapshot,
        updatedItems: snapshot.inventory.filter(
          (candidate) => candidate.guid === item.guid,
        ),
        updatedMoney: snapshot.money.filter(({ id }) => id === MONEY_VIGOUR),
        taskChanged: beforeRecovery.taskChanged || afterRecovery.taskChanged,
      };
    });
  }

  async exchangeMoney(
    account: string,
    type: number,
    count: number,
    now = Date.now(),
  ): Promise<{
    error: number;
    player: Player;
    updatedMoney: MoneyState[];
    taskChanged: boolean;
  }> {
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const activityTasksChanged = reconcileEnergyActivity(player, now);
      const beforeRecovery = reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      const updatedMoneyIds = new Set<number>();
      if (beforeRecovery.recoveredVigour > 0) updatedMoneyIds.add(MONEY_VIGOUR);
      let taskChanged = activityTasksChanged || beforeRecovery.taskChanged;

      const finish = (error: number) => {
        const snapshot = structuredClone(player);
        return {
          error,
          player: snapshot,
          updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
          taskChanged,
        };
      };

      if (!Number.isSafeInteger(count) || count <= 0) {
        return finish(MONEY_EXCHANGE_ERROR_INVALID);
      }

      if (type === MONEY_VIGOUR || type === MONEY_GOLD) {
        const isVigour = type === MONEY_VIGOUR;
        const tiers = isVigour ? ENERGY_EXCHANGE_TIERS : GOLD_EXCHANGE_TIERS;
        const countTaskKey = String(
          isVigour ? ENERGY_EXCHANGE_COUNT_TASK_ID : GOLD_EXCHANGE_COUNT_TASK_ID,
        );
        const used = Math.max(0, player.taskValues[countTaskKey] ?? 0);
        if (used + count > tiers.length) {
          return finish(MONEY_EXCHANGE_ERROR_NO_TIMES);
        }
        let totalCost = 0;
        let totalGain = 0;
        for (let step = used; step < used + count; step += 1) {
          totalCost += tiers[step]!.cost;
          totalGain += tiers[step]!.gain;
        }
        let targetMoney = player.money.find(({ id }) => id === type);
        const currentAmount = targetMoney?.count ?? 0;
        const cap = isVigour ? MAX_VIGOUR : MAX_GOLD;
        if (currentAmount + totalGain > cap) {
          return finish(
            isVigour ? MONEY_EXCHANGE_ERROR_VIGOUR_MAX : MONEY_EXCHANGE_ERROR_GOLD_MAX,
          );
        }
        try {
          deductShopMoney(player, MONEY_DIAMOND, totalCost, updatedMoneyIds);
        } catch (error) {
          if (error instanceof ShopError && error.reason === "insufficient_funds") {
            return finish(MONEY_EXCHANGE_ERROR_NOT_ENOUGH_DIAMOND);
          }
          throw error;
        }
        if (!targetMoney) {
          targetMoney = { id: type, count: 0 };
          player.money.push(targetMoney);
        }
        targetMoney.count += totalGain;
        updatedMoneyIds.add(type);
        player.taskValues[countTaskKey] = used + count;
        taskChanged = true;
        if (isVigour) {
          const afterRecovery = reconcileVigourRecovery(player, MONEY_VIGOUR, now);
          taskChanged ||= afterRecovery.taskChanged;
        }
        return finish(MONEY_EXCHANGE_ERROR_NONE);
      }

      if (type === MONEY_RIKI_COIN) {
        const coffeeCost = 1_000 * count;
        const rikiGain = 5 * count;
        try {
          deductShopMoney(player, MONEY_COFFEE_COIN, coffeeCost, updatedMoneyIds);
        } catch (error) {
          if (error instanceof ShopError && error.reason === "insufficient_funds") {
            return finish(MONEY_EXCHANGE_ERROR_INVALID);
          }
          throw error;
        }
        let riki = player.money.find(({ id }) => id === MONEY_RIKI_COIN);
        if (!riki) {
          riki = { id: MONEY_RIKI_COIN, count: 0 };
          player.money.push(riki);
        }
        riki.count += rikiGain;
        updatedMoneyIds.add(MONEY_RIKI_COIN);
        return finish(MONEY_EXCHANGE_ERROR_NONE);
      }

      return finish(MONEY_EXCHANGE_ERROR_INVALID);
    });
  }

  async chargeLevelVigour(
    account: string,
    energyCost: number,
    now = Date.now(),
  ): Promise<Player> {
    if (!Number.isSafeInteger(energyCost) || energyCost < 0) {
      throw new Error(`Invalid level energy cost: ${energyCost}`);
    }

    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      const vigour = player.money.find(({ id }) => id === MONEY_VIGOUR);
      const available = vigour?.count ?? 0;
      if (available < energyCost) {
        throw new InsufficientVigourError(energyCost, available);
      }
      if (vigour) {
        vigour.count -= energyCost;
      } else {
        player.money.push({ id: MONEY_VIGOUR, count: -energyCost });
      }
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      incrementDailyMissionProgress(player, 109, energyCost);
      if (energyCost > 0)
        this.#activities.dispatch(player, [
          { type: "vigour.spent", amount: energyCost },
        ]);
      recordClubMissionProgress(player, CLUB_MISSION_VIGOUR, energyCost, Date.now());
    });
    this.#logger.info("player.level.vigour_charged", { account, energyCost });
    if (!player) throw new Error(`Failed to charge level vigour: ${account}`);
    return structuredClone(player);
  }

  async enterCoopSolo(
    account: string,
    id: number,
    diff: number,
    formationId: number,
    now = Date.now(),
  ): Promise<CoopSoloResult> {
    let player: Player | undefined;
    let error = 0;
    let tasksChanged = false;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      tasksChanged = reconcileCoopSoloDay(player, now);
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      const checked = checkCoopEnter(CoopSoloCatalog.loadDefault(), player, id, diff);
      if ("error" in checked) {
        error = checked.error;
        return;
      }
      // The team's main cards now, as chapter and bounty entries capture them
      // (gateway-server.ts): the pass counts them for the Oath.
      const cardGuids = promiseFightRoster(player, formationId);
      player.coopSolo!.run = {
        id,
        diff,
        formationId,
        startedAt: now,
        ...(cardGuids ? { cardGuids } : {}),
      };
    });
    if (!player) throw new Error(`Failed to enter co-op stage: ${account}`);
    return { error, player: structuredClone(player), tasksChanged };
  }

  async failCoopSolo(account: string, now = Date.now()): Promise<CoopSoloResult> {
    let player: Player | undefined;
    let tasksChanged = false;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      tasksChanged = reconcileCoopSoloDay(player, now);
      player.coopSolo!.run = null;
    });
    if (!player) throw new Error(`Failed to fail co-op stage: ${account}`);
    return { error: 0, player: structuredClone(player), tasksChanged };
  }

  async passCoopSolo(
    account: string,
    id: number,
    diff: number,
    formationId: number,
    random: () => number = Math.random,
    now = Date.now(),
    stats?: CoopSoloStats,
  ): Promise<CoopSoloResult> {
    let player: Player | undefined;
    let error = 0;
    let tasksChanged = false;
    let settlement: CoopSoloPassSettlement | undefined;
    let oathSkipped: string | undefined;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      tasksChanged = reconcileCoopSoloDay(player, now);
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      const catalog = CoopSoloCatalog.loadDefault();
      const run = player.coopSolo!.run;
      const level = catalog.get(id, diff);
      // No paid replay of a lost reply: a pass needs the run that Enter stored.
      if (!run || run.id !== id || run.diff !== diff || !level) {
        error = COOP_ERROR_NO_RUN;
        return;
      }
      // Vigour fell short since Enter (Enter checks it): no charge, no pay; the run
      // stays, the client shows the error with an empty result and ends the run.
      if (coopVigour(player) < level.vigour) {
        error = COOP_ERROR_VIGOUR;
        return;
      }
      player.coopSolo!.run = null;

      const energyCost = level.vigour;
      let vigour = player.money.find((money) => money.id === MONEY_VIGOUR);
      if (!vigour) {
        vigour = { id: MONEY_VIGOUR, count: 0 };
        player.money.push(vigour);
      }
      vigour.count -= energyCost;
      updatedMoneyIds.add(MONEY_VIGOUR);
      // Daily missions, as chapter and bounty clears count them: 109 spent vigour,
      // 101 one cleared stage ([INFER] a co-op clear counts like a chapter clear).
      incrementDailyMissionProgress(player, 101);
      incrementDailyMissionProgress(player, 109, energyCost);
      // Weekly club mission "spend vigour", as chapter and bounty clears count it.
      recordClubMissionProgress(player, CLUB_MISSION_VIGOUR, energyCost, now);

      const roll = rollCoopAwards(level, player, random);
      const awards = mergeAwards(roll.awards);
      grantAwards(player, awards, updatedItemGuids, updatedMoneyIds);
      if (roll.firstClear) player.taskValues[coopPassTaskId(id, diff)] = 1;
      // A stage of this week's online event also moves the event on (online-events-data.ts).
      reconcileOnlineEvents(player, now);
      // A daily mission counted below must not be reset by the dispatch after it.
      reconcileEventPageDailies(player, ActivityAchievementCatalog.loadDefault(), now);
      const onlineEvent = onlineEventCatalog().current(now);
      if (onlineEvent && onlineEventPass(player, onlineEvent, id, diff, awards)) {
        // Its mission page counts the clear (activity-achievement-data.ts onlineClearIncrement).
        const rescue =
          onlineEvent.type === ONLINE_TYPE_RESCUE
            ? rescueNodeOf(onlineEvent, id, diff)
            : undefined;
        const serverSeconds = Math.max(0, Math.round((now - run.startedAt) / 1000));
        if (onlineEvent.page > 0)
          countOnlineEventMissions(
            player,
            ActivityAchievementCatalog.loadDefault(),
            onlineEvent.page,
            {
              difficulty: diff,
              seconds: stats && stats.useTime > 0 ? stats.useTime : serverSeconds,
              kills: stats?.kills ?? 0,
              fainted: stats?.fainted ?? 0,
              knockedDown: stats?.knockedDown ?? 0,
              dashes: stats?.dashes ?? 0,
              revives: stats?.revives ?? 0,
              rescue: rescue ? { node: rescue.node, type: rescue.type } : null,
              points: coopEventScore(player, onlineEvent),
            },
          );
      }
      const bonusKey = coopBonusTaskId(id);
      if (roll.dailyApplied) {
        player.taskValues[bonusKey] = (player.taskValues[bonusKey] ?? 0) + 1;
      }
      const nextKey = coopDifficultyTaskId(id);
      player.taskValues[nextKey] = Math.max(
        player.taskValues[nextKey] ?? 0,
        Math.min(diff + 1, catalog.highestDifficulty(id)),
      );
      // Oath tasks of type PvpFight: "clear Coordinated Attack N times with her
      // Oath outfit in a main slot" (resources/pledge/tasks.txt 232, 831-833,
      // 632, 1132, 332, 1032; lvpara = [Id|Diff] of Pvp/Levels.txt, all -1|-1).
      // A solo clear is the only Coordinated Attack win this server settles.
      // The pass spends the run, so its start time names it once.
      if (run.cardGuids?.length) {
        try {
          promiseFightProgress(
            player,
            {
              kind: "pvp",
              runId: `coop-solo:${run.startedAt}:${run.id}:${run.diff}`,
              formationId: run.formationId,
              cardGuids: run.cardGuids,
              activityId: id,
              difficulty: diff,
            },
            now,
            PromiseCatalog.loadDefault(),
          );
        } catch (oathError) {
          // A card of the team left the inventory during the run: the clear
          // still pays, it does not count for the Oath.
          if (!(oathError instanceof PromiseOperationError)) throw oathError;
          oathSkipped = oathError.reason;
        }
      }

      const experienceUpdate = applyPlayerExperience(player, level.masterExp);
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      if (experienceUpdate.vigourRecovery > 0) updatedMoneyIds.add(MONEY_VIGOUR);
      // A won Coordinated Attack run is a co-op battle (type 104, "Complete any Co-op battle").
      const events: DomainEvent[] = [{ type: "mission.counted", counts: { "104": 1 } }];
      if (energyCost > 0) events.push({ type: "vigour.spent", amount: energyCost });
      if (experienceUpdate.levelsGained > 0)
        events.push({ type: "player.level_changed", level: player.level });
      this.#activities.dispatch(player, events, now);
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
      tasksChanged = true;
      settlement = {
        awards,
        masterExp: level.masterExp,
        // [INFER] Card experience is only reported, as the chapter reply does; every
        // row has CardExp 0, so no card gains it (addCardExperience is not wired here).
        cardExp: level.cardExp,
        firstClear: roll.firstClear,
        dailyApplied: roll.dailyApplied,
        bonusLeft: Math.max(0, level.times - (player.taskValues[bonusKey] ?? 0)),
        energyCost,
        updatedItems: [],
        updatedMoney: [],
        updatedGirls: [],
        experienceUpdate,
      };
    });
    if (!player) throw new Error(`Failed to pass co-op stage: ${account}`);
    const snapshot = structuredClone(player);
    if (!settlement) return { error, player: snapshot, tasksChanged };
    settlement.updatedItems = snapshot.inventory.filter(({ guid }) =>
      updatedItemGuids.has(guid),
    );
    settlement.updatedMoney = snapshot.money.filter(({ id: moneyId }) =>
      updatedMoneyIds.has(moneyId),
    );
    settlement.updatedGirls = snapshot.girls.filter(({ girlId }) =>
      updatedGirlIds.has(girlId),
    );
    this.#logger.info("player.coop_solo.passed", {
      account,
      id,
      diff,
      formationId,
      energyCost: settlement.energyCost,
      awards: settlement.awards,
      ...(oathSkipped ? { oathSkipped } : {}),
    });
    return { error: 0, player: snapshot, tasksChanged: true, settlement };
  }

  async settleBounty(
    account: string,
    level: BountyLevelConfig,
    awards: readonly Award[],
    dailyBonusApplied: boolean,
    keyItem: BaseAward | null,
    promiseFight?: PromiseFightEvent,
    options: { runs?: number; dailyBonusCount?: number } = {},
  ): Promise<BountySettlement> {
    let player: Player | undefined;
    let experienceUpdate: PlayerExperienceUpdate | undefined;
    let energyCost = 0;
    // One fight can pay several clears (bounty-data.ts rollBountyRuns): every
    // cost and every counter below is the sum of `runs` single clears.
    const runs = Math.max(1, Math.floor(options.runs ?? 1));
    const dailyBonusCount = Math.min(
      runs,
      Math.max(0, Math.floor(options.dailyBonusCount ?? (dailyBonusApplied ? 1 : 0))),
    );
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      reconcileBounty(player);
      const now = Date.now();
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);

      // Clear by clear, as single fights in a row: each clear costs the vigour of
      // the level the player has then (half below 35) and then pays its exp,
      // whose level-ups refill vigour. Awards and counters do not touch either.
      const experienceUpdates: PlayerExperienceUpdate[] = [];
      for (let run = 0; run < runs; run += 1) {
        const runCost = effectiveBountyEnergyCost(level, player.level);
        let vigour = player.money.find(({ id }) => id === MONEY_VIGOUR);
        const available = vigour?.count ?? 0;
        if (available < runCost) {
          throw new InsufficientVigourError(
            energyCost + runCost,
            available + energyCost,
          );
        }
        if (!vigour) {
          vigour = { id: MONEY_VIGOUR, count: 0 };
          player.money.push(vigour);
        }
        vigour.count -= runCost;
        energyCost += runCost;
        experienceUpdates.push(applyPlayerExperience(player, level.masterExp));
      }
      updatedMoneyIds.add(MONEY_VIGOUR);
      // The team's refit cards gain sync from the vigour the clears cost.
      const syncedGuids = promiseFight
        ? raiseCardSync(player.inventory, promiseFight.cardGuids, energyCost)
        : [];
      for (const guid of syncedGuids) updatedItemGuids.add(guid);
      const runExperience = mergeExperienceUpdates(experienceUpdates);

      if (keyItem) {
        const [genre, detail, particular, templateLevel, keyCount] = keyItem;
        const count = keyCount * runs;
        const item = player.inventory.find(
          (candidate) =>
            !isInventoryInstance(candidate) &&
            candidate.genre === genre &&
            candidate.detail === detail &&
            candidate.particular === particular &&
            candidate.templateLevel === templateLevel &&
            candidate.count >= count,
        );
        if (!item) throw new BountySettlementError("key_not_owned");
        item.count -= count;
        updatedItemGuids.add(item.guid);
      }

      grantAwards(
        player,
        awards.map(([genre, detail, particular, levelValue, count]) => [
          genre,
          detail,
          particular,
          levelValue,
          count,
        ]),
        updatedItemGuids,
        updatedMoneyIds,
      );
      const passTaskId = String(makeBountyPassTaskId(level.activityId));
      player.taskValues[passTaskId] = Math.max(
        player.taskValues[passTaskId] ?? 0,
        level.difficulty,
      );
      const dailyTaskId = String(makeBountyDailyTaskId(level.eventType));
      if (dailyBonusCount > 0) {
        player.taskValues[dailyTaskId] = Math.max(
          0,
          (player.taskValues[dailyTaskId] ?? 0) - dailyBonusCount,
        );
      }
      const completionKey = `${level.activityId}:${level.difficulty}`;
      player.bounty!.completionCounts[completionKey] =
        (player.bounty!.completionCounts[completionKey] ?? 0) + runs;
      if (promiseFight)
        for (let run = 0; run < runs; run += 1)
          promiseFightProgress(
            player,
            run === 0
              ? promiseFight
              : { ...promiseFight, runId: `${promiseFight.runId}:${run}` },
            Date.now(),
            PromiseCatalog.loadDefault(),
          );
      incrementDailyMissionProgress(player, 101, runs);
      incrementDailyMissionProgress(player, 103, runs);
      incrementDailyMissionProgress(player, 109, energyCost);
      recordClubMissionProgress(player, CLUB_MISSION_BOUNTY, runs, Date.now());
      recordClubMissionProgress(player, CLUB_MISSION_VIGOUR, energyCost, Date.now());
      girlMissionFightProgress(player, promiseFight, now);

      experienceUpdate = runExperience;
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      if (experienceUpdate.vigourRecovery > 0) {
        updatedMoneyIds.add(MONEY_VIGOUR);
      }
      const bountyGirlIds = promiseFight
        ? cardGirlIds(player, promiseFight.cardGuids)
        : undefined;
      const bountyCards = promiseFight
        ? player.inventory
            .filter(
              (card) =>
                promiseFight.cardGuids.includes(card.guid) && isCharacterCard(card),
            )
            .map(({ genre, detail, particular, templateLevel, refitNum }) => ({
              genre,
              detail,
              particular,
              templateLevel,
              refitNum: refitNum ?? 0,
            }))
        : undefined;
      const bountyEvents: DomainEvent[] = Array.from({ length: runs }, () => ({
        type: "bounty.cleared" as const,
        activityId: level.activityId,
        difficulty: level.difficulty,
        ...(bountyGirlIds ? { girlIds: bountyGirlIds } : {}),
        ...(bountyCards ? { cards: bountyCards } : {}),
      }));
      if (energyCost > 0)
        bountyEvents.push({ type: "vigour.spent", amount: energyCost });
      if (experienceUpdate.levelsGained > 0)
        bountyEvents.push({ type: "player.level_changed", level: player.level });
      if (syncedGuids.length > 0 && reconcileMaximumFightPower(player))
        bountyEvents.push({ type: "fight_power.changed", value: player.fightPower });
      this.#activities.dispatch(player, bountyEvents);
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
    });
    if (!player || !experienceUpdate) {
      throw new Error(`Failed to settle bounty: ${account}`);
    }

    this.#logger.info("player.bounty.settled", {
      account,
      activityId: level.activityId,
      difficulty: level.difficulty,
      energyCost,
      dailyBonusApplied,
      runs,
      dailyBonusCount,
      awards,
      masterExp: level.masterExp * runs,
    });
    const snapshot = structuredClone(player);
    return {
      player: snapshot,
      energyCost,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
      experienceUpdate,
    };
  }

  /**
   * The past event towers: LuaCall 53-56, 61-63 and 176-178. A refusal leaves
   * the save unchanged and returns the client's error reply.
   */
  async handleEventTowerRequest(
    account: string,
    request: EventTowerRequest,
    options: { random?: (maxExclusive: number) => number } = {},
  ): Promise<EventTowerResult> {
    const catalog = EventTowerCatalog.loadDefault();
    const random = options.random ?? ((max: number) => randomInt(max));
    const readOnly =
      request.command === LUA_COMMAND_TOWER_GET ||
      request.command === LUA_COMMAND_SWIMWEAR_SERVER_SCORE;
    let player: Player | undefined;
    let outcome: TowerOutcome | undefined;
    try {
      if (readOnly) {
        player = this.#store.snapshot().players[account];
        if (!player) throw new Error(`Unknown player account: ${account}`);
        outcome = applyEventTowerRequest(player, request, catalog, random);
      } else {
        await this.#store.update((state) => {
          const draft = state.players[account];
          if (!draft) throw new Error(`Unknown player account: ${account}`);
          outcome = applyEventTowerRequest(draft, request, catalog, random);
          if (outcome.events?.length)
            this.#activities.dispatch(draft, outcome.events, Date.now());
          player = draft;
        });
      }
    } catch (error) {
      if (!(error instanceof EventTowerError)) throw error;
      const current = this.#store.snapshot().players[account];
      if (!current) throw new Error(`Unknown player account: ${account}`);
      this.#logger.warn("player.event_tower.rejected", {
        account,
        command: request.command,
        tower: request.towerId,
        reason: error.reason,
        code: error.code,
      });
      return {
        player: current,
        response: eventTowerErrorReply(request, error.code),
        updatedItems: [],
        updatedMoney: [],
        updatedGirls: [],
        experienceUpdate: null,
        rejected: { code: error.code, reason: error.reason },
      };
    }
    if (!player || !outcome)
      throw new Error(`Failed to handle event tower request: ${account}`);
    const snapshot = structuredClone(player);
    if (!readOnly)
      this.#logger.info("player.event_tower", {
        account,
        command: request.command,
        tower: request.towerId,
      });
    const { itemGuids, moneyIds, girlIds } = outcome;
    return {
      player: snapshot,
      response: outcome.response,
      updatedItems: snapshot.inventory.filter(({ guid }) => itemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => moneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => girlIds.has(girlId)),
      experienceUpdate: outcome.experience,
      rejected: null,
    };
  }

  /**
   * The node towers' partner (190 to 193, tower-pet-data.ts). A refusal is a reply
   * code, not an error: the client shows its message box for isok 2 to 6.
   */
  async handleTowerPetRequest(
    account: string,
    request: TowerPetRequest,
  ): Promise<TowerPetResult> {
    const catalog = TowerPetCatalog.loadDefault();
    let response: unknown = null;
    let updatedPets: TowerPet[] = [];
    let taskValuesChanged = false;
    const itemGuids = new Set<number>();
    let player: Player | undefined;
    await this.#store.update((state) => {
      const draft = state.players[account];
      if (!draft) throw new Error(`Unknown player account: ${account}`);
      player = draft;
      const pets = (draft.towerPets ??= []);
      if (request.command === LUA_COMMAND_PET_ADD) {
        // PetLogic:OnAddPet. The client never sends it (GetNewPet has no caller); it waits for no reply.
        if (!catalog.pets.has(request.template)) return;
        let pet = pets.find(({ template }) => template === request.template);
        if (!pet) {
          pet = createTowerPet(request.template, catalog);
          pets.push(pet);
        }
        if (request.taskId > 0) {
          const key = String((PET_TASK_GROUP << 16) | request.taskId);
          if (draft.taskValues[key] !== pet.guid) {
            draft.taskValues[key] = pet.guid;
            taskValuesChanged = true;
          }
        }
        updatedPets = [pet];
        return;
      }
      const pet = pets.find(({ guid }) => guid === request.guid);
      switch (request.command) {
        case LUA_COMMAND_PET_ADD_EXP: {
          if (!pet) {
            response = { isok: PET_REPLY.noItems };
            return;
          }
          const held = (item: readonly number[]): number =>
            draft.inventory
              .filter(
                (entry) =>
                  !isInventoryInstance(entry) &&
                  entry.genre === item[0] &&
                  entry.detail === item[1] &&
                  entry.particular === item[2] &&
                  entry.templateLevel === item[3],
              )
              .reduce((total, entry) => total + Math.max(0, entry.count), 0);
          const before = pet.level;
          const result = addTowerPetExp(pet, catalog, held);
          if (result.isok !== PET_REPLY.ok) {
            response = { isok: result.isok };
            return;
          }
          const taken = { itemGuids } as TowerOutcome;
          for (const { item, count } of result.used) {
            if (!takeTowerItem(draft, item, count, taken))
              throw new Error(`Pet experience items vanished: ${item.join("-")}`);
          }
          if (pet.level > before) updatedPets = [pet];
          response = {
            isok: PET_REPLY.ok,
            Level: pet.level,
            Exp: pet.exp,
            TalentPoint: pet.talent,
          };
          return;
        }
        case LUA_COMMAND_PET_CHANGE_WEAPON: {
          if (!pet) {
            response = { isok: PET_REPLY.weaponLocked, unlockLv: 0 };
            return;
          }
          const reply = changeTowerPetWeapon(pet, request.index, catalog);
          if (reply.isok === PET_REPLY.ok) updatedPets = [pet];
          response = reply;
          return;
        }
        case LUA_COMMAND_PET_UPGRADE_SKILL: {
          if (!pet) {
            response = { isok: PET_REPLY.skillMax };
            return;
          }
          const reply = upgradeTowerPetSkill(pet, request.skill, catalog);
          if (reply.isok === PET_REPLY.ok) updatedPets = [pet];
          response = reply;
          return;
        }
      }
    });
    if (!player) throw new Error(`Failed to handle tower pet request: ${account}`);
    const snapshot = structuredClone(player);
    this.#logger.info("player.tower_pet", {
      account,
      command: request.command,
      reply: (response as { isok?: number } | null)?.isok ?? null,
    });
    return {
      player: snapshot,
      response,
      updatedItems: snapshot.inventory.filter(({ guid }) => itemGuids.has(guid)),
      updatedPets: structuredClone(updatedPets),
      taskValuesChanged,
    };
  }

  /**
   * The named-field event towers (named-tower-data.ts): micro tower, armed
   * survey, mixed online, buff tower, linkage, second anniversary and boss
   * challenge. A refusal leaves the save unchanged and returns the client's
   * error reply.
   */
  async handleNamedTowerRequest(
    account: string,
    request: NamedTowerRequest,
    options: { random?: (maxExclusive: number) => number; now?: number } = {},
  ): Promise<EventTowerResult> {
    const catalog = NamedTowerCatalog.loadDefault();
    const now = options.now ?? Date.now();
    const random = options.random ?? ((max: number) => randomInt(max));
    const readOnly = namedTowerReadOnly(request);
    let player: Player | undefined;
    let outcome: TowerOutcome | undefined;
    try {
      if (readOnly) {
        player = this.#store.snapshot().players[account];
        if (!player) throw new Error(`Unknown player account: ${account}`);
        outcome = applyNamedTowerRequest(player, request, catalog, random, now);
      } else {
        await this.#store.update((state) => {
          const draft = state.players[account];
          if (!draft) throw new Error(`Unknown player account: ${account}`);
          outcome = applyNamedTowerRequest(draft, request, catalog, random, now);
          if (outcome.events?.length)
            this.#activities.dispatch(draft, outcome.events, Date.now());
          player = draft;
        });
      }
    } catch (error) {
      if (!(error instanceof EventTowerError)) throw error;
      const current = this.#store.snapshot().players[account];
      if (!current) throw new Error(`Unknown player account: ${account}`);
      this.#logger.warn("player.named_tower.rejected", {
        account,
        command: request.command,
        kind: request.kind,
        reason: error.reason,
        code: error.code,
      });
      return {
        player: current,
        response: namedTowerErrorReply(request, error.code),
        updatedItems: [],
        updatedMoney: [],
        updatedGirls: [],
        experienceUpdate: null,
        rejected: { code: error.code, reason: error.reason },
      };
    }
    if (!player || !outcome)
      throw new Error(`Failed to handle named tower request: ${account}`);
    const snapshot = structuredClone(player);
    if (!readOnly)
      this.#logger.info("player.named_tower", {
        account,
        command: request.command,
        kind: request.kind,
      });
    const { itemGuids, moneyIds, girlIds } = outcome;
    return {
      player: snapshot,
      response: outcome.response,
      updatedItems: snapshot.inventory.filter(({ guid }) => itemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => moneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => girlIds.has(girlId)),
      experienceUpdate: outcome.experience,
      rejected: null,
      ...(outcome.pushes ? { pushes: outcome.pushes } : {}),
    };
  }

  /**
   * LuaCall EVENT_RECORDS_COMMAND of the event list (event-records-data.ts): selects the record of one event when
   * the call names it, and lists every event's record for the completion percents.
   */
  async eventRecords(
    account: string,
    select?: { family: RecordFamily; eventId: number },
  ): Promise<{
    player: Player;
    tasksChanged: boolean;
    records: Record<RecordFamily, Record<string, EventRecord>>;
  }> {
    let tasksChanged = false;
    let records: Record<RecordFamily, Record<string, EventRecord>> | undefined;
    const player = await this.#store.update((state) => {
      const draft = state.players[account];
      if (!draft) throw new Error(`Unknown player account: ${account}`);
      const named = namedState(draft);
      if (select)
        tasksChanged = selectEventRecord(
          (named.records ??= {}),
          draft.taskValues,
          select.family,
          select.eventId,
        );
      records = listEventRecords(named.records ?? {}, draft.taskValues);
      return structuredClone(draft);
    });
    return { player, tasksChanged, records: records! };
  }

  /**
   * The side games of the first Anniversary hub (anniversary-data.ts): discovery map, thank-you board, girl
   * stories, capsules, puzzle, guess and the leftover calls of the other event screens. A refusal leaves the
   * save unchanged and returns the client's error reply (undefined where the client has no handler).
   */
  async handleAnniversaryRequest(
    account: string,
    request: AnniversaryRequest,
    options: { random?: (maxExclusive: number) => number; now?: number } = {},
  ): Promise<EventTowerResult> {
    const catalog = AnniversaryCatalog.loadDefault();
    const random = options.random ?? ((max: number) => randomInt(max));
    const now = options.now ?? Date.now();
    const readOnly = anniversaryReadOnly(request);
    let player: Player | undefined;
    let outcome: TowerOutcome | undefined;
    try {
      if (readOnly) {
        player = this.#store.snapshot().players[account];
        if (!player) throw new Error(`Unknown player account: ${account}`);
        outcome = applyAnniversaryRequest(player, request, catalog, random, now);
      } else {
        await this.#store.update((state) => {
          const draft = state.players[account];
          if (!draft) throw new Error(`Unknown player account: ${account}`);
          outcome = applyAnniversaryRequest(draft, request, catalog, random, now);
          player = draft;
        });
      }
    } catch (error) {
      if (!(error instanceof EventTowerError)) throw error;
      const current = this.#store.snapshot().players[account];
      if (!current) throw new Error(`Unknown player account: ${account}`);
      this.#logger.warn("player.anniversary.rejected", {
        account,
        command: request.command,
        kind: request.kind,
        reason: error.reason,
        code: error.code,
      });
      return {
        player: current,
        response: anniversaryErrorReply(request, error.code),
        updatedItems: [],
        updatedMoney: [],
        updatedGirls: [],
        experienceUpdate: null,
        rejected: { code: error.code, reason: error.reason },
      };
    }
    if (!player || !outcome)
      throw new Error(`Failed to handle anniversary request: ${account}`);
    const snapshot = structuredClone(player);
    if (!readOnly)
      this.#logger.info("player.anniversary", {
        account,
        command: request.command,
        kind: request.kind,
      });
    if (outcome.note)
      this.#logger.warn("player.anniversary.note", {
        account,
        ...outcome.note,
      });
    const { itemGuids, moneyIds, girlIds } = outcome;
    return {
      player: snapshot,
      response: outcome.response,
      updatedItems: snapshot.inventory.filter(({ guid }) => itemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => moneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => girlIds.has(girlId)),
      experienceUpdate: outcome.experience,
      rejected: null,
    };
  }

  async settleLevel(
    account: string,
    chapter: number,
    index: number,
    difficulty: number,
    star: number,
    energyCost: number,
    awards: readonly Award[],
    masterExp: number,
    promiseFight?: PromiseFightEvent,
    assisted = false,
  ): Promise<ChapterSettlement> {
    if (
      ![chapter, index, difficulty].every(
        (value) => Number.isSafeInteger(value) && value > 0 && value <= 0xff,
      )
    ) {
      throw new Error("Invalid level coordinates");
    }
    if (!Number.isSafeInteger(energyCost) || energyCost < 0) {
      throw new Error(`Invalid level energy cost: ${energyCost}`);
    }

    const levelId = makeLevelId(chapter, index, difficulty);
    const starMask = star & 0b111;
    let player: Player | undefined;
    let experienceUpdate: PlayerExperienceUpdate | undefined;
    const updatedItemGuids = new Set<number>();
    const updatedMoneyIds = new Set<number>();
    const updatedGirlIds = new Set<number>();
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);
      const now = Date.now();
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);

      let vigour = player.money.find(({ id }) => id === MONEY_VIGOUR);
      const available = vigour?.count ?? 0;
      if (available < energyCost) {
        throw new InsufficientVigourError(energyCost, available);
      }
      if (!vigour) {
        vigour = { id: MONEY_VIGOUR, count: 0 };
        player.money.push(vigour);
      }
      vigour.count -= energyCost;
      updatedMoneyIds.add(MONEY_VIGOUR);
      incrementDailyMissionProgress(player, 109, energyCost);
      recordClubMissionProgress(player, CLUB_MISSION_VIGOUR, energyCost, Date.now());

      const level = player.levels.find(({ id }) => id === levelId);
      const firstClear = !level || level.star >>> 3 === 0;
      if (level) {
        const passCount = Math.min((level.star >>> 3) + 1, 0x0fffffff);
        level.star = (passCount << 3) | (level.star & 0b111) | starMask;
      } else {
        player.levels.push({ id: levelId, star: (1 << 3) | starMask });
      }
      reconcileChapterStarTaskValues(player);
      let syncedGuids: number[] = [];
      if (starMask > 0) {
        if (promiseFight)
          promiseFightProgress(
            player,
            promiseFight,
            Date.now(),
            PromiseCatalog.loadDefault(),
          );
        this.#activities.dispatch(player, [
          {
            type: "level.cleared",
            chapter,
            index,
            difficulty,
            stars: starMask,
            firstClear,
            assisted,
            ...(promiseFight
              ? { girlIds: cardGirlIds(player, promiseFight.cardGuids) }
              : {}),
          },
        ]);
        incrementDailyMissionProgress(player, 101);
        girlMissionFightProgress(player, promiseFight, now);
        // The team's refit cards gain sync from the vigour the win cost.
        if (promiseFight)
          syncedGuids = raiseCardSync(
            player.inventory,
            promiseFight.cardGuids,
            energyCost,
          );
        for (const guid of syncedGuids) updatedItemGuids.add(guid);
      }
      experienceUpdate = applyPlayerExperience(player, masterExp);
      reconcileVigourRecovery(player, MONEY_VIGOUR, now);
      if (experienceUpdate.vigourRecovery > 0) {
        updatedMoneyIds.add(MONEY_VIGOUR);
      }
      const settlementEvents: DomainEvent[] = [];
      if (energyCost > 0)
        settlementEvents.push({ type: "vigour.spent", amount: energyCost });
      if (experienceUpdate.levelsGained > 0)
        settlementEvents.push({ type: "player.level_changed", level: player.level });
      if (syncedGuids.length > 0 && reconcileMaximumFightPower(player))
        settlementEvents.push({
          type: "fight_power.changed",
          value: player.fightPower,
        });
      if (settlementEvents.length > 0)
        this.#activities.dispatch(player, settlementEvents);

      // Chapter first-clear awards include gallery (Riki) items, which unlock a
      // task instead of becoming a stack: pay them like every other claim.
      grantAwards(
        player,
        awards.map(([genre, detail, particular, templateLevel, count]): BaseAward => [
          genre,
          detail,
          particular,
          templateLevel,
          count,
        ]),
        updatedItemGuids,
        updatedMoneyIds,
      );
      const girlReconciliation = reconcileGirlAppearanceState(player, updatedItemGuids);
      for (const girlId of girlReconciliation.updatedGirlIds) {
        updatedGirlIds.add(girlId);
      }
      reconcileGirlFetterUnlocks(player);
    });
    if (!player) throw new Error(`Failed to settle level: ${account}`);
    if (!experienceUpdate) throw new Error(`Failed to update experience: ${account}`);

    this.#logger.info("player.level.settled", {
      account,
      levelId,
      star: starMask,
      energyCost,
      awards,
      masterExp,
      experienceUpdate,
    });
    const snapshot = structuredClone(player);
    return {
      player: snapshot,
      energyCost,
      updatedItems: snapshot.inventory.filter(({ guid }) => updatedItemGuids.has(guid)),
      updatedMoney: snapshot.money.filter(({ id }) => updatedMoneyIds.has(id)),
      updatedGirls: snapshot.girls.filter(({ girlId }) => updatedGirlIds.has(girlId)),
      experienceUpdate,
    };
  }

  async completeStoryLevel(
    account: string,
    { chapter, index, difficulty, firstAwards }: ChapterLevelConfig,
  ) {
    const id = makeLevelId(chapter, index, difficulty);
    return this.#store.update((state) => {
      const player = state.players[account];
      if (!player) throw new Error("Unknown story completion account");

      const level = player.levels.find((entry) => entry.id === id);
      if (level && level.star >>> 3 > 0) {
        return { player, awards: [], updatedItems: [], updatedMoney: [] };
      }
      const starMask = 0b111;
      const completedStar = (1 << 3) | starMask;
      if (level) level.star = completedStar;
      else player.levels.push({ id, star: completedStar });

      const itemGuids = new Set<number>();
      const moneyIds = new Set<number>();
      grantAwards(player, firstAwards, itemGuids, moneyIds);
      reconcileChapterStarTaskValues(player);
      reconcileGirlFetterUnlocks(player);
      this.#activities.dispatch(player, [
        {
          type: "level.cleared",
          chapter,
          index,
          difficulty,
          stars: starMask,
          firstClear: true,
          story: true,
        },
      ]);
      return {
        player,
        awards: firstAwards,
        updatedItems: player.inventory.filter(({ guid }) => itemGuids.has(guid)),
        updatedMoney: player.money.filter(({ id }) => moneyIds.has(id)),
      };
    });
  }

  async completeLevel(
    account: string,
    chapter: number,
    index: number,
    difficulty: number,
    star: number,
  ): Promise<Player> {
    if (
      ![chapter, index, difficulty].every(
        (value) => Number.isSafeInteger(value) && value > 0 && value <= 0xff,
      )
    ) {
      throw new Error("Invalid level coordinates");
    }

    const levelId = makeLevelId(chapter, index, difficulty);
    const starMask = star & 0b111;
    let player: Player | undefined;
    await this.#store.update((state) => {
      player = state.players[account];
      if (!player) throw new Error(`Unknown player account: ${account}`);

      const level = player.levels.find(({ id }) => id === levelId);
      const firstClear = !level || level.star >>> 3 === 0;
      if (level) {
        const passCount = Math.min((level.star >>> 3) + 1, 0x0fffffff);
        level.star = (passCount << 3) | (level.star & 0b111) | starMask;
      } else {
        player.levels.push({ id: levelId, star: (1 << 3) | starMask });
      }
      reconcileChapterStarTaskValues(player);
      if (starMask > 0) {
        this.#activities.dispatch(player, [
          {
            type: "level.cleared",
            chapter,
            index,
            difficulty,
            stars: starMask,
            firstClear,
          },
        ]);
      }
    });
    this.#logger.info("player.level.completed", {
      account,
      levelId,
      chapter,
      index,
      difficulty,
      star: starMask,
    });
    if (!player) throw new Error(`Failed to complete level: ${account}`);
    return structuredClone(player);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Load-time check for the save document. It rejects files that are not a v1
 * save at all (wrong root, a newer schema, players that are not objects), so
 * the store can keep the file and stop, instead of failing later in a handler.
 * Field-level repair stays with the reconcile functions in `getOrCreate`.
 * The id counters are the one repair made here: a missing, non-finite or
 * lagging `nextRoleId` / `nextItemGuid` is raised to the largest id in the
 * save plus one, because hand-edited saves would otherwise get duplicate ids.
 */
export function assertLoadableState(
  document: unknown,
): asserts document is PersistedState {
  if (!isRecord(document)) throw new Error("save root is not an object");
  if (
    document.schemaVersion !== undefined &&
    document.schemaVersion !== SAVE_SCHEMA_VERSION
  ) {
    throw new Error(
      `unsupported schemaVersion ${String(document.schemaVersion)}, expected ${SAVE_SCHEMA_VERSION}`,
    );
  }
  if (!isRecord(document.players)) throw new Error("players is not an object");
  for (const [account, player] of Object.entries(document.players)) {
    if (!isRecord(player)) throw new Error(`player ${account} is not an object`);
    for (const field of ["money", "inventory", "girls", "formations", "levels"]) {
      if (!Array.isArray(player[field])) {
        throw new Error(`player ${account} has no ${field} list`);
      }
    }
    if (!isRecord(player.taskValues)) {
      throw new Error(`player ${account} has no taskValues`);
    }
  }
  repairIdCounters(document);
}

function isUsableCounter(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function repairIdCounters(document: Record<string, unknown>): void {
  const players = document.players as Record<string, Record<string, unknown>>;
  let maxRoleId = 0;
  for (const player of Object.values(players)) {
    if (isUsableCounter(player.roleId)) maxRoleId = Math.max(maxRoleId, player.roleId);
    let maxGuid = 0;
    for (const entry of player.inventory as unknown[]) {
      if (isRecord(entry) && isUsableCounter(entry.guid)) {
        maxGuid = Math.max(maxGuid, entry.guid);
      }
    }
    if (!isUsableCounter(player.nextItemGuid) || player.nextItemGuid <= maxGuid) {
      player.nextItemGuid = Math.max(maxGuid, 20_000) + 1;
    }
  }
  if (!isUsableCounter(document.nextRoleId) || document.nextRoleId <= maxRoleId) {
    document.nextRoleId = maxRoleId + 1;
  }
}

export function makeInitialState(): PersistedState {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    nextRoleId: 1,
    players: {},
    updatedAt: null,
  };
}
