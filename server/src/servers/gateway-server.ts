import { createHash, randomUUID } from "node:crypto";
import { createServer, type Server, type Socket } from "node:net";

import type { AppConfig } from "../config.js";
import {
  LUA_COMMAND_ASSIST_LIST,
  LUA_COMMAND_FRIEND_ADD,
  makeAssistCandidates,
  parseAssistRequest,
  type AssistCandidate,
} from "../game-data/assist-data.js";
import {
  DEFAULT_HEAD_FRAME_ID,
  HEAD_FRAME_TASK_GROUP,
  LUA_COMMAND_SET_HEAD_FRAME,
} from "../game-data/auto-use-item-data.js";
import {
  LUA_COMMAND_RANDOM_EVENT,
  makeBackgroundLuaResponse,
} from "../game-data/background-lua-data.js";
import {
  LUA_COMMAND_RANDOM_EVENT_COMPLETE,
  randomEventMessage,
} from "../game-data/random-event-data.js";
import {
  LUA_COMMAND_CHANGE_BACKGROUND,
  LUA_COMMAND_CHANGE_DECORATE,
} from "../game-data/main-ornament-data.js";
import {
  isProfileLookCommand,
  LUA_COMMAND_GET_VISITING_CARD_DATA,
  PROFILE_LOOK_LOCKED_ERROR,
  profileLookReply,
} from "../game-data/look-data.js";
import {
  CLUB_BOSS_COMMANDS,
  LUA_COMMAND_CLUB_BOSS_END,
} from "../game-data/club-boss-data.js";
import {
  CLUB_COMMANDS,
  CLUB_MISSION_CLAIM_METHOD,
  CLUB_MISSION_REPLY_TYPE,
  CLUB_TIER_CLAIM_METHOD,
  CLUB_TIER_REPLY_TYPE,
  ClubError,
  clubMissionErrorCode,
  clubParameters,
  clubTaskSyncValues,
  isClubmateRoleId,
  LUA_COMMAND_ITEM_BOX_OPEN,
  LUA_COMMAND_REQUEST_PLAYER_INFO,
} from "../game-data/club-data.js";
import {
  isProfilePageCommand,
  LUA_COMMAND_GET_EXHIBITION_ITEM,
  LUA_COMMAND_GET_SIGN,
  LUA_COMMAND_SET_EXHIBITION_ITEM,
  LUA_COMMAND_SET_EXHIBITION_WEAPON,
  LUA_COMMAND_SET_SIGN,
} from "../game-data/user-page-data.js";
import { dailySignUpOperationalDate } from "../game-data/daily-sign-up-data.js";
import {
  LUA_COMMAND_COOP_ENTER,
  LUA_COMMAND_COOP_FAIL,
  LUA_COMMAND_COOP_PASS,
} from "../game-data/coop-solo-data.js";
import {
  EVENT_RECORDS_COMMAND,
  isRecordFamily,
} from "../game-data/event-records-data.js";
import { getMomentDefinition } from "../game-data/moments-data.js";
import type { MailAction } from "../game-data/mail-data.js";
import {
  LUA_COMMAND_PROGRESS_MODE,
  PROGRESS_MODE_CODE,
  progressModeFromCode,
} from "../game-data/progress-mode-data.js";
import {
  BOUNTY_MAX_RUNS,
  affordableBountyRuns,
  bountyKeyItem,
  bountyOperationalDate,
  effectiveBountyEnergyCost,
  getBountyLevel,
  isBountyOpen,
  LUA_COMMAND_BOUNTY_FAIL,
  LUA_COMMAND_BOUNTY_JOIN,
  LUA_COMMAND_BOUNTY_PASS,
  makeBountyDailyTaskId,
  makeBountyPassTaskId,
  rollBountyRuns,
  thiefAwards,
  type BountyLevelConfig,
  type BountyMultiRun,
  type BountyRun,
} from "../game-data/bounty-data.js";
import {
  EventTowerCatalog,
  LUA_COMMAND_DO_SETTLE,
  LUA_COMMAND_SWIMWEAR_SERVER_SCORE,
  LUA_COMMAND_TOWER_GET,
  TOWER_ERROR,
  eventTowerErrorReply,
  parseEventTowerCall,
} from "../game-data/event-tower-data.js";
import { TowerPetCatalog, parseTowerPetCall } from "../game-data/tower-pet-data.js";
import {
  AnniversaryCatalog,
  anniversaryErrorReply,
  anniversaryReadOnly,
  gameRankReply,
  parseAnniversaryCall,
  parseGameRankCall,
} from "../game-data/anniversary-data.js";
import {
  LUA_COMMAND_CONCERT_STARTED,
  NAMED_LOG_COMMANDS,
  NamedTowerCatalog,
  namedTowerErrorReply,
  namedTowerReadOnly,
  parseNamedTowerCall,
} from "../game-data/named-tower-data.js";
import {
  DATA_DRILL_ACTIVITY_TYPE,
  dataDrillInt,
  LUA_COMMAND_CHALLENGE_AWARD_SOME,
  LUA_COMMAND_CHALLENGE_EXIT_SAVE,
  LUA_COMMAND_ENTER_TOWER,
  LUA_COMMAND_FAIL_TOWER,
  LUA_COMMAND_GET_TOWER,
  LUA_COMMAND_PASS_TOWER,
  positionalArguments,
} from "../game-data/data-drill-data.js";
import {
  CARD_ERROR_GENERIC,
  CardEnhancementError,
  LUA_COMMAND_CARD_LEVEL_UP_COMMON,
  parseCardEnhancementRequest,
} from "../game-data/card-enhancement-data.js";
import {
  CardBreakError,
  LUA_COMMAND_CARD_BREAK,
  parseCardBreakRequest,
} from "../game-data/card-break-data.js";
import {
  CardRefitError,
  LUA_COMMAND_CARD_REFIT,
  parseCardRefitRequest,
} from "../game-data/card-refit-data.js";
import {
  LUA_COMMAND_CARD_DECOMPOSE,
  parseCardDecompositionRequest,
} from "../game-data/card-decomposition-data.js";
import {
  parseWeaponBreakthroughRequest,
  WeaponBreakthroughError,
} from "../game-data/weapon-breakthrough-data.js";
import { parseWeaponEnhancementRequest } from "../game-data/weapon-enhancement-data.js";
import { WeaponCalibrationError } from "../game-data/weapon-calibration-data.js";
import { RUNE_SLOT_COUNT } from "../game-data/rune-data.js";
import { RuneOperationError } from "../game-data/rune-progression-data.js";
import {
  BAG_SELL_COMMANDS,
  BagSellError,
  bagSellErrorReply,
  bagSellReply,
  parseBagSellRequest,
} from "../game-data/bag-sell-data.js";
import { cardRarityOf, isCustomGirlCard } from "../game-data/custom-card-data.js";
import {
  rotationSelectorCatalog,
  RotationSelectorError,
} from "../game-data/rotation-selector-data.js";
import {
  parseWeaponDecompositionRequest,
  WEAPON_LOGIC_COMMAND_DECOMPOSE,
} from "../game-data/weapon-decomposition-data.js";
import {
  ChapterCatalog,
  effectiveEnergyCost,
  rollChapterAwards,
} from "../game-data/chapter-config.js";
import { LUA_COMMAND_CAFE_FURNITURE_COUNT } from "../game-data/cafe-data.js";
import {
  ItemBoxError,
  itemBoxCatalog,
  parseItemBoxOpenRequest,
} from "../game-data/item-box-data.js";
import {
  LUA_COMMAND_GIRL_MISSION_FINISH,
  LUA_COMMAND_GIRL_MISSION_REWARD,
} from "../game-data/girl-mission-data.js";
import {
  LUA_COMMAND_GIRL_TEST_AWARD_ONE,
  LUA_COMMAND_GIRL_TEST_AWARD_SOME,
  LUA_COMMAND_GIRL_TEST_LEVEL_PASS,
} from "../game-data/girl-test-data.js";
import { cafePetList, CafePetOperationError } from "../game-data/cafe-pets.js";
import { LUA_COMMAND_GIRL_BIRTHDAY } from "../game-data/girl-birthday-data.js";
import type { CafeNotification } from "../game-data/cafe-runtime.js";
import {
  LUA_COMMAND_WRITE_GUIDE_LOG,
  makeGuideLogAcknowledgement,
} from "../game-data/guide-data.js";
import { NORMAL_ACTIVITY_ACHIEVEMENT_AWARD_TYPE } from "../game-data/activity-achievement-data.js";
import { EIGHT_DAY_SIGN_UP_ACTIVITY_ID } from "../game-data/eight-day-sign-up-data.js";
import { ENERGY_ACTIVITY_ID } from "../game-data/energy-activity-data.js";
import {
  GachaCatalog,
  type GachaRollResult,
  type Gdpl,
} from "../game-data/gacha-data.js";
import {
  GachaRotationCatalog,
  ROTATING_GACHA_POOL_ID,
} from "../game-data/gacha-rotation-data.js";
import {
  LUA_COMMAND_SHOP_BUY_GOODS,
  LUA_COMMAND_SHOP_GOODS_LIST,
  LUA_COMMAND_SHOP_REFRESH_GOODS_LIST,
  makeShopGoodsListTbParam,
  ShopCatalog,
} from "../game-data/shop-data.js";
import {
  FREE_GIFT_PACK_AWARD,
  FREE_GIFT_PACK_ID,
  FreeIBItemCatalog,
  IB_SHOP_ERROR_UNKNOWN_ITEM,
  LUA_COMMAND_DO_RECHARGE,
  LUA_COMMAND_PAY_RESULT_SUCCESS,
  MONTH_CARD_ITEM_ID,
} from "../game-data/ib-shop-data.js";
import { cosmeticShopRow } from "../game-data/cosmetic-shop-data.js";
import { costumePack } from "../game-data/costume-shop-data.js";
import { exteriorPack } from "../game-data/exterior-shop-data.js";
import {
  LUA_COMMAND_RECRUIT_PLAN_AWARD,
  LUA_COMMAND_RECRUIT_PLAN_BUY,
  RecruitPlanCatalog,
} from "../game-data/recruit-plan-data.js";
import { getPhoneLetterDefinition } from "../game-data/phone-message-data.js";
import { PvpSessionManager, type PvpSession } from "../game-data/pvp-session.js";
import { buildPvpEquipSolution } from "../game-data/pvp-solution.js";
import { cafeRoomGirls, cafeComfort } from "../game-data/cafe-runtime.js";
import { CafeCatalog } from "../game-data/cafe-catalog.js";
import {
  buildNpcCafe,
  isNpcCafeRoleId,
  NPC_CAFE_ROLE_IDS,
} from "../game-data/npc-cafe-data.js";
import {
  parseHouseInfoRequest,
  parseOtherHouseInfoRequest,
  parseUpdateHouseRequest,
  parseAddFurnitureRequest,
  parseAddHouseThemeRequest,
  parseDeleteHouseThemeRequest,
  isNativeFixedHouseObjectId,
} from "../game-data/house-data.js";
import { GiftPackCatalog } from "../game-data/gift-pack-data.js";
import type { Logger } from "../logger.js";
import {
  AchievementAwardError,
  BountySettlementError,
  CafeOperationError,
  InsufficientGoldError,
  InsufficientVigourError,
  InsufficientGachaCurrencyError,
  EightDaySignUpError,
  GuideMissionError,
  GirlGiftError,
  GirlMissionError,
  HeadpatError,
  MomentSelectionError,
  PromiseOperationError,
  RecruitPlanError,
  type PromiseOperationResult,
  type CafeOperationResult,
  type PromiseFightEvent,
  GirlLevelAwardError,
  GirlTrainingError,
  GirlViewStoryError,
  IBShopError,
  ShopError,
  ChapterStarAwardError,
  CharacterCardDecompositionError,
  DailyMissionError,
  isCharacterCard,
  girlMainStoryTaskKey,
  makeGachaTaskId,
  CustomGirlOutfitUnavailableError,
  makeLevelId,
  MONEY_VIGOUR,
  promiseFightRoster,
  type FormationState,
  type GirlState,
  type Player,
  type PlayerRepository,
  WeaponDecompositionError,
  type CafeFurnitureState,
} from "../persistence/player-repository.js";
import { isSudokuBoardActivity } from "../game-data/birthday-board-claims.js";
import { unlockedRikiIds } from "../game-data/riki-codex-data.js";
import { COMMAND, commandName } from "../protocol/commands.js";
import {
  makePlayerNotification,
  makeItemNotification,
  makeItemUpdateNotification,
  makeRikiData,
  makeRikiList,
  makeFormationUpdateNotification,
  makeGirlUpdateNotification,
  makeHouseInfoResponse,
  makeHouseRandomResponse,
  makeOtherHouseInfoResponse,
  makeUpdateHouseResponse,
  makeAddFurnitureResponse,
  makeAddHouseThemeResponse,
  makeDeleteHouseThemeResponse,
  makeTimeResponse,
  makeLive2DEnableLevelNotification,
  makeLive2DHXNotification,
  makeMoneyUpdateNotification,
  makePhoneMessageNotification,
  DO_SETTLE_COMMAND,
  makeTowerPetUpdateNotification,
  makeServerLuaCall,
  makeSettlementReply,
  makeTaskValueSync,
  makeVerifyResponse,
  makePlayerFieldUpdateNotification,
  makePlayerUpdateNotification,
  PLAYER_UPDATE_TYPE,
  parseRenameName,
  parseTaskChanges,
} from "../protocol/messages.js";
import { HEADER_SIZE, makePacket, readPacket } from "../protocol/packet.js";
import {
  makeAddMailNotification,
  makeMailListResponse,
  makeMailMutationResponse,
  parseMailAction,
} from "../protocol/mail-messages.js";
import {
  decodeFields,
  fieldVarint,
  firstNumber,
  firstString,
} from "../protocol/protobuf.js";
import {
  decodePvpBeginMatchRequest,
  decodePvpCreateTeamRequest,
  decodePvpEmoji,
  decodePvpKicking,
  decodePvpRoomPublic,
  decodePvpTeamReadyRequest,
  makePvpBeginMatchResponse,
  makePvpCheckRoomResponse,
  makePvpCreateTeamResponse,
  makePvpEndMatchResponse,
  makePvpExitTeamResponse,
  makePvpKickingResponse,
  makePvpNotifyConnectToPvp,
  makePvpNotifyEmoji,
  makePvpNotifyRoomPublicAttr,
  makePvpNotifyTeamData,
  makePvpNotifyTeamReadyData,
  makePvpPingMgrResponse,
  makePvpPlayerBaseInfo,
  makePvpPlayerInfo,
  makePvpPlayerList,
  makePvpTeam,
  makePvpTeamDataResponse,
  makePvpTeamReadyResponse,
  makePvpUpdatePlayerInfoResponse,
  makePvpZanResponse,
} from "../protocol/pvp-messages.js";
import { lookupCached, rememberResponse } from "./response-cache.js";

interface GatewayServerOptions {
  config: AppConfig;
  logger: Logger;
  players: PlayerRepository;
  pvpSessions?: PvpSessionManager;
}

const SETTLEMENT_CACHE_TTL_MS = 120_000;
// Client text keys ui.Error.<code> used by the error replies below.
const RENAME_FAILED = 11015; // "Failed to rename. Please try again."
const FORMATION_REJECTED = 20072; // "Teaming error. Please select again or adjust the teaming."
const BAD_REQUEST = 29999; // "Request parameters error"
const PVP_NOT_VERIFIED = 1;
const PVP_RESPONSES = new Map<number, number>([
  [COMMAND.PVP_APPLY_CREATE_TEAM_REQ, COMMAND.PVP_APPLY_CREATE_TEAM_RSP],
  [COMMAND.PVP_APPLY_BEGIN_MATCH_REQ, COMMAND.PVP_APPLY_BEGIN_MATCH_RSP],
  [COMMAND.PVP_APPLY_TEAM_READY_REQ, COMMAND.PVP_APPLY_TEAM_READY_RSP],
  [COMMAND.PVP_APPLY_UPDATE_PLAYERINFO_REQ, COMMAND.PVP_APPLY_UPDATE_PLAYERINFO_RSP],
]);
const MAIL_RESPONSES = new Map<number, number>([
  [COMMAND.GET_MAIL_REQ, COMMAND.GET_MAIL_RSP],
  [COMMAND.GET_MAIL_ITEM_REQ, COMMAND.GET_MAIL_ITEM_RSP],
  [COMMAND.SET_MAIL_READ_REQ, COMMAND.SET_MAIL_READ_RSP],
  [COMMAND.DEL_MAIL_REQ, COMMAND.DEL_MAIL_RSP],
]);

interface ConnectionContext {
  account: string;
  verifiedAccount: string | null;
  player: Player | null;
  isNewPlayer: boolean;
  headpatResponses: Map<string, { response: unknown; expiresAt: number }>;
  cafeResponses: Map<string, { response: unknown; expiresAt: number }>;
  petResponses: Map<
    string,
    { response: unknown; notifications: CafeNotification[]; expiresAt: number }
  >;
  houseResponses: Map<string, { response: Buffer; expiresAt: number }>;
  activeChapter: {
    chapter: number;
    index: number;
    difficulty: number;
    promiseFight: PromiseFightEvent | null;
  } | null;
  activeBounty: {
    promiseFight: PromiseFightEvent | null;
    run: BountyMultiRun;
    formationId: number;
    keyItem: [number, number, number, number, number] | null;
  } | null;
  lastBountySettlement: {
    key: string;
    response: Record<string, unknown>;
  } | null;
}

/**
 * Chapter results already answered, per account. They live in the gateway, not
 * on the socket: the client keeps a result sent through DoSettle until a
 * DoSettle reply arrives and sends it again later, also from a new socket after
 * a reconnect. Such a resend (the same payload, battle stats included) gets the
 * first reply back instead of a second payout. A server restart clears them.
 * Bounty results stay per socket: their key holds no battle stats, and a Pass
 * on a new socket with no Join pays one clear (bounty-multi-run.test.ts).
 */
type ChapterSettlements = Map<
  string,
  { response: Record<string, unknown>; expiresAt: number }
>;

interface HexPreview {
  hex: string;
  truncated: boolean;
}

function peerName(socket: Socket): string {
  return `${socket.remoteAddress}:${socket.remotePort}`;
}

function hexPreview(buffer: Buffer, maxBytes: number): HexPreview {
  const preview = buffer.subarray(0, maxBytes);
  return {
    hex: preview.toString("hex"),
    truncated: preview.length < buffer.length,
  };
}

export interface LuaCall {
  method: string;
  json: string;
  parameters: unknown;
}

function parseLuaCall(payload: Buffer): LuaCall | null {
  try {
    const fields = decodeFields(payload);
    const json = firstString(fields, 2);
    return {
      method: firstString(fields, 1),
      json,
      parameters: JSON.parse(json) as unknown,
    };
  } catch {
    return null;
  }
}

function isHeadTouchedCall(call: LuaCall | null): call is LuaCall & {
  parameters: { sCmd: "HeadTouched"; nId?: unknown; nType?: unknown };
} {
  if (
    call?.method !== "GirlLogic" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return false;
  }
  const parameters = call.parameters as Record<string, unknown>;
  return parameters.sCmd === "HeadTouched";
}

type GirlAppearanceCall =
  | { command: "SetMainGirl"; girlId: number }
  | { command: "ChangeCloth"; girlId: number; modelId: number }
  | { command: "SetModelInFight"; girlId: number; enabled: boolean };

interface GirlTrainingCall {
  girlId: number;
  position: number;
}

interface GirlGiftCall {
  girlId: number;
  item: Gdpl;
  count: number;
}

interface GirlLevelAwardCall {
  girlId: number;
  level: number;
}

interface DoRechargeCall {
  shopType: number;
  id: number;
}

function parseDoRechargeCall(call: LuaCall | null): DoRechargeCall | null {
  if (
    call?.method !== "LuaCall" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }
  const parameters = call.parameters as Record<string, unknown>;
  if (parameters.sCmd !== LUA_COMMAND_DO_RECHARGE) return null;
  if (typeof parameters.tbParam !== "object" || parameters.tbParam === null) {
    return null;
  }
  const tbParam = parameters.tbParam as Record<string, unknown>;
  const shopType = Number(tbParam.Type);
  const id = Number(tbParam.Id);
  if (!Number.isSafeInteger(shopType) || !Number.isSafeInteger(id) || id <= 0) {
    return null;
  }
  return { shopType, id };
}

function parseGirlGiftCall(call: LuaCall | null): GirlGiftCall | null {
  if (
    call?.method !== "GirlLogic" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }

  const parameters = call.parameters as Record<string, unknown>;
  if (parameters.sCmd !== "GirlGift") return null;
  const girlId = Number(parameters.nId);
  const rawItem = parameters.tbItem;
  if (!Array.isArray(rawItem) || rawItem.length !== 4) return null;
  const item = rawItem.map(Number);
  if (
    !item.every((value) => Number.isSafeInteger(value) && value > 0) ||
    !Number.isSafeInteger(girlId) ||
    girlId <= 0
  ) {
    return null;
  }
  const count = parameters.ItemNum === undefined ? 1 : Number(parameters.ItemNum);
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  return { girlId, item: item as unknown as Gdpl, count };
}

function parseGirlLevelAwardCall(call: LuaCall | null): GirlLevelAwardCall | null {
  if (
    call?.method !== "GirlLogic" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }

  const parameters = call.parameters as Record<string, unknown>;
  if (parameters.sCmd !== "LevelAward") return null;
  const girlId = Number(parameters.nId);
  const level = Number(parameters.nLevel);
  return Number.isSafeInteger(girlId) &&
    girlId > 0 &&
    Number.isSafeInteger(level) &&
    level > 0
    ? { girlId, level }
    : null;
}

function parseGirlEndTrainCall(call: LuaCall | null): { girlId: number } | null {
  if (
    call?.method !== "GirlLogic" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }

  const parameters = call.parameters as Record<string, unknown>;
  if (parameters.sCmd !== "EndTrain") return null;
  const girlId = Number(parameters.nId);
  return Number.isSafeInteger(girlId) && girlId > 0 ? { girlId } : null;
}

function parseGirlInterruptTrainCall(call: LuaCall | null): { girlId: number } | null {
  if (
    call?.method !== "GirlLogic" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }

  const parameters = call.parameters as Record<string, unknown>;
  if (parameters.sCmd !== "InterruptTrain") return null;
  const girlId = Number(parameters.nId);
  return Number.isSafeInteger(girlId) && girlId > 0 ? { girlId } : null;
}

interface GirlViewStoryCall {
  girlId: number;
  storyType: number;
  storyIndex: number;
}

function parseGirlViewStoryCall(call: LuaCall | null): GirlViewStoryCall | null {
  if (
    call?.method !== "GirlLogic" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }

  const parameters = call.parameters as Record<string, unknown>;
  if (parameters.sCmd !== "ViewStory") return null;
  const girlId = Number(parameters.nId);
  const storyType = Number(parameters.nType);
  const storyIndex = Number(parameters.nStoryId);
  if (
    !Number.isSafeInteger(girlId) ||
    girlId <= 0 ||
    !Number.isSafeInteger(storyType) ||
    !Number.isSafeInteger(storyIndex) ||
    storyIndex <= 0
  ) {
    return null;
  }
  return { girlId, storyType, storyIndex };
}

function parseGirlTrainingCall(call: LuaCall | null): GirlTrainingCall | null {
  if (
    call?.method !== "GirlLogic" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }

  const parameters = call.parameters as Record<string, unknown>;
  if (parameters.sCmd !== "StartTrain") return null;
  const girlId = Number(parameters.nId);
  const position = Number(parameters.nPos);
  return Number.isSafeInteger(girlId) &&
    girlId > 0 &&
    Number.isSafeInteger(position) &&
    position > 0
    ? { girlId, position }
    : null;
}

function parseGirlAppearanceCall(call: LuaCall | null): GirlAppearanceCall | null {
  if (
    call?.method !== "GirlLogic" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }

  const parameters = call.parameters as Record<string, unknown>;
  const girlId = Number(parameters.nId);
  if (!Number.isSafeInteger(girlId) || girlId <= 0) return null;

  if (parameters.sCmd === "SetMainGirl") {
    return { command: "SetMainGirl", girlId };
  }
  if (parameters.sCmd === "ChangeCloth") {
    const modelId = Number(parameters.nSuit);
    return Number.isSafeInteger(modelId) && modelId > 0
      ? { command: "ChangeCloth", girlId, modelId }
      : null;
  }
  if (parameters.sCmd === "SetModelInFight") {
    const use = Number(parameters.nUse);
    return use === 0 || use === 1
      ? { command: "SetModelInFight", girlId, enabled: use === 1 }
      : null;
  }
  return null;
}

interface FormationUpdateCall {
  command: number;
  formation: FormationState;
}

/** LuaCall 24 Formation_Change_Name: `{ Id, Name }` from ui_formation.lua OnBtnClickRename. */
export const LUA_COMMAND_FORMATION_CHANGE_NAME = 24;
/**
 * The rename dialog (ui_changeteamname.lua) allows 2-18 characters in English and
 * 4-12 in Chinese; the server only refuses empty or clearly too long names.
 */
export const FORMATION_TITLE_MAX_LENGTH = 24;

export function parseFormationRenameCall(
  call: LuaCall | null,
): { id: number; title: string } | null {
  if (!call || typeof call.parameters !== "object" || call.parameters === null) {
    return null;
  }
  const tbParam = (call.parameters as Record<string, unknown>).tbParam;
  if (typeof tbParam !== "object" || tbParam === null) return null;
  const { Id: id, Name: name } = tbParam as Record<string, unknown>;
  if (!Number.isSafeInteger(id) || (id as number) <= 0 || typeof name !== "string") {
    return null;
  }
  const title = name.trim();
  if (!title || [...title].length > FORMATION_TITLE_MAX_LENGTH) return null;
  return { id: id as number, title };
}

export function parseFormationUpdateCall(
  call: LuaCall | null,
  currentPlayer: Player | null,
): FormationUpdateCall | null {
  if (
    call?.method !== "LuaCall" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }
  const parameters = call.parameters as Record<string, unknown>;
  if (![21, 22, 23].includes(parameters.sCmd as number)) return null;
  if (typeof parameters.tbParam !== "object" || parameters.tbParam === null) {
    return null;
  }
  const update = parameters.tbParam as Record<string, unknown>;
  if (!Number.isSafeInteger(update.Id) || !Array.isArray(update.Info)) return null;

  const fightCards = update.Info.map((value) => {
    if (typeof value !== "object" || value === null) {
      throw new Error("Invalid formation card data");
    }
    const card = value as Record<string, unknown>;
    const numbers = (candidate: unknown): number[] =>
      Array.isArray(candidate)
        ? candidate.filter(
            (item): item is number => Number.isSafeInteger(item) && item > 0,
          )
        : [];
    return {
      mainCardGuid: Number(card.MainCard) || 0,
      secondaryCardGuids: numbers(card.Secondarycard),
      usedCardGuid: Number(card.UsedCard) || 0,
      weaponGuid: Number(card.WeaponId) || 0,
      runeItemGuids: Array.from({ length: RUNE_SLOT_COUNT }, (_, index) => {
        if (!Array.isArray(card.Rune)) return 0;
        const guid = card.Rune[index];
        return Number.isSafeInteger(guid) && Number(guid) > 0 ? Number(guid) : 0;
      }),
    };
  });
  const id = Number(update.Id);
  return {
    command: Number(parameters.sCmd),
    formation: {
      id,
      title:
        currentPlayer?.formations.find((formation) => formation.id === id)?.title ?? "",
      fightCards,
    },
  };
}

interface ChapterCall {
  state: number;
  parameters: Record<string, unknown>;
  /** True when the call came inside DoSettle (252): the reply goes back the same way. */
  viaDoSettle: boolean;
}

