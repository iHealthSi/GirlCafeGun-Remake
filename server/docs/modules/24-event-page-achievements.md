# Event page achievements

## Status

Core implementation; automated tests only, no phone playtest yet. The matrix
boards (activity 20 and the 15 girl birthday boards) are handled since
2026-12-02.

The claim gate works for every event page that lists achievements. Progress
comes from the saved player state for eleven condition types and from counters
for eight more. The other conditions of the shown pages stay at their stored
value, so their Claim buttons do not appear (see Known gaps).

2026-12-09 (gcg2#199): an audit of the 172 pages with achievements found about
50 condition types with no progress source. Most are counted now:

- `mission.counted` (domain event): the actions add to counters named by
  `missionCounterKey` from the row's `AchieveType.txt` parameters (types 20, 23,
  28, 41, 55, 96-99, 104, 107, 108, 112-115, 127, 138, 140, 146, 161, 162, 202,
  203, 217, 218, 231-233, 261). `missionLimitCounts` fills the keys of the
  types whose row holds a limit (232, 233).
- `tower.cleared` now carries the tower id (the "period" of the parameters),
  the level, Act or SP, and the kill block (kills, deaths, dashes, time);
  `towerClearIncrement` answers 65, 101, 110, 138, 181, 192, 200, 219, 222, 223.
- State: 9 (listed achievements done), 21, 33 (best streak, kept in
  `missionCounters`), 45 (items held, or gained since this version:
  `recordItemGain` in every grant path), 102, 160, 198, 199. Type 59 counts the
  sub cards (`Secondarycard`) of team 1; it counted `UsedCard` before.
- Online event pages: 127 (the event score), 140, 165, 255 and 257 (house rule:
  nobody joins offline, so every clear of the stage counts).
- The daily missions of every page (`ActivityTemplate5.DailyAchievementList`)
  reset at 04:00 Shanghai time (`reconcileEventPageDailies`, also at a claim).

## Client contract

Source: `NormalActivityConfig.lua`, `UI_NormalActivity.lua`,
`UI_EightDaysSignUp.lua`, `UI_Achievement.lua` and `MissionManager.lua` of the
0.1.3 client.

- An event page reads its achievement ids from a `NormalActivity/*.txt` table
  and the achievements themselves from `Mission/AchievementOther.txt`.
- An achievement of `AchievementOther.txt` uses task group 18, one of
  `Achievement.txt` (the achievement panel) task group 6. Bit 0 of the task
  value is the claim mark, bits 1-31 are the progress.
- The page shows Claim when progress >= `missionMax[assistparam[1]]`
  (`MissionManager:CheckInfoState`). The client never counts by itself: of all
  `SetTaskValue` call sites in its Lua, only `OnlineTeamBattle.lua:183` writes
  group 18 (a reset to 0 in an online mode) and none writes group 6.
- Claim on an event page: `NormalActivityGetAward {nActivityId, nId, nType = 1}`.
  Claim in the achievement panel: `AchievementGetAward {nId, nType = 0}`.
- Both are answered with `MissionMgrMsg {nError, nMission = 0}`. `nError` is
  compared with 0, so it must be present. The page waits behind a blocking mask,
  so a refusal is answered too. The success callback carries no data and redraws
  the page from the task values, so `TASK_VALUE_RSP` and the item and money
  notifications are sent first. The client builds the reward pop-up from its own
  `awardsList`.

## Pages the client shows

`ActivityList.txt` holds 260 rows. The client shows a row when `Sort` is not 0
and the time is inside the show window. Twelve rows have no end date, so they
show at any date:

| Activity | `Name`                      | Template and table     | Handled                                                       |
| -------- | --------------------------- | ---------------------- | ------------------------------------------------------------- |
| 1        | `activity.dailysign`        | 3                      | module 11                                                     |
| 2        | `activity.capter`           | 2, `ActivityTemplate2` | claims; progress for all 6 achievements (type 2)              |
| 3        | `activity.level`            | 2, `ActivityTemplate2` | claims; progress for 9 of 10 (types 39, 40, 54, 71; not 41)   |
| 8        | `activity.power`            | 4, `EnergyActivity`    | no (`NormalActivityGetAward` without `nType`)                 |
| 14       | `activity.battle`           | 2, `ActivityTemplate2` | claims; progress for 8 of 14 (types 22, 42, 59; not 104, 105) |
| 15       | `activity.girl`             | 2, `ActivityTemplate2` | claims; progress for all 16 (types 18, 29, 37, 85)            |
| 16       | `activity.coffee`           | 2, `ActivityTemplate2` | claims; progress for all 9 (types 75, 76, 137)                |
| 20       | `activity.suduku`           | 6, `SodukuActivity`    | yes: cells and line claims (see Sudoku boards)                |
| 29       | `activity.eightsign`        | 12, `EightDaysSignUp`  | module 11 (unchanged); the same table rows work here          |
| 83       | `activity.HalfYearFestival` | 21                     | no                                                            |
| 108      | `activity.NewMisson`        | 2, `ActivityTemplate2` | claims; progress for 2 of 19 (type 71)                        |
| 149      | `activity.15DayRecruit`     | 26                     | no; shown for the first 30 days of an account                 |

