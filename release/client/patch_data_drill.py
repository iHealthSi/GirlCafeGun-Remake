"""Data Drill (the Challenge tower, UI_ChallengeTower, ActivityType 6) offline.

The client keeps a table of 349 week rows (Activities/ChallengeTower/ChallengeTower.txt) that ends on
2026-06-29. ActivitiesLogic:GetCurTowerConfig takes the last row whose BeginTime is not in the future,
so after that date it returns the last row, whose EndTime is long past, and UI_ChallengeTower:OnClickNode
shows "No combat is available during respite" (UI_Activities.Tips3) for every node. The original game
closed the tower from Monday 04:00 to Tuesday 04:00 UTC+8 anyway (ChallengeTowerTotal WeekBeginTime
2,4:00 / WeekEndTime 1,4:00).

Offline the weeks repeat and the tower is open all week. The calendar (server twin:
server/src/game-data/data-drill-data.ts, same numbers):
  ANCHOR = 2019-10-22 04:00 UTC+8 = 1571688000, WEEK = 604800
  week w = floor((now - ANCHOR) / WEEK) + 1
  row  r = ((w - 1) mod rows) + 1          (rows = 349)
  Begin = ANCHOR + (w - 1) * WEEK, End = ClearTime = Begin + WEEK
The tower id the client sends with every call is the row's Id, r.

lua.u (lua_script):
- ActivitiesLogic.lua, GetCurTowerConfig, Challenge branch: returns row r with its BeginTime, EndTime and
  ClearTime set to the current week (GetOfflineChallengeConfig). Every other row keeps a time in the past, so the
  loop of UI_ChallengeTower:UpdateInfo and the check of UI_ChallengeTower:OnClickNode see one open row. The
  UI_FightMode mark and LvBestTeam call the same function.
- ActivitiesLogic.lua, CalculationChallengeScore: tb.enemyMaxHp = the enemy HP computed before the next lines
  overwrite tb.maxHp with the team's HP. The server's score of a lost speed run needs it (the C# score rule).
"""

LUA_NAMES = {'ActivitiesLogic.lua'}

# 2019-10-22 04:00 UTC+8 and one week, as in the server twin.
ANCHOR = 1571688000
WEEK = 604800

CONFIG_OLD = (
    '    if nActivitieType == tbLogic.ActivityType.Challenge then\n'
    '        local tbMatchTower;\n'
    '        for id, tbSmallTower in ipairs( ActivitiesConfig.tbChallengeConfig ) do\n'
)
CONFIG_NEW = (
    '    if nActivitieType == tbLogic.ActivityType.Challenge then\n'
    '        local tbOffline = self:GetOfflineChallengeConfig(nCurTime) -- offline: the weeks repeat, open all week\n'
    '        if tbOffline then return tbOffline end\n'
    '        local tbMatchTower;\n'
    '        for id, tbSmallTower in ipairs( ActivitiesConfig.tbChallengeConfig ) do\n'
)

SCORE_OLD = (
    '    tb.leftHp = Game.LevelAchieve.CurrHp()\n'
    '    tb.leftShd = Game.LevelAchieve.GetTeamCurrShield()\n'
    '    tb.maxHp = Game.LevelAchieve.MaxHp()\n'
)
SCORE_NEW = (
    '    tb.enemyMaxHp = tb.maxHp -- offline: the enemy HP; the next lines overwrite maxHp with the team HP\n'
    + SCORE_OLD
)

FUNCTIONS = '''

-- Offline (gcg2, patch_data_drill.py): the Data Drill weeks repeat from the first week of the original
-- schedule and the tower is open all week. Same calendar as the server (data-drill-data.ts).
tbLogic.nOfflineChallengeAnchor = %(anchor)d  -- 2019-10-22 04:00 UTC+8
tbLogic.nOfflineChallengeWeek = %(week)d
function tbLogic:GetOfflineChallengeConfig(nTime)
    local tbRows = ActivitiesConfig.tbChallengeConfig
    local nRows = tbRows and #tbRows or 0
    if nRows < 1 or not nTime then return nil end
    local nWeek = math.max(1, math.floor((nTime - self.nOfflineChallengeAnchor) / self.nOfflineChallengeWeek) + 1)
    local tbRow = tbRows[(nWeek - 1) %% nRows + 1]
    if not tbRow then return nil end
    tbRow.BeginTime = self.nOfflineChallengeAnchor + (nWeek - 1) * self.nOfflineChallengeWeek
    tbRow.EndTime = tbRow.BeginTime + self.nOfflineChallengeWeek
    tbRow.ClearTime = tbRow.EndTime
    return tbRow
end
''' % {'anchor': ANCHOR, 'week': WEEK}


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def season(now, rows=349):
    """(week, row, begin, end) of the unix second `now`; the Python twin of the Lua and the server."""
    week = max(1, (now - ANCHOR) // WEEK + 1)
    begin = ANCHOR + (week - 1) * WEEK
    return week, (week - 1) % rows + 1, begin, begin + WEEK


def lua_script(name, data):
    """ActivitiesLogic.lua: the current Data Drill week row, and enemyMaxHp in the score parameters."""
    assert name in LUA_NAMES, name
    text = data.decode('utf8').replace('\r\n', '\n')
    assert 'GetOfflineChallengeConfig' not in text, 'already patched'
    text = replace_one(text, CONFIG_OLD, CONFIG_NEW)
    text = replace_one(text, SCORE_OLD, SCORE_NEW)
    return (text.rstrip('\n') + '\n' + FUNCTIONS).encode('utf8')
