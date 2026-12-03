"""Test of patch_data_drill on the real 0.1.3 Lua.

run_lua(source): replays the real ActivitiesLogic:GetCurTowerConfig and UI_ChallengeTower:OnClickNode /
UpdateInfo loop with stub globals and the stock week table (349 rows, EndTime of row r = Begin + 6 days).
Stock: on 2026-12-03 no week is open and every node tap answers Tips3 (the bug). Patched: at every second of
several weeks, including the boundary second and Monday 04:00 to Tuesday 04:00, exactly one row is open, it is
the row of the Python season() helper (= the server's), and a node tap opens the mission screen. A sweep over
900 consecutive weeks in one Lua state (stale rows, the wrap 349 -> 1) keeps one open row.
CalculationChallengeScore: patched adds enemyMaxHp = the enemy HP before maxHp is overwritten by the team HP.
run_bundle(built): the scripts of a built lua.u hold the change and replay as patched.
Command: python test_data_drill.py <release APK>
"""
from pathlib import Path
import sys
import zipfile

from lupa.lua53 import LuaRuntime

import patch_data_drill as g

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __call = function() return stub end,
  __concat = function() return '' end,
})
setmetatable(_G, { __index = function() return stub end })
print = function() end
NOW = 0
GetTime = function() return NOW end
tbLogic = { ActivityType = { Challenge = 6 } }
ActivitiesLogic = tbLogic
UI = {}
local ROWS, ANCHOR, WEEK = 349, 1571688000, 604800
ActivitiesConfig = { tbChallengeConfig = {} }
-- Stock rows (ActivitiesConfig:LoadChallengeConfig): Begin = first Tuesday 04:00 + (id - 1) weeks, End = Monday 04:00.
for id = 1, ROWS do
  local b = ANCHOR + (id - 1) * WEEK
  ActivitiesConfig.tbChallengeConfig[id] = { Id = id, WeekIndex = id, BeginTime = b, EndTime = b + 6 * 86400, ClearTime = b + WEEK }