Every other row with `Sort` not 0 has an end date in 2022 or earlier. Their
achievement lists are loaded as well (`ActivityTemplate4`, `ActivityTemplate5`,
`EightDaysSignUp2`, `WeaponMCGacha`), so a claim on them passes the same gate.

## Tables

`resources/activity/` holds ten tables copied byte for byte from `setting.u` of
the 0.1.3 release APK. `provenance.json` records the container path, size and
SHA-256 of each; `test/activity-achievement-data.test.ts` checks them.
`achievementother.txt` has the same SHA-256 as the source that
`resources/cafe/provenance.json` names for the pet missions.

Rewards are read from `awardsList` (`[genre-detail-particular-level-count,...]`).
Nothing is added or changed by the server.

## Claim rules

`PlayerRepository.claimActivityAchievementAward` and `claimAchievementAward`,
one `JsonStore` transaction each:

1. Event page only: the achievement must be listed for that activity in one of
   the `NormalActivity` tables. The activity's time window is not checked; the
   client does not offer a page that is closed.
2. The achievement must exist and every award must be one that `grantAwards`
   can place: no malformed tuple (`AchievementOther` 1686 has four numbers) and
   no auto-use item without a rule in this server (see Awards). Such a claim is
   refused (`unsupported_award`) and nothing is marked.
3. An achievement without awards is refused (`no_award`). The matrix board cells
   are such rows.
4. The stored progress is raised to the derived progress, then compared with the
   required count. A set claim mark refuses the claim.
5. The claim mark is set, the awards are granted and the girl appearance state
   is reconciled, as the eight-day handler does.

Every refusal answers `nError = 1`. The original error codes were not recovered.

Activity 29 keeps its own handler in the gateway. Both paths read and write the
same task values, so a reward claimed through one is refused by the other.

## Awards

`grantAwards` places an award in one of four ways: a wallet (genre 15, details
1 gold, 2 diamonds, 4 stamina, 10 coffee coins, 11 and 20 decomposition tokens),
a new instance (genres 1-4), the rule of an auto-use item, or an inventory stack.

`ItemList` of the client marks 1937 of its 2431 items `AutoUse`: the original
server used them up when they arrived. A stack of such an item does nothing.
`resources/item/autouse.txt` is that selection of `ItemList` (class and first two
parameters per item); `src/game-data/auto-use-item-data.ts` holds the rules. The
rules apply to every reward path, because they sit in `grantAwards`.

| Item class                                                             | Rule                                                 | Client code that reads it        |
| ---------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------- |
| `ItemNormalCoinAuto`, `ItemMixTowerCoinAuto`, `ItemBattlePassCoinAuto` | wallet `ExtParam2`                                   | `ItemLogic.lua`, `UI_Player.lua` |
| `ItemHeadFrameAuto` (6-28)                                             | task 11/`ExtParam1` = time of receipt                | `CardCommon:CheckHaveHeadFrame`  |
| `ItemVisitingCardAuto` (6-21)                                          | task 76/`ExtParam1` = time of receipt                | `UI_SkinSelected:IsUnlock`       |
| `ItemPlayerListSkinAuto` (6-22)                                        | task 77/`ExtParam1` = time of receipt                | `UI_SkinSelected:IsUnlock`       |
| `ItemChatBubbleAuto` (6-23)                                            | task 78/`ExtParam1` = time of receipt                | `UI_SkinSelected:IsUnlock`       |
| `RikiItem` (genres 16, 17)                                             | task 53/`Id` = 1 for each `Riki.txt` row of the GDPL | `Riki.lua`                       |
| `ItemGiftCoffeeCoinAuto` (14-1-4-1)                                    | coffee coins, `ExtParam1` each                       | inferred, see below              |
| `CafeItemAuto` (genre 11)                                              | stack; the cafe uses it up when it places furniture  | `cafe-furniture-commerce.ts`     |

