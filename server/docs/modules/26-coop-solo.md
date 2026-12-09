# Co-op stages, solo mode

## Status

Automated tests only. Not tried in play. The client part is the recipe
`release/client/patch_coop_solo.py` (Lua through `patch_lua.py`, the solo
strength rows through `patch_settings.py`, checks in `build.py`).

## What it does

Co-op stages are rows of `Pvp/Levels.txt` (copy: `resources/pvp/levels.txt`,
source in `resources/pvp/provenance.json`). With no other players, the client
plays them alone and talks to the server through three `LuaCall` commands.
The numbers are ours; no client file fixes them. [INFER]

| sCmd | Name           | tbParam                                             | Reply tbParam                                                                                        |
| ---- | -------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 9601 | CoopSolo_Enter | `nId, nDiff, nFormationId`                          | `{ nRet: 0, nId, nDiff }` or `{ nError }`                                                            |
| 9602 | CoopSolo_Pass  | `nId, nDiff, nUseTime, nFormationId, tbKillMonster` | `{ nRet: 0, nId, nDiff, tbAward, nMasterExp, nCardExp, bFirst, bDaily, nBonusLeft }` or `{ nError }` |
| 9603 | CoopSolo_Fail  | `nId, nDiff`                                        | `{ nRet: 0 }`                                                                                        |

Errors: 1 unknown stage (or Type other than 1, 2), 2 difficulty locked,
3 not enough vigour, 4 no matching run.

## Rules

- Enter checks the row, the open difficulty and vigour, charges nothing, and
  stores `player.coopSolo.run`. A later Enter replaces it. The server does not
  check the open weekday (the client does, card gcg2#76); it logs it. [INFER]
- Pass needs that run (same id and difficulty), so a replayed pass pays
  nothing. It spends the run, charges `Vigour` of the row, then pays: FirstAward
  once (pass flag task 38/1000+key), every FixAward by its rate out of 10000,
  `RandDropNum` weighted draws of RandomAward, DailyFixAward while task
  38/101+Id is below `Times` (then it counts up). Awards are merged by
  genre-detail-particular-level. MasterExp goes through the player level-up
  code. Daily missions count the clear (101) and the vigour (109), as chapter
  and bounty clears do. CardExp is only reported (addCardExperience is not wired);
  every row has 0. [INFER]
- Revive: LuaCall 9602 may carry `nRevive` (0 or 1, capped at 1): the run used its one free revive (client
  `coop_solo.lua`, docs/19 3.11 of the main repo). A clear with `nRevive` 1 counts online event mission type 921
  (`OnlineEventClear.revives`). The server charges nothing and trusts the number like the kill counts. [INFER]
- Oath: Enter also stores the main cards of team `nFormationId` in the run
  (`cardGuids`, from `promiseFightRoster`, as chapter and bounty entries do).
  Pass counts one Coordinated Attack clear (`kind: "pvp"`, `activityId` = Id,
  `difficulty` = Diff, run id `coop-solo:<startedAt>:<Id>:<Diff>`) for the Oath
  tasks of type PvpFight (`resources/pledge/tasks.txt` 232, 831-833, 632, 1132,
  332, 1032: her Oath outfit, `infight` 2, in a main slot; `lvpara` -1|-1). A
  run saved without `cardGuids`, or a team card gone by the pass, still pays and
  counts nothing for the Oath (`oathSkipped` in the log).
- A pass that finds too little vigour is refused with error 3 and keeps the run.
- The next difficulty opens: task 38/1+Id becomes
  `max(old, min(Diff + 1, last Diff of the stage))`.
- Bonus runs reset at the 04:00 Asia/Shanghai boundary (same helper as the
  daily sign-up). It runs at login and at the start of every call, and the task
  values are sent when they changed. [INFER] The client sends no reset.

Task ids (group 38, `pvpcommon.lua`): `1+Id` open difficulty, `101+Id` bonus
runs used, `1000+key` pass flag with `key = Id | (Diff << 9)`.

## Code

- `src/game-data/coop-solo-data.ts`: table, checks, award roll, day reset.
- `src/persistence/player-repository.ts`: `enterCoopSolo`, `passCoopSolo`,
  `failCoopSolo`; save field `coopSolo` (optional, old saves have none).
- `src/servers/gateway-server.ts`: the three commands.
- `test/coop-solo.test.ts`; Oath clears: `test/coop-solo-oath.test.ts`.
