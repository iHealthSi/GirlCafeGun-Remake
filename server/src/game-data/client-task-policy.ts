import { MONTH_CARD_TASK_GROUP, MONTH_CARD_TASK_ID } from "./ib-shop-data.js";
import { DAILY_SIGN_UP_TASK_GROUP } from "./daily-sign-up-data.js";
import { RENAME_COUNT_TASK_ID, SIGN_CHANGES_LEFT_TASK_ID } from "./user-page-data.js";
import {
  CLUB_BOSS_TIMES_TASK_ID,
  CLUB_DISSOLVE_TIME_TASK_ID,
  CLUB_QUIT_TIME_TASK_ID,
} from "./club-data.js";

/**
 * Task values the client may write with TASK_CHANGE_REQ (1027).
 *
 * Source: every `me:SetTaskValue` and `LuaPlayer.Get():SetTaskValue` call in the
 * 0.1.3 client Lua (`assets/lua.u` of GCG-Offline-v0.1.3.apk) that runs in client
 * mode. Calls under `MODULE_SERVER`, the GM-only `DiyCommon:ClearAllTaskValue`,
 * the AutoTest files and commented-out lines are not client writes.
 *
 * A task id the server computes, or pays or charges on, is server-owned: claim
 * marks, gacha pity, IB shop counters, the month-card end time, bounty counters,
 * girl suits and cards. The gateway refuses a client write to any id outside
 * this list and sends the stored value back.
 */
const GIRL_TASK_STRIDE = 2_000;

/** GirlVarOffset in GirlCommon.lua: the per-girl offsets the client writes. */
const GIRL_CLIENT_OFFSETS = new Set([
  8, // LastHappyMode: GirlCommon.lua:1063
  15, // SubStoryId: UI_GirlLove.lua:365
]);

const isGirlClientOffset = (taskId: number): boolean =>
  GIRL_CLIENT_OFFSETS.has(taskId % GIRL_TASK_STRIDE);

const anyTask = (): boolean => true;

const only =
  (...ids: number[]) =>
  (taskId: number): boolean =>
    ids.includes(taskId);

/**
 * Event tower groups (the server pays from them since the event towers came,
 * so only the values the 0.1.3 client writes itself are open):
 * - 34: AnimalizeLogic / EighthTowerLogic auto fight (offset + 499) and the
 *   round award flag (offset + 10), offsets 1000 and 3000;
 * - 64: MercenaryLogic Task_NewBuff 61 and Task_BuffTips 1999,
 *   MusicActivityLogic relay choices 6000-6998 and relay enter 6999,
 *   UI_ConcertMain first-get marks 8000-8099; BuffTower and the 10th, 11th,
 *   12th, 15th and 16th tower records in this group are the server's;
 * - 96: SeventeenthTowerLogic nTaskNewUnlock 600; the other towers of group
 *   96 are the server's.
 */
const isEventTowerGroup64ClientTask = (taskId: number): boolean =>
  taskId === 61 ||
  taskId === 1999 ||
  (taskId >= 6000 && taskId <= 6999) ||
  (taskId >= 8000 && taskId <= 8099);