`ItemGiftCoffeeCoinAuto` is the one inferred rule: no client code reads it. It
has the description and icon of `ItemCoffeeCoinAuto`. The other 14-1 items are
diamond items, and module 15 pays `14-1-2-1` as `ExtParam1` diamonds each.

Every other `AutoUse` class has no rule. In a claim such an award is refused.
Of the awards in the two achievement tables, nine items stay refused: box
`8-17-1-2` (`ItemBoxAuto`, random content from `ItemBoxInfo.txt`) and the event
scores `15-30`, `15-35`, `15-37`, `15-40`, `15-41`, `15-45`, `15-52` and `15-96`.
No shown page pays them. `test/auto-use-item-data.test.ts` pins this list. Every
award of `Achievement.txt` can be paid.

## Progress

`derivedAchievementProgress` answers these `Mission/AchieveType.txt` types from
the save:

| Type | Condition (`missionMax`)                              | Source                          |
| ---- | ----------------------------------------------------- | ------------------------------- |
| 1    | commander level `[level]`                             | `player.level`                  |
| 2    | clear a stage `[chapter, section, difficulty, times]` | pass count of that level        |
| 37   | highest girl affection level `[level]`                | `girls[].level`                 |
| 39   | highest character card level `[level]`                | `enhanceLevel` of genre 1       |
| 43   | login days `[days, paid sign-in activity]`            | `eightDaySignUp.cumulativeDays` |
| 54   | cards with limit break N `[cards, break level]`       | `breakLevel` of genre 1         |
| 59   | secondary cards in team 1 `[cards]`                   | `formations[0].fightCards`      |
| 71   | weapons at level N `[weapons, level]`                 | `enhanceLevel` of genre 2       |
| 75   | cafe comfort `[comfort]`                              | `cafeComfort` (see below)       |
| 79   | cafe level `[level]`                                  | `cafe.level` (1 if unset)       |
| 85   | girls at affection level N `[girls, level]`           | `girls[].level`                 |

Type 59 counts the team-1 slots whose used card is set and differs from the
main card, as the C# build does (`EventMissionProgress.cs:139`).

Type 75 is the comfort that `cafeComfort` computes and that the cafe responses
send to the client as `comfort`: the `AddScore` sum of the furniture placed in
the cafe room, and in the rest room when the cafe level opens it. The client
stores that field (`NCafeNet.lua:65`, `SetCafeComfort(tbParam.comfort)`) and the
comfort panel shows it (`UI_CafeComfort.lua:112`, `GetCafeComfort`). The handler
reads it with the cafe catalog (`playerAchievementSources`), once per run and
only when a type 75 row asks. The C# build stores a comfort with another formula
(`HouseComfort`: owned items ranked by score, with category limits); Remake keeps
its own value so that the page and the cafe screen show the same number.

The `activity-achievements` activity handler projects them into task group 18
for the achievements of the pages the client shows now. It runs at login and
account load (`reconcile`) and on every domain event it subscribes. The
projection only raises progress and never touches the claim mark. A claim
projects its own achievement again before the check.

`countedAchievementIncrement` answers the types that need a counter. The rules
follow the GCG2-Offline C# build (`MissionCountersFeature`,
`ChapterCombatProgress`, `GirlActionAchievements`):

| Type | Condition (`missionMax`)           | Domain event, increment                                  |
| ---- | ---------------------------------- | -------------------------------------------------------- |
| 18   | gifts given `[total]`              | `girl.gift_sent`, one per gift item                      |
| 22   | stage clears `[times, difficulty]` | `level.cleared` of a fight at that difficulty, not story |
| 24   | vigour spent `[total]`             | `vigour.spent`, the amount (won, lost and bounty fights) |
| 29   | girl trainings `[total]`           | `girl.training_finished`, one                            |
| 40   | weapon limit breaks `[total]`      | `weapon.broken`, one                                     |
| 42   | bounty clears `[total]`            | `bounty.cleared`, one                                    |
| 76   | coffees sold `[total]`             | `coffee.sold`, the cups of one cafe request              |
| 137  | furniture bought `[total]`         | `cafe.furniture_bought`, one per piece                   |

Type 137 counts the pieces bought in the furniture shop (shop 40001), on every
path that buys there: `Shop_ReqBuyGoods` (13, the single buy of
`UI_CafeItemTips`, `goodsNum * buynum` pieces), `Shop_ReqBuyFurList` (14, the
"buy all" of `UI_NCafeShop`) and a predefined theme (`ADD_HOUSE_THEME_REQ`, cafe
command 126). A theme counts only the pieces it buys, not those taken from
owned acquisition items. `AchieveType.txt` says "furniture bought (X) pieces",
so pieces are counted. The C# build counts the rows of command 14 only
(`MissionCountersFeature.cs:28`), which misses the single buy.