function parseChapterCall(call: LuaCall | null): ChapterCall | null {
  if (!call || typeof call.parameters !== "object" || call.parameters === null) {
    return null;
  }

  let parameters = call.parameters as Record<string, unknown>;
  const viaDoSettle = call.method === "LuaCall";
  if (viaDoSettle) {
    if (parameters.sCmd !== DO_SETTLE_COMMAND) return null;
    if (typeof parameters.tbParam !== "object" || parameters.tbParam === null) {
      return null;
    }
    const wrappedCall = parameters.tbParam as Record<string, unknown>;
    if (
      wrappedCall.sCmd !== "ChapterMsg" ||
      typeof wrappedCall.tbParam !== "object" ||
      wrappedCall.tbParam === null
    ) {
      return null;
    }
    parameters = wrappedCall.tbParam as Record<string, unknown>;
  } else if (call.method !== "ChapterMsg") {
    return null;
  }

  const state = Number(parameters.nState);
  return Number.isSafeInteger(state) ? { state, parameters, viaDoSettle } : null;
}

/**
 * Club and club boss LuaCalls. The client sends the boss result (10017)
 * through GameManager.SendInfoToServer, which wraps it in DoSettle (252):
 * {sCmd: 252, tbParam: {sCmd: 10017, tbParam}}.
 */
function parseClubCall(
  luaCommand: number | null,
  parameters: unknown,
): { command: number; parameters: unknown; settle: boolean } | null {
  if (luaCommand === null) return null;
  if (CLUB_COMMANDS.has(luaCommand) || CLUB_BOSS_COMMANDS.has(luaCommand))
    return { command: luaCommand, parameters, settle: false };
  if (luaCommand !== LUA_COMMAND_DO_SETTLE) return null;
  const wrapped =
    typeof parameters === "object" && parameters !== null
      ? (parameters as Record<string, unknown>).tbParam
      : undefined;
  if (
    typeof wrapped !== "object" ||
    wrapped === null ||
    Number((wrapped as Record<string, unknown>).sCmd) !== LUA_COMMAND_CLUB_BOSS_END
  )
    return null;
  return { command: LUA_COMMAND_CLUB_BOSS_END, parameters: wrapped, settle: true };
}

interface DataDrillCall {
  command: number;
  /** The Challenge tower's position array (or the bare boolean of 207). */
  tbParam: unknown;
  viaDoSettle: boolean;
}

/**
 * LuaCall 53, 54, 55, 56, 206, 207 of the Challenge tower. 55 comes inside
 * DoSettle (252). 53 carries `[towerId, activityType]`, 54-56 `[activityType, ...]`;
 * other activity types are not served and fall through.
 */
export function parseDataDrillCall(call: LuaCall | null): DataDrillCall | null {
  if (
    call?.method !== "LuaCall" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }
  let wrapper = call.parameters as Record<string, unknown>;
  const viaDoSettle =
    Number(wrapper.sCmd) === DO_SETTLE_COMMAND &&
    typeof wrapper.tbParam === "object" &&
    wrapper.tbParam !== null;
  if (viaDoSettle) wrapper = wrapper.tbParam as Record<string, unknown>;
  const command = Number(wrapper.sCmd);
  const tbParam = wrapper.tbParam;
  if (command === LUA_COMMAND_CHALLENGE_AWARD_SOME) {
    return viaDoSettle ? null : { command, tbParam, viaDoSettle };
  }
  if (command === LUA_COMMAND_CHALLENGE_EXIT_SAVE) {
    return viaDoSettle ? null : { command, tbParam, viaDoSettle };
  }
  if (
    command !== LUA_COMMAND_GET_TOWER &&
    command !== LUA_COMMAND_ENTER_TOWER &&
    command !== LUA_COMMAND_PASS_TOWER &&
    command !== LUA_COMMAND_FAIL_TOWER
  ) {
    return null;
  }
  const args = positionalArguments(tbParam);
  const type = dataDrillInt(command === LUA_COMMAND_GET_TOWER ? args?.[1] : args?.[0]);
  return type === DATA_DRILL_ACTIVITY_TYPE ? { command, tbParam, viaDoSettle } : null;
}

function parseNumericLuaCommand(call: LuaCall | null): number | null {
  if (
    call?.method !== "LuaCall" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }
  const command = Number((call.parameters as Record<string, unknown>).sCmd);
  return Number.isSafeInteger(command) ? command : null;
}