const CLIENT_GROUPS: ReadonlyMap<number, (taskId: number) => boolean> = new Map([
  // PlayerLogic 15 and 37, ClubCommon 35, 43, 550, 553, MusicActivityLogic 3301,
  // NormalActivityConfig.NewFlagBase 1000 + id. Id 36 is the month-card end time;
  // 14 (rename count, priced in Diamonds) and 29 (signature changes left) are
  // the server's (user-page-data.ts): the client only reads them.
  [
    MONTH_CARD_TASK_GROUP,
    (taskId: number) =>
      taskId !== MONTH_CARD_TASK_ID &&
      taskId !== (RENAME_COUNT_TASK_ID & 0xffff) &&
      taskId !== (SIGN_CHANGES_LEFT_TASK_ID & 0xffff),
  ],
  // Girl state (3) and linked girls (90): only the two offsets above. Offsets
  // 3, 9, 11, 12, 16, 100+, 300+, 400+ and 500+ are the server's.
  [3, isGirlClientOffset],
  [90, isGirlClientOffset],
  // ActivitiesLogic.nTaskKeyConfirm (UI_ActivitiesTip.lua:148). Ids 100+ and
  // 4000+ are bounty pass and daily counters.
  [9, (taskId: number) => taskId === 3],
  // GuideManager steps, EvaluateGuide, NoticeCommon 10002.
  [10, anyTask],
  // Group 12, the one group with no Lua source: the phone's server.log of
  // 2026-12-03 holds 168 refused writes (ids 86 to 11095, value 1), and the
  // 0.1.3 Lua has no SetTaskValue for it, so the client's C# side writes them
  // [INFER]. Per-stage flags such as stage tips [INFER]. The server never reads
  // or writes group 12.
  [12, anyTask],
  // UI_NormalActivity.lua:188 red dot on ActivityList ids (1 to 401). Ids from
  // 11001 (NormalActivityConfig.TID_SIGNUP) are the daily sign-up state.
  [DAILY_SIGN_UP_TASK_GROUP, (taskId: number) => taskId < 11_000],
  [26, anyTask], // UI_NormalActivity.lua:255
  [27, anyTask], // NormalActivityConfig.nSodukuTaskGroup1: UI_Sudoku, UI_Birth07Sudoku
  [28, anyTask], // MoneyLogic.lua:283-289 bar counter
  [29, anyTask], // GirlMissionManager Key_Group, UI_CafeInfo
  [30, anyTask], // PetLogic.groupID
  [31, anyTask], // GirlCommon.task_group login time, CoffeeCommon, UI_BusinessReport
  [32, anyTask], // UI_User userdefineGroupId
  [34, only(1010, 1499, 3010, 3499)], // AnimalizeLogic, EighthTowerLogic (see above)
  [38, (taskId: number) => taskId === 0], // PvpCommon.SetIsOnline (TaskIsOnline); pass flags and counters are the server's
  [39, anyTask], // CartoonData.TaskGroup read marks (the server only reads them)
  [44, anyTask], // GirlPromise.taskGroup UI flags (UI_PromiseMain)
  [45, anyTask], // ShopData.lua:265-281
  [48, anyTask], // CafeTalk.GID
  [50, anyTask], // IBLogic.FLAG_GROUP
  [52, anyTask], // EatingChicken.GID
  [59, only(403)], // FirstTowerLogic.nTaskId_PlayStore (MicroClimbTower.nGroupId)
  [63, anyTask], // ReturnActivityLogic, ReturnActivityLogic2
  [64, isEventTowerGroup64ClientTask], // see isEventTowerGroup64ClientTask
  // MixOnlineLogic.nTask_Id: the event list page writes the joint event it opens.
  // 68/10+ (armed survey) and 68/1002+ (joint event records) are the server's.
  [68, only(1001)],
  [65, anyTask], // Online_CoopEvent.TaskGroup
  [72, anyTask], // OriginalLogic.TASK_GID
  // FundActivityLogic 104, WeaponWeeklyCardLogic 224 and RecruitKRLogic red flags
  // (TenDaysRecruit RedFlagTask, 500-599). TenDaysRecruit BuyFlagTask (600-649),
  // BuyTimeTask (650-699) and AwardFlagTask (700-999) are the server's
  // (recruit-plan-data.ts); RecruitKRLogic:SetBuyFlag has no client caller.
  [73, (taskId: number) => taskId < 600 || taskId > 999],
  [75, anyTask], // GameManager.ADJUST_TASK_GROUP
  [81, only(30301)], // UI_2ndAnniversaryBoard.HasReadOpenCartoon; the anniversary records are the server's
  [82, anyTask], // OnlineTeamBattle.GID
  [84, anyTask], // GeminiBirthdayLogic.nTaskGroup
  [96, only(600)], // SeventeenthTowerLogic.nTaskNewUnlock (see above)
  [97, anyTask], // Online_RescueOperation.nTask_Group
  [98, anyTask], // ChatCommon.EmojiTaskGroup (UI_User.lua:2503)
  [301, anyTask], // DiyCommon.GID: DiyCommon:OnEnterRoom
]);

/**
 * Group 18 is left out on purpose. Its only client write is
 * OnlineTeamBattle:SetCurrId (OnlineTeamBattle.lua:183), which clears the
 * claim marks of an online activity's achievements when a new online team
 * battle opens. Every OnlineActivities.txt window ended in 2022, so the
 * offline game never reaches it, and the server pays those claims.
 */
// Club times and counters in open groups: the server writes them (club-data.ts,
// club-boss-data.ts), the 0.1.3 client only reads them (UI_Search.lua:83,111;
// ClubCommon.lua:12,23,759; UI_ClubBossMember.lua:89).
const SERVER_OWNED_TASK_IDS: ReadonlySet<number> = new Set([
  CLUB_QUIT_TIME_TASK_ID,
  CLUB_DISSOLVE_TIME_TASK_ID,
  CLUB_BOSS_TIMES_TASK_ID,
]);

export function isClientWritableTaskId(id: number): boolean {
  if (!Number.isSafeInteger(id) || id <= 0 || id > 0xffff_ffff) return false;
  if (SERVER_OWNED_TASK_IDS.has(id)) return false;
  const rule = CLIENT_GROUPS.get(Math.trunc(id / 0x10000));
  return rule ? rule(id & 0xffff) : false;
}