A counter adds to the stored progress of the achievements of the pages shown at
that time; a page that opens later starts from zero. The save gets no new field.

Events that only trigger the projection: `player.level_changed` (fight and
bounty experience), `card.progressed` (card enhance, Fantasy Oath card reward),
`girl.affection_changed` (headpat, gift, training end, phone moments and
letters), `cafe.level_changed`, `formation.updated` (team change) and
`cafe.comfort_changed` (a house layout save, `UPDATE_HOUSE_REQ`, that changes
the comfort; a cafe level that opens the rest room moves it through
`cafe.level_changed`). Each of these paths sends `TASK_VALUE_RSP`
when an achievement moved, so the page updates without a new login. The single
furniture buy (command 13) sends it since type 137; a layout save always sends
it.

Login days are the existing eight-day counter: one per operational day
(Asia/Shanghai 04:00), at most 8.

## Sudoku boards and girl birthday boards

Source: `game-data/birthday-board-data.ts`, `birthday-board-claims.ts`. Client:
`ui_birthsudokusp.lua`, `ui_birthsudokuboxtype.lua`, `ui_sudoku.lua`,
`normalactivityconfig.lua`.

Claim. `NormalActivityGetAward` with a numeric `nIndex` for activity 20 and the
15 birthday boards.

- `{nActivityId, nIndex = -1, bGetAll = true}` claims every line (index 1 and up)
  whose cells are all complete and not yet marked. None ready: refusal
  `nothing_ready`.
- `{nActivityId, nIndex = k}` claims line k (k = 0 is the final gift).
- The mark of a line is task group 25, id `activityId * 10 + index`, value 1.
- A line is complete when each cell (AchievementOther, group 18) reaches its
  required count. Cells have no award of their own. Line awards come from
  `SodukuActivity.txt`. An award that `isGrantableAward` refuses stops the whole
  claim (`unsupported_award`) and marks nothing.
- The final gift of a birthday board needs every line marked and the time of the
  girl's birthday (00:00 UTC+8). The final gift of activity 20 needs its nine
  cells complete.
- Reply: task values, items, money and girl updates first, then
  `NormalActivityMsg {nType: 6, tbReward}`. A refusal still sends
  `{nType: 6, tbReward: []}` so the board redraws, and logs
  `activity.board.rejected` with the reason.

Birthday boards come back every year. House rule (Alex, 2026-12-02): the last
board of each girl opens again around her birthday, with the original window
length (begin and end offsets from the birthday in `birthday-board-data.ts`,
checked against `ActivityList.txt` by a test). Older boards of the same girl stay
closed. Inside its window a board counts as shown for the progress projection,
whatever the table dates say. When a window opens for a new year, the marks and
the cell progress of the board go back to 0 once. Task (25, `activityId * 10 + 9`)
holds the year of the window.

Counters added for the boards (sources: the GCG2-Offline C# build,
`GirlActionAchievements.cs`, `ChapterCombatProgress.cs`,
`EventMissionProgress.cs:75-170`):

| Type | Counts                                                                                                          |
| ---- | --------------------------------------------------------------------------------------------------------------- |
| 51   | each head pat of the girl, also at the affection cap                                                            |
| 68   | each gift to the girl, any gift level                                                                           |
| 103  | each won, non-story chapter fight, bounty clear and event tower stage                                           |
| 105  | each won event tower stage of the activity type, or of type 6                                                   |
| 147  | as 103, with the girl's card in the team                                                                        |
| 148  | each finished training of the girl with the training id (4 = 8 hours, `girl-training-data.ts` type 4, 28,800 s) |
| 149  | free and paid diamonds spent (money 3 and 12)                                                                   |

- Type 105 and type 6. [INFER] House rule: type 6 is the Challenge (ranking)
  tower, which this server does not serve (`event-tower-data.ts:52`), so every
  served event-tower stage counts for it. The boards ask for 9 such clears.
- Type 149 is counted in one place: the repository store wrapper compares the
  diamonds before and after every update and dispatches `diamonds.spent`. A
  refused update counts nothing. A gacha pull paid with a ticket takes no
  diamonds, so it dispatches the diamond price the ticket replaced: 150 and 1500
  in character pools, 90 and 900 in weapon pools (`ExchangeRate` x 1 or x 10; the
  board help text, lang key `activity.birthdayparty_help`, says the same).