function parseHeadFrameId(value: unknown): number | null {
  const wrapped = Array.isArray(value) ? value[0] : value;
  const candidate =
    typeof wrapped === "object" && wrapped !== null
      ? (wrapped as Record<string, unknown>).id
      : wrapped;
  if (typeof candidate === "number")
    return Number.isSafeInteger(candidate) && candidate >= 0 ? candidate : null;
  if (typeof candidate === "string" && /^\d+$/.test(candidate)) {
    const parsed = Number(candidate);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

function ownsHeadFrame(player: Player, id: number): boolean {
  if (id === 0 || id === DEFAULT_HEAD_FRAME_ID) return true;
  if (id > 0xffff) return false;
  const key = String((HEAD_FRAME_TASK_GROUP << 16) | id);
  return (player.taskValues[key] ?? 0) > 0;
}

type BountyCall =
  | {
      command: typeof LUA_COMMAND_BOUNTY_JOIN;
      activityId: number;
      difficulty: number;
      formationId: number;
      keyType: number;
      runs: number;
      parameters: Record<string, unknown>;
    }
  | {
      command: typeof LUA_COMMAND_BOUNTY_PASS | typeof LUA_COMMAND_BOUNTY_FAIL;
      activityId: number;
      difficulty: number;
      formationId: number;
      keyType: number;
      runs: number;
      parameters: Record<string, unknown>;
    };

export function parseBountyCall(
  call: LuaCall | null,
): (BountyCall & { viaDoSettle: boolean }) | null {
  if (
    call?.method !== "LuaCall" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }
  let wrapper = call.parameters as Record<string, unknown>;
  // Pass and Fail come inside DoSettle (GameManager.SendInfoToServer); Join does not.
  const viaDoSettle =
    Number(wrapper.sCmd) === DO_SETTLE_COMMAND &&
    typeof wrapper.tbParam === "object" &&
    wrapper.tbParam !== null;
  if (viaDoSettle) {
    wrapper = wrapper.tbParam as Record<string, unknown>;
  }
  const command = Number(wrapper.sCmd);
  if (
    command !== LUA_COMMAND_BOUNTY_JOIN &&
    command !== LUA_COMMAND_BOUNTY_PASS &&
    command !== LUA_COMMAND_BOUNTY_FAIL
  ) {
    return null;
  }
  if (typeof wrapper.tbParam !== "object" || wrapper.tbParam === null) return null;
  const parameters = wrapper.tbParam as Record<string, unknown>;
  const activityId = Number(
    command === LUA_COMMAND_BOUNTY_JOIN ? parameters.id : parameters.nActivityId,
  );
  const difficulty = Number(
    command === LUA_COMMAND_BOUNTY_JOIN ? parameters.diff : parameters.nDiff,
  );
  const formationId = Number(parameters.nFormationId);
  const keyType = Number(parameters.key) || 0;
  // nTimes: the clears one fight pays (Continuous Fight box, card gcg2#123).
  const requestedRuns = Number(parameters.nTimes);
  const runs = Number.isSafeInteger(requestedRuns)
    ? Math.max(1, Math.min(BOUNTY_MAX_RUNS, requestedRuns))
    : 1;
  if (
    !Number.isSafeInteger(activityId) ||
    !Number.isSafeInteger(difficulty) ||
    !Number.isSafeInteger(formationId)
  ) {
    return null;
  }
  return {
    command,
    activityId,
    difficulty,
    formationId,
    keyType,
    runs,
    parameters,
    viaDoSettle,
  };
}

/**
 * The clears one fight may pay: the request, capped by the vigour for that many
 * clears and, on a closed day, by the keys owned (one key per clear).
 */
function bountyRunLimit(
  player: Player,
  level: BountyLevelConfig,
  keyItem: readonly [number, number, number, number, number] | null,
  requested: number,
): number {
  const vigour = player.money.find(({ id }) => id === MONEY_VIGOUR)?.count ?? 0;
  let limit = affordableBountyRuns(level, player.level, player.exp, vigour, requested);
  if (keyItem) {
    const [genre, detail, particular, templateLevel, perRun] = keyItem;
    const owned = player.inventory
      .filter(
        (item) =>
          item.genre === genre &&
          item.detail === detail &&
          item.particular === particular &&
          item.templateLevel === templateLevel,
      )
      .reduce((total, item) => Math.max(total, item.count), 0);
    limit = Math.min(limit, Math.floor(owned / Math.max(1, perRun)));
  }
  return limit;
}

function hasInventoryAward(
  player: Player,
  award: readonly [number, number, number, number, number],
): boolean {
  const [genre, detail, particular, templateLevel, count] = award;
  return player.inventory.some(
    (item) =>
      item.genre === genre &&
      item.detail === detail &&
      item.particular === particular &&
      item.templateLevel === templateLevel &&
      item.count >= count,
  );
}

function pickedThiefAwards(
  run: BountyRun,
  parameters: Record<string, unknown>,
): ReturnType<typeof thiefAwards> {
  const deaths = Array.isArray(parameters.tbThiefDeath) ? parameters.tbThiefDeath : [];
  const killedMonsters = new Set(
    deaths.flatMap((entry) => {
      if (typeof entry !== "object" || entry === null) return [];
      const value = entry as Record<string, unknown>;
      return value.bDeath ? [Number(value.monId)] : [];
    }),
  );
  if (!run.thiefDrops.some(({ monId }) => killedMonsters.has(monId))) return [];

  const maximum = new Map(
    thiefAwards(run.thiefDrops).map((award) => [award.slice(0, 4).join(":"), award]),
  );
  const picked = Array.isArray(parameters.tbThiefDropItem)
    ? parameters.tbThiefDropItem
    : [];
  return picked.flatMap((entry) => {
    if (!Array.isArray(entry) || entry.length < 5) return [];
    const values = entry.slice(0, 5).map(Number);
    if (!values.every(Number.isSafeInteger)) return [];
    const expected = maximum.get(values.slice(0, 4).join(":"));
    if (!expected) return [];
    const count = Math.max(0, Math.min(values[4]!, expected[4]));
    return count > 0
      ? [[values[0]!, values[1]!, values[2]!, values[3]!, count, 10] as const]
      : [];
  });
}

function parseItemLockCall(
  call: LuaCall | null,
): { guid: number; lockOn: number } | null {
  if (
    call?.method !== "LockItem" ||
    typeof call.parameters !== "object" ||
    call.parameters === null
  ) {
    return null;
  }
  const parameters = call.parameters as Record<string, unknown>;
  const guid = Number(parameters.nGuid);
  const lockOn = Number(parameters.nLockOn);
  return Number.isSafeInteger(guid) && guid > 0 && (lockOn === 0 || lockOn === 1)
    ? { guid, lockOn }
    : null;
}

export function createGatewayServer({
  config,
  logger,
  players,
  pvpSessions: sharedPvpSessions,
}: GatewayServerOptions): Server {
  if (!EventTowerCatalog.tryLoadDefault())
    logger.warn("event_tower.tables_unavailable", {
      message: String(EventTowerCatalog.loadError),
    });
  if (!TowerPetCatalog.tryLoadDefault())
    logger.warn("tower_pet.tables_unavailable", {
      message: String(TowerPetCatalog.loadError),
    });
  if (!NamedTowerCatalog.tryLoadDefault())
    logger.warn("named_tower.tables_unavailable", {
      message: String(NamedTowerCatalog.loadError),
    });
  if (!AnniversaryCatalog.tryLoadDefault())
    logger.warn("anniversary.tables_unavailable", {
      message: String(AnniversaryCatalog.loadError),
    });
  const chapterCatalog = ChapterCatalog.loadDefault();
  const gachaCatalog = GachaCatalog.loadDefault();
  const weaponGachaCatalog = GachaCatalog.loadDefault(0);
  const gachaRotation = GachaRotationCatalog.loadDefault(
    gachaCatalog.get(1)!,
    weaponGachaCatalog.get(1)!,
    config.gachaRotationDays,
  );
  const shopCatalog = ShopCatalog.loadDefault();
  const pvpSessions =
    sharedPvpSessions ??
    new PvpSessionManager({
      robotCount: config.pvp.robotCount,
      roomCloseSeconds: config.pvp.roomCloseSeconds,
    });

  const chapterSettlements = new Map<string, ChapterSettlements>();
  const chapterSettlementsOf = (account: string): ChapterSettlements => {
    let settlements = chapterSettlements.get(account);
    if (!settlements) {
      settlements = new Map();
      chapterSettlements.set(account, settlements);
    }
    return settlements;
  };

  function encodePvpTeamRaw(session: PvpSession): Buffer {
    const team = session.team;
    return makePvpTeam({
      teamId: team.teamId,
      leaderId: team.leaderId,
      mapId: team.mapId,
      playersRaw: team.players.map((player) =>
        makePvpPlayerBaseInfo({
          name: player.name,
          level: player.level,
          solutionRaw: player.solutionRaw,
          roleId: player.roleId,
          ready: player.ready,
          isInFormation: player.isInFormation,
        }),
      ),
      isPublic: team.isPublic,
      closeTime: team.closeTime,
      activityId: team.activityId,
      mgrId: team.mgrId,
    });
  }
  logger.info("game_data.chapter.loaded", { levels: chapterCatalog.size });
  logger.info("game_data.gacha.loaded", { pools: gachaCatalog.size });
  logger.info("game_data.weapon_gacha.loaded", { pools: weaponGachaCatalog.size });
  logger.info("game_data.shop.loaded", { goods: shopCatalog.size });
  return createServer((socket) => {
    const peer = peerName(socket);
    const context: ConnectionContext = {
      account: "offline",
      verifiedAccount: null,
      player: null,
      isNewPlayer: false,
      headpatResponses: new Map(),
      cafeResponses: new Map(),
      petResponses: new Map(),
      houseResponses: new Map(),
      activeChapter: null,
      activeBounty: null,
      lastBountySettlement: null,
    };
    let pending = Buffer.alloc(0);
    let receiveQueue: Promise<void> = Promise.resolve();
    let loggedIn = false;
    // Codex ids this socket has sent (null until the login list went out), and
    // whether a bag or task update went out since the last codex check.
    let rikiSent: Set<number> | null = null;
    let rikiCheckPending = false;
    // Task values this client holds: what the TASK_VALUE_RSP packets of this
    // socket sent (runbook P-01). The client's handler (native
    // Game.Player.OnTaskValueSyncRsp) merges key by key and never clears its
    // table (C# build notes, GameNotify.cs:22,268; TASK_CHANGE_RSP below already
    // sends only the changed ids), so a push needs only the keys that changed.
    // null until the first list of the socket, which is always full.
    let sentTaskValues: Map<string, number> | null = null;
    /**
     * Sends task values. The first list of a socket, the login list (the phone
     * logs in twice per socket), an answer to a request (serial other than 0)
     * and a `full` list carry every value; any other push
     * carries only the values that differ from what this socket sent before, and
     * nothing when none differ. A key the server dropped stays on the client, as
     * it did with full lists: the client never removes a key.
     */
    function sendTaskValues(
      serial: number,
      values: Readonly<Record<string, number>>,
      full = false,
    ): void {
      if (full || serial !== 0 || sentTaskValues === null) {
        sentTaskValues = new Map(Object.entries(values));
        send(COMMAND.TASK_VALUE_RSP, serial, makeTaskValueSync(values));
        return;
      }
      const changed: Record<string, number> = {};
      let count = 0;
      for (const [key, value] of Object.entries(values)) {
        if (sentTaskValues.get(key) === value) continue;
        changed[key] = value;
        sentTaskValues.set(key, value);
        count += 1;
      }
      if (count > 0) send(COMMAND.TASK_VALUE_RSP, 0, makeTaskValueSync(changed));
    }
    let mailDate: string | null = null;
    let mailResetTimer: ReturnType<typeof setTimeout> | undefined;
    // Pushes that PVP_APPLY_BEGIN_MATCH_REQ schedules for this socket. END_MATCH,
    // EXIT_TEAM and the close of the socket cancel them, so a cancelled match
    // gets no team data and no fight connect.
    const pvpMatchTimers = new Set<ReturnType<typeof setTimeout>>();
    function schedulePvpMatchPush(push: () => void, delayMs: number): void {
      const timer = setTimeout(() => {
        pvpMatchTimers.delete(timer);
        if (socket.destroyed) return;
        push();
      }, delayMs);
      pvpMatchTimers.add(timer);
    }
    function cancelPvpMatchPushes(): void {
      for (const timer of pvpMatchTimers) clearTimeout(timer);
      pvpMatchTimers.clear();
    }
    logger.info("gateway.connected", { peer });

    function send(
      command: number,
      serial: number,
      payload: Buffer = Buffer.alloc(0),
      returnCode = 0,
    ): void {
      const packet = makePacket(command, serial, payload, returnCode);
      socket.write(packet);
      if (
        command === COMMAND.ITEM_UPDATE_NTF ||
        command === COMMAND.ITEM_NTF ||
        command === COMMAND.TASK_VALUE_RSP
      )
        rikiCheckPending = true;
      const preview = hexPreview(packet, config.logging.maxPayloadHexBytes);
      logger.debug("gateway.send", {
        peer,
        command,
        commandName: commandName(command),
        serial,
        returnCode,
        packetBytes: packet.length,
        payloadBytes: payload.length,
        packetHex: preview.hex,
        packetHexTruncated: preview.truncated,
      });
    }

    // S2C.CallClientError hides the blocking overlay and shows ui.Error.<err>.
    function sendCallClientError(err: number): void {
      send(COMMAND.NTF_S2C_CALL, 0, makeServerLuaCall("CallClientError", { err }));
    }

    function updateMailbox(action: MailAction, now: number) {
      // The daily draw mail is retired (progress modes): no awards.
      return players.updateMailbox(context.account, action, [], now);
    }

    async function refreshDailyMail(now = Date.now()): Promise<void> {
      const date = dailySignUpOperationalDate(now);
      if (!loggedIn || (mailDate && date <= mailDate)) return;
      const result = await updateMailbox({ kind: "list" }, now);
      context.player = result.player;
      if (socket.destroyed) return;
      if (result.taskValuesChanged) sendTaskValues(0, result.player.taskValues);
      const messages = result.player.mail?.messages ?? [];
      if (!mailDate) {
        send(COMMAND.GET_MAIL_RSP, 0, makeMailListResponse(messages));
      } else {
        for (const mail of messages
          .filter(({ operationalDate }) => operationalDate === date)
          .reverse()) {
          send(COMMAND.ADD_MAIL_NTF, 0, makeAddMailNotification(mail));
        }
      }
      mailDate = date;
    }

    function scheduleDailyMailRefresh(now = Date.now()): void {
      clearTimeout(mailResetTimer);
      if (!loggedIn || socket.destroyed) return;
      const reset = Date.parse(`${dailySignUpOperationalDate(now)}T20:00:00.000Z`);
      mailResetTimer = setTimeout(() => {
        receiveQueue = receiveQueue
          .then(async () => {
            if (!socket.destroyed) await refreshDailyMail();
          })
          .catch((error: unknown) => {
            logger.error("mail.rollover_failed", { peer, message: String(error) });
          })
          .finally(() => scheduleDailyMailRefresh());
      }, reset - now);
      mailResetTimer.unref();
    }

    async function syncPhoneEvents(storyPath?: string): Promise<void> {
      if (!loggedIn || !context.player) return;
      const result = await players.syncPhoneEvents(context.account, storyPath);
      context.player = result.player;
      const emit = (nCmd: number, nNpcId: number, nMsgId: number) =>
        send(
          COMMAND.NTF_S2C_CALL,
          0,
          makeServerLuaCall("ServerPhoneMsg", {
            nError: 0,
            nCmd,
            nNpcId,
            nMsgId,
            nSelectId: 0,
          }),
        );
      for (const { initiator, topicId } of result.letters) emit(3, initiator, topicId);
      for (const { topicId } of result.moments.newPosts) {
        const definition = getMomentDefinition(topicId);
        if (definition) emit(1, definition.initiator, topicId);
      }
      for (const topicId of result.moments.newPublishableIds) emit(9, 0, topicId);
    }

    function sendGirlUpdates(girls: readonly GirlState[]): void {
      // One packet per girl: the client message holds a single GirlInfo.
      for (const girl of girls)
        send(COMMAND.GIRL_UPDATE_NTF, 0, makeGirlUpdateNotification(girl));
    }

    /** Club missions 50008/50009: kill counts of a stage or bounty result. */
    async function syncClubBattle(parameters: Record<string, unknown>): Promise<void> {
      // The achievement missions count the same fight stats (kills, shields, streak).
      const counted = await players.recordBattleStats(context.account, parameters);
      const player =
        (await players.recordClubBattle(
          context.account,
          Number(parameters.totalkillMonster) || 0,
          Number(parameters.killElite) || 0,
        )) ?? counted;
      if (!player) return;
      context.player = player;
      sendTaskValues(0, player.taskValues);
    }

    async function claimAchievementAward(
      activityId: number | null,
      achievementId: number,
      other = false,
    ): Promise<void> {
      try {
        const result = other
          ? await players.claimOtherAchievementAward(context.account, achievementId)
          : activityId === null
            ? await players.claimAchievementAward(context.account, achievementId)
            : await players.claimActivityAchievementAward(
                context.account,
                activityId,
                achievementId,
              );
        context.player = result.player;
        // The client callback takes no data and redraws from the task values,
        // so they go out before MissionMgrMsg.
        sendTaskValues(0, result.player.taskValues);
        if (result.updatedItems.length > 0) {
          send(
            COMMAND.ITEM_UPDATE_NTF,
            0,
            makeItemUpdateNotification(result.updatedItems),
          );
        }
        sendGirlUpdates(result.updatedGirls);
        for (const money of result.updatedMoney) {
          send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
        }
        send(
          COMMAND.NTF_S2C_CALL,
          0,
          makeServerLuaCall("MissionMgrMsg", { nError: 0, nMission: 0 }),
        );
        logger.info("lua.callback", {
          peer,
          account: context.account,
          method: "MissionMgrMsg",
          feature:
            activityId === null ? "achievement.award" : "activity_achievement.award",
          activityId,
          achievementId,
          awards: result.awards,
        });
      } catch (error) {
        if (!(error instanceof AchievementAwardError)) throw error;
        // MissionManager:Dispatcher compares nError with 0, and the page waits
        // behind a blocking mask, so a refusal answers too.
        send(
          COMMAND.NTF_S2C_CALL,
          0,
          makeServerLuaCall("MissionMgrMsg", { nError: 1, nMission: 0 }),
        );
        logger.warn("achievement.claim_rejected", {
          peer,
          account: context.account,
          activityId,
          achievementId,
          reason: error.reason,
        });
      }
    }

    function sendPromiseUpdates(
      result: PromiseOperationResult,
      syncTaskValues = false,
    ): void {
      context.player = result.player;
      if (result.updatedItems.length > 0) {
        send(
          COMMAND.ITEM_UPDATE_NTF,
          0,
          makeItemUpdateNotification(result.updatedItems),
        );
      }
      for (const money of result.updatedMoney) {
        send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
      }
      sendGirlUpdates(result.updatedGirls);
      if (syncTaskValues) sendTaskValues(0, result.player.taskValues);
      for (const taskId of result.completedTaskIds) {
        send(
          COMMAND.NTF_S2C_CALL,
          0,
          makeServerLuaCall("LuaCall", {
            sCmd: 238,
            tbParam: { taskId },
          }),
        );
      }
    }

    /**
     * A bought exterior pack adds furniture that the running client does not see: it reads the house only at
     * login (GET_HOUSEINFO). The same push as a shop buy of furniture tells it at once.
     */
    function sendNewExteriors(
      roleId: number,
      furniture: readonly CafeFurnitureState[],
    ): void {
      if (furniture.length)
        send(COMMAND.ADD_FURNITURE_RSP, 0, makeAddFurnitureResponse(roleId, furniture));
    }

    function sendCafeUpdates(result: CafeOperationResult): void {
      sendPromiseUpdates(result, result.taskValuesChanged);
      if (result.updatedFurniture.length) {
        send(
          COMMAND.ADD_FURNITURE_RSP,
          0,
          makeAddFurnitureResponse(result.player.roleId, result.updatedFurniture),
        );
      }
      for (const theme of result.updatedThemes) {
        send(
          COMMAND.ADD_HOUSE_THEME_RSP,
          0,
          makeAddHouseThemeResponse(result.player.roleId, theme),
        );
      }
    }

    function sendCafeNotifications(notifications: readonly CafeNotification[]): void {
      for (const notification of notifications) {
        send(
          COMMAND.NTF_S2C_CALL,
          0,
          notification.method
            ? makeServerLuaCall(notification.method, notification.parameters)
            : makeServerLuaCall("LuaCall", {
                sCmd: notification.command,
                tbParam: notification.parameters,
              }),
        );
      }
    }

    function sendPvpFightConnect(session: PvpSession, roleId: number): void {
      const room = pvpSessions.createRoom(roleId);
      if (!room) return;
      const playerListRaw = makePvpPlayerList(
        session.team.players.map((player, index) =>
          makePvpPlayerInfo({
            index,
            name: player.name,
            camp: 1,
            solutionRaw: player.solutionRaw,
            roleId: player.roleId,
            code: 0,
            serverId: config.serverList.id,
            level: player.level,
          }),
        ),
      );
      logger.info("pvp.fight.notify_connect", {
        peer,
        account: context.account,
        roomId: room.roomId,
        mapId: room.mapId,
        players: session.team.players.length,
        fight: `${config.gateway.advertisedHost}:${config.pvp.fightPort}`,
      });
      send(
        COMMAND.PVP_NOTIFY_CONNECT_TO_PVP,
        0,
        makePvpNotifyConnectToPvp({
          seed: room.seed,
          ip: config.gateway.advertisedHost,
          port: config.pvp.fightPort,
          mapId: room.mapId,
          code: 0,
          myIdx: 0,
          reconnect: false,
          roleId,
          playerListRaw,
          roomId: room.roomId,
        }),
      );
      // 结算奖励占位：战斗由客户端本地模拟，服务器无法获知战果，开战即
      // 预置一份固定奖励（LuaCall 221 → PvpClient:SetRewardInfo），
      // UI_PVPSuccess 开战结束后读取 PvpClient.Reward 展示。
      setTimeout(() => {
        if (socket.destroyed) return;
        send(
          COMMAND.NTF_S2C_CALL,
          0,
          makeServerLuaCall("LuaCall", {
            sCmd: 221,
            tbParam: {
              MasterExp: 100,
              CardExp: 100,
              totalEnemyCount: 0,
              tbNew: [],
              tbDaily: [],
              tbOld: [],
            },
          }),
        );
      }, 3000);
    }

    async function syncVigourRecovery(now = Date.now()): Promise<void> {
      if (!loggedIn || !context.account) return;
      const result = await players.syncVigourRecovery(context.account, now);
      context.player = result.player;
      for (const money of result.updatedMoney) {
        send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
      }
      if (result.taskChanged) {
        sendTaskValues(0, result.player.taskValues);
      }
    }

    /**
     * After a packet whose handling sent bag or task updates: pushes RikiData
     * for each codex id the client does not have yet, so a new card, weapon,
     * CG or song shows in the codex without a new login. The repository set
     * task 53/Id in the write that added the item (riki-codex-data.ts); this
     * only reads the save.
     */
    function syncRikiCodex(): void {
      if (!rikiSent || !rikiCheckPending || !context.account || socket.destroyed)
        return;
      rikiCheckPending = false;
      const player = players.get(context.account);
      if (!player) return;
      for (const id of unlockedRikiIds(player)) {
        if (rikiSent.has(id)) continue;
        rikiSent.add(id);
        send(COMMAND.RIKI_DATA_RSP, 0, makeRikiData(id));
      }
    }

    async function handlePacket(packetBuffer: Buffer): Promise<void> {
      const packet = readPacket(packetBuffer);
      const preview = hexPreview(packet.payload, config.logging.maxPayloadHexBytes);
      logger.debug("gateway.receive", {
        peer,
        command: packet.command,
        commandName: commandName(packet.command),
        serial: packet.serial,
        returnCode: packet.returnCode,
        packetBytes: packet.size,
        payloadBytes: packet.payload.length,
        payloadHex: preview.hex,
        payloadHexTruncated: preview.truncated,
      });

      if (packet.command === COMMAND.VERIFY_REQ) {
        loggedIn = false;
        // A new VERIFY starts a new session on this socket: its login list is full.
        sentTaskValues = null;
        mailDate = null;
        clearTimeout(mailResetTimer);
        context.verifiedAccount = null;
        const fields = decodeFields(packet.payload);
        const platform = firstString(fields, 1);
        context.account =
          config.release?.singlePlayerAccount ?? firstString(fields, 2, "offline");
        context.player = await players.getOrCreate(context.account);
        context.account = context.player.account;
        context.verifiedAccount = context.player.account;
        context.isNewPlayer = context.player.lastLoginAt === null;
        logger.info("session.verified", {
          peer,
          account: context.account,
          platform,
          roleId: context.player.roleId,
          isNewPlayer: context.isNewPlayer,
        });
        send(
          COMMAND.VERIFY_RSP,
          packet.serial,
          makeVerifyResponse(context.player, config.serverList, context.isNewPlayer),
        );
        return;
      }

      if (packet.command === COMMAND.LOGIN_REQ) {
        const fields = decodeFields(packet.payload);
        // LOGIN can contain only the saved username, while VERIFY's identity
        // includes its password. Keep this socket attached to its verified save.
        context.account =
          config.release?.singlePlayerAccount ??
          context.verifiedAccount ??
          firstString(fields, 1, context.account);
        context.player = await players.getOrCreate(context.account);
        context.isNewPlayer = context.player.lastLoginAt === null;
        context.player = await players.markLogin(context.account);
        logger.info("session.login", {
          peer,
          account: context.account,
          roleId: context.player.roleId,
          channel: firstString(fields, 10),
          isNewPlayer: context.isNewPlayer,
          clientUserState: firstNumber(fields, 9),
        });

        sendTaskValues(0, context.player.taskValues, true);
        await new Promise((resolve) => setTimeout(resolve, 20));
        send(
          COMMAND.LIVE2D_ENABLE_LEVEL_NTF,
          0,
          makeLive2DEnableLevelNotification(context.player.live2dEnableLevel),
        );
        send(
          COMMAND.LIVE2D_HX_STATE_NTF,
          0,
          makeLive2DHXNotification(context.player.live2dHX),
        );
        await new Promise((resolve) => setTimeout(resolve, 20));
        send(COMMAND.PLAYER_NTF, 0, makePlayerNotification(context.player));
        await new Promise((resolve) => setTimeout(resolve, 20));
        send(COMMAND.ITEM_NTF, 0, makeItemNotification(context.player));
        await new Promise((resolve) => setTimeout(resolve, 20));
        send(COMMAND.PHONE_MSG_NTF, 0, makePhoneMessageNotification(context.player));
        await new Promise((resolve) => setTimeout(resolve, 40));
        loggedIn = true;
        mailDate = null;
        try {
          await refreshDailyMail();
        } catch (error) {
          logger.warn("mail.login_sync_failed", { peer, message: String(error) });
        }
        send(COMMAND.LOGIN_RSP, packet.serial);
        // The whole codex list after the login reply, where the earlier C#
        // server sent it too (riki-codex-data.ts). markLogin set the tasks.
        rikiSent = new Set(unlockedRikiIds(context.player));
        send(COMMAND.RIKI_LIST_RSP, 0, makeRikiList([...rikiSent]));
        rikiCheckPending = false;
        scheduleDailyMailRefresh();
        return;
      }

      if (packet.command === COMMAND.TIME_REQ) {
        send(
          COMMAND.TIME_RSP,
          packet.serial,
          makeTimeResponse(
            Math.floor(Date.now() / 1_000),
            context.player?.serverZone ?? config.playerDefaults.serverZone,
          ),
        );
        await syncVigourRecovery();
        await refreshDailyMail();
        return;
      }

      if (packet.command === COMMAND.KEEP_ALIVE_REQ) {
        send(COMMAND.KEEP_ALIVE_RSP, packet.serial);
        await syncVigourRecovery();
        await refreshDailyMail();
        return;
      }

      const mailResponse = MAIL_RESPONSES.get(packet.command);
      if (mailResponse !== undefined) {
        if (!loggedIn) {
          send(mailResponse, packet.serial, Buffer.alloc(0), 1);
          return;
        }
        try {
          const now = Date.now();
          const action = parseMailAction(packet.command, packet.payload);
          if (action.kind !== "list") await refreshDailyMail(now);
          const result = await updateMailbox(action, now);
          context.player = result.player;
          if (action.kind === "list") {
            mailDate = dailySignUpOperationalDate(now);
            // The list may start a new day (girl mission, signature changes,
            // roster, energy activity); the 04:00 refresh then skips, so sync here.
            if (result.taskValuesChanged) sendTaskValues(0, result.player.taskValues);
            send(
              mailResponse,
              packet.serial,
              makeMailListResponse(result.player.mail?.messages ?? []),
            );
          } else {
            if (result.updatedItems.length) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            }
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            sendGirlUpdates(result.updatedGirls);
            if (result.taskValuesChanged) sendTaskValues(0, result.player.taskValues);
            send(
              mailResponse,
              packet.serial,
              makeMailMutationResponse(action, result.acceptedIds),
            );
            if (
              action.kind === "claim" &&
              result.acceptedIds.length < new Set(action.ids).size
            ) {
              send(
                COMMAND.GET_MAIL_RSP,
                0,
                makeMailListResponse(result.player.mail?.messages ?? []),
              );
            }
          }
        } catch (error) {
          logger.warn("mail.request_failed", {
            peer,
            command: packet.command,
            message: String(error),
          });
          send(mailResponse, packet.serial, Buffer.alloc(0), 1);
        }
        return;
      }

      if (packet.command === COMMAND.RENAME_REQ) {
        try {
          const name = parseRenameName(packet.payload);
          const before = players.get(context.account)?.money ?? [];
          context.player = await players.rename(context.account, name);
          // UI_ChangeName reads the rename count (task 1/14) the next time it
          // opens, and the Diamond counters show the cost of this one.
          sendTaskValues(0, context.player.taskValues);
          for (const money of context.player.money)
            if (
              money.count !== before.find((previous) => previous.id === money.id)?.count
            )
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
        } catch (error) {
          // UI_ChangeName waits for this reply; a non-zero code shows
          // ui.Error.<code> ("Failed to rename. Please try again.").
          send(COMMAND.RENAME_RSP, packet.serial, Buffer.alloc(0), RENAME_FAILED);
          logger.warn("player.rename_failed", {
            peer,
            account: context.account,
            message: String(error),
          });
          return;
        }
        send(COMMAND.RENAME_RSP, packet.serial);
        return;
      }

      if (packet.command === COMMAND.TASK_VALUE_REQ) {
        const player = context.player ?? (await players.getOrCreate(context.account));
        sendTaskValues(packet.serial, player.taskValues);
        return;
      }

      if (packet.command === COMMAND.TASK_CHANGE_REQ) {
        if (!loggedIn) {
          send(COMMAND.TASK_CHANGE_RSP, packet.serial, Buffer.alloc(0), 1);
          return;
        }
        const changes = parseTaskChanges(packet.payload);
        const { player, refusedIds } = await players.applyClientTaskChanges(
          context.account,
          changes,
        );
        context.player = player;
        const stored = (id: number): number => player.taskValues[String(id)] ?? 0;
        if (refusedIds.length > 0) {
          // The client already holds the refused value locally. Send the true
          // value back before the reply; an id with no stored value goes as 0.
          // A full list: the client's copy differs from what was sent before.
          sendTaskValues(
            0,
            {
              ...player.taskValues,
              ...Object.fromEntries(refusedIds.map((id) => [String(id), stored(id)])),
            },
            true,
          );
        }
        // Like the C# build: the reply carries the stored values, not the request.
        send(
          COMMAND.TASK_CHANGE_RSP,
          packet.serial,
          makeTaskValueSync(
            Object.fromEntries(changes.map(({ id }) => [String(id), stored(id)])),
          ),
        );
        // The client now holds these values: later pushes leave them out.
        for (const { id } of changes) sentTaskValues?.set(String(id), stored(id));
        return;
      }

      if (packet.command === COMMAND.GET_HOUSEINFO_REQ) {
        try {
          const own = players.get(context.account);
          if (!own) throw new Error("Unauthenticated house request");
          const { roleId } = parseHouseInfoRequest(packet.payload);
          const player =
            roleId === 0 || roleId === own.roleId ? own : players.getByRoleId(roleId);
          if (!player) throw new Error("House does not exist");
          if (player.roleId === own.roleId) context.player = player;
          send(
            COMMAND.GET_HOUSEINFO_RSP,
            packet.serial,
            makeHouseInfoResponse(
              player.roleId,
              player.cafe.furniture ?? [],
              player.cafe.rooms,
              player.cafe.themes,
              undefined,
              cafePetList(player),
            ),
          );
          logger.info("house.info.response", {
            account: context.account,
            roleId: player.roleId,
            furnitureCount: player.cafe.furniture?.length ?? 0,
          });
        } catch (error) {
          send(COMMAND.GET_HOUSEINFO_RSP, packet.serial, Buffer.alloc(0), 1);
          logger.warn("house.info.rejected", {
            reason: error instanceof Error ? error.message : String(error),
          });
        }
        return;
      }

      if (
        packet.command === COMMAND.ADD_FURNITURE_REQ ||
        packet.command === COMMAND.ADD_HOUSE_THEME_REQ ||
        packet.command === COMMAND.DELETE_HOUSE_THEME_REQ
      ) {
        const responseCommand = packet.command + 1;
        const key =
          packet.serial > 0
            ? `${packet.command}:${packet.serial}:${createHash("sha256").update(packet.payload).digest("hex")}`
            : null;
        const now = Date.now();
        const cached = lookupCached(context.houseResponses, key, now);
        if (cached) {
          send(responseCommand, packet.serial, cached.response);
          return;
        }
        try {
          const own = players.get(context.account);
          if (!own) throw new Error("Unauthenticated house mutation");
          let response: Buffer;
          if (packet.command === COMMAND.ADD_FURNITURE_REQ) {
            const request = parseAddFurnitureRequest(packet.payload);
            if (request.roleId !== 0 && request.roleId !== own.roleId)
              throw new Error("Foreign house mutation");
            const result = await players.materializeCafeFurniture(
              context.account,
              request.templateIds,
            );
            sendPromiseUpdates(result, result.taskValuesChanged);
            response = makeAddFurnitureResponse(own.roleId, result.updatedFurniture);
          } else if (packet.command === COMMAND.ADD_HOUSE_THEME_REQ) {
            const request = parseAddHouseThemeRequest(packet.payload);
            if (request.roleId !== 0 && request.roleId !== own.roleId)
              throw new Error("Foreign house mutation");
            const templateId = request.theme.templateThemeId;
            if (!templateId) throw new Error("Missing predefined theme identity");
            const result = await players.buyPredefinedCafeTheme(
              context.account,
              templateId,
              request.templateIds.length ? request.templateIds : undefined,
            );
            sendPromiseUpdates(result, result.taskValuesChanged);
            response = makeAddHouseThemeResponse(
              own.roleId,
              result.theme,
              result.updatedFurniture,
            );
          } else {
            const request = parseDeleteHouseThemeRequest(packet.payload);
            if (request.roleId !== 0 && request.roleId !== own.roleId)
              throw new Error("Foreign house mutation");
            const result = await players.deleteHouseTheme(
              context.account,
              request.themeId,
            );
            sendPromiseUpdates(result);
            response = makeDeleteHouseThemeResponse(own.roleId, request.themeId);
          }
          send(responseCommand, packet.serial, response);
          if (key) {
            rememberResponse(
              context.houseResponses,
              key,
              { response },
              now + SETTLEMENT_CACHE_TTL_MS,
            );
          }
        } catch (error) {
          send(responseCommand, packet.serial, Buffer.alloc(0), 1);
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("CallClientTip", ["Error.1"]),
          );
          logger.warn("house.commerce.rejected", {
            account: context.account,
            command: packet.command,
            reason: error instanceof Error ? error.message : String(error),
          });
        }
        return;
      }

      if (packet.command === COMMAND.UPDATE_HOUSE_REQ) {
        const key =
          packet.serial > 0
            ? `${packet.command}:${packet.serial}:${createHash("sha256").update(packet.payload).digest("hex")}`
            : null;
        const now = Date.now();
        const cached = lookupCached(context.houseResponses, key, now);
        if (cached) {
          send(COMMAND.UPDATE_HOUSE_RSP, packet.serial, cached.response);
          return;
        }
        try {
          const changes = parseUpdateHouseRequest(packet.payload);
          const result = await players.persistHouseChanges(context.account, changes);
          sendPromiseUpdates(result, true);
          const response = makeUpdateHouseResponse(result.player.roleId, {
            rooms: result.updatedRooms,
            furniture: result.updatedFurniture,
            themes: result.updatedThemes,
          });
          send(COMMAND.UPDATE_HOUSE_RSP, packet.serial, response);
          if (key) {
            rememberResponse(
              context.houseResponses,
              key,
              { response },
              now + SETTLEMENT_CACHE_TTL_MS,
            );
          }
          logger.info("house.layout.saved", {
            account: context.account,
            furnitureChanges: changes.furniture.length,
            roomChanges: changes.rooms.length,
            themeChanges: changes.themes.length,
          });
        } catch (error) {
          send(COMMAND.UPDATE_HOUSE_RSP, packet.serial, Buffer.alloc(0), 1);
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("CallClientTip", ["Error.1"]),
          );
          logger.warn("house.layout.rejected", {
            account: context.account,
            reason: error instanceof Error ? error.message : String(error),
          });
        }
        return;
      }

      if (packet.command === COMMAND.HOUSE_RANDOM_REQ) {
        send(
          COMMAND.HOUSE_RANDOM_RSP,
          packet.serial,
          makeHouseRandomResponse(NPC_CAFE_ROLE_IDS),
        );
        logger.info("house.random.response", {
          peer,
          account: context.account,
          roleCount: NPC_CAFE_ROLE_IDS.length,
        });
        return;
      }

      if (packet.command === COMMAND.HOUSE_OTHER_REQ) {
        const own = players.get(context.account);
        let roleId: number;
        try {
          ({ roleId } = parseOtherHouseInfoRequest(packet.payload));
        } catch (error) {
          logger.warn("house.other.ignored", {
            account: context.account,
            roleId: undefined,
            reason: error instanceof Error ? error.message : String(error),
          });
          return;
        }
        if (!own) {
          logger.warn("house.other.ignored", {
            account: context.account,
            roleId,
            reason: "Unauthenticated house request",
          });
          return;
        }
        if (roleId === own.roleId) {
          logger.warn("house.other.ignored", {
            account: context.account,
            roleId,
            reason: "Own house",
          });
          return;
        }
        if (!isNpcCafeRoleId(roleId)) {
          logger.warn("house.other.ignored", {
            account: context.account,
            roleId,
            reason: "Not an NPC café",
          });
          return;
        }
        const built = buildNpcCafe(
          roleId,
          own,
          Date.now(),
          cafeComfort(own, CafeCatalog.loadDefault()),
        );
        send(
          COMMAND.HOUSE_OTHER_RSP,
          packet.serial,
          makeOtherHouseInfoResponse(roleId, built.roleName, built.house, built.cafe),
        );
        logger.info("house.other.response", {
          account: context.account,
          roleId,
          furnitureCount: built.house.furniture.length,
        });
        return;
      }

      if (packet.command === COMMAND.C2S_CALL_REQ) {
        const call = parseLuaCall(packet.payload);
        const luaCommand = parseNumericLuaCommand(call);
        if (
          config.release &&
          (!loggedIn ||
            luaCommand === 9999 ||
            luaCommand === 999999 ||
            /^(?:gm|debug|test|console|eval|execute|grant|admin)/i.test(
              call?.method ?? "",
            ))
        ) {
          send(COMMAND.C2S_CALL_RSP, packet.serial, Buffer.alloc(0), 1);
          logger.warn("release.call_rejected", {
            method: call?.method,
            command: luaCommand,
          });
          return;
        }
        const girlTrainingCall = parseGirlTrainingCall(call);
        const girlAppearanceCall = parseGirlAppearanceCall(call);
        const girlGiftCall = parseGirlGiftCall(call);
        const doRechargeCall = parseDoRechargeCall(call);
        const girlLevelAwardCall = parseGirlLevelAwardCall(call);
        const girlEndTrainCall = parseGirlEndTrainCall(call);
        const girlInterruptTrainCall = parseGirlInterruptTrainCall(call);
        const girlViewStoryCall = parseGirlViewStoryCall(call);
        logger.info("lua.call", {
          peer,
          account: context.account,
          ...(call ? { method: call.method, json: call.json } : {}),
        });
        send(COMMAND.C2S_CALL_RSP, packet.serial);
        if (luaCommand === 7) {
          // Force_Fight: the client ignores the reply content. Source: C# build
          // server/src/SssjServer.Game/Handlers/EventMiscFeature.cs:50.
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", { sCmd: 7, tbParam: {} }),
          );
          return;
        }
        const dataDrillCall = parseDataDrillCall(call);
        if (dataDrillCall) {
          const { command, tbParam, viaDoSettle } = dataDrillCall;
          const reply = (parameters: unknown): void => {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeSettlementReply(viaDoSettle, command, parameters),
            );
          };
          if (command === LUA_COMMAND_FAIL_TOWER) {
            reply({});
            return;
          }
          const args = positionalArguments(tbParam);
          const request =
            command === LUA_COMMAND_GET_TOWER
              ? ({ kind: "get" } as const)
              : command === LUA_COMMAND_ENTER_TOWER
                ? ({ kind: "enter", args } as const)
                : command === LUA_COMMAND_PASS_TOWER
                  ? ({ kind: "settle", args } as const)
                  : command === LUA_COMMAND_CHALLENGE_EXIT_SAVE
                    ? ({ kind: "exit", keep: tbParam === true } as const)
                    : ({ kind: "claim" } as const);
          const result = await players.handleDataDrill(context.account, request);
          // Items, money and task values first: the result screen reads them.
          // A full task sync, not a delta: the Data Drill screens read every
          // group-9 value after a weekly or daily reset.
          sendPromiseUpdates(result, false);
          sendTaskValues(0, result.player.taskValues, true);
          if (request.kind === "get") {
            reply({ ActivityType: DATA_DRILL_ACTIVITY_TYPE });
          } else if (request.kind === "exit") {
            reply({});
          } else if (request.kind === "claim") {
            reply(
              result.claimed ? { res: true, Reward: result.claimed } : { res: false },
            );
          } else if (result.outcome?.ok) {
            reply(result.outcome.reply);
          } else {
            reply({ nError: result.outcome?.ok === false ? result.outcome.error : 2 });
          }
          logger.info("data_drill.call", {
            account: context.account,
            command,
            kind: request.kind,
            ...(result.outcome?.ok === false ? { error: result.outcome.error } : {}),
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_GIRL_MISSION_FINISH) {
          // GirlMissionManager sends 173 once the mission task reaches its
          // target; the server counted it already. The client registers no
          // client branch for 173 (LuaCall.lua:2814-2819), so the empty reply
          // the original server sent (its tbRet was nil) only acknowledges it.
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_GIRL_MISSION_FINISH,
              tbParam: {},
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            command: LUA_COMMAND_GIRL_MISSION_FINISH,
            feature: "girl_mission.finish",
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_GIRL_MISSION_REWARD) {
          const outer = (call?.parameters ?? {}) as Record<string, unknown>;
          const parameters =
            outer.tbParam && typeof outer.tbParam === "object"
              ? (outer.tbParam as Record<string, unknown>)
              : {};
          const missionId = Number(parameters.nId);
          try {
            const result = await players.claimGirlMissionReward(
              context.account,
              missionId,
            );
            context.player = result.player;
            // OnReward reads the girl (GirlCommon:IsMaxLevel) and redraws from
            // the task values, so both go out before the reply.
            sendTaskValues(0, result.player.taskValues);
            if (result.updatedItems.length > 0)
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            for (const money of result.updatedMoney)
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            sendGirlUpdates(result.updatedGirls);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_GIRL_MISSION_REWARD,
                tbParam: result.response,
              }),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              command: LUA_COMMAND_GIRL_MISSION_REWARD,
              feature: "girl_mission.reward",
              missionId,
              girlId: result.response.love.girlID,
              affection: result.response.love.nAdd,
            });
          } catch (error) {
            if (!(error instanceof GirlMissionError)) throw error;
            // A stale client (a new day, a claimed mission) redraws from the
            // stored values; OnReward then returns at once without `reward`.
            const stored = players.get(context.account);
            if (stored) sendTaskValues(0, stored.taskValues);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_GIRL_MISSION_REWARD,
                tbParam: { nError: 1 },
              }),
            );
            logger.warn("girl_mission.reward_rejected", {
              peer,
              account: context.account,
              missionId,
              reason: error.reason,
            });
          }
          return;
        }
        if (luaCommand === LUA_COMMAND_GIRL_TEST_LEVEL_PASS) {
          const outer = (call?.parameters ?? {}) as Record<string, unknown>;
          const parameters =
            outer.tbParam && typeof outer.tbParam === "object"
              ? (outer.tbParam as Record<string, unknown>)
              : {};
          const levelId = Number(parameters.levelID);
          const passType = Number(parameters.passType);
          const info = parameters.info;
          const result = await players.girlTestLevelPass(context.account, {
            levelId,
            passType,
            info,
          });
          context.player = result.player;
          sendTaskValues(0, result.player.taskValues);
          if (result.updatedItems.length > 0)
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
          for (const money of result.updatedMoney)
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_GIRL_TEST_LEVEL_PASS,
              tbParam: result.awards.length > 0 ? { Award: result.awards[0] } : {},
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            command: LUA_COMMAND_GIRL_TEST_LEVEL_PASS,
            feature: "girl_test.level_pass",
            levelId,
            passType,
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_GIRL_TEST_AWARD_ONE) {
          const outer = (call?.parameters ?? {}) as Record<string, unknown>;
          const parameters =
            outer.tbParam && typeof outer.tbParam === "object"
              ? (outer.tbParam as Record<string, unknown>)
              : {};
          const rewardId = Number(parameters.rewardID);
          const result = await players.claimGirlTestRewards(context.account, [
            rewardId,
          ]);
          context.player = result.player;
          sendTaskValues(0, result.player.taskValues);
          if (result.updatedItems.length > 0)
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
          for (const money of result.updatedMoney)
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_GIRL_TEST_AWARD_ONE,
              tbParam: {
                ID: rewardId,
                Award: result.paid[0]?.awards ?? [],
              },
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            command: LUA_COMMAND_GIRL_TEST_AWARD_ONE,
            feature: "girl_test.award",
            rewardId,
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_GIRL_TEST_AWARD_SOME) {
          const outer = (call?.parameters ?? {}) as Record<string, unknown>;
          const parameters =
            outer.tbParam && typeof outer.tbParam === "object"
              ? (outer.tbParam as Record<string, unknown>)
              : {};
          const raw = parameters.rewardIDS;
          const rewardIds = Array.isArray(raw)
            ? raw.map((id) => Number(id)).filter((id) => Number.isSafeInteger(id))
            : [];
          const result = await players.claimGirlTestRewards(context.account, rewardIds);
          context.player = result.player;
          sendTaskValues(0, result.player.taskValues);
          if (result.updatedItems.length > 0)
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
          for (const money of result.updatedMoney)
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_GIRL_TEST_AWARD_SOME,
              tbParam: {
                AwardResult: Object.fromEntries(
                  result.paid.map(({ rewardId, awards }) => [String(rewardId), awards]),
                ),
              },
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            command: LUA_COMMAND_GIRL_TEST_AWARD_SOME,
            feature: "girl_test.award",
            rewardIds,
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_RANDOM_EVENT) {
          const row = await players.requestRandomEvent(context.account);
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_RANDOM_EVENT,
              tbParam: row ? { random_event_ID: randomEventMessage(row) } : {},
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            command: LUA_COMMAND_RANDOM_EVENT,
            feature: "random_event.offer",
            randomEventId: row?.id ?? null,
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_RANDOM_EVENT_COMPLETE) {
          const result = await players.completeRandomEvent(context.account);
          if (result) {
            if (result.updatedItems.length > 0)
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            for (const money of result.updatedMoney)
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_RANDOM_EVENT_COMPLETE,
                tbParam: { ret: true },
              }),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              command: LUA_COMMAND_RANDOM_EVENT_COMPLETE,
              feature: "random_event.complete",
              randomEventId: result.row.id,
            });
          } else {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_RANDOM_EVENT_COMPLETE,
                tbParam: { ret: false },
              }),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              command: LUA_COMMAND_RANDOM_EVENT_COMPLETE,
              feature: "random_event.complete",
              randomEventId: null,
            });
          }
          return;
        }
        const outerParameters =
          call?.parameters && typeof call.parameters === "object"
            ? (call.parameters as Record<string, unknown>)
            : {};
        const luaParameters =
          outerParameters.tbParam && typeof outerParameters.tbParam === "object"
            ? (outerParameters.tbParam as Record<string, unknown>)
            : {};
        const parsedItemBoxRequest =
          luaCommand === 75 || luaCommand === 76
            ? parseItemBoxOpenRequest(luaParameters.gdpln, luaParameters.select)
            : null;
        const itemBoxRequest =
          parsedItemBoxRequest &&
          itemBoxCatalog().opens(parsedItemBoxRequest.gdpl) &&
          !rotationSelectorCatalog().isItem(parsedItemBoxRequest.gdpl)
            ? parsedItemBoxRequest
            : null;
        if (itemBoxRequest) {
          try {
            const result = await players.openItemBox(context.account, itemBoxRequest);
            context.player = result.player;
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
            for (const money of result.updatedMoney)
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            sendGirlUpdates(result.updatedGirls);
            // Awards can write task values (head frames, list marks: auto-use-item-data.ts).
            sendTaskValues(0, result.player.taskValues);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: luaCommand,
                tbParam: result.awards,
              }),
            );
          } catch (error) {
            if (!(error instanceof ItemBoxError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", { sCmd: luaCommand, tbParam: [] }),
            );
            logger.warn("item_box.rejected", {
              account: context.account,
              reason: error.reason,
            });
          }
          return;
        }
        if (luaCommand === 76) {
          try {
            const result = await players.openRotationSelector(
              context.account,
              luaParameters.gdpln,
              luaParameters.select,
            );
            context.player = result.player;
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
            sendGirlUpdates(result.updatedGirls);
            sendTaskValues(0, result.player.taskValues);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", { sCmd: 76, tbParam: result.awards }),
            );
          } catch (error) {
            if (!(error instanceof RotationSelectorError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", { sCmd: 76, tbParam: { nError: 1 } }),
            );
            logger.warn("rotation.selector.rejected", {
              account: context.account,
              reason: error.reason,
            });
          }
          return;
        }
        if (luaCommand === LUA_COMMAND_RECRUIT_PLAN_AWARD) {
          // RecruitKRLogic:OnServerAward: Error > 0 shows ui.Error.<n>; tbAward opens
          // the reward window; the open plan screen redraws from the task values.
          const outer = call!.parameters as Record<string, unknown>;
          const parameters =
            outer.tbParam && typeof outer.tbParam === "object"
              ? (outer.tbParam as Record<string, unknown>)
              : {};
          const activityId = Number(parameters.nId);
          const day = Number(parameters.nIdx);
          const all = parameters.bGetAll === true;
          const reply = (tbParam: Record<string, unknown>): void => {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_RECRUIT_PLAN_AWARD,
                tbParam,
              }),
            );
          };
          try {
            const result = await players.claimRecruitPlanDays(
              context.account,
              activityId,
              day,
              all,
            );
            context.player = result.player;
            if (result.updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            }
            sendGirlUpdates(result.updatedGirls);
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            // Full list, recorded by the socket's delta tracker.
            sendTaskValues(0, result.player.taskValues, true);
            reply({ nId: activityId, nIdx: day, tbAward: result.awards });
            logger.info("recruit_plan.claimed", {
              peer,
              account: context.account,
              activityId,
              days: result.days,
            });
          } catch (error) {
            if (!(error instanceof RecruitPlanError)) throw error;
            reply({ nId: activityId, nIdx: day, Error: 1 });
            logger.warn("recruit_plan.claim_rejected", {
              peer,
              account: context.account,
              activityId,
              day,
              reason: error.reason,
            });
          }
          return;
        }
        if (call?.method === "ItemFlushFlag") {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const cmd =
            typeof parameters.nCmd === "number"
              ? parameters.nCmd
              : Number(parameters.nCmd);
          if (cmd === 1 || cmd === 3 || cmd === 4) {
            return;
          }
          if (cmd === 2) {
            const guid =
              typeof parameters.nGuid === "number"
                ? parameters.nGuid
                : Number(parameters.nGuid);
            const result = await players.useEnergyItem(context.account, guid);
            if (!result) {
              logger.warn("item.energy.rejected", {
                peer,
                account: context.account,
                guid,
              });
              return;
            }
            context.player = result.player;
            if (result.updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            }
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            if (result.taskChanged) {
              sendTaskValues(0, result.player.taskValues);
            }
            if (result.error === 0) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("UseItemMsg", {
                  Class:
                    typeof parameters.Class === "string"
                      ? parameters.Class
                      : "UI_Accumulator",
                  MoneyIdx: MONEY_VIGOUR,
                  MoneyNum: result.addedVigour,
                }),
              );
            } else {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("CallClientTip", [`Error.${result.error}`]),
              );
            }
            logger.info("item.energy.used", {
              peer,
              account: context.account,
              guid,
              addedVigour: result.addedVigour,
              error: result.error,
            });
            return;
          }
          logger.warn("item.flush_flag.unsupported", {
            peer,
            account: context.account,
            parameters,
          });
          return;
        }
        if (call?.method === "BuyRikiStory") {
          // UI_RikiStory: an event story of the codex for Riki coins (riki-codex-data.ts).
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const id = Number(parameters.Id);
          const result = await players.buyRikiStory(context.account, id);
          context.player = result.player;
          for (const money of result.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          if (result.status === "bought" || result.status === "owned") {
            // The id first: RspBuyRikiStory makes UI_RikiStory read GetAllRikiState.
            if (rikiSent && !rikiSent.has(id)) {
              rikiSent.add(id);
              send(COMMAND.RIKI_DATA_RSP, 0, makeRikiData(id));
            }
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("RspBuyRikiStory", { Id: id }),
            );
            logger.info("riki.story.bought", {
              peer,
              account: context.account,
              id,
              status: result.status,
            });
          } else {
            logger.warn("riki.story.rejected", {
              peer,
              account: context.account,
              id,
              reason: result.status,
            });
          }
          return;
        }
        if (call?.method === "ExChangeMoney") {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const type =
            typeof parameters.nType === "number"
              ? parameters.nType
              : Number(parameters.nType);
          const count =
            typeof parameters.nCount === "number"
              ? parameters.nCount
              : Number(parameters.nCount);
          const result = await players.exchangeMoney(context.account, type, count);
          context.player = result.player;
          for (const money of result.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          if (result.taskChanged) {
            sendTaskValues(0, result.player.taskValues);
          }
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("MoneyBuyMsg", { nError: result.error }),
          );
          logger.info("money.exchanged", {
            peer,
            account: context.account,
            type,
            count,
            error: result.error,
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_SET_HEAD_FRAME) {
          const outer = call?.parameters as { tbParam?: unknown } | undefined;
          const id = parseHeadFrameId(outer?.tbParam);
          const player = context.player ?? (await players.getOrCreate(context.account));
          if (id === null || !ownsHeadFrame(player, id)) {
            logger.warn("head_frame.rejected", {
              peer,
              account: context.account,
              id,
            });
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_SET_HEAD_FRAME,
                tbParam: { nError: 1 },
              }),
            );
            return;
          }
          context.player = await players.setHeadFrame(context.account, id);
          // The client keeps me.headframe from this push; ui_changeportrait.lua
          // compares it before it sends, so without it the old frame stays
          // until the next login.
          send(
            COMMAND.PLAYER_UPDATE_NTF,
            0,
            makePlayerFieldUpdateNotification(PLAYER_UPDATE_TYPE.HEAD_FRAME, id),
          );
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_SET_HEAD_FRAME,
              tbParam: [id],
            }),
          );
          logger.info("head_frame.updated", {
            peer,
            account: context.account,
            id,
          });
          return;
        }
        if (call?.method === "LockItem") {
          const request = parseItemLockCall(call);
          if (!request) {
            logger.warn("item.lock.invalid_request", {
              peer,
              account: context.account,
              parameters: call.parameters,
            });
            return;
          }
          try {
            const result = await players.setItemLock(
              context.account,
              request.guid,
              request.lockOn,
            );
            context.player = result.player;
            send(COMMAND.ITEM_UPDATE_NTF, 0, makeItemUpdateNotification([result.item]));
            logger.info("item.lock.updated", {
              peer,
              account: context.account,
              ...request,
            });
          } catch (error) {
            logger.warn("item.lock.rejected", {
              peer,
              account: context.account,
              ...request,
              reason: error instanceof Error ? error.message : String(error),
            });
          }
          return;
        }
        if (call?.method === "SignUpMsg") {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const signUpType = Number(parameters.nType);
          if (signUpType !== 1) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("NormalActivityMsg", {
                nType: 3,
                nSubType: signUpType,
                bSuccess: false,
                tbAward: [],
                isRefreshSign: false,
              }),
            );
            logger.warn("daily_sign_up.unsupported_type", {
              peer,
              account: context.account,
              signUpType,
            });
            return;
          }

          const result = await players.signUpDaily(context.account);
          context.player = result.player;
          sendTaskValues(0, result.player.taskValues);
          if (result.updatedItems.length > 0) {
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
          }
          sendGirlUpdates(result.updatedGirls);
          for (const money of result.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("NormalActivityMsg", {
              nType: 3,
              nSubType: 1,
              bSuccess: true,
              tbAward: result.awards,
              isRefreshSign: result.fresh,
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "NormalActivityMsg",
            feature: "daily_sign_up",
            fresh: result.fresh,
            cumulativeCount: result.cumulativeCount,
            awards: result.awards,
          });
          return;
        }
        if (call?.method === "NormalActivityGetAward") {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const activityId = Number(parameters.nActivityId);
          const achievementId = Number(parameters.nId);
          if (parameters.bClickTarget === true) {
            // Activity 20 cell tap: the client writes task group 27 itself.
            logger.info("activity.board.cell_tap", {
              account: context.account,
              activityId,
              id: achievementId,
            });
            return;
          }
          if (
            isSudokuBoardActivity(activityId) &&
            typeof parameters.nIndex === "number"
          ) {
            const result = await players.claimSudokuBoard(context.account, {
              activityId,
              index: parameters.nIndex,
              getAll: parameters.bGetAll === true,
            });
            context.player = result.player;
            if (result.changedTaskIds.length > 0)
              sendTaskValues(0, result.player.taskValues);
            if (result.updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            }
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            sendGirlUpdates(result.updatedGirls);
            // A refusal still answers, so the board redraws without a pop-up.
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("NormalActivityMsg", {
                nType: 6,
                tbReward: (result.claimed?.awards ?? []).map((award) => [...award]),
              }),
            );
            if (result.claimed) {
              logger.info("activity.board.claimed", {
                account: context.account,
                activityId,
                indices: result.claimed.indices,
                awards: result.claimed.awards,
              });
            } else {
              logger.warn("activity.board.rejected", {
                account: context.account,
                activityId,
                index: parameters.nIndex,
                reason: result.refusal,
              });
            }
            return;
          }
          if (activityId === ENERGY_ACTIVITY_ID) {
            const result = await players.claimEnergyActivity(context.account);
            sendPromiseUpdates(result, true);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("NormalActivityMsg", {
                nType: 4,
                nEnergy: result.energy,
                bFullAdd: result.claimed,
              }),
            );
            logger.info("activity.energy_claim", {
              account: context.account,
              claimed: result.claimed,
              energy: result.energy,
              reason: result.reason,
            });
            return;
          }
          if (activityId === EIGHT_DAY_SIGN_UP_ACTIVITY_ID) {
            try {
              const result = await players.claimEightDaySignUpAward(
                context.account,
                achievementId,
              );
              context.player = result.player;
              sendTaskValues(0, result.player.taskValues);
              if (result.updatedItems.length > 0) {
                send(
                  COMMAND.ITEM_UPDATE_NTF,
                  0,
                  makeItemUpdateNotification(result.updatedItems),
                );
              }
              sendGirlUpdates(result.updatedGirls);
              for (const money of result.updatedMoney) {
                send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
              }
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("MissionMgrMsg", {
                  nError: 0,
                  nMission: 0,
                }),
              );
              logger.info("lua.callback", {
                peer,
                account: context.account,
                method: "MissionMgrMsg",
                feature: "eight_day_sign_up.award",
                activityId,
                achievementId,
                awards: result.awards,
              });
            } catch (error) {
              if (!(error instanceof EightDaySignUpError)) throw error;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("MissionMgrMsg", {
                  nError: 1,
                  nMission: 0,
                }),
              );
              logger.warn("eight_day_sign_up.claim_rejected", {
                peer,
                account: context.account,
                activityId,
                achievementId,
                reason: error.reason,
              });
            }
            return;
          }
          if (Number(parameters.nType) === NORMAL_ACTIVITY_ACHIEVEMENT_AWARD_TYPE) {
            await claimAchievementAward(activityId, achievementId);
            return;
          }
        }
        if (call?.method === "GetConverAchieveAward") {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          await claimAchievementAward(null, Number(parameters.nId), true);
          return;
        }
        if (call?.method === "AchievementGetAward") {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          await claimAchievementAward(null, Number(parameters.nId));
          return;
        }
        if (
          call?.method === "MissionGetAward" ||
          call?.method === "MissionActiveAward"
        ) {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const id = Number(parameters.nId);
          const claimAll =
            call.method === "MissionGetAward" &&
            id === 0 &&
            Number(parameters.nType) === 1;
          const missionType = call.method === "MissionGetAward" ? 1 : 2;
          try {
            const result =
              call.method === "MissionGetAward"
                ? await players.claimDailyMissionAwards(context.account, id, claimAll)
                : await players.claimDailyMissionActiveAward(context.account, id);
            context.player = result.player;
            sendTaskValues(0, result.player.taskValues);
            if (result.updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            }
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            sendGirlUpdates(result.updatedGirls);

            if (result.claimedMissionIds.length > 0) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("MissionMgrMsg", {
                  nError: 0,
                  nMission: 1,
                  ...(claimAll ? { tbIdList: result.claimedMissionIds } : {}),
                }),
              );
            }
            if (result.claimedActiveAwardIds.length > 0) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("MissionMgrMsg", {
                  nError: 0,
                  nMission: 2,
                  ...(claimAll ? { tbItems: result.activeAwardItems } : {}),
                }),
              );
            }
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "MissionMgrMsg",
              feature: claimAll
                ? "daily_mission.claim_all"
                : missionType === 1
                  ? "daily_mission.award"
                  : "daily_mission.active_award",
              id,
              claimedMissionIds: result.claimedMissionIds,
              claimedActiveAwardIds: result.claimedActiveAwardIds,
              activeAwardItems: result.activeAwardItems,
            });
          } catch (error) {
            if (!(error instanceof DailyMissionError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("MissionMgrMsg", {
                nError: 1,
                nMission: missionType,
              }),
            );
            logger.warn("daily_mission.claim_rejected", {
              peer,
              account: context.account,
              method: call.method,
              id,
              claimAll,
              reason: error.reason,
            });
          }
          return;
        }
        if (
          call?.method === "GuideMissionGetAward" ||
          call?.method === "GuideProgressGetAward"
        ) {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const id = Number(parameters.nId);
          const missionType = call.method === "GuideMissionGetAward" ? 3 : 4;
          try {
            const result =
              call.method === "GuideMissionGetAward"
                ? await players.claimGuideMissionAward(context.account, id)
                : await players.claimGuideProgressAward(context.account, id);
            context.player = result.player;
            sendTaskValues(0, result.player.taskValues);
            if (result.updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            }
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            sendGirlUpdates(result.updatedGirls);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("MissionMgrMsg", {
                nError: 0,
                nMission: missionType,
              }),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "MissionMgrMsg",
              feature:
                missionType === 3 ? "guide_mission.award" : "guide_progress.award",
              id,
              awards: result.awards,
            });
          } catch (error) {
            if (!(error instanceof GuideMissionError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("MissionMgrMsg", {
                nError: 1,
                nMission: missionType,
              }),
            );
            logger.warn("guide_mission.claim_rejected", {
              peer,
              account: context.account,
              method: call.method,
              id,
              reason: error.reason,
            });
          }
          return;
        }
        if (
          call?.method === CLUB_MISSION_CLAIM_METHOD ||
          call?.method === CLUB_TIER_CLAIM_METHOD
        ) {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const id = Number(parameters.nId);
          const missionType =
            call.method === CLUB_MISSION_CLAIM_METHOD
              ? CLUB_MISSION_REPLY_TYPE
              : CLUB_TIER_REPLY_TYPE;
          try {
            const result = await players.claimClubMissionAward(
              context.account,
              call.method,
              id,
            );
            context.player = result.player;
            // Claimed bit, tier bits and money first: the client re-reads them
            // (and asks for the club again) as soon as MissionMgrMsg arrives.
            sendTaskValues(0, result.player.taskValues);
            if (result.updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            }
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            sendGirlUpdates(result.updatedGirls);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("MissionMgrMsg", { nError: 0, nMission: missionType }),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "MissionMgrMsg",
              feature:
                missionType === CLUB_MISSION_REPLY_TYPE
                  ? "club_mission.award"
                  : "club_tier.award",
              id,
              awards: result.awards,
            });
          } catch (error) {
            if (!(error instanceof ClubError)) throw error;
            // The upkeep was saved (a weekly reset, for one): sync it so the
            // task screen stops showing stale claimable missions.
            const current = players.get(context.account);
            if (current) {
              context.player = current;
              sendTaskValues(0, clubTaskSyncValues(current.taskValues));
            }
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("MissionMgrMsg", {
                nError: clubMissionErrorCode(error),
                nMission: missionType,
              }),
            );
            logger.warn("club_mission.claim_rejected", {
              peer,
              account: context.account,
              method: call.method,
              id,
              reason: error.reason,
            });
          }
          return;
        }
        if (call?.method === "GetOfflineGachaRotation") {
          if (context.player) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("OfflineGachaRotation", gachaRotation.at().manifest),
            );
          }
          return;
        }
        if (call?.method === "Lottery" || call?.method === "GetFirstGacha") {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const poolId = call.method === "GetFirstGacha" ? 666 : Number(parameters.nId);
          const ten = call.method === "GetFirstGacha" ? true : parameters.bTen === true;
          const rotation =
            poolId === ROTATING_GACHA_POOL_ID ? gachaRotation.at() : null;
          const pool = rotation
            ? context.player &&
              parameters.rotationRevision === rotation.manifest.revision
              ? rotation.character
              : null
            : gachaCatalog.get(poolId);
          if (!pool) {
            if (rotation && context.player) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("OfflineGachaRotation", rotation.manifest),
              );
            }
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("Lottery", { err: "error.gacha.notexists" }),
            );
            return;
          }
          const currentPlayer =
            context.player ?? (await players.getOrCreate(context.account));
          const rollFor = (player: Player) => {
            const pity = player.taskValues[String(makeGachaTaskId(2 + poolId))] ?? 0;
            let upPity = player.taskValues[String(makeGachaTaskId(2001 + poolId))] ?? 0;
            const storedRotationVersion =
              player.taskValues[String(makeGachaTaskId(10_005))] ?? 0;
            if (
              pool.rotateVersion > 0 &&
              storedRotationVersion !== pool.rotateVersion
            ) {
              upPity = 0;
            }
            const total =
              player.taskValues[String(makeGachaTaskId(3001 + poolId))] ?? 0;
            const selectedPacked =
              player.taskValues[String(makeGachaTaskId(6001 + poolId))] ?? 0;
            const selectedUpIds = [
              selectedPacked & 0xffff,
              (selectedPacked >>> 16) & 0xffff,
            ].filter((id) => id > 0);
            const ownedCards = new Set(
              player.inventory
                .filter((item) => isCharacterCard(item) && item.count > 0)
                .map(
                  ({ genre, detail, particular, templateLevel }) =>
                    `${genre}:${detail}:${particular}:${templateLevel}`,
                ),
            );
            return gachaCatalog.rollPool(
              pool,
              ten,
              { pity, upPity, total },
              ownedCards,
              selectedUpIds,
            );
          };
          try {
            if (pool.judgeType === 2 && call.method !== "GetFirstGacha") {
              const roll = rollFor(currentPlayer);
              context.player = await players.savePendingGacha(
                context.account,
                poolId,
                ten,
                roll,
                pool.costTen,
              );
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("Lottery", {
                  bTen: ten,
                  bGetCard: false,
                  tbAwards: roll.awards,
                  ...(pool.getItem
                    ? {
                        getItem: [
                          ...pool.getItem.slice(0, 4),
                          pool.getItem[4] * roll.awards.length,
                        ],
                      }
                    : {}),
                }),
              );
              logger.info("gacha.pending.saved", {
                account: context.account,
                poolId,
                awards: roll.awards.length,
              });
              return;
            }
            const result = await players.performGacha(
              context.account,
              pool,
              ten,
              rollFor,
            );
            context.player = result.player;
            if (result.updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            }
            sendGirlUpdates(result.updatedGirls);
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            sendTaskValues(0, result.player.taskValues);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("Lottery", {
                bTen: ten,
                // UI_Gacha.lua OnServerResponse skips the cafe door scene when
                // bGetCard is true (a confirmed saved pull the player already
                // watched). A plain draw must play the scene, also from the
                // rotating pool. The scene's last shot loads each girl's outfit
                // model, and no stock pool ever offered a custom girl, so only
                // a draw that holds one keeps the short path.
                bGetCard:
                  call.method === "GetFirstGacha" ||
                  result.awards.some(({ tbGDPL }) => isCustomGirlCard(tbGDPL)),
                tbAwards: result.awards,
                ...(result.getItem ? { getItem: result.getItem } : {}),
              }),
            );
            logger.info("gacha.response", {
              account: context.account,
              poolId,
              ten,
              awards: result.awards.length,
            });
          } catch (error) {
            if (error instanceof InsufficientGachaCurrencyError) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("Lottery", {
                  err: "error.gacha.cash",
                }),
              );
              logger.warn("gacha.insufficient_currency", {
                account: context.account,
                poolId,
              });
              return;
            }
            throw error;
          }
          return;
        }
        if (call?.method === "WeaponLogicMsg") {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const weaponCommand = Number(parameters.nCmd);
          if (weaponCommand === WEAPON_LOGIC_COMMAND_DECOMPOSE) {
            const guids = parseWeaponDecompositionRequest(parameters);
            if (!guids) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", {
                  nError: 1,
                  nCmd: weaponCommand,
                }),
              );
              logger.warn("weapon.decompose.invalid_request", {
                account: context.account,
                parameters,
              });
              return;
            }
            try {
              const result = await players.decomposeWeapons(
                context.account,
                guids,
                (gdpl) => weaponGachaCatalog.rarityOf(gdpl),
              );
              context.player = result.player;
              const updatedItems = [...result.removedWeapons, ...result.updatedItems];
              if (updatedItems.length > 0) {
                send(
                  COMMAND.ITEM_UPDATE_NTF,
                  0,
                  makeItemUpdateNotification(updatedItems),
                );
              }
              for (const money of result.updatedMoney) {
                send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
              }
              sendTaskValues(0, result.player.taskValues);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", {
                  nError: 0,
                  nCmd: weaponCommand,
                  tbParam: [result.gold, result.itemList],
                }),
              );
              logger.info("weapon.decompose.response", {
                account: context.account,
                guids,
                gold: result.gold,
                itemList: result.itemList,
              });
            } catch (error) {
              if (!(error instanceof WeaponDecompositionError)) throw error;
              const nError =
                error.reason === "weapon_locked"
                  ? 20015
                  : error.reason === "weapon_equipped"
                    ? 20016
                    : 1;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", {
                  nError,
                  nCmd: weaponCommand,
                }),
              );
              logger.warn("weapon.decompose.rejected", {
                account: context.account,
                guids,
                guid: error.guid,
                reason: error.reason,
                nError,
              });
            }
            return;
          }
          if (weaponCommand === 4 || weaponCommand === 5) {
            // Calibration (recast): 4 pays and rolls, 5 keeps or takes the result.
            const guid = Number(parameters.nGuid);
            const select = weaponCommand === 5 ? Number(parameters.nSelect) : null;
            try {
              const result = await players.calibrateWeapon(
                context.account,
                guid,
                select,
              );
              context.player = result.player;
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification([result.weapon, ...result.updatedItems]),
              );
              for (const money of result.updatedMoney) {
                send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
              }
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", { nError: 0, nCmd: weaponCommand }),
              );
              logger.info("weapon.calibration.response", {
                account: context.account,
                nCmd: weaponCommand,
                guid,
                select,
                pending: result.weapon.calibrationPending ?? null,
                levels: result.weapon.calibrationLevels ?? null,
              });
            } catch (error) {
              if (!(error instanceof WeaponCalibrationError)) throw error;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", { nError: 1, nCmd: weaponCommand }),
              );
              logger.warn("weapon.calibration.rejected", {
                account: context.account,
                nCmd: weaponCommand,
                guid,
                reason: error.reason,
              });
            }
            return;
          }
          if (weaponCommand === 1) {
            const request = parseWeaponEnhancementRequest(parameters);
            if (!request) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", {
                  nError: 1,
                  nCmd: weaponCommand,
                }),
              );
              logger.warn("weapon.enhance.invalid_request", {
                account: context.account,
                parameters,
              });
              return;
            }
            try {
              const result = await players.enhanceWeapon(
                context.account,
                request.guid,
                request.materials,
                (gdpl) => weaponGachaCatalog.rarityOf(gdpl),
              );
              context.player = result.player;
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification([result.weapon, ...result.consumedItems]),
              );
              for (const money of result.updatedMoney) {
                send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
              }
              sendTaskValues(0, result.player.taskValues);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", {
                  nError: 0,
                  nCmd: weaponCommand,
                }),
              );
              logger.info("weapon.enhance.response", {
                account: context.account,
                guid: request.guid,
                materials: request.materials,
                addedExperience: result.addedExperience,
                coinCost: result.coinCost,
                level: result.weapon.enhanceLevel,
                experience: result.weapon.enhanceExp,
              });
            } catch (error) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", {
                  nError: 1,
                  nCmd: weaponCommand,
                }),
              );
              logger.warn("weapon.enhance.rejected", {
                account: context.account,
                guid: request.guid,
                error: error instanceof Error ? error.message : String(error),
              });
            }
            return;
          }
          if (weaponCommand === 3) {
            const request = parseWeaponBreakthroughRequest(parameters);
            try {
              if (!request) throw new WeaponBreakthroughError("invalid_request");
              const result = await players.breakthroughWeapon(
                context.account,
                request.guid,
                request.materials,
              );
              context.player = result.player;
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification([result.weapon, ...result.consumedItems]),
              );
              for (const money of result.updatedMoney)
                send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
              sendTaskValues(0, result.player.taskValues);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", { nError: 0, nCmd: 3 }),
              );
            } catch (error) {
              if (!(error instanceof WeaponBreakthroughError)) throw error;
              const nError =
                error.reason === "weapon_locked"
                  ? 20015
                  : error.reason === "weapon_equipped"
                    ? 20016
                    : 1;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", { nError, nCmd: 3 }),
              );
              logger.warn("weapon.breakthrough.rejected", {
                account: context.account,
                reason: error.reason,
                guid: error.guid,
              });
            }
            return;
          }
          if (weaponCommand === 0) {
            const poolId = Number(parameters.Id);
            const ten = parameters.isTen === true;
            const rotation =
              poolId === ROTATING_GACHA_POOL_ID ? gachaRotation.at() : null;
            const pool = rotation
              ? context.player &&
                parameters.rotationRevision === rotation.manifest.revision
                ? rotation.weapon
                : null
              : weaponGachaCatalog.get(poolId);
            if (!pool) {
              if (rotation && context.player) {
                send(
                  COMMAND.NTF_S2C_CALL,
                  0,
                  makeServerLuaCall("OfflineGachaRotation", rotation.manifest),
                );
              }
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", {
                  nError: 20096,
                  nCmd: weaponCommand,
                }),
              );
              logger.warn("weapon_gacha.pool_not_found", {
                account: context.account,
                poolId,
              });
              return;
            }
            if (!context.player) await players.getOrCreate(context.account);
            const rollFor = (player: Player) => {
              const pity =
                player.taskValues[String(makeGachaTaskId(1002 + poolId))] ?? 0;
              const total = player.taskValues[String(makeGachaTaskId(1001))] ?? 0;
              const selectedPacked =
                player.taskValues[String(makeGachaTaskId(4001 + poolId))] ?? 0;
              const selectedUpIds = [
                selectedPacked & 0xffff,
                (selectedPacked >>> 16) & 0xffff,
              ].filter((id) => id > 0);
              const ownedWeapons = new Set(
                player.inventory
                  .filter(({ genre, count }) => genre === 2 && count > 0)
                  .map(
                    ({ genre, detail, particular, templateLevel }) =>
                      `${genre}:${detail}:${particular}:${templateLevel}`,
                  ),
              );
              return weaponGachaCatalog.rollPool(
                pool,
                ten,
                { pity, upPity: 0, total },
                ownedWeapons,
                selectedUpIds,
              );
            };
            try {
              const result = await players.performGacha(
                context.account,
                pool,
                ten,
                rollFor,
                false,
                "weapon",
              );
              context.player = result.player;
              if (result.updatedItems.length > 0) {
                send(
                  COMMAND.ITEM_UPDATE_NTF,
                  0,
                  makeItemUpdateNotification(result.updatedItems),
                );
              }
              sendGirlUpdates(result.updatedGirls);
              for (const money of result.updatedMoney) {
                send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
              }
              sendTaskValues(0, result.player.taskValues);
              const weapons = result.updatedItems
                .filter(({ genre }) => genre === 2)
                .map(({ guid }) => ({ nGuid: guid }));
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", {
                  nError: 0,
                  nCmd: weaponCommand,
                  tbParam: weapons,
                }),
              );
              logger.info("weapon_gacha.response", {
                account: context.account,
                poolId,
                ten,
                awards: result.awards.length,
                weaponGuids: weapons.map(({ nGuid }) => nGuid),
              });
            } catch (error) {
              if (!(error instanceof InsufficientGachaCurrencyError)) throw error;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("WeaponLogicMsg", {
                  nError: 1,
                  nCmd: weaponCommand,
                }),
              );
              logger.warn("weapon_gacha.insufficient_currency", {
                account: context.account,
                poolId,
              });
            }
            return;
          }
        }
        if (call?.method === "SetWeaponCustomUp") {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const poolId = Number(parameters.nId);
          const pool = weaponGachaCatalog.get(poolId);
          const availableIds = new Set(
            [...(pool?.normalCards.get(4) ?? [])].map(({ id }) => id),
          );
          const itemIds = [
            ...new Set(
              (Array.isArray(parameters.tbItems) ? parameters.tbItems : [])
                .map(Number)
                .filter(
                  (id) => Number.isSafeInteger(id) && id > 0 && availableIds.has(id),
                ),
            ),
          ].slice(0, 2);
          // The client shows Game.Blocking.Show(300) after this call
          // (ui_weaponselected.lua Confirm), so every refusal must answer:
          // S2C.CallClientError hides the overlay.
          const currentPlayer =
            context.player ?? (await players.getOrCreate(context.account));
          const changesUsed =
            currentPlayer.taskValues[String(makeGachaTaskId(5001 + poolId))] ?? 0;
          if (
            !pool ||
            pool.judgeType !== 1 ||
            itemIds.length !== 2 ||
            changesUsed >= pool.setUpNum
          ) {
            logger.warn("weapon_gacha.custom_up.rejected", {
              account: context.account,
              poolId,
              itemIds,
              changesUsed,
            });
            sendCallClientError(BAD_REQUEST);
            return;
          }
          try {
            context.player = await players.setWeaponGachaCustomUp(
              context.account,
              poolId,
              itemIds,
            );
          } catch (error) {
            logger.warn("weapon_gacha.custom_up.rejected", {
              account: context.account,
              poolId,
              itemIds,
              message: String(error),
            });
            sendCallClientError(BAD_REQUEST);
            return;
          }
          sendTaskValues(0, context.player.taskValues);
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("SetWeaponCustomUp", { nId: poolId }),
          );
          logger.info("weapon_gacha.custom_up.updated", {
            account: context.account,
            poolId,
            itemIds,
          });
          return;
        }
        if (call?.method === "GetLastGacha") {
          const currentPlayer =
            context.player ?? (await players.getOrCreate(context.account));
          const pendingGacha = currentPlayer.gacha?.pending;
          if (!pendingGacha) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("GetLastGacha", {
                err: "error.gacha.nolast",
              }),
            );
            return;
          }
          const shouldClaim = call.parameters === true;
          if (!shouldClaim) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("GetLastGacha", {
                bTen: pendingGacha.ten,
                bGetCard: false,
                tbAwards: pendingGacha.awards,
              }),
            );
            return;
          }
          const pool = gachaCatalog.get(pendingGacha.poolId);
          if (!pool) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("GetLastGacha", {
                err: "error.gacha.nolast",
              }),
            );
            return;
          }
          const roll: GachaRollResult = {
            awards: pendingGacha.awards,
            counters: {
              pity: pendingGacha.pity,
              upPity: pendingGacha.upPity,
              total: pendingGacha.total,
            },
          };
          try {
            const result = await players.performGacha(
              context.account,
              pool,
              pendingGacha.ten,
              roll,
              true,
            );
            context.player = result.player;
            if (result.updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            }
            sendGirlUpdates(result.updatedGirls);
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            sendTaskValues(0, result.player.taskValues);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("GetLastGacha", {
                bTen: pendingGacha.ten,
                bGetCard: true,
                tbAwards: result.awards,
                ...(result.getItem ? { getItem: result.getItem } : {}),
              }),
            );
          } catch (error) {
            if (error instanceof InsufficientGachaCurrencyError) {
              // UI_Gacha.lua ShowLastGacha handles only error.gacha.nolast and then
              // reads tbAwards; the Lottery handler (OnServerResponse) shows the error.
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("Lottery", {
                  err: "error.gacha.cash",
                }),
              );
              return;
            }
            throw error;
          }
          return;
        }
        if (call?.method === "SetCardCustomUp") {
          const parameters =
            call.parameters && typeof call.parameters === "object"
              ? (call.parameters as Record<string, unknown>)
              : {};
          const poolId = Number(parameters.nId);
          const itemIds = Array.isArray(parameters.tbItems)
            ? parameters.tbItems
                .map(Number)
                .filter((id) => Number.isSafeInteger(id) && id > 0)
            : [];
          // UI_GachaCardSelected shows a 300 s blocking overlay until a reply.
          // Never answer with SetCardCustomUp for a bad pool: the client then
          // looks the pool up and fails on nil.
          let customUpPlayer: Player;
          try {
            if (!gachaCatalog.get(poolId) || itemIds.length === 0) {
              throw new Error("Invalid card custom-up pool or selection");
            }
            customUpPlayer = await players.setGachaCustomUp(
              context.account,
              poolId,
              itemIds,
            );
          } catch (error) {
            sendCallClientError(BAD_REQUEST);
            logger.warn("gacha.custom_up.rejected", {
              account: context.account,
              poolId: parameters.nId,
              itemIds,
              message: String(error),
            });
            return;
          }
          context.player = customUpPlayer;
          sendTaskValues(0, context.player.taskValues);
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("SetCardCustomUp", { nId: poolId }),
          );
          logger.info("gacha.custom_up.updated", {
            account: context.account,
            poolId,
            itemIds,
          });
          return;
        }
        if (call?.method === "PhoneMsg") {
          const parameters = call.parameters as Record<string, unknown> | undefined;
          const phoneCommand = Number(parameters?.nCmd);
          if (phoneCommand === 12 || phoneCommand === 13) {
            const storyPath = parameters?.nMsgId;
            if (
              typeof storyPath === "string" &&
              storyPath.length > 0 &&
              storyPath.length <= 240
            ) {
              await syncPhoneEvents(storyPath);
            }
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("ServerPhoneMsg", {
                nError: 0,
                nCmd: phoneCommand,
              }),
            );
            return;
          }
          if (phoneCommand === 8) {
            await syncPhoneEvents();
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("ServerPhoneMsg", {
                nError: 0,
                nCmd: 8,
                tbList: context.player?.phone.moments?.publishableIds ?? [],
              }),
            );
          } else if (phoneCommand === 1) {
            const topicId = Number(parameters?.nMsgId);
            const selectionId = Number(parameters?.nSelectId);
            try {
              if (!loggedIn) throw new MomentSelectionError();
              const result = await players.updatePhoneMoments(
                context.account,
                topicId,
                selectionId,
              );
              context.player = result.player;
              if (result.updatedGirl) {
                sendGirlUpdates([result.updatedGirl]);
                sendTaskValues(0, result.player.taskValues);
              }
              const gain = result.affection;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("ServerPhoneMsg", {
                  nError: 0,
                  nCmd: 1,
                  nNpcId: result.initiator,
                  nMsgId: topicId,
                  nSelectId: selectionId,
                  ...(gain
                    ? {
                        tbExp: [
                          gain.addedExperience,
                          gain.oldExperience,
                          gain.newExperience,
                          gain.oldLevel,
                          gain.newLevel,
                        ],
                      }
                    : {}),
                }),
              );
              await syncPhoneEvents();
            } catch (error) {
              if (!(error instanceof MomentSelectionError)) throw error;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("ServerPhoneMsg", { nError: 20040, nCmd: 1 }),
              );
            }
          } else if ([3, 4, 7, 10, 11].includes(phoneCommand)) {
            if (!loggedIn) return;
            const emitLetter = (result: Record<string, unknown>) =>
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("ServerPhoneMsg", {
                  nError: 0,
                  nCmd: phoneCommand,
                  ...result,
                }),
              );
            const rejectLetter = () => emitLetter({ nError: 20040 });
            if (phoneCommand === 4) {
              const nNpcId = Number(parameters?.nNpcId);
              const title = parameters?.strTitle;
              if (typeof title !== "string" || !Number.isSafeInteger(nNpcId)) {
                rejectLetter();
                return;
              }
              const result = await players.setPhoneLetterTitle(
                context.account,
                nNpcId,
                title,
              );
              if (!result) {
                rejectLetter();
                return;
              }
              context.player = result.player;
              emitLetter({ nNpcId, strTitle: result.title });
              return;
            }

            const topicId = Number(parameters?.nMsgId);
            const definition = getPhoneLetterDefinition(topicId);
            if (!definition) {
              rejectLetter();
              return;
            }
            const letter = { nNpcId: definition.initiator, nMsgId: topicId };
            if (phoneCommand === 3) {
              const selection = Number(parameters?.nSelectId);
              const result = await players.choosePhoneLetterReply(
                context.account,
                topicId,
                selection,
              );
              context.player = result.player;
              if (result.replyId === null) {
                rejectLetter();
                return;
              }
              emitLetter({ ...letter, nSelectId: result.replyId });
              await syncPhoneEvents();
            } else if (phoneCommand === 7) {
              const result = await players.claimPhoneLetterAward(
                context.account,
                topicId,
              );
              if (!result) {
                rejectLetter();
                return;
              }
              context.player = result.player;
              if (result.girl) {
                sendGirlUpdates([result.girl]);
                sendTaskValues(0, result.player.taskValues);
              }
              const gain = result.affection;
              emitLetter({
                ...letter,
                ...(gain
                  ? {
                      tbExp: [
                        gain.addedExperience,
                        gain.oldExperience,
                        gain.newExperience,
                        gain.oldLevel,
                        gain.newLevel,
                      ],
                    }
                  : {}),
              });
              await syncPhoneEvents();
            } else if (phoneCommand === 10) {
              context.player = await players.removePhoneLetter(
                context.account,
                topicId,
              );
              emitLetter(letter);
            } else {
              // Only the stock guide messages can be requested directly.
              if (topicId !== 1 && topicId !== 10_001) {
                rejectLetter();
                return;
              }
              const result = await players.deliverPhoneLetter(context.account, topicId);
              context.player = result.player;
              if (result.added) emitLetter({ ...letter, nCmd: 3, nSelectId: 0 });
              else emitLetter({ nCmd: 0 });
            }
          } else {
            logger.warn("phone.unhandled", {
              peer,
              account: context.account,
              command: phoneCommand,
              parameters,
            });
          }
          return;
        }

        if (luaCommand === 540) {
          const wrapped = call?.parameters as { tbParam?: Record<string, unknown> };
          const chapter = Number(wrapped.tbParam?.Chapter);
          const index = Number(wrapped.tbParam?.Index);
          const difficulty = Number(wrapped.tbParam?.Difficult);
          const level = chapterCatalog.get(chapter, index, difficulty);
          if (!level?.storyOnly) {
            logger.warn("chapter.story.invalid", { chapter, index, difficulty });
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: 540,
                tbParam: { tbNew: [] },
              }),
            );
            return;
          }

          const levelId = makeLevelId(chapter, index, difficulty);
          const previous = context.player?.levels.find(({ id }) => id === levelId);
          const replay = (previous?.star ?? 0) >>> 3 > 0;
          const result = replay
            ? null
            : await players.completeStoryLevel(context.account, level);
          if (result) {
            context.player = result.player;
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            if (result.updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(result.updatedItems),
              );
            }
            sendTaskValues(0, result.player.taskValues);
          }
          if (result) await syncPhoneEvents();
          // UI_Cartoon waits for this callback even when there are no replay awards.
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: 540,
              tbParam: { tbNew: result?.awards ?? [] },
            }),
          );
          logger.info("chapter.story.completed", {
            chapter,
            index,
            difficulty,
            firstClear: (result?.awards.length ?? 0) > 0,
          });
          return;
        }

        if (luaCommand === LUA_COMMAND_WRITE_GUIDE_LOG) {
          const acknowledgement = makeGuideLogAcknowledgement(call?.parameters);
          if (acknowledgement) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_WRITE_GUIDE_LOG,
                tbParam: acknowledgement,
              }),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "LuaCall",
              command: LUA_COMMAND_WRITE_GUIDE_LOG,
              feature: "guide.log",
              ...acknowledgement,
            });
          }
          return;
        }
        if (luaCommand === LUA_COMMAND_CARD_DECOMPOSE) {
          const guids = parseCardDecompositionRequest(call?.parameters);
          if (!guids) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_CARD_DECOMPOSE,
                tbParam: { itemlist: [], goldnum: 0, errorKey: "Error.1" },
              }),
            );
            logger.warn("card.decompose.invalid_request", {
              peer,
              account: context.account,
              parameters: call?.parameters,
            });
            return;
          }
          try {
            const result = await players.decomposeCharacterCards(
              context.account,
              guids,
              (gdpl) =>
                cardRarityOf(
                  gdpl,
                  (value) =>
                    gachaCatalog.rarityOf(value) ?? gachaRotation.cardRarityOf(value),
                ),
            );
            context.player = result.player;
            const updatedItems = [...result.removedCards, ...result.updatedItems];
            if (updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(updatedItems),
              );
            }
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            sendGirlUpdates(result.updatedGirls);
            // The decompose missions (type 55) moved.
            sendTaskValues(0, result.player.taskValues);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_CARD_DECOMPOSE,
                tbParam: {
                  itemlist: result.itemList,
                  goldnum: result.gold,
                },
              }),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "LuaCall",
              command: LUA_COMMAND_CARD_DECOMPOSE,
              feature: "card.decompose",
              guids,
              gold: result.gold,
              itemList: result.itemList,
            });
          } catch (error) {
            if (!(error instanceof CharacterCardDecompositionError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_CARD_DECOMPOSE,
                tbParam: { itemlist: [], goldnum: 0, errorKey: "Error.1" },
              }),
            );
            logger.warn("card.decompose.rejected", {
              peer,
              account: context.account,
              guids,
              guid: error.guid,
              reason: error.reason,
            });
          }
          return;
        }
        if (luaCommand === 256) {
          const envelope = call?.parameters as
            { tbParam?: Record<string, unknown> } | undefined;
          const girlId = Number(envelope?.tbParam?.nId);
          const ordinal = Number(envelope?.tbParam?.nValue);
          try {
            const player = await players.setGirlMainStoryProgress(
              context.account,
              girlId,
              ordinal,
            );
            context.player = player;
            sendTaskValues(0, player.taskValues);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: 256,
                tbParam: {
                  nId: girlId,
                  nValue: player.taskValues[girlMainStoryTaskKey(girlId)] ?? 0,
                },
              }),
            );
          } catch (error) {
            if (!(error instanceof GirlViewStoryError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("CallClientTip", ["Error.1"]),
            );
            logger.warn("girl.main_story.rejected", {
              account: context.account,
              girlId,
              ordinal,
              reason: error.reason,
            });
          }
          return;
        }
        if (
          luaCommand !== null &&
          [228, 229, 230, 231, 232, 233, 234, 235, 239].includes(luaCommand)
        ) {
          try {
            const result = await players.handlePromiseRequest(
              context.account,
              luaCommand,
              call?.parameters,
            );
            sendPromiseUpdates(
              result,
              luaCommand === 229 ||
                result.achievementsChanged === true ||
                result.taskValuesChanged === true,
            );
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: luaCommand,
                tbParam: result.response,
              }),
            );
            logger.info("promise.callback", {
              account: context.account,
              command: luaCommand,
            });
          } catch (error) {
            if (!(error instanceof PromiseOperationError)) throw error;
            const envelope = call?.parameters as
              { tbParam?: Record<string, unknown> } | undefined;
            const parameters = envelope?.tbParam;
            let response: unknown = null;
            if (luaCommand === 234) response = { Err: 1 };
            else if (luaCommand === 229) response = { Error: 1 };
            else if (luaCommand === 239)
              response = {
                girlid: Number(parameters?.girlid) || 0,
                step: Number(parameters?.step) || 0,
                ncompletedtasknum: 0,
                errid: 1,
                tbaward: [],
              };
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: luaCommand,
                tbParam: response,
              }),
            );
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("CallClientTip", ["Error.1"]),
            );
            // Activation has an optimistic client cache. Refresh only with the
            // authoritative list, never an error object masquerading as a girl.
            const refreshed = await players.handlePromiseRequest(context.account, 231, {
              tbParam: {},
            });
            context.player = refreshed.player;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: 231,
                tbParam: refreshed.response,
              }),
            );
            logger.info("promise.rejected", {
              account: context.account,
              command: luaCommand,
              reason: error.reason,
            });
          }
          return;
        }
        if (luaCommand !== null && BAG_SELL_COMMANDS.has(luaCommand)) {
          const replyBagSell = (tbParam: unknown) =>
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", { sCmd: luaCommand, tbParam }),
            );
          const request = parseBagSellRequest(luaCommand, call?.parameters);
          if (!request) {
            replyBagSell(
              bagSellErrorReply(luaCommand, new BagSellError("invalid_request", 0)),
            );
            logger.warn("bag.sell.invalid_request", {
              peer,
              account: context.account,
              command: luaCommand,
              parameters: call?.parameters,
            });
            return;
          }
          try {
            const result = await players.sellBagItems(context.account, request);
            context.player = result.player;
            const updatedItems = [...result.removedItems, ...result.updatedItems];
            if (updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(updatedItems),
              );
            }
            for (const money of result.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            replyBagSell(bagSellReply(luaCommand, result.gold, result.itemList));
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "LuaCall",
              command: luaCommand,
              feature: "bag.sell",
              gold: result.gold,
              itemList: result.itemList,
            });
          } catch (error) {
            if (!(error instanceof BagSellError)) throw error;
            replyBagSell(bagSellErrorReply(luaCommand, error));
            logger.warn("bag.sell.rejected", {
              peer,
              account: context.account,
              command: luaCommand,
              guid: error.guid,
              reason: error.reason,
            });
          }
          return;
        }
        if (luaCommand !== null && [31, 33, 34, 35].includes(luaCommand)) {
          try {
            const result = await players.handleRuneRequest(
              context.account,
              luaCommand,
              call?.parameters,
            );
            context.player = result.player;
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
            for (const money of result.updatedMoney)
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            sendTaskValues(0, result.player.taskValues);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", { sCmd: luaCommand, tbParam: {} }),
            );
          } catch (error) {
            if (!(error instanceof RuneOperationError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: luaCommand,
                tbParam: { nError: error.clientError },
              }),
            );
            logger.warn("rune.rejected", { command: luaCommand, reason: error.reason });
          }
          return;
        }
        if (isProfilePageCommand(luaCommand)) {
          // user-page-data.ts: every reply is a bare array.
          let player = context.player ?? (await players.getOrCreate(context.account));
          let tbParam: unknown[];
          if (luaCommand === LUA_COMMAND_GET_SIGN) {
            tbParam = [player.profilePage?.sign ?? ""];
          } else if (luaCommand === LUA_COMMAND_SET_SIGN) {
            const result = await players.setProfileSign(
              context.account,
              call?.parameters,
            );
            player = result.player;
            // UI_ChangeSignature reads the changes left (task 1/29) when it opens.
            sendTaskValues(0, player.taskValues);
            tbParam = [player.profilePage?.sign ?? ""];
          } else {
            const kind =
              luaCommand === LUA_COMMAND_GET_EXHIBITION_ITEM ||
              luaCommand === LUA_COMMAND_SET_EXHIBITION_ITEM
                ? "cards"
                : "weapons";
            if (
              luaCommand === LUA_COMMAND_SET_EXHIBITION_ITEM ||
              luaCommand === LUA_COMMAND_SET_EXHIBITION_WEAPON
            ) {
              const result = await players.setProfileSlots(
                context.account,
                kind,
                call?.parameters,
              );
              player = result.player;
              tbParam = result.slots;
            } else {
              tbParam = players.profileSlots(player, kind);
            }
          }
          context.player = player;
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", { sCmd: luaCommand, tbParam }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: luaCommand,
            feature: "profile_page",
            tbParam:
              luaCommand === LUA_COMMAND_GET_SIGN || luaCommand === LUA_COMMAND_SET_SIGN
                ? { length: String(tbParam[0]).length }
                : tbParam,
          });
          return;
        }
        if (
          isProfileLookCommand(luaCommand) ||
          luaCommand === LUA_COMMAND_GET_VISITING_CARD_DATA
        ) {
          let tbParam: Record<string, unknown>;
          let reason: string | undefined;
          if (isProfileLookCommand(luaCommand)) {
            const { player, result } = await players.changeProfileLook(
              context.account,
              luaCommand,
              call?.parameters,
            );
            context.player = player;
            tbParam = result.ok
              ? profileLookReply(result.look)
              : { nError: PROFILE_LOOK_LOCKED_ERROR };
            if (!result.ok) reason = result.reason;
          } else {
            tbParam = profileLookReply(players.get(context.account)?.profileLook);
          }
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", { sCmd: luaCommand, tbParam }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: luaCommand,
            feature: "profile_look",
            ...(reason ? { reason } : { tbParam }),
          });
          return;
        }
        if (
          luaCommand === LUA_COMMAND_CHANGE_DECORATE ||
          luaCommand === LUA_COMMAND_CHANGE_BACKGROUND
        ) {
          const { player, result } = await players.changeMainOrnament(
            context.account,
            luaCommand === LUA_COMMAND_CHANGE_DECORATE ? "decorate" : "background",
            call?.parameters,
          );
          context.player = player;
          // The client callback (MainOrnament:UpdateOrnament / UpdateSkinBg) reads
          // the task values, so they go out before the reply.
          if (result.ok) sendTaskValues(0, player.taskValues);
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: luaCommand,
              tbParam: result.ok ? {} : { nError: 1 },
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: luaCommand,
            feature: "main_ornament",
            ...(result.ok ? { changed: result.changed } : { reason: result.reason }),
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_ASSIST_LIST) {
          // UI_Formation keeps the sortie callback until this reply comes, so
          // it must always come, as an array (UI_Support walks it with pairs).
          let candidates: AssistCandidate[] = [];
          try {
            const request = parseAssistRequest(call?.parameters);
            candidates = context.player
              ? makeAssistCandidates(context.player, request)
              : [];
            logger.info("assist.list", {
              account: context.account,
              power: request.power,
              helpers: candidates.map((candidate) => ({
                girl: candidate.Card[0]?.D,
                level: candidate.Card[0]?.Enhance,
              })),
            });
          } catch (error) {
            logger.warn("assist.failed", {
              account: context.account,
              error: error instanceof Error ? error.message : String(error),
            });
          }
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", { sCmd: luaCommand, tbParam: candidates }),
          );
          return;
        }
        if (luaCommand === LUA_COMMAND_FRIEND_ADD) {
          // Offline helpers and friends are not players: say so instead of
          // leaving the "Send friend request?" button silent.
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("CallClientTip", ["ui.NotOpen"]),
          );
          logger.info("friend.add_offline", { account: context.account });
          return;
        }
        if (
          luaCommand === LUA_COMMAND_REQUEST_PLAYER_INFO &&
          context.player &&
          isClubmateRoleId(context.player, clubParameters(call?.parameters).roleid)
        ) {
          // A clubmate's head in UI_ClubMember: there is no player card to show.
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("CallClientTip", ["ui.NotOpen"]),
          );
          return;
        }
        const clubCall = parseClubCall(luaCommand, call?.parameters);
        if (clubCall) {
          const result = await players.handleClubRequest(
            context.account,
            clubCall.command,
            clubCall.parameters,
          );
          context.player = result.player;
          for (const money of result.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          if (result.updatedItems.length > 0) {
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
          }
          sendGirlUpdates(result.updatedGirls);
          // Club mission values, tier bits and the dissolve and quit times;
          // not (1, 35), which the client sets itself after 10020.
          sendTaskValues(0, clubTaskSyncValues(result.player.taskValues));
          if (result.response !== undefined) {
            const answer = { sCmd: clubCall.command, tbParam: result.response };
            // A result sent through DoSettle is answered inside DoSettle: its
            // client handler clears GameManager's resend copy, then runs 10017.
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall(
                "LuaCall",
                clubCall.settle
                  ? { sCmd: LUA_COMMAND_DO_SETTLE, tbParam: answer }
                  : answer,
              ),
            );
          }
          if (result.tip) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("CallClientTip", [result.tip]),
            );
          }
          if (result.rewardBox.length > 0) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_ITEM_BOX_OPEN,
                tbParam: result.rewardBox.map((award) => award.slice(0, 5)),
              }),
            );
          }
          logger.info("club.callback", {
            account: context.account,
            command: clubCall.command,
            replied: result.response !== undefined,
            tip: result.tip,
            dissolved: result.dissolved,
          });
          return;
        }
        const backgroundResponse = makeBackgroundLuaResponse(
          luaCommand,
          call?.parameters,
        );
        if (backgroundResponse !== undefined) {
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: luaCommand,
              tbParam: backgroundResponse,
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: luaCommand,
            feature: "background.empty_state",
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_CARD_LEVEL_UP_COMMON) {
          const request = parseCardEnhancementRequest(call?.parameters);
          if (!request) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_CARD_LEVEL_UP_COMMON,
                tbParam: { errorKey: "Error.1" },
              }),
            );
            logger.warn("card.enhance.invalid_request", {
              peer,
              account: context.account,
              parameters: call?.parameters,
            });
            return;
          }
          const currentPlayer =
            context.player ?? (await players.getOrCreate(context.account));
          const currentCard = currentPlayer.inventory.find(
            (entry) => entry.guid === request.guid && isCharacterCard(entry),
          );
          if (currentCard?.enhanceLevel !== request.clientLevel) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_CARD_LEVEL_UP_COMMON,
                tbParam: { errorKey: "Error.1" },
              }),
            );
            logger.warn("card.enhance.level_mismatch", {
              peer,
              account: context.account,
              guid: request.guid,
              clientLevel: request.clientLevel,
              serverLevel: currentCard?.enhanceLevel,
            });
            return;
          }
          let result;
          try {
            result = await players.enhanceCard(
              context.account,
              request.guid,
              request.materials,
            );
          } catch (error) {
            if (error instanceof CardEnhancementError) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("LuaCall", {
                  sCmd: LUA_COMMAND_CARD_LEVEL_UP_COMMON,
                  tbParam: { errorKey: error.errorKey },
                }),
              );
              logger.warn("card.enhance.rejected", {
                peer,
                account: context.account,
                guid: request.guid,
                reason: error.reason,
                materialGuid: error.guid,
              });
              return;
            }
            if (!(error instanceof InsufficientGoldError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_CARD_LEVEL_UP_COMMON,
                tbParam: { errorKey: CARD_ERROR_GENERIC },
              }),
            );
            logger.warn("card.enhance.insufficient_gold", {
              peer,
              account: context.account,
              guid: request.guid,
              required: error.required,
              available: error.available,
            });
            return;
          }
          context.player = result.player;
          send(
            COMMAND.ITEM_UPDATE_NTF,
            0,
            makeItemUpdateNotification([result.card, ...result.consumedItems]),
          );
          for (const money of result.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          sendGirlUpdates(result.updatedGirls);
          sendTaskValues(0, result.player.taskValues);
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_CARD_LEVEL_UP_COMMON,
              tbParam: {},
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: LUA_COMMAND_CARD_LEVEL_UP_COMMON,
            feature: "card.enhance",
            guid: request.guid,
            addedExperience: result.addedExperience,
            addedSkillPoints: result.addedSkillPoints,
            coinCost: result.coinCost,
            level: result.card.enhanceLevel,
            experience: result.card.enhanceExp,
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_CARD_BREAK) {
          const request = parseCardBreakRequest(call?.parameters);
          const rejectBreak = (errorKey: string): void =>
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_CARD_BREAK,
                tbParam: { errorKey },
              }),
            );
          if (!request) {
            rejectBreak(CARD_ERROR_GENERIC);
            logger.warn("card.break.invalid_request", {
              peer,
              account: context.account,
              parameters: call?.parameters,
            });
            return;
          }
          let result;
          try {
            result = await players.breakCard(context.account, request.guid);
          } catch (error) {
            if (!(error instanceof CardBreakError)) throw error;
            rejectBreak(error.errorKey);
            logger.warn("card.break.rejected", {
              peer,
              account: context.account,
              guid: request.guid,
              reason: error.reason,
            });
            return;
          }
          context.player = result.player;
          send(
            COMMAND.ITEM_UPDATE_NTF,
            0,
            makeItemUpdateNotification([result.card, ...result.consumedItems]),
          );
          for (const money of result.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          sendTaskValues(0, result.player.taskValues);
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_CARD_BREAK,
              tbParam: { ok: true },
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: LUA_COMMAND_CARD_BREAK,
            feature: "card.break",
            guid: request.guid,
            breakLevel: result.card.breakLevel,
            coinCost: result.coinCost,
          });
          return;
        }
        if (luaCommand === LUA_COMMAND_CARD_REFIT) {
          // LuaCall.lua Card_Refit acts only on {ok = true}: a refusal gets no
          // reply, as the client has no failure branch (the button checks first).
          const request = parseCardRefitRequest(call?.parameters);
          if (!request) {
            logger.warn("card.refit.invalid_request", {
              peer,
              account: context.account,
              parameters: call?.parameters,
            });
            return;
          }
          let result;
          try {
            result = await players.refitCard(
              context.account,
              request.guid,
              request.step,
            );
          } catch (error) {
            if (!(error instanceof CardRefitError)) throw error;
            logger.warn("card.refit.rejected", {
              peer,
              account: context.account,
              guid: request.guid,
              step: request.step,
              reason: error.reason,
            });
            return;
          }
          context.player = result.player;
          // UI_CardMain:ReceiveUpResult reads the card again: update it first.
          send(
            COMMAND.ITEM_UPDATE_NTF,
            0,
            makeItemUpdateNotification([result.card, ...result.consumedItems]),
          );
          for (const money of result.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          sendTaskValues(0, result.player.taskValues);
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_CARD_REFIT,
              tbParam: { ok: true },
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: LUA_COMMAND_CARD_REFIT,
            feature: "card.refit",
            guid: request.guid,
            refitNum: result.card.refitNum,
            coinCost: result.coinCost,
          });
          return;
        }
        // 122 is a server-only business-report push, not a request.
        if (
          luaCommand !== null &&
          [
            14, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 123, 124, 125,
            126, 127, 134, 135, 136, 137, 138, 240,
          ].includes(luaCommand)
        ) {
          const retryKey =
            packet.serial > 0 &&
            luaCommand !== 112 &&
            luaCommand !== 124 &&
            luaCommand !== 240
              ? `${packet.serial}:${call?.json}`
              : null;
          const now = Date.now();
          const cached = lookupCached(context.cafeResponses, retryKey, now);
          if (cached) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: luaCommand,
                tbParam: cached.response,
              }),
            );
            return;
          }
          try {
            const result = await players.handleCafeRequest(
              context.account,
              luaCommand,
              call?.parameters,
            );
            sendCafeUpdates(result);
            sendCafeNotifications(result.notifications);
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: luaCommand,
                tbParam: result.response,
              }),
            );
            if (retryKey) {
              rememberResponse(
                context.cafeResponses,
                retryKey,
                { response: result.response },
                now + SETTLEMENT_CACHE_TTL_MS,
              );
            }
            logger.info("cafe.callback", {
              account: context.account,
              command: luaCommand,
            });
          } catch (error) {
            if (!(error instanceof CafeOperationError)) throw error;
            // A refused birthday present gets no reply: the client raises a Lua
            // error on any reply without nRet 0 (NCafeNet.RspGetBirthdayPresent,
            // ncafenet.lua:440-449; "no return value on error", luacall.lua:1598-1599),
            // and its call shows no blocking mask (ncafenet.lua:436).
            if (luaCommand !== LUA_COMMAND_GIRL_BIRTHDAY)
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("LuaCall", {
                  sCmd: luaCommand,
                  tbParam:
                    luaCommand === 113 && players.get(context.account)
                      ? cafeRoomGirls(players.get(context.account)!)
                      : error.response,
                }),
              );
            if (luaCommand === 113)
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("CallClientTip", ["Error.1"]),
              );
            logger.info("cafe.rejected", {
              account: context.account,
              command: luaCommand,
              reason: error.reason,
            });
          }
          return;
        }
        if (luaCommand === LUA_COMMAND_SHOP_GOODS_LIST) {
          const parameters = call?.parameters as Record<string, unknown> | undefined;
          const tbParam = parameters?.tbParam as Record<string, unknown> | undefined;
          const shopId = Number(tbParam?.shopid);
          try {
            const result = await players.getShopGoodsList(
              context.account,
              shopCatalog,
              shopId,
            );
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_SHOP_GOODS_LIST,
                tbParam: makeShopGoodsListTbParam(result),
              }),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "LuaCall",
              command: LUA_COMMAND_SHOP_GOODS_LIST,
              feature: "shop.goods_list",
              shopId,
              isOpen: result.isOpen,
              goodsCount: result.goodsList.length,
            });
          } catch (error) {
            if (!(error instanceof ShopError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_SHOP_GOODS_LIST,
                tbParam: {
                  shopid: shopId,
                  isopen: 0,
                  refreshcount: 0,
                  goodslist: [],
                  errorKey: error.clientErrorKey,
                },
              }),
            );
            logger.warn("shop.goods_list.rejected", {
              peer,
              account: context.account,
              shopId,
              reason: error.reason,
            });
          }
          return;
        }
        if (luaCommand === LUA_COMMAND_SHOP_REFRESH_GOODS_LIST) {
          const parameters = call?.parameters as Record<string, unknown> | undefined;
          const tbParam = parameters?.tbParam as Record<string, unknown> | undefined;
          const shopId = Number(tbParam?.shopid);
          try {
            const { result, updatedMoney } = await players.refreshShop(
              context.account,
              shopCatalog,
              shopId,
            );
            for (const money of updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_SHOP_REFRESH_GOODS_LIST,
                tbParam: makeShopGoodsListTbParam(result),
              }),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "LuaCall",
              command: LUA_COMMAND_SHOP_REFRESH_GOODS_LIST,
              feature: "shop.refresh",
              shopId,
              refreshCount: result.refreshCount,
              goodsCount: result.goodsList.length,
            });
          } catch (error) {
            if (!(error instanceof ShopError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_SHOP_REFRESH_GOODS_LIST,
                tbParam: {
                  shopid: shopId,
                  isopen: 0,
                  refreshcount: 0,
                  goodslist: [],
                  errorKey: error.clientErrorKey,
                },
              }),
            );
            logger.warn("shop.refresh.rejected", {
              peer,
              account: context.account,
              shopId,
              reason: error.reason,
            });
          }
          return;
        }
        if (luaCommand === LUA_COMMAND_SHOP_BUY_GOODS) {
          const parameters = call?.parameters as Record<string, unknown> | undefined;
          const tbParam = parameters?.tbParam as Record<string, unknown> | undefined;
          const shopId = Number(tbParam?.shopid);
          const goodsId = Number(tbParam?.goodsid);
          const buyNum = Number(tbParam?.buynum ?? 1);
          const cafeRetryKey =
            shopId === 40_001 && packet.serial > 0
              ? `${packet.serial}:${call?.json}`
              : null;
          const priorCafePurchase = lookupCached(
            context.cafeResponses,
            cafeRetryKey,
            Date.now(),
          );
          if (priorCafePurchase) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_SHOP_BUY_GOODS,
                tbParam: priorCafePurchase.response,
              }),
            );
            return;
          }
          try {
            const {
              result,
              updatedItems,
              updatedMoney,
              updatedFurniture,
              price,
              taskValuesChanged,
            } = await players.buyShopGoods(
              context.account,
              shopCatalog,
              shopId,
              goodsId,
              buyNum,
            );
            if (updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(updatedItems),
              );
            }
            for (const money of updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            context.player = players.get(context.account);
            if (taskValuesChanged && context.player)
              sendTaskValues(0, context.player.taskValues);
            if (updatedFurniture.length && context.player)
              send(
                COMMAND.ADD_FURNITURE_RSP,
                0,
                makeAddFurnitureResponse(context.player.roleId, updatedFurniture),
              );
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_SHOP_BUY_GOODS,
                tbParam: { shopid: shopId, goodsid: goodsId, buynum: buyNum },
              }),
            );
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_SHOP_GOODS_LIST,
                tbParam: makeShopGoodsListTbParam(result),
              }),
            );
            if (cafeRetryKey) {
              rememberResponse(
                context.cafeResponses,
                cafeRetryKey,
                {
                  response: { shopid: shopId, goodsid: goodsId, buynum: buyNum },
                },
                Date.now() + SETTLEMENT_CACHE_TTL_MS,
              );
            }
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "LuaCall",
              command: LUA_COMMAND_SHOP_BUY_GOODS,
              feature: "shop.buy",
              shopId,
              goodsId,
              buyNum,
              price,
            });
          } catch (error) {
            if (!(error instanceof ShopError)) throw error;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_SHOP_BUY_GOODS,
                tbParam: {
                  shopid: shopId,
                  goodsid: 0,
                  buynum: 0,
                  errorKey: error.clientErrorKey,
                },
              }),
            );
            logger.warn("shop.buy.rejected", {
              peer,
              account: context.account,
              shopId,
              goodsId,
              buyNum,
              reason: error.reason,
            });
          }
          return;
        }
        if (luaCommand === LUA_COMMAND_CAFE_FURNITURE_COUNT) {
          const player = context.player ?? (await players.getOrCreate(context.account));
          const furnitureCount =
            player.cafe.furniture?.filter(
              (item) => !isNativeFixedHouseObjectId(item.objId),
            ).length ?? 0;
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_CAFE_FURNITURE_COUNT,
              tbParam: { nRet: 0, nNum: furnitureCount },
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: LUA_COMMAND_CAFE_FURNITURE_COUNT,
            feature: "cafe.furniture_count",
          });
          return;
        }
        if (call?.method === "NCafePetLogic") {
          const now = Date.now();
          const key = packet.serial > 0 ? `${packet.serial}:${call.json}` : null;
          const cached = lookupCached(context.petResponses, key, now);
          if (cached) {
            sendCafeNotifications(cached.notifications);
            if (cached.response !== undefined)
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("NCafePetLogic", cached.response),
              );
            return;
          }
          try {
            const result = await players.handleCafePetRequest(
              context.account,
              call.parameters,
              now,
            );
            sendPromiseUpdates(result, result.taskValuesChanged);
            sendCafeNotifications(result.notifications);
            if (result.response !== undefined)
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("NCafePetLogic", result.response),
              );
            if (key) {
              rememberResponse(
                context.petResponses,
                key,
                {
                  response: result.response,
                  notifications: result.notifications,
                },
                now + SETTLEMENT_CACHE_TTL_MS,
              );
            }
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "NCafePetLogic",
              feature: "cafe.pet",
            });
          } catch (error) {
            if (!(error instanceof CafePetOperationError)) throw error;
            // A failed claim must not keep a just-expired week visible forever.
            // Settle maintenance separately so rejected purchases stay atomic.
            if (
              call.parameters !== null &&
              typeof call.parameters === "object" &&
              (call.parameters as Record<string, unknown>).sCmd === "GetPetMissionAward"
            ) {
              const refreshed = await players.handleCafePetRequest(
                context.account,
                { sCmd: "GetCafeFoodNum" },
                now,
              );
              sendPromiseUpdates(refreshed, refreshed.taskValuesChanged);
              sendCafeNotifications(refreshed.notifications);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("NCafePetLogic", refreshed.response),
              );
            }
            if (error.response)
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("NCafePetLogic", error.response),
              );
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("CallClientTip", ["Error.1"]),
            );
            logger.warn("cafe.pet.rejected", { reason: error.reason });
          }
          return;
        }
        // 190 to 193: the node towers' partner (No.7). Items, task values and the reply go out
        // first (AddExpRes re-reads the item counts), then the changed pet in PetUpdateNtf.
        const towerPet =
          call?.method === "LuaCall" && TowerPetCatalog.tryLoadDefault()
            ? parseTowerPetCall(call.parameters)
            : null;
        if (towerPet) {
          const result = await players.handleTowerPetRequest(context.account, towerPet);
          context.player = result.player;
          if (result.updatedItems.length > 0)
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
          if (result.taskValuesChanged)
            send(
              COMMAND.TASK_VALUE_RSP,
              0,
              makeTaskValueSync(result.player.taskValues),
            );
          if (result.response !== null)
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: towerPet.command,
                tbParam: result.response,
              }),
            );
          if (result.updatedPets.length > 0)
            send(
              COMMAND.PET_UPDATE_NTF,
              0,
              makeTowerPetUpdateNotification(result.updatedPets),
            );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: towerPet.command,
            feature: "tower.pet",
          });
          return;
        }
        const eventTower =
          call?.method === "LuaCall" ? parseEventTowerCall(call.parameters) : null;
        if (eventTower) {
          const { request, settled } = eventTower;
          // 55 and 56 are resent at every reconnect until a reply clears them, so an
          // unexpected error is logged and answered like a refusal instead of dropped.
          let result: Awaited<ReturnType<typeof players.handleEventTowerRequest>>;
          try {
            result = await players.handleEventTowerRequest(context.account, request);
          } catch (error) {
            logger.error("lua.event_tower_failed", {
              peer,
              account: context.account,
              command: request.command,
              tower: request.towerId,
              message:
                error instanceof Error ? (error.stack ?? error.message) : String(error),
            });
            const failed = {
              sCmd: request.command,
              tbParam: eventTowerErrorReply(request, TOWER_ERROR.invalid),
            };
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall(
                "LuaCall",
                settled ? { sCmd: LUA_COMMAND_DO_SETTLE, tbParam: failed } : failed,
              ),
            );
            return;
          }
          context.player = result.player;
          // The client's reply handlers re-read money, items and task values, so they go out first.
          for (const money of result.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          if (result.updatedItems.length > 0) {
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
          }
          sendGirlUpdates(result.updatedGirls);
          if (
            !result.rejected &&
            request.command !== LUA_COMMAND_TOWER_GET &&
            request.command !== LUA_COMMAND_SWIMWEAR_SERVER_SCORE
          ) {
            sendTaskValues(0, result.player.taskValues);
          }
          if (
            result.experienceUpdate &&
            (result.experienceUpdate.addedExperience > 0 ||
              result.experienceUpdate.levelsGained > 0)
          ) {
            send(
              COMMAND.PLAYER_UPDATE_NTF,
              0,
              makePlayerUpdateNotification(result.player),
            );
          }
          // 55 and 56 came inside DoSettle: answer the same way, which also clears the client's resend.
          const reply = { sCmd: request.command, tbParam: result.response };
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall(
              "LuaCall",
              settled ? { sCmd: LUA_COMMAND_DO_SETTLE, tbParam: reply } : reply,
            ),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: request.command,
            feature: "event.tower",
            tower: request.towerId,
            rejected: result.rejected?.reason,
          });
          return;
        }
        // WriteReportLog: the client sends it and waits for nothing.
        if (luaCommand !== null && NAMED_LOG_COMMANDS.has(luaCommand ?? -1)) {
          logger.info("lua.accepted", {
            peer,
            account: context.account,
            command: luaCommand,
          });
          return;
        }
        const namedTower =
          call?.method === "LuaCall" ? parseNamedTowerCall(call.parameters) : null;
        if (namedTower) {
          const { request, settled } = namedTower;
          // The reply goes back the way the request came: Pass and Fail inside DoSettle (252).
          const answer = (body: unknown): void => {
            const reply = { sCmd: request.command, tbParam: body };
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall(
                "LuaCall",
                settled ? { sCmd: LUA_COMMAND_DO_SETTLE, tbParam: reply } : reply,
              ),
            );
          };
          let result: Awaited<ReturnType<typeof players.handleNamedTowerRequest>>;
          try {
            result = await players.handleNamedTowerRequest(context.account, request);
          } catch (error) {
            logger.error("lua.named_tower_failed", {
              peer,
              account: context.account,
              command: request.command,
              kind: request.kind,
              message:
                error instanceof Error ? (error.stack ?? error.message) : String(error),
            });
            answer(namedTowerErrorReply(request, TOWER_ERROR.invalid));
            return;
          }
          context.player = result.player;
          // The client's reply handlers re-read money, items and task values, so they go out first.
          for (const money of result.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          if (result.updatedItems.length > 0) {
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
          }
          sendGirlUpdates(result.updatedGirls);
          if (!result.rejected && !namedTowerReadOnly(request)) {
            sendTaskValues(0, result.player.taskValues);
          }
          if (
            result.experienceUpdate &&
            (result.experienceUpdate.addedExperience > 0 ||
              result.experienceUpdate.levelsGained > 0)
          ) {
            send(
              COMMAND.PLAYER_UPDATE_NTF,
              0,
              makePlayerUpdateNotification(result.player),
            );
          }
          // MusicGameComplete (388) has an empty client handler: nothing to answer.
          if (!(request.kind === "musicGame" && request.op === "complete"))
            answer(result.response);
          // Replies the server sends on its own (the war chess board starts a boss fight this way).
          for (const push of result.pushes ?? [])
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", { sCmd: push.command, tbParam: push.body }),
            );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: request.command,
            feature: "event.named_tower",
            kind: request.kind,
            rejected: result.rejected?.reason,
          });
          return;
        }
        const anniversary =
          call?.method === "LuaCall" ? parseAnniversaryCall(call.parameters) : null;
        if (anniversary) {
          // The side games of the first Anniversary hub and a few leftover event calls. A reply of undefined
          // means the client has no handler (or the answer would change its screen): nothing is sent.
          const answer = (body: unknown): void => {
            if (body === undefined) return;
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: anniversary.command,
                tbParam: body,
              }),
            );
          };
          let result: Awaited<ReturnType<typeof players.handleAnniversaryRequest>>;
          try {
            result = await players.handleAnniversaryRequest(
              context.account,
              anniversary,
            );
          } catch (error) {
            logger.error("lua.anniversary_failed", {
              peer,
              account: context.account,
              command: anniversary.command,
              kind: anniversary.kind,
              message:
                error instanceof Error ? (error.stack ?? error.message) : String(error),
            });
            answer(anniversaryErrorReply(anniversary, TOWER_ERROR.invalid));
            return;
          }
          context.player = result.player;
          // The client's reply handlers re-read money, items and task values, so they go out first.
          for (const money of result.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          if (result.updatedItems.length > 0) {
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(result.updatedItems),
            );
          }
          sendGirlUpdates(result.updatedGirls);
          if (!result.rejected && !anniversaryReadOnly(anniversary)) {
            sendTaskValues(0, result.player.taskValues);
          }
          answer(result.response);
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: anniversary.command,
            feature: "event.anniversary",
            kind: anniversary.kind,
            rejected: result.rejected?.reason,
          });
          return;
        }
        if (call?.method === "GameRankMsg") {
          const rank = parseGameRankCall(call.parameters);
          if (rank) {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("ServerRankMsg", gameRankReply(rank)),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "GameRankMsg",
              feature: "event.game_rank",
              rank: rank.id,
            });
            return;
          }
        }
        if (luaCommand === LUA_COMMAND_CONCERT_STARTED) {
          // patch_music_unlock.py: the Concert event was started; the cafe music button stays from now on.
          const result = await players.markConcertStarted(context.account);
          context.player = result.player;
          if (result.changed) sendTaskValues(0, result.player.taskValues);
          logger.info("concert_started", {
            account: context.account,
            changed: result.changed,
          });
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", { sCmd: luaCommand, tbParam: { nRet: 0 } }),
          );
          return;
        }
        if (luaCommand === LUA_COMMAND_PROGRESS_MODE) {
          // The mode picker of the patched client (patch_progress_mode.py): tbParam { nMode }.
          const wrapper = call!.parameters as Record<string, unknown>;
          const tbParam =
            typeof wrapper.tbParam === "object" && wrapper.tbParam !== null
              ? (wrapper.tbParam as Record<string, unknown>)
              : {};
          const mode = progressModeFromCode(Number(tbParam.nMode));
          let nRet = 1;
          let code = 0;
          if (mode) {
            const result = await players.setProgressMode(context.account, mode);
            context.player = result.player;
            const saved = result.player.progress?.mode;
            code = saved ? PROGRESS_MODE_CODE[saved] : 0;
            nRet = code === PROGRESS_MODE_CODE[mode] ? 0 : 2;
            sendTaskValues(0, result.player.taskValues);
            if (result.picked && saved === "monthly")
              send(
                COMMAND.GET_MAIL_RSP,
                0,
                makeMailListResponse(result.player.mail?.messages ?? []),
              );
          }
          logger.info("progress_mode", {
            account: context.account,
            requested: tbParam.nMode,
            nRet,
            mode: code,
          });
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: luaCommand,
              tbParam: { nRet, nMode: code },
            }),
          );
          return;
        }
        if (luaCommand === EVENT_RECORDS_COMMAND) {
          // The event list: select one event's record before it opens the event, list every record.
          const wrapper = call!.parameters as Record<string, unknown>;
          const tbParam =
            typeof wrapper.tbParam === "object" && wrapper.tbParam !== null
              ? (wrapper.tbParam as Record<string, unknown>)
              : {};
          const eventId = Number(tbParam.nId);
          const select =
            isRecordFamily(tbParam.sFamily) &&
            Number.isSafeInteger(eventId) &&
            eventId > 0
              ? { family: tbParam.sFamily, eventId }
              : undefined;
          const result = await players.eventRecords(context.account, select);
          context.player = result.player;
          if (result.tasksChanged) sendTaskValues(0, result.player.taskValues);
          logger.info("event_records", {
            account: context.account,
            family: select?.family,
            id: select?.eventId,
            changed: result.tasksChanged,
          });
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: luaCommand,
              tbParam: {
                nRet: 0,
                sFamily: select?.family ?? "",
                nId: select?.eventId ?? 0,
                tbRecords: result.records,
              },
            }),
          );
          return;
        }
        if (
          luaCommand === LUA_COMMAND_COOP_ENTER ||
          luaCommand === LUA_COMMAND_COOP_PASS ||
          luaCommand === LUA_COMMAND_COOP_FAIL
        ) {
          const wrapper = call!.parameters as Record<string, unknown>;
          const tbParam =
            typeof wrapper.tbParam === "object" && wrapper.tbParam !== null
              ? (wrapper.tbParam as Record<string, unknown>)
              : {};
          const nId = Number(tbParam.nId);
          const nDiff = Number(tbParam.nDiff);
          const nFormationId = Number(tbParam.nFormationId);
          const reply = (parameters: Record<string, unknown>): void => {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", { sCmd: luaCommand, tbParam: parameters }),
            );
          };
          const syncTasks = (taskValues: Record<string, number>): void => {
            sendTaskValues(0, taskValues);
          };
          if (luaCommand === LUA_COMMAND_COOP_FAIL) {
            const result = await players.failCoopSolo(context.account);
            context.player = result.player;
            if (result.tasksChanged) syncTasks(result.player.taskValues);
            reply({ nRet: 0 });
            return;
          }
          if (!Number.isSafeInteger(nId) || !Number.isSafeInteger(nDiff)) {
            reply({ nError: 1 });
            return;
          }
          if (luaCommand === LUA_COMMAND_COOP_ENTER) {
            const result = await players.enterCoopSolo(
              context.account,
              nId,
              nDiff,
              nFormationId,
            );
            context.player = result.player;
            if (result.tasksChanged) syncTasks(result.player.taskValues);
            logger.info("coop_solo.enter", {
              account: context.account,
              id: nId,
              diff: nDiff,
              error: result.error,
              // [INFER] The client checks the open day; the server only logs it.
              weekdayUtc8: new Date(Date.now() + 8 * 3_600_000).getUTCDay(),
            });
            reply(
              result.error === 0 ? { nRet: 0, nId, nDiff } : { nError: result.error },
            );
            return;
          }
          const killed =
            typeof tbParam.tbKillMonster === "object" && tbParam.tbKillMonster !== null
              ? (tbParam.tbKillMonster as Record<string, unknown>)
              : {};
          const count = (value: unknown): number => {
            const n = Number(value);
            return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
          };
          const result = await players.passCoopSolo(
            context.account,
            nId,
            nDiff,
            nFormationId,
            undefined,
            undefined,
            {
              useTime: count(tbParam.nUseTime),
              kills: count(killed.totalkillMonster),
              fainted: count(killed.playerDeath),
              knockedDown: count(killed.breakDown),
              dashes: count(killed.moveSkillCount),
              revives: Math.min(1, count(tbParam.nRevive)),
            },
          );
          context.player = result.player;
          const settlement = result.settlement;
          if (!settlement) {
            if (result.tasksChanged) syncTasks(result.player.taskValues);
            reply({ nError: result.error });
            return;
          }
          for (const money of settlement.updatedMoney) {
            send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
          }
          if (settlement.updatedItems.length > 0) {
            send(
              COMMAND.ITEM_UPDATE_NTF,
              0,
              makeItemUpdateNotification(settlement.updatedItems),
            );
          }
          sendGirlUpdates(settlement.updatedGirls);
          syncTasks(result.player.taskValues);
          if (
            settlement.experienceUpdate.addedExperience > 0 ||
            settlement.experienceUpdate.levelsGained > 0
          ) {
            send(
              COMMAND.PLAYER_UPDATE_NTF,
              0,
              makePlayerUpdateNotification(result.player),
            );
          }
          reply({
            nRet: 0,
            nId,
            nDiff,
            tbAward: settlement.awards,
            nMasterExp: settlement.masterExp,
            nCardExp: settlement.cardExp,
            bFirst: settlement.firstClear,
            bDaily: settlement.dailyApplied,
            nBonusLeft: settlement.bonusLeft,
          });
          return;
        }
        const bountyCall = parseBountyCall(call);
        if (bountyCall) {
          const sendBountyCallback = (parameters: Record<string, unknown>): void => {
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeSettlementReply(
                bountyCall.viaDoSettle,
                bountyCall.command,
                parameters,
              ),
            );
          };

          if (bountyCall.command === LUA_COMMAND_BOUNTY_JOIN) {
            const level = getBountyLevel(bountyCall.activityId, bountyCall.difficulty);
            if (!level) {
              sendBountyCallback({ nError: 2 });
              return;
            }
            const player = await players.getOrCreate(context.account);
            context.player = player;
            if (
              bountyCall.formationId <= 0 ||
              !player.formations.some(({ id }) => id === bountyCall.formationId)
            ) {
              sendBountyCallback({ nError: 10 });
              return;
            }
            const passDifficulty =
              player.taskValues[String(makeBountyPassTaskId(bountyCall.activityId))] ??
              0;
            if (bountyCall.difficulty > Math.min(6, passDifficulty + 1)) {
              sendBountyCallback({ nError: 1 });
              return;
            }

            let keyItem: [number, number, number, number, number] | null = null;
            if (!isBountyOpen(bountyCall.activityId)) {
              keyItem = bountyKeyItem(level.eventType, bountyCall.keyType);
              if (!keyItem || !hasInventoryAward(player, keyItem)) {
                sendBountyCallback({ nError: 3 });
                return;
              }
            }
            const energyCost = effectiveBountyEnergyCost(level, player.level);
            const runs = bountyRunLimit(player, level, keyItem, bountyCall.runs);
            if (runs < 1) {
              sendBountyCallback({ nError: 5 });
              return;
            }

            const completionCount =
              player.bounty?.completionCounts[
                `${bountyCall.activityId}:${bountyCall.difficulty}`
              ] ?? 0;
            const dailyRewardRemaining =
              player.taskValues[String(makeBountyDailyTaskId(level.eventType))] ?? 0;
            const operationalDate = bountyOperationalDate();
            const run = rollBountyRuns(
              level,
              (index) =>
                [
                  context.account,
                  operationalDate,
                  bountyCall.activityId,
                  bountyCall.difficulty,
                  completionCount + index,
                ].join(":"),
              dailyRewardRemaining,
              runs,
            );
            const cardGuids = promiseFightRoster(player, bountyCall.formationId);
            context.activeBounty = {
              run,
              formationId: bountyCall.formationId,
              keyItem,
              promiseFight: cardGuids
                ? {
                    kind: "bounty",
                    runId: randomUUID(),
                    formationId: bountyCall.formationId,
                    cardGuids,
                    activityId: bountyCall.activityId,
                    eventType: level.eventType,
                    difficulty: bountyCall.difficulty,
                    mapId: level.mapId,
                  }
                : null,
            };
            context.lastBountySettlement = null;
            sendBountyCallback({
              nError: 0,
              tbData: {
                id: bountyCall.activityId,
                diff: bountyCall.difficulty,
                nTimes: run.runs,
              },
              tbDrop: [],
              tbDropItems: run.awards,
              tbSpeThiefDrop: run.thiefDrops,
            });
            logger.info("bounty.joined", {
              account: context.account,
              activityId: bountyCall.activityId,
              difficulty: bountyCall.difficulty,
              formationId: bountyCall.formationId,
              mapId: level.mapId,
              energyCost: energyCost * run.runs,
              runs: run.runs,
              requestedRuns: bountyCall.runs,
              dailyBonusCount: run.dailyBonusCount,
              thiefAppeared: run.thiefDrops.length > 0,
            });
            return;
          }

          if (bountyCall.command === LUA_COMMAND_BOUNTY_FAIL) {
            if (
              context.activeBounty?.run.level.activityId === bountyCall.activityId &&
              context.activeBounty.run.level.difficulty === bountyCall.difficulty
            ) {
              context.activeBounty = null;
            }
            sendBountyCallback({ nError: 0 });
            logger.info("bounty.failed", {
              account: context.account,
              activityId: bountyCall.activityId,
              difficulty: bountyCall.difficulty,
            });
            return;
          }

          const settlementKey = [
            bountyCall.activityId,
            bountyCall.difficulty,
            bountyCall.formationId,
          ].join(":");
          if (
            !context.activeBounty &&
            context.lastBountySettlement?.key === settlementKey
          ) {
            sendBountyCallback(context.lastBountySettlement.response);
            return;
          }
          let active = context.activeBounty;
          if (!active) {
            const level = getBountyLevel(bountyCall.activityId, bountyCall.difficulty);
            const player = await players.getOrCreate(context.account);
            if (
              !level ||
              !player.formations.some(({ id }) => id === bountyCall.formationId)
            ) {
              sendBountyCallback({ nError: 6 });
              return;
            }
            const passDifficulty =
              player.taskValues[String(makeBountyPassTaskId(bountyCall.activityId))] ??
              0;
            if (bountyCall.difficulty > Math.min(6, passDifficulty + 1)) {
              sendBountyCallback({ nError: 1 });
              return;
            }
            let keyItem: [number, number, number, number, number] | null = null;
            if (!isBountyOpen(bountyCall.activityId)) {
              keyItem = bountyKeyItem(level.eventType, bountyCall.keyType);
              if (!keyItem || !hasInventoryAward(player, keyItem)) {
                sendBountyCallback({ nError: 3 });
                return;
              }
            }
            const completionCount =
              player.bounty?.completionCounts[
                `${bountyCall.activityId}:${bountyCall.difficulty}`
              ] ?? 0;
            const operationalDate = bountyOperationalDate();
            active = {
              run: rollBountyRuns(
                level,
                (index) =>
                  [
                    context.account,
                    operationalDate,
                    bountyCall.activityId,
                    bountyCall.difficulty,
                    completionCount + index,
                  ].join(":"),
                player.taskValues[String(makeBountyDailyTaskId(level.eventType))] ?? 0,
                // No Join on this connection: pay one clear, as before. A resent
                // Pass of a settled fight must not pay N clears again.
                1,
              ),
              formationId: bountyCall.formationId,
              keyItem,
              promiseFight: null,
            };
            context.activeBounty = active;
            logger.info("bounty.session.recovered", {
              account: context.account,
              activityId: bountyCall.activityId,
              difficulty: bountyCall.difficulty,
            });
          }
          if (
            active.run.level.activityId !== bountyCall.activityId ||
            active.run.level.difficulty !== bountyCall.difficulty ||
            active.formationId !== bountyCall.formationId
          ) {
            sendBountyCallback({ nError: 6 });
            return;
          }

          const randomGoldLimit = active.run.awards
            .filter(
              ([genre, detail, , , , flag]) =>
                genre === 15 && detail === 1 && flag === 7,
            )
            .reduce((total, award) => total + award[4], 0);
          const requestedGold = Number(bountyCall.parameters.nGold);
          const pickedGold = Number.isFinite(requestedGold)
            ? Math.max(0, Math.min(Math.floor(requestedGold), randomGoldLimit))
            : randomGoldLimit;
          const baseAwards =
            active.run.level.eventType === 1
              ? active.run.awards
                  .filter(
                    ([genre, detail, , , , flag]) =>
                      genre !== 15 || detail !== 1 || flag !== 7,
                  )
                  .concat(pickedGold > 0 ? [[15, 1, 1, 1, pickedGold, 100]] : [])
              : [...active.run.awards];
          const awards = [
            ...baseAwards,
            ...pickedThiefAwards(active.run, bountyCall.parameters),
          ];
          try {
            const settlement = await players.settleBounty(
              context.account,
              active.run.level,
              awards,
              active.run.dailyBonusApplied,
              active.keyItem,
              active.promiseFight ?? undefined,
              { runs: active.run.runs, dailyBonusCount: active.run.dailyBonusCount },
            );
            context.player = settlement.player;
            for (const money of settlement.updatedMoney) {
              send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
            }
            if (settlement.updatedItems.length > 0) {
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification(settlement.updatedItems),
              );
            }
            sendGirlUpdates(settlement.updatedGirls);
            sendTaskValues(0, settlement.player.taskValues);
            if (
              settlement.experienceUpdate.addedExperience > 0 ||
              settlement.experienceUpdate.levelsGained > 0
            ) {
              send(
                COMMAND.PLAYER_UPDATE_NTF,
                0,
                makePlayerUpdateNotification(settlement.player),
              );
            }
            const response = {
              nError: 0,
              tbData: awards,
              nMasterExp: active.run.level.masterExp * active.run.runs,
              nCardExp: 0,
            };
            context.lastBountySettlement = {
              key: settlementKey,
              response,
            };
            context.activeBounty = null;
            sendBountyCallback(response);
            logger.info("bounty.passed", {
              account: context.account,
              activityId: bountyCall.activityId,
              difficulty: bountyCall.difficulty,
              awards,
              energyCost: settlement.energyCost,
              runs: active.run.runs,
              dailyBonusCount: active.run.dailyBonusCount,
            });
            // The kills of one fight count once per clear it paid (gcg2#123).
            await syncClubBattle({
              ...bountyCall.parameters,
              totalkillMonster:
                (Number(bountyCall.parameters.totalkillMonster) || 0) * active.run.runs,
              killElite:
                (Number(bountyCall.parameters.killElite) || 0) * active.run.runs,
              killBoss: (Number(bountyCall.parameters.killBoss) || 0) * active.run.runs,
              breakDown:
                (Number(bountyCall.parameters.breakDown) || 0) * active.run.runs,
            });
          } catch (error) {
            if (error instanceof InsufficientVigourError) {
              sendBountyCallback({ nError: 5 });
            } else if (error instanceof BountySettlementError) {
              sendBountyCallback({ nError: 3 });
            } else {
              throw error;
            }
          }
          return;
        }

        if (luaCommand === LUA_COMMAND_FORMATION_CHANGE_NAME) {
          // ui_formation.lua OnChangeNameEnd reads tbParam.nError, then shows the
          // name from the team's FormationInfo title: push the team first.
          const request = parseFormationRenameCall(call);
          const renamed = request
            ? await players.renameFormation(context.account, request.id, request.title)
            : null;
          if (!request || !renamed) {
            logger.warn("formation.rename_rejected", {
              peer,
              account: context.account,
              request: request ?? null,
            });
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeServerLuaCall("LuaCall", {
                sCmd: LUA_COMMAND_FORMATION_CHANGE_NAME,
                tbParam: { nError: BAD_REQUEST },
              }),
            );
            return;
          }
          context.player = renamed.player;
          send(
            COMMAND.FORMATION_UPDATE_NTF,
            0,
            makeFormationUpdateNotification(renamed.formation),
          );
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: LUA_COMMAND_FORMATION_CHANGE_NAME,
              tbParam: { nError: 0, Id: request.id, Name: request.title },
            }),
          );
          return;
        }

        let formationUpdate: FormationUpdateCall | null;
        let formationPlayer: Player | null = null;
        try {
          formationUpdate = parseFormationUpdateCall(call, context.player);
          if (formationUpdate) {
            formationPlayer = await players.updateFormation(
              context.account,
              formationUpdate.formation,
            );
            context.player = formationPlayer;
          }
        } catch (error) {
          // The parser returns null for anything but 21/22/23, so a throw here
          // is a rejected team (bad card data, or a card or weapon that is no
          // longer owned). Do not send the LuaCall success callback: its
          // client handler continues with the unsaved team whatever the result.
          // CallClientError shows the message and leaves the screen open.
          sendCallClientError(FORMATION_REJECTED);
          logger.warn("formation.update_rejected", {
            peer,
            account: context.account,
            message: String(error),
          });
          return;
        }
        if (formationUpdate && formationPlayer) {
          send(
            COMMAND.FORMATION_UPDATE_NTF,
            0,
            makeFormationUpdateNotification(formationUpdate.formation),
          );
          sendTaskValues(0, formationPlayer.taskValues);
          send(
            COMMAND.NTF_S2C_CALL,
            0,
            makeServerLuaCall("LuaCall", {
              sCmd: formationUpdate.command,
              tbParam: { ret: 0 },
            }),
          );
          logger.info("lua.callback", {
            peer,
            account: context.account,
            method: "LuaCall",
            command: formationUpdate.command,
          });
        } else {
          const chapterCall = parseChapterCall(call);
          if (chapterCall?.state === 0) {
            const chapter = Number(chapterCall.parameters.Chapter);
            const index = Number(chapterCall.parameters.Index);
            const difficulty = Number(chapterCall.parameters.Difficult);
            const level = chapterCatalog.get(chapter, index, difficulty);
            if (!level) {
              logger.warn("chapter.level.missing", {
                account: context.account,
                chapter,
                index,
                difficulty,
              });
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeSettlementReply(chapterCall.viaDoSettle, "ChapterMsg", {
                  nError: 1,
                  nState: 0,
                }),
              );
              return;
            }

            const player =
              context.player ?? (await players.getOrCreate(context.account));
            context.player = player;
            const formationId = Number(chapterCall.parameters.nFormationId);
            const cardGuids = promiseFightRoster(player, formationId);
            context.activeChapter = null;
            const energyCost = effectiveEnergyCost(level, player.level);
            const availableVigour =
              player.money.find(({ id }) => id === MONEY_VIGOUR)?.count ?? 0;
            if (availableVigour < energyCost) {
              logger.info("chapter.enter.insufficient_vigour", {
                account: context.account,
                chapter,
                index,
                difficulty,
                required: energyCost,
                available: availableVigour,
              });
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeSettlementReply(chapterCall.viaDoSettle, "ChapterMsg", {
                  nError: 20014,
                  nState: 0,
                }),
              );
              return;
            }
            context.activeChapter = {
              chapter,
              index,
              difficulty,
              promiseFight: cardGuids
                ? {
                    kind: "chapter",
                    runId: randomUUID(),
                    formationId,
                    cardGuids,
                    chapter,
                    index,
                    difficulty,
                  }
                : null,
            };
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeSettlementReply(chapterCall.viaDoSettle, "ChapterMsg", {
                nError: 0,
                nState: 0,
                tbEnter: [],
                tbDropItems: [],
              }),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "ChapterMsg",
              command: "enter",
              chapter,
              index,
              difficulty,
              energyCost,
              availableVigour,
            });
          } else if (chapterCall?.state === 1) {
            const chapter = Number(chapterCall.parameters.Chapter);
            const index = Number(chapterCall.parameters.Index);
            const difficulty = Number(chapterCall.parameters.Difficult);
            const star = Number(chapterCall.parameters.nStar) || 0;
            // The client resends an identical settlement payload roughly every
            // 2 seconds until it receives a response, so dedupe by the full
            // payload (battle stats included) instead of just the coordinates:
            // replays of the same level produce different stats and must
            // settle normally.
            const settlementKey = JSON.stringify(chapterCall.parameters);
            const settlementNow = Date.now();
            const cached = lookupCached(
              chapterSettlementsOf(context.account),
              settlementKey,
              settlementNow,
            );
            if (cached && !context.activeChapter) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeSettlementReply(
                  chapterCall.viaDoSettle,
                  "ChapterMsg",
                  cached.response,
                ),
              );
              return;
            }

            const level = chapterCatalog.get(chapter, index, difficulty);
            if (!level) {
              logger.warn("chapter.settlement.unknown", {
                account: context.account,
                chapter,
                index,
                difficulty,
                star,
              });
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeSettlementReply(chapterCall.viaDoSettle, "ChapterMsg", {
                  nError: 1,
                  nState: 1,
                }),
              );
              return;
            }
            const player =
              context.player ?? (await players.getOrCreate(context.account));
            context.player = player;
            const levelId = makeLevelId(chapter, index, difficulty);
            const previous = player.levels.find(({ id }) => id === levelId);
            const passCount = (previous?.star ?? 0) >>> 3;
            const firstClear = passCount === 0;
            const energyCost = effectiveEnergyCost(level, player.level);

            const activeChapter = context.activeChapter;
            const promiseFight =
              activeChapter?.chapter === chapter &&
              activeChapter.index === index &&
              activeChapter.difficulty === difficulty
                ? activeChapter.promiseFight
                : null;
            let completedStar = star;
            let awards: ReturnType<typeof rollChapterAwards> = [];
            let masterExp = 0;
            let cardExp = 0;
            try {
              if (star > 0) {
                awards = rollChapterAwards(
                  level,
                  firstClear,
                  `${context.account}:${levelId}:${passCount}`,
                );
                masterExp = level.masterExp;
                cardExp = level.cardExp;
                const settlement = await players.settleLevel(
                  context.account,
                  chapter,
                  index,
                  difficulty,
                  star,
                  energyCost,
                  awards,
                  masterExp,
                  promiseFight ?? undefined,
                  Number(chapterCall.parameters.AssistId) > 0,
                );
                context.player = settlement.player;
                completedStar =
                  context.player.levels.find(({ id }) => id === levelId)?.star ?? star;
                for (const money of settlement.updatedMoney) {
                  send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
                }
                if (settlement.updatedItems.length > 0) {
                  send(
                    COMMAND.ITEM_UPDATE_NTF,
                    0,
                    makeItemUpdateNotification(settlement.updatedItems),
                  );
                }
                sendGirlUpdates(settlement.updatedGirls);
                sendTaskValues(0, settlement.player.taskValues);
                if (
                  settlement.experienceUpdate.addedExperience > 0 ||
                  settlement.experienceUpdate.levelsGained > 0
                ) {
                  send(
                    COMMAND.PLAYER_UPDATE_NTF,
                    0,
                    makePlayerUpdateNotification(settlement.player),
                  );
                }
                if (firstClear) await syncPhoneEvents();
                await syncClubBattle(chapterCall.parameters);
              } else {
                // A failed fight still consumes vigour, matching the original
                // pre-deduct behaviour.
                context.player = await players.chargeLevelVigour(
                  context.account,
                  energyCost,
                );
                const vigour = context.player.money.find(
                  ({ id }) => id === MONEY_VIGOUR,
                );
                if (vigour) {
                  send(
                    COMMAND.MONEY_UPDATE_NTF,
                    0,
                    makeMoneyUpdateNotification(vigour),
                  );
                }
                sendTaskValues(0, context.player.taskValues);
                await syncClubBattle(chapterCall.parameters);
              }
            } catch (error) {
              if (!(error instanceof InsufficientVigourError)) throw error;
              logger.info("chapter.settlement.insufficient_vigour", {
                account: context.account,
                chapter,
                index,
                difficulty,
                star,
                required: error.required,
                available: error.available,
              });
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeSettlementReply(chapterCall.viaDoSettle, "ChapterMsg", {
                  nError: 20014,
                  nState: 1,
                }),
              );
              return;
            }
            const response = {
              nError: 0,
              nState: 1,
              nStar: completedStar,
              tbAwards: awards,
              tbExp: {
                MasterExp: masterExp,
                CardExp: cardExp,
              },
            };
            context.activeChapter = null;
            rememberResponse(
              chapterSettlementsOf(context.account),
              settlementKey,
              { response },
              Date.now() + SETTLEMENT_CACHE_TTL_MS,
            );
            send(
              COMMAND.NTF_S2C_CALL,
              0,
              makeSettlementReply(chapterCall.viaDoSettle, "ChapterMsg", response),
            );
            logger.info("lua.callback", {
              peer,
              account: context.account,
              method: "ChapterMsg",
              command: "settlement",
              chapter,
              index,
              difficulty,
              firstClear,
              energyCost,
              awards,
              masterExp,
              cardExp,
              playerLevel: context.player?.level,
              playerExp: context.player?.exp,
            });
          } else if (chapterCall?.state === 2) {
            const chapter = Number(chapterCall.parameters.Chapter);
            const difficulty = Number(chapterCall.parameters.Difficult);
            const position = Number(chapterCall.parameters.Pos);
            try {
              const result = await players.claimChapterStarAward(
                context.account,
                chapter,
                difficulty,
                position,
              );
              context.player = result.player;
              for (const money of result.updatedMoney) {
                send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
              }
              if (result.updatedItems.length > 0) {
                send(
                  COMMAND.ITEM_UPDATE_NTF,
                  0,
                  makeItemUpdateNotification(result.updatedItems),
                );
              }
              sendGirlUpdates(result.updatedGirls);
              sendTaskValues(0, result.player.taskValues);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeSettlementReply(chapterCall.viaDoSettle, "ChapterMsg", {
                  nError: 0,
                  nState: 2,
                }),
              );
              logger.info("lua.callback", {
                peer,
                account: context.account,
                method: "ChapterMsg",
                command: "star_award",
                chapter,
                difficulty,
                position,
                awards: result.awards,
              });
            } catch (error) {
              if (!(error instanceof ChapterStarAwardError)) throw error;
              const nError =
                error.reason === "already_claimed"
                  ? 20033
                  : error.reason === "not_completed"
                    ? 20034
                    : 1;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeSettlementReply(chapterCall.viaDoSettle, "ChapterMsg", {
                  nError,
                  nState: 2,
                }),
              );
              logger.info("chapter.star_award.rejected", {
                account: context.account,
                chapter,
                difficulty,
                position,
                reason: error.reason,
              });
            }
          } else if (girlTrainingCall) {
            try {
              const result = await players.startGirlTraining(
                context.account,
                girlTrainingCall.girlId,
                girlTrainingCall.position,
              );
              context.player = result.player;
              sendTaskValues(0, result.player.taskValues);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "StartTrain",
                  nId: result.girlId,
                  nPos: result.position,
                }),
              );
              logger.info("girl.training.started", {
                peer,
                account: context.account,
                girlId: result.girlId,
                position: result.position,
                endTime: result.endTime,
                outdoorId: result.outdoorId,
              });
            } catch (error) {
              if (!(error instanceof GirlTrainingError)) throw error;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "StartTrain",
                  nError: error.clientError,
                }),
              );
              logger.warn("girl.training.rejected", {
                peer,
                account: context.account,
                ...girlTrainingCall,
                reason: error.reason,
                clientError: error.clientError,
              });
            }
          } else if (girlAppearanceCall) {
            let callback: Record<string, unknown>;
            // GirlLogic's dispatcher hides the blocking overlay for any reply
            // with this sCmd; nError routes it to On<sCmd>Error.
            const rejectAppearance = (error: unknown): void => {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: girlAppearanceCall.command,
                  nId: girlAppearanceCall.girlId,
                  nError: 1,
                }),
              );
              logger.warn("girl.appearance.rejected", {
                peer,
                account: context.account,
                ...girlAppearanceCall,
                reason: String(error),
              });
            };
            if (girlAppearanceCall.command === "SetMainGirl") {
              try {
                context.player = await players.setMainGirl(
                  context.account,
                  girlAppearanceCall.girlId,
                );
              } catch (error) {
                rejectAppearance(error);
                return;
              }
              sendTaskValues(0, context.player.taskValues);
              callback = {
                sCmd: girlAppearanceCall.command,
                nId: girlAppearanceCall.girlId,
              };
            } else if (girlAppearanceCall.command === "ChangeCloth") {
              callback = {
                sCmd: girlAppearanceCall.command,
                nId: girlAppearanceCall.girlId,
                nSuit: girlAppearanceCall.modelId,
              };
              try {
                const result = await players.changeGirlClothes(
                  context.account,
                  girlAppearanceCall.girlId,
                  girlAppearanceCall.modelId,
                );
                context.player = result.player;
                sendGirlUpdates([result.girl]);
              } catch (error) {
                if (!(error instanceof CustomGirlOutfitUnavailableError)) throw error;
                send(
                  COMMAND.NTF_S2C_CALL,
                  0,
                  makeServerLuaCall("GirlLogic", { ...callback, nError: 1 }),
                );
                logger.warn("girl.appearance.rejected", {
                  peer,
                  account: context.account,
                  ...girlAppearanceCall,
                  reason: error.message,
                });
                return;
              }
            } else {
              try {
                context.player = await players.setGirlFightModel(
                  context.account,
                  girlAppearanceCall.girlId,
                  girlAppearanceCall.enabled,
                );
              } catch (error) {
                rejectAppearance(error);
                return;
              }
              sendTaskValues(0, context.player.taskValues);
              callback = {
                sCmd: girlAppearanceCall.command,
                nId: girlAppearanceCall.girlId,
                nUse: girlAppearanceCall.enabled ? 1 : 0,
                bSuccess: true,
              };
            }
            send(COMMAND.NTF_S2C_CALL, 0, makeServerLuaCall("GirlLogic", callback));
            logger.info("girl.appearance.updated", {
              peer,
              account: context.account,
              ...girlAppearanceCall,
            });
          } else if (girlGiftCall) {
            try {
              const result = await players.sendGirlGift(
                context.account,
                girlGiftCall.girlId,
                girlGiftCall.item,
                girlGiftCall.count,
              );
              context.player = result.player;
              send(COMMAND.GIRL_UPDATE_NTF, 0, makeGirlUpdateNotification(result.girl));
              send(
                COMMAND.ITEM_UPDATE_NTF,
                0,
                makeItemUpdateNotification([result.consumedItem]),
              );
              if (
                result.unlockedSecretIds.length > 0 ||
                result.fetterUnlocks.length > 0 ||
                result.achievementsChanged ||
                result.guideMissionsChanged ||
                result.girlMissionChanged
              ) {
                sendTaskValues(0, result.player.taskValues);
              }
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "GirlGift",
                  nId: result.girlId,
                  bLove: result.loved,
                  nIsMaxlevel: result.reachedMaxLevel,
                  nAddExp: result.addedExperience,
                  nOldExp: result.oldExperience,
                  nNewExp: result.newExperience,
                  nOldLevel: result.oldLevel,
                  nNewLevel: result.newLevel,
                  bAct: result.activityGift,
                  bSp: result.specialActivityGift,
                }),
              );
              logger.info("girl.gift.sent", {
                peer,
                account: context.account,
                girlId: result.girlId,
                item: result.item,
                count: result.count,
                loved: result.loved,
                addedExperience: result.addedExperience,
                oldLevel: result.oldLevel,
                newLevel: result.newLevel,
                unlockedSecretIds: result.unlockedSecretIds,
              });
            } catch (error) {
              if (!(error instanceof GirlGiftError)) throw error;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "GirlGift",
                  nError: error.clientError,
                }),
              );
              logger.warn("girl.gift.rejected", {
                peer,
                account: context.account,
                ...girlGiftCall,
                reason: error.reason,
                clientError: error.clientError,
              });
            }
          } else if (girlLevelAwardCall) {
            try {
              context.player = await players.claimGirlLevelAward(
                context.account,
                girlLevelAwardCall.girlId,
                girlLevelAwardCall.level,
              );
              sendTaskValues(0, context.player.taskValues);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "LevelAward",
                  nId: girlLevelAwardCall.girlId,
                  nLevel: girlLevelAwardCall.level,
                }),
              );
              logger.info("girl.level_award.claimed", {
                peer,
                account: context.account,
                ...girlLevelAwardCall,
              });
            } catch (error) {
              if (!(error instanceof GirlLevelAwardError)) throw error;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "LevelAward",
                  nId: girlLevelAwardCall.girlId,
                  nLevel: girlLevelAwardCall.level,
                  nError: 1,
                }),
              );
              logger.warn("girl.level_award.rejected", {
                peer,
                account: context.account,
                ...girlLevelAwardCall,
                reason: error.reason,
              });
            }
          } else if (girlEndTrainCall) {
            try {
              const result = await players.endGirlTraining(
                context.account,
                girlEndTrainCall.girlId,
              );
              context.player = result.player;
              send(COMMAND.GIRL_UPDATE_NTF, 0, makeGirlUpdateNotification(result.girl));
              for (const money of result.updatedMoney) {
                send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
              }
              sendTaskValues(0, result.player.taskValues);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "EndTrain",
                  nId: result.girlId,
                  nMoney: [15, 1, 1, 1, result.gold],
                  AddExpInfo: [
                    result.addedExperience,
                    result.oldExperience,
                    result.newExperience,
                    result.oldLevel,
                    result.newLevel,
                  ],
                }),
              );
              logger.info("girl.training.ended", {
                peer,
                account: context.account,
                girlId: result.girlId,
                position: result.position,
                gold: result.gold,
                addedExperience: result.addedExperience,
                oldLevel: result.oldLevel,
                newLevel: result.newLevel,
                unlockedSecretIds: result.unlockedSecretIds,
              });
            } catch (error) {
              if (!(error instanceof GirlTrainingError)) throw error;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "EndTrain",
                  nId: girlEndTrainCall.girlId,
                  nError: error.clientError,
                }),
              );
              logger.warn("girl.training.end_rejected", {
                peer,
                account: context.account,
                ...girlEndTrainCall,
                reason: error.reason,
                clientError: error.clientError,
              });
            }
          } else if (girlInterruptTrainCall) {
            try {
              const result = await players.interruptGirlTraining(
                context.account,
                girlInterruptTrainCall.girlId,
              );
              context.player = result.player;
              sendTaskValues(0, result.player.taskValues);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "InterruptTrain",
                  nId: result.girlId,
                }),
              );
              logger.info("girl.training.interrupted", {
                peer,
                account: context.account,
                girlId: result.girlId,
                position: result.position,
              });
            } catch (error) {
              if (!(error instanceof GirlTrainingError)) throw error;
              // The reply closes GirlCommon's blocking overlay; nError routes
              // it to OnInterruptTrainError.
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "InterruptTrain",
                  nId: girlInterruptTrainCall.girlId,
                  nError: 1,
                }),
              );
              logger.warn("girl.training.interrupt_rejected", {
                peer,
                account: context.account,
                ...girlInterruptTrainCall,
                reason: error.reason,
              });
            }
          } else if (girlViewStoryCall) {
            try {
              const result = await players.viewGirlStory(
                context.account,
                girlViewStoryCall.girlId,
                girlViewStoryCall.storyType,
                girlViewStoryCall.storyIndex,
              );
              context.player = result.player;
              if (result.updatedItems.length > 0) {
                send(
                  COMMAND.ITEM_UPDATE_NTF,
                  0,
                  makeItemUpdateNotification(result.updatedItems),
                );
              }
              for (const money of result.updatedMoney) {
                send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
              }
              sendTaskValues(0, result.player.taskValues);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "ViewStory",
                  nId: girlViewStoryCall.girlId,
                  nType: girlViewStoryCall.storyType,
                  nStoryId: girlViewStoryCall.storyIndex,
                }),
              );
              logger.info("girl.story.viewed", {
                peer,
                account: context.account,
                ...girlViewStoryCall,
                alreadyRead: result.alreadyRead,
                awards: result.awards,
              });
            } catch (error) {
              if (!(error instanceof GirlViewStoryError)) throw error;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "ViewStory",
                  nId: girlViewStoryCall.girlId,
                  nType: girlViewStoryCall.storyType,
                  nStoryId: girlViewStoryCall.storyIndex,
                  nError: 1,
                }),
              );
              logger.warn("girl.story.view_rejected", {
                peer,
                account: context.account,
                ...girlViewStoryCall,
                reason: error.reason,
              });
            }
          } else if (isHeadTouchedCall(call)) {
            const { nId: girlId, nType: interactionType } = call.parameters;
            // Retries of one packet reuse its serial. Distinct physical gestures
            // have distinct serials and must each consume/count normally.
            const retryKey = packet.serial > 0 ? `${packet.serial}:${call.json}` : null;
            const now = Date.now();
            const cached = lookupCached(context.headpatResponses, retryKey, now);
            if (cached) {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", cached.response),
              );
              return;
            }
            try {
              if (
                typeof girlId !== "number" ||
                !Number.isSafeInteger(girlId) ||
                typeof interactionType !== "number" ||
                !Number.isSafeInteger(interactionType)
              ) {
                throw new HeadpatError("invalid_request");
              }
              const result = await players.headpatGirl(
                context.account,
                girlId,
                interactionType,
              );
              // Charges/affection must reach the client before OnHeadTouched
              // redraws the progress controls and the next refill timer.
              sendPromiseUpdates(result, interactionType !== 2);
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", result.response),
              );
              if (retryKey) {
                rememberResponse(
                  context.headpatResponses,
                  retryKey,
                  { response: result.response },
                  now + SETTLEMENT_CACHE_TTL_MS,
                );
              }
              logger.info("girl.headpat.completed", {
                account: context.account,
                girlId,
                interactionType,
                serial: packet.serial,
                addedExperience: result.response.nAddExp ?? 0,
                completedOathTasks: result.completedTaskIds,
              });
            } catch (error) {
              if (!(error instanceof HeadpatError)) throw error;
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("GirlLogic", {
                  sCmd: "HeadTouched",
                  nId:
                    typeof girlId === "number" && Number.isSafeInteger(girlId)
                      ? girlId
                      : 0,
                  nType:
                    typeof interactionType === "number" &&
                    Number.isSafeInteger(interactionType)
                      ? interactionType
                      : 0,
                  nError: error.clientError,
                }),
              );
              if (error.clientError !== 2) {
                send(
                  COMMAND.NTF_S2C_CALL,
                  0,
                  makeServerLuaCall("CallClientTip", ["Error.1"]),
                );
              }
              logger.info("girl.headpat.rejected", {
                account: context.account,
                reason: error.reason,
                serial: packet.serial,
              });
            }
          } else if (doRechargeCall) {
            const sendRechargeCallback = (tbParam: Record<string, unknown>): void => {
              send(
                COMMAND.NTF_S2C_CALL,
                0,
                makeServerLuaCall("LuaCall", {
                  sCmd: LUA_COMMAND_DO_RECHARGE,
                  tbParam,
                }),
              );
            };
            if (
              doRechargeCall.shopType === 1 &&
              doRechargeCall.id === FREE_GIFT_PACK_ID
            ) {
              try {
                const result = await players.claimIBShopFreePack(context.account);
                context.player = result.player;
                send(
                  COMMAND.ITEM_UPDATE_NTF,
                  0,
                  makeItemUpdateNotification([result.item]),
                );
                sendTaskValues(0, result.player.taskValues);
                sendRechargeCallback({
                  Type: 1,
                  Id: FREE_GIFT_PACK_ID,
                  Error: 0,
                  tbItem: [FREE_GIFT_PACK_AWARD],
                });
                logger.info("ib_shop.free_pack.claimed", {
                  peer,
                  account: context.account,
                  packId: FREE_GIFT_PACK_ID,
                  purchaseCount: result.purchaseCount,
                  itemGuid: result.item.guid,
                });
              } catch (error) {
                if (!(error instanceof IBShopError)) throw error;
                sendRechargeCallback({
                  Type: 1,
                  Id: FREE_GIFT_PACK_ID,
                  Error: error.clientError,
                });
                logger.warn("ib_shop.free_pack.rejected", {
                  peer,
                  account: context.account,
                  packId: FREE_GIFT_PACK_ID,
                  reason: error.reason,
                  clientError: error.clientError,
                });
              }
            } else if (
              doRechargeCall.shopType === 2 &&
              doRechargeCall.id === MONTH_CARD_ITEM_ID
            ) {
              try {
                const result = await players.claimIBItemFree(
                  context.account,
                  doRechargeCall.id,
                );
                context.player = result.player;
                for (const money of result.updatedMoney) {
                  send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
                }
                sendTaskValues(0, result.player.taskValues);
                sendRechargeCallback({
                  Type: 2,
                  Id: MONTH_CARD_ITEM_ID,
                  Error: 0,
                  TradeNo: `offline-${Date.now()}`,
                  Unit: "CNY",
                  CallBackUrl: "",
                });
                send(
                  COMMAND.NTF_S2C_CALL,
                  0,
                  makeServerLuaCall("BuyMonth", {
                    nType: 2,
                    bMonth: 1,
                    nId: MONTH_CARD_ITEM_ID,
                  }),
                );
                send(
                  COMMAND.NTF_S2C_CALL,
                  0,
                  makeServerLuaCall("LuaCall", {
                    sCmd: LUA_COMMAND_PAY_RESULT_SUCCESS,
                    tbParam: { nAllTimes: result.purchaseCount, nDailyTimes: 1 },
                  }),
                );
                logger.info("ib_item.month_card.claimed", {
                  peer,
                  account: context.account,
                  itemId: MONTH_CARD_ITEM_ID,
                  purchaseCount: result.purchaseCount,
                  diamonds: result.diamonds,
                  monthCardEndTime: result.monthCardEndTime,
                });
              } catch (error) {
                if (!(error instanceof IBShopError)) throw error;
                sendRechargeCallback({
                  Type: 2,
                  Id: MONTH_CARD_ITEM_ID,
                  Error: error.clientError,
                });
                logger.warn("ib_item.month_card.rejected", {
                  peer,
                  account: context.account,
                  itemId: MONTH_CARD_ITEM_ID,
                  reason: error.reason,
                  clientError: error.clientError,
                });
              }
            } else if (
              doRechargeCall.shopType === 2 &&
              FreeIBItemCatalog.loadDefault().item(doRechargeCall.id) !== undefined
            ) {
              try {
                const result = await players.buyFreeIBItem(
                  context.account,
                  doRechargeCall.id,
                );
                context.player = result.player;
                for (const money of result.updatedMoney) {
                  send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
                }
                if (result.updatedItems.length > 0) {
                  send(
                    COMMAND.ITEM_UPDATE_NTF,
                    0,
                    makeItemUpdateNotification(result.updatedItems),
                  );
                }
                // The lifetime count hides the row's "Double" flag; the month task
                // (42/1000 + Id) shows "sold out" until the next game month.
                sendTaskValues(0, result.player.taskValues);
                // tbItem tells the patched IBLogic:ResponseTradeNo (Type 2) that
                // the pack is free: reward window, no payment SDK.
                sendRechargeCallback({
                  Type: 2,
                  Id: doRechargeCall.id,
                  Error: 0,
                  tbItem: result.awards,
                });
                logger.info("ib_item.free_pack.bought", {
                  peer,
                  account: context.account,
                  itemId: doRechargeCall.id,
                  awards: result.awards,
                  month: result.month,
                  purchaseCount: result.purchaseCount,
                });
              } catch (error) {
                if (!(error instanceof IBShopError)) throw error;
                sendRechargeCallback({
                  Type: 2,
                  Id: doRechargeCall.id,
                  Error: error.clientError,
                });
                logger.warn("ib_item.free_pack.rejected", {
                  peer,
                  account: context.account,
                  itemId: doRechargeCall.id,
                  reason: error.reason,
                  clientError: error.clientError,
                });
              }
            } else if (
              doRechargeCall.shopType === 1 &&
              RecruitPlanCatalog.loadDefault().planForPack(doRechargeCall.id) !==
                undefined
            ) {
              const plan = RecruitPlanCatalog.loadDefault().planForPack(
                doRechargeCall.id,
              )!;
              try {
                const result = await players.buyRecruitPlan(
                  context.account,
                  plan.packId,
                );
                context.player = result.player;
                for (const money of result.updatedMoney) {
                  send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
                }
                // The plan screen reads the bought flag and the day flags, so the
                // task values go out before the replies (full list, recorded by
                // the socket's delta tracker).
                sendTaskValues(0, result.player.taskValues, true);
                // Row 131 costs Earth Coins in the patched client table (Currency
                // -2), so IBLogic:ResponseTradeNo takes its paid branch and lists
                // tbItem. The pack's own item is the plan (6-10-1-2 BuyRecruitAuto).
                sendRechargeCallback({
                  Type: 1,
                  Id: plan.packId,
                  Error: 0,
                  tbItem: [[6, 10, 1, 2, 1]],
                });
                // RecruitKRLogic:OnServerBuy redraws an open plan screen.
                send(
                  COMMAND.NTF_S2C_CALL,
                  0,
                  makeServerLuaCall("LuaCall", {
                    sCmd: LUA_COMMAND_RECRUIT_PLAN_BUY,
                    tbParam: { nId: plan.id, nIdx: 0 },
                  }),
                );
                logger.info("ib_shop.recruit_plan.bought", {
                  peer,
                  account: context.account,
                  packId: plan.packId,
                  activityId: plan.id,
                  cost: plan.cost,
                });
              } catch (error) {
                if (!(error instanceof IBShopError)) throw error;
                sendRechargeCallback({
                  Type: 1,
                  Id: plan.packId,
                  Error: error.clientError,
                });
                logger.warn("ib_shop.recruit_plan.rejected", {
                  peer,
                  account: context.account,
                  packId: plan.packId,
                  reason: error.reason,
                  clientError: error.clientError,
                });
              }
            } else if (
              doRechargeCall.shopType === 1 &&
              costumePack(doRechargeCall.id) !== undefined
            ) {
              const pack = costumePack(doRechargeCall.id)!;
              try {
                const result = await players.buyCostumePack(context.account, pack.id);
                context.player = result.player;
                for (const money of result.updatedMoney) {
                  send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
                }
                if (result.updatedItems.length > 0) {
                  send(
                    COMMAND.ITEM_UPDATE_NTF,
                    0,
                    makeItemUpdateNotification(result.updatedItems),
                  );
                }
                sendTaskValues(0, result.player.taskValues);
                sendRechargeCallback({
                  Type: 1,
                  Id: pack.id,
                  Error: 0,
                  tbItem: pack.contents,
                });
                logger.info("ib_shop.costume_pack.bought", {
                  peer,
                  account: context.account,
                  packId: pack.id,
                  cost: pack.cost,
                });
              } catch (error) {
                if (!(error instanceof IBShopError)) throw error;
                sendRechargeCallback({
                  Type: 1,
                  Id: pack.id,
                  Error: error.clientError,
                });
                logger.warn("ib_shop.costume_pack.rejected", {
                  peer,
                  account: context.account,
                  packId: pack.id,
                  reason: error.reason,
                  clientError: error.clientError,
                });
              }
            } else if (
              doRechargeCall.shopType === 1 &&
              exteriorPack(doRechargeCall.id) !== undefined
            ) {
              const pack = exteriorPack(doRechargeCall.id)!;
              try {
                const result = await players.buyExteriorPack(context.account, pack.id);
                context.player = result.player;
                for (const money of result.updatedMoney) {
                  send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
                }
                if (result.updatedItems.length > 0) {
                  send(
                    COMMAND.ITEM_UPDATE_NTF,
                    0,
                    makeItemUpdateNotification(result.updatedItems),
                  );
                }
                sendNewExteriors(result.player.roleId, result.updatedFurniture);
                sendTaskValues(0, result.player.taskValues);
                sendRechargeCallback({
                  Type: 1,
                  Id: pack.id,
                  Error: 0,
                  tbItem: result.contents,
                });
                logger.info("ib_shop.exterior_pack.bought", {
                  peer,
                  account: context.account,
                  packId: pack.id,
                  cost: pack.cost,
                  unlocked: result.unlockedExteriors,
                });
              } catch (error) {
                if (!(error instanceof IBShopError)) throw error;
                sendRechargeCallback({
                  Type: 1,
                  Id: pack.id,
                  Error: error.clientError,
                });
                logger.warn("ib_shop.exterior_pack.rejected", {
                  peer,
                  account: context.account,
                  packId: pack.id,
                  reason: error.reason,
                  clientError: error.clientError,
                });
              }
            } else if (
              doRechargeCall.shopType === 1 &&
              GiftPackCatalog.loadDefault().pack(doRechargeCall.id) !== undefined
            ) {
              try {
                const result = await players.buyGiftPack(
                  context.account,
                  doRechargeCall.id,
                );
                context.player = result.player;
                for (const money of result.updatedMoney) {
                  send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
                }
                if (result.updatedItems.length > 0) {
                  send(
                    COMMAND.ITEM_UPDATE_NTF,
                    0,
                    makeItemUpdateNotification(result.updatedItems),
                  );
                }
                sendNewExteriors(result.player.roleId, result.updatedFurniture);
                sendTaskValues(0, result.player.taskValues);
                // tbItem tells the patched IBLogic:ResponseTradeNo that the pack
                // is free: it opens the reward window instead of the payment SDK.
                sendRechargeCallback({
                  Type: 1,
                  Id: doRechargeCall.id,
                  Error: 0,
                  tbItem: result.contents,
                });
                logger.info("ib_shop.gift_pack.bought", {
                  peer,
                  account: context.account,
                  packId: doRechargeCall.id,
                  purchaseCount: result.purchaseCount,
                });
              } catch (error) {
                if (!(error instanceof IBShopError)) throw error;
                sendRechargeCallback({
                  Type: 1,
                  Id: doRechargeCall.id,
                  Error: error.clientError,
                });
                logger.warn("ib_shop.gift_pack.rejected", {
                  peer,
                  account: context.account,
                  packId: doRechargeCall.id,
                  reason: error.reason,
                  clientError: error.clientError,
                });
              }
            } else if (
              doRechargeCall.shopType === 1 &&
              cosmeticShopRow(doRechargeCall.id) !== undefined
            ) {
              const pack = cosmeticShopRow(doRechargeCall.id)!;
              try {
                const result = await players.buyCosmeticPack(context.account, pack.id);
                context.player = result.player;
                for (const money of result.updatedMoney) {
                  send(COMMAND.MONEY_UPDATE_NTF, 0, makeMoneyUpdateNotification(money));
                }
                sendTaskValues(0, result.player.taskValues);
                sendRechargeCallback({
                  Type: 1,
                  Id: pack.id,
                  Error: 0,
                  tbItem: [[...pack.item, 1]],
                });
                logger.info("ib_shop.cosmetic_pack.bought", {
                  peer,
                  account: context.account,
                  packId: pack.id,
                  cost: pack.cost,
                });
              } catch (error) {
                if (!(error instanceof IBShopError)) throw error;
                sendRechargeCallback({
                  Type: 1,
                  Id: pack.id,
                  Error: error.clientError,
                });
                logger.warn("ib_shop.cosmetic_pack.rejected", {
                  peer,
                  account: context.account,
                  packId: pack.id,
                  reason: error.reason,
                  clientError: error.clientError,
                });
              }
            } else {
              sendRechargeCallback({
                Type: doRechargeCall.shopType,
                Id: doRechargeCall.id,
                Error: IB_SHOP_ERROR_UNKNOWN_ITEM,
              });
              logger.warn("ib_shop.unsupported", {
                peer,
                account: context.account,
                ...doRechargeCall,
              });
            }
          } else {
            logger.warn("lua.unhandled", {
              peer,
              account: context.account,
              method: call?.method,
              command: luaCommand,
              parameters: call?.parameters,
            });
          }
        }
        return;
      }

      const pvpResponse = PVP_RESPONSES.get(packet.command);
      if (pvpResponse !== undefined && !context.player) {
        // Before VERIFY there is no save to build a team from. Answer instead
        // of dropping the request, so the room UI does not wait forever.
        send(pvpResponse, packet.serial, Buffer.alloc(0), PVP_NOT_VERIFIED);
        logger.warn("pvp.request_before_verify", { peer, command: packet.command });
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_CREATE_TEAM_REQ) {
        // 联机创建队伍：本机单人离线服，伪造 AI 机器人队友走通房间链路。
        // 客户端请求不带 PlayerBaseInfo/roleId（见 OnlineProto 只发
        // mapId/isPublic/activityId/isReady/solutionId），自己的房间资料
        // 由服务器从存档构建。
        const request = decodePvpCreateTeamRequest(packet.payload);
        const player = context.player;
        if (!player) return;
        const roleId = player.roleId;
        logger.info("pvp.create_team.request", {
          peer,
          account: context.account,
          mapId: request.mapId,
          roleId,
          solutionId: request.solutionId,
          isPublic: request.isPublic,
          activityId: request.activityId,
          isReady: request.isReady,
          payloadHex: packet.payload.toString("hex"),
        });
        const session = pvpSessions.createTeam({
          roleId,
          name: player.name,
          level: player.level,
          solutionRaw: buildPvpEquipSolution(player),
          ready: request.isReady,
          mapId: request.mapId,
          isPublic: request.isPublic,
          activityId: request.activityId,
        });
        const teamRaw = encodePvpTeamRaw(session);
        send(
          COMMAND.PVP_APPLY_CREATE_TEAM_RSP,
          packet.serial,
          makePvpCreateTeamResponse({
            teamId: session.team.teamId,
            teamRaw,
            roleId,
            mapId: session.team.mapId,
            activityId: session.team.activityId,
          }),
        );
        send(
          COMMAND.PVP_NOTIFY_TEAM_READY_DATA,
          0,
          makePvpNotifyTeamReadyData({
            roleId,
            whoId: roleId,
            whoName: session.team.players[0]?.name ?? "",
            players: session.team.players.map((player) => ({
              roleId: player.roleId,
              ready: player.ready,
              isInFormation: player.isInFormation,
            })),
          }),
        );
        logger.info("pvp.create_team.ok", {
          peer,
          account: context.account,
          teamId: session.team.teamId,
          players: session.team.players.length,
        });
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_BEGIN_MATCH_REQ) {
        // 匹配入口：直接伪装匹配成功——建队（含机器人）、推队伍数据、随后
        // 推 1652 让客户端连战斗通道，避开 UI_OnlineMatch 的 120 秒超时。
        const request = decodePvpBeginMatchRequest(packet.payload);
        const player = context.player;
        if (!player) return;
        const roleId = player.roleId;
        logger.info("pvp.begin_match.request", {
          peer,
          account: context.account,
          mapId: request.mapId,
          roleId,
          activityId: request.activityId,
        });
        const session =
          pvpSessions.getSession(roleId) ??
          pvpSessions.createTeam({
            roleId,
            name: player.name,
            level: player.level,
            solutionRaw: buildPvpEquipSolution(player),
            ready: true,
            mapId: request.mapId,
            isPublic: false,
            activityId: request.activityId,
          });
        send(
          COMMAND.PVP_APPLY_BEGIN_MATCH_RSP,
          packet.serial,
          makePvpBeginMatchResponse({ mapId: request.mapId, roleId, ret: 0 }),
        );
        schedulePvpMatchPush(() => {
          send(
            COMMAND.PVP_NOTIFY_TEAM_DATA,
            0,
            makePvpNotifyTeamData(roleId, encodePvpTeamRaw(session)),
          );
        }, 500);
        schedulePvpMatchPush(() => {
          sendPvpFightConnect(session, roleId);
        }, 1500);
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_END_MATCH_REQ) {
        cancelPvpMatchPushes();
        const roleId = context.player?.roleId ?? 0;
        send(
          COMMAND.PVP_APPLY_END_MATCH_RSP,
          packet.serial,
          makePvpEndMatchResponse(roleId),
        );
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_TEAM_READY_REQ) {
        // 房主"开始战斗"也是这条（ready=true）。房主准备即开战：
        // 回 1636，推 1654 就绪状态，然后创建房间并推 1652 战斗通道地址。
        // 服务器重启后客户端可能仍停留在房间界面直接重发 1635（无会话），
        // 此时按请求 mapId 现场重建队伍，保证链路可恢复。
        const request = decodePvpTeamReadyRequest(packet.payload);
        const player = context.player;
        if (!player) return;
        const roleId = player.roleId;
        let session = pvpSessions.getSession(roleId);
        logger.info("pvp.team_ready.request", {
          peer,
          account: context.account,
          roleId,
          ...request,
          hasSession: session !== undefined,
        });
        pvpSessions.setReady(roleId, request.ready, request.isInFormation);
        send(
          COMMAND.PVP_APPLY_TEAM_READY_RSP,
          packet.serial,
          makePvpTeamReadyResponse(roleId, true),
        );
        if (!session && request.ready) {
          session = pvpSessions.createTeam({
            roleId,
            name: player.name,
            level: player.level,
            solutionRaw: buildPvpEquipSolution(player),
            ready: true,
            mapId: request.mapId,
            isPublic: false,
            activityId: 0,
          });
          logger.info("pvp.team_ready.session_recovered", {
            peer,
            account: context.account,
            roleId,
            mapId: request.mapId,
          });
        }
        if (!session) return;
        send(
          COMMAND.PVP_NOTIFY_TEAM_READY_DATA,
          0,
          makePvpNotifyTeamReadyData({
            roleId,
            whoId: roleId,
            whoName: session.team.players[0]?.name ?? "",
            players: session.team.players.map((entry) => ({
              roleId: entry.roleId,
              ready: entry.ready,
              isInFormation: entry.isInFormation,
            })),
          }),
        );
        if (request.ready && session.team.leaderId === roleId) {
          // 战斗结束后客户端会回房间并发 1635 ready=false（NotReady），
          // 此时房间已开过战：只刷新状态，不再重复推 1652 重开战斗。
          sendPvpFightConnect(session, roleId);
        }
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_EXIT_TEAM_REQ) {
        cancelPvpMatchPushes();
        const roleId = context.player?.roleId ?? 0;
        pvpSessions.exitTeam(roleId);
        send(
          COMMAND.PVP_APPLY_EXIT_TEAM_RSP,
          packet.serial,
          makePvpExitTeamResponse(roleId),
        );
        logger.info("pvp.exit_team.ok", { peer, account: context.account, roleId });
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_TEAM_DATA_REQ) {
        const roleId = context.player?.roleId ?? 0;
        const session = pvpSessions.getSession(roleId);
        send(
          COMMAND.PVP_APPLY_TEAM_DATA_RSP,
          packet.serial,
          makePvpTeamDataResponse(roleId, session ? encodePvpTeamRaw(session) : null),
        );
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_UPDATE_PLAYERINFO_REQ) {
        // 客户端从房间进编队后刷新自己资料；请求不含编队内容，服务器直接
        // 按当前存档重建 solution 并重推队伍数据。
        const player = context.player;
        if (!player) return;
        const roleId = player.roleId;
        pvpSessions.updateSelfSolution(roleId, buildPvpEquipSolution(player));
        send(
          COMMAND.PVP_APPLY_UPDATE_PLAYERINFO_RSP,
          packet.serial,
          makePvpUpdatePlayerInfoResponse(roleId),
        );
        const session = pvpSessions.getSession(roleId);
        if (session) {
          // 仅在真正需要重开房间界面时推 1653。NotifyTeamData 的客户端
          // 处理（PvpClient.lua:373-380）在 UI_Main 打开时会
          // CloseAndOpen(UI_CreateTeam) 强制把房间界面提到最前——战斗结束
          // 回主界面时若因此附带 1653，会把主界面顶掉/重叠。
          // 房间未开战（编辑编队后刷新）才推；开战后房间界面自己会在
          // 结算界面"继续"时通过 1639 重新拉取。
          if (!session.room) {
            send(
              COMMAND.PVP_NOTIFY_TEAM_DATA,
              0,
              makePvpNotifyTeamData(roleId, encodePvpTeamRaw(session)),
            );
          }
        }
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_MODIFY_ROOM_PUBLIC_REQ) {
        const request = decodePvpRoomPublic(packet.payload);
        const roleId = context.player?.roleId ?? 0;
        pvpSessions.setPublic(roleId, request.isPublic);
        send(
          COMMAND.PVP_NOTIFY_ROOM_PUBLIC_ATTR,
          0,
          makePvpNotifyRoomPublicAttr(roleId, request.isPublic),
        );
        return;
      }

      if (packet.command === COMMAND.PVP_PING_MGR_REQ) {
        send(COMMAND.PVP_PING_MGR_RSP, packet.serial, makePvpPingMgrResponse());
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_CHECK_ROOM_REQ) {
        const roleId = context.player?.roleId ?? 0;
        send(
          COMMAND.PVP_APPLY_CHECK_ROOM_RSP,
          packet.serial,
          makePvpCheckRoomResponse(roleId),
        );
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_SEND_EMOJI_REQ) {
        const request = decodePvpEmoji(packet.payload);
        const roleId = context.player?.roleId ?? 0;
        send(
          COMMAND.PVP_NOTIFY_EMOJI,
          packet.serial,
          makePvpNotifyEmoji({
            roleId,
            sendId: roleId,
            emojiIndex: request.emojiIndex,
          }),
        );
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_ZAN_REQ) {
        const roleId = context.player?.roleId ?? 0;
        send(COMMAND.PVP_APPLY_ZAN_RSP, packet.serial, makePvpZanResponse(roleId));
        return;
      }

      if (packet.command === COMMAND.PVP_APPLY_KICKING_REQ) {
        const request = decodePvpKicking(packet.payload);
        const roleId = context.player?.roleId ?? 0;
        pvpSessions.kickPlayer(roleId, request.memId);
        send(
          COMMAND.PVP_APPLY_KICKING_RSP,
          packet.serial,
          makePvpKickingResponse({ roleId, memId: request.memId }),
        );
        const session = pvpSessions.getSession(roleId);
        if (session) {
          send(
            COMMAND.PVP_NOTIFY_TEAM_DATA,
            0,
            makePvpNotifyTeamData(roleId, encodePvpTeamRaw(session)),
          );
        }
        return;
      }

      if (packet.command === COMMAND.LV_FIRST_SNAP_REQ) {
        // LvFirstSnapReq (the stage team screen's "Best team" button). Reply with
        // LvFirstSnapRsp: 1 lvid echoed, 2 snapinfo (repeated SnapSolution) none,
        // 3 version 0. Field numbers: the C# build's generated
        // gsproto_LvFirstSnapRsp.cs (fields 1, 2, 3). How the client shows an
        // empty list is not tried in play.
        const lvidField = decodeFields(packet.payload).find(
          (field) => field.fieldNumber === 1 && field.wireType === 0,
        );
        const lvid = typeof lvidField?.value === "bigint" ? lvidField.value : 0n;
        send(
          COMMAND.LV_FIRST_SNAP_RSP,
          packet.serial,
          Buffer.concat([fieldVarint(1, lvid), fieldVarint(3, 0)]),
        );
        return;
      }

      logger.warn("gateway.unhandled", {
        peer,
        command: packet.command,
        commandName: commandName(packet.command),
        serial: packet.serial,
      });
    }

    socket.on("data", (data) => {
      pending = Buffer.concat([pending, data]);
      const packets = [];
      while (pending.length >= HEADER_SIZE) {
        const packetSize = pending.readUInt32LE(4);
        if (packetSize < HEADER_SIZE || packetSize > config.gateway.maxPacketBytes) {
          logger.error("gateway.invalid_packet_size", { peer, packetSize });
          socket.destroy();
          return;
        }
        if (pending.length < packetSize) break;
        packets.push(pending.subarray(0, packetSize));
        pending = pending.subarray(packetSize);
      }

      for (const packet of packets) {
        receiveQueue = receiveQueue
          .then(() => handlePacket(packet))
          .then(() => syncRikiCodex())
          .catch((error: unknown) => {
            const cause = error instanceof Error ? error : new Error(String(error));
            logger.error("gateway.packet_failed", {
              peer,
              message: cause.message,
              stack: cause.stack,
            });
          });
      }
    });

    socket.on("end", () => logger.info("gateway.ended", { peer }));
    socket.on("close", () => {
      clearTimeout(mailResetTimer);
      cancelPvpMatchPushes();
      const roleId = context.player?.roleId;
      if (roleId !== undefined && pvpSessions.exitTeam(roleId)) {
        logger.info("pvp.session.closed_with_connection", { peer, roleId });
      }
    });
    socket.on("error", (error) =>
      logger.warn("gateway.socket_error", { peer, message: error.message }),
    );
  });
}