end
msgs, opened = {}, {}
function tbLogic:ShowMsgBox(n) msgs[#msgs + 1] = n end
UI.OpenAsChild = function(name, node) opened[#opened + 1] = name end
Game = { LevelLog = { Ins = { TotalDamage = 123 } }, LevelAchieve = {
  GetLevelLeftTime = function() return 77 end,
  GetMonsterTotalHP = function() return 5000 end,
  GetBossTotalHP = function() return 90000 end,
  GetBossLeftHp = function() return 40000 end,
  CurrHp = function() return 11 end, GetTeamCurrShield = function() return 12 end,
  MaxHp = function() return 13 end, GetTeamMaxShield = function() return 14 end,
  AllDamage = 1, AllShieldDamage = 2, GetChallengeMonPoint = function() return 8 end,
} }
tbClass = {}
'''

SCENARIO = r'''
local now = ...
NOW = now
msgs, opened = {}, {}
local cfg = tbLogic:GetCurTowerConfig(nil, tbLogic.ActivityType.Challenge)
-- UI_ChallengeTower:UpdateInfo: how many rows are open now
local open, matchId = 0, nil
for id, row in ipairs(ActivitiesConfig.tbChallengeConfig) do
  if now >= row.BeginTime and now < row.EndTime then open = open + 1; matchId = id end
end
local id = cfg and cfg.Id or false
if cfg then
  tbClass.curConfig = cfg
  tbClass:OnClickNode({ ChallengeTowerId = 1 })
end
return id, open, matchId or false, #msgs, #opened
'''

SCORE_SCENARIO = r'''
local kind = ...
local tb = tbLogic:CalculationChallengeScore({ LevelType = kind }, true)
return tb.enemyMaxHp or false, tb.maxHp, tb.nDamage
'''


def function_source(text, header):
    """The source of one top-level Lua function (it ends at the first 'end' in column 0)."""
    start = text.index(header)
    end = text.index('\nend', start)
    return text[start:end + len('\nend')] + '\n'


def environment(logic, tower):
    logic = logic.decode('utf8') if isinstance(logic, bytes) else logic
    tower = tower.decode('utf8') if isinstance(tower, bytes) else tower
    logic, tower = logic.replace('\r\n', '\n'), tower.replace('\r\n', '\n')
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(function_source(logic, 'function tbLogic:GetCurTowerConfig('))
    if 'function tbLogic:GetOfflineChallengeConfig(' in logic:
        for name in ('nOfflineChallengeAnchor', 'nOfflineChallengeWeek'):
            line = [row for row in logic.split('\n') if row.startswith('tbLogic.' + name)][0]
            lua.execute(line)
        lua.execute(function_source(logic, 'function tbLogic:GetOfflineChallengeConfig('))
    if 'function tbLogic:CalculationChallengeScore(' in logic:
        lua.execute(function_source(logic, 'function tbLogic:CalculationChallengeScore('))
    lua.execute(function_source(tower, 'function tbClass:OnClickNode('))
    return lua


def probe(lua, now):
    return tuple(lua.execute(SCENARIO, now))


def ts(text):
    """2026-12-03T12:00:00+08:00 -> unix seconds, with no time zone database."""
    from datetime import datetime
    return int(datetime.fromisoformat(text).timestamp())


def check_patched(lua, now):
    week, row, begin, end = g.season(now)
    cfg_id, open_rows, match, blocked, opened = probe(lua, now)
    assert (cfg_id, open_rows, match, blocked, opened) == (row, 1, row, 0, 1), (now, week, row, probe(lua, now))


def run_stock_and_patched(logic, tower):
    now = ts('2026-12-03T12:00:00+08:00')
    stock = environment(logic, tower)
    # The bug: row 349 ended 2026-06-29, no row is open, a node tap says Tips3 ("respite").
    assert probe(stock, now) == (349, 0, False, 1, 0), probe(stock, now)
    assert list(stock.execute('return msgs').values()) == [3]

    patched_logic = g.lua_script('ActivitiesLogic.lua', logic)
    lua = environment(patched_logic, tower)
    week, row, begin, end = g.season(now)
    assert (week, row) == (372, 23), (week, row)
    check_patched(lua, now)

    # Several weeks, the boundary second and Monday 04:00 -> Tuesday 04:00 (the stock respite).
    for w in (1, 2, 3, 348, 349, 350, 351, 372, 373, 698, 699, 700, 701):
        b = g.ANCHOR + (w - 1) * g.WEEK
        for offset in (0, 1, 86400, 5 * 86400, 6 * 86400 - 1, 6 * 86400, 6 * 86400 + 1, 7 * 86400 - 1):
            env = environment(patched_logic, tower)
            check_patched(env, b + offset)
        env = environment(patched_logic, tower)
        if w > 1:
            # One second before the boundary is the previous week's row.
            assert g.season(b - 1)[1] != g.season(b)[1] or w == 350
            check_patched(env, b - 1)
            check_patched(env, b)
    # One Lua state, 900 consecutive weeks: rows that were mutated earlier never stay open.
    env = environment(patched_logic, tower)
    for step in range(900):
        b = g.ANCHOR + step * g.WEEK
        check_patched(env, b + 5 * 86400 + 123)
        check_patched(env, b + g.WEEK - 1)
    assert g.season(g.ANCHOR + 349 * g.WEEK)[1] == 1
    return {'stockBlockedOnDate': True, 'patchedOpenEverySecondChecked': True, 'sweepWeeks': 900,
            'dateRow': row, 'dateWeek': week}


def check_score(logic, tower, patched):
    lua = environment(logic, tower)
    normal = tuple(lua.execute(SCORE_SCENARIO, 0))
    boss = tuple(lua.execute(SCORE_SCENARIO, 1))
    if patched:
        assert normal == (5000, 13, 123), normal
        assert boss == (90000, 13, 50000), boss
    else:
        assert normal[0] is False and boss[0] is False, (normal, boss)
    return {'enemyMaxHp': patched}


def server_constants():
    """The server twin's calendar numbers must equal this recipe's."""
    source = (Path(__file__).resolve().parents[2] / 'server/src/game-data/data-drill-data.ts').read_text('utf8')
    assert 'DATA_DRILL_ANCHOR = 1_571_688_000;' in source
    assert 'DATA_DRILL_WEEK = 604_800;' in source
    return g.ANCHOR == 1571688000 and g.WEEK == 604800


def scripts_from_bundle(bundle, names):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    found = {o['name']: raw[o['script_start']:o['script_start'] + o['script_length']]
             for o in objects if o.get('name') in names}
    assert set(found) == set(names), sorted(found)
    return found


def run_lua(source):
    scripts = scripts_from_bundle(source, g.LUA_NAMES | {'UI_ChallengeTower.lua'})
    logic, tower = scripts['ActivitiesLogic.lua'], scripts['UI_ChallengeTower.lua']
    result = run_stock_and_patched(logic, tower)
    patched = g.lua_script('ActivitiesLogic.lua', logic)
    result.update(check_score(logic, tower, False))
    result.update(check_score(patched, tower, True))
    try:
        g.lua_script('ActivitiesLogic.lua', patched)
    except AssertionError:
        pass
    else:
        raise AssertionError('second run of ActivitiesLogic.lua did not refuse')
    return result


def run_bundle(built):
    """The scripts of a built lua.u hold the change and replay as patched. -> small dict."""
    if not isinstance(built, (bytes, bytearray)):
        built = Path(built).read_bytes()
    scripts = scripts_from_bundle(bytes(built), g.LUA_NAMES | {'UI_ChallengeTower.lua'})
    logic = scripts['ActivitiesLogic.lua'].decode('utf8')
    assert g.CONFIG_NEW in logic.replace('\r\n', '\n'), 'ActivitiesLogic.lua lacks the Data Drill calendar'
    assert g.SCORE_NEW in logic.replace('\r\n', '\n'), 'ActivitiesLogic.lua lacks enemyMaxHp'
    tower = scripts['UI_ChallengeTower.lua']
    lua = environment(logic, tower)
    for text in ('2026-12-03T12:00:00+08:00', '2026-12-01T04:00:00+08:00', '2026-12-07T10:00:00+08:00'):
        check_patched(lua, ts(text))
    result = check_score(logic, tower, True)
    return {'dataDrillOpenNow': True, **result}


if __name__ == '__main__':
    apk = sys.argv[1]
    import asset_tools
    asset_tools.configure(apk)
    zf = zipfile.ZipFile(apk)
    print({'lua': run_lua(zf.read('assets/lua.u')), 'serverConstants': server_constants()})