- A resent tower pass answers from the cached reply and counts once.
- Not counted: co-op solo, Girl Trial and club boss fights (103, 147).

## Verification

- `test/birthday-boards-data.test.ts`: yearly windows (252, 258), offsets
  against `activitylist.txt` and the birthday rows, the yearly reset, line
  claims (get-all, final gift, box board 116, activity 20, refusals), and every
  line award of the 16 boards.
- `test/birthday-boards-counters.test.ts`: counters 51, 68, 103, 105, 147, 148
  and 149 through the repository, and get-all over TCP (task values before the
  reply).

- `test/activity-achievement-data.test.ts`: byte-exact tables, the list of shown
  pages, the achievement columns of each table family, required counts, award
  parsing, each derived condition, monotonic and idempotent projection.
- `test/activity-achievement-persistence.test.ts`: a claim, its reward and the
  refused second claim for `ActivityTemplate2`, `EightDaysSignUp`,
  `ActivityTemplate4`, `ActivityTemplate5` (both lists), `EightDaysSignUp2` and
  `WeaponMCGacha`; refusal of foreign, incomplete, award-less and unsupported
  claims; login days counted once per day; the achievement panel claim.
- `test/activity-achievement-progress.test.ts`: headpat, card enhance, won and
  lost fights, story level, bounty, gift, training and weapon limit break move
  their achievements in the same transaction; a counter keeps the claim mark.
- `test/cafe-persistence.test.ts`: one sold coffee counts once (achievement 61);
  a layout save that raises the comfort moves 67 and 98, and taking furniture
  out does not lower them; a login and a claim credit the comfort of a cafe
  built before;
  the batch buy, the single buy and a predefined theme count their pieces (64, 66) and report the task change.
- `test/cafe-gateway.test.ts`: over TCP, commands 13 and 14 and a layout save
  send `TASK_VALUE_RSP` with the new values of 64 and 67 before their answer.
- `test/girl-promise-persistence.test.ts`: a Fantasy Oath stage card projects
  the limit break achievement (achievement 15).
- `test/activity-achievement-gateway.test.ts`: both Lua calls over TCP, the
  order of task sync and callback, and the refusal answer; a gift that moves
  only an event achievement sends the task values.
- `test/girl-promise-gateway.test.ts`: a stage card that moves an event
  achievement sends the task values.

## Known gaps

- Type 111 reads `towerPets` (gcg2-tower-pets) and stays at its stored value
  without it. Types 171 (card syncing, `Card_Refit` LuaCall 8), 193 and 230 (sync rate),
  and 195-197 (weapon parts, LuaCall 351/352)
  have no progress source: this server does not serve those features.
- 3P9C types 126, 128, 129, 133, 141, 144 and 163 need fight stats that the
  solo co-op settlement (LuaCall 9602) does not send.
- Type 200 kind 1 ("Hard or above") counts any Armed Survey stage within the
  time: the survey levels have no difficulty [INFER]. Kind 2 reads the stage as
  LevelId - 1 [INFER].
- Furniture bought before type 137 was counted is not recovered. Comfort is
  derived, so a cafe built before is credited at the next login.
- Counters start at this version. Progress made before it is not recovered.
  Type 45 also reads the items held now, so it is partly recovered.
- Page 16 awards (`14-1-4-1`) are paid as coffee coins by an inferred rule, see
  Awards.
- Stacks of auto-use items that an older build put into a save are not
  converted.
- A reward path that does not send the task values after `grantAwards` shows a
  new head frame, skin or gallery entry at the next login. Claims send them.
- Whether a refreshed time of receipt is right for a decoration that the player
  already owns was not recovered. A permanent one stays owned either way.
- Co-op solo, Girl Trial and club boss fights do not count for types 103 and 147. War Chess boss fights send no `tower.cleared`.
- Tap on a cell of activity 20 (`bClickTarget`) is only logged
  (`activity.board.cell_tap`); the client writes task group 27 itself.
- The achievement panel (`Achievement.txt`, 1451 rows) gets the same derived
  and counted types as the pages; its other types (shop buys, daily missions,
  friends, mercenaries and more) stay at 0.
- `preMissionId`, `level` and `ChapterLimit` of an achievement are not checked;
  the client hides such rows by itself.
- Activity 25 (growth fund, ended) is not tied to the fund purchase flag (task
  group 1, task 31) that the client checks before it sends the claim.
- Table dates are read as UTC+8. How the client's `GetSecFromNowData` maps them
  to server time was not traced.
- The client can still write task groups 6 and 18 with `TASK_CHANGE_REQ`, as it
  can for most task values.
