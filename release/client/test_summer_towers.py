"""Mock test of patch_summer_towers on the real SwimwearLogic.lua and AbsorbPeakLogic.lua.

replay(script, rows) loads one script with stub globals (any unknown global is a callable stub), loads its
level table through the script's own LoadSwimwearLevelConfig (rows: the level table of the event, read from
server/resources/tower, a copy of the client's table), marks levels cleared and asks CanEneterSwimwear, the
check of a node tap. It also runs OnPassTower for a fight and records the LuaCalls it sends.
Stock: EP6 (level 6) opens after one path (ACT1-5, level 16), before EP4 and EP5; no call after a clear.
Patched: EP6 opens only after both paths; level 6 is the only level whose gate changes; SP5 (level 21) still
opens after one path; a clear sends LuaCall 61 for the event's tower.
run_bundle(built) reads the two scripts from a built lua.u and checks that they hold the change.
Command: python test_summer_towers.py <release APK or lua.u>
"""
from pathlib import Path
import csv
import sys

from lupa.lua53 import LuaRuntime

import patch_summer_towers as g

ROOT = Path(__file__).resolve().parents[2]
TABLES = {
    'SwimwearLogic.lua': ('swimwear/swimwearlevel.txt', 2),
    'AbsorbPeakLogic.lua': ('absorbpeak/absorbpeaklevel.txt', 6),
}
ACT1 = [1, 12, 13, 4, 14, 15, 5, 16]  # EP1, ACT1-1, ACT1-2, EP2, ACT1-3, ACT1-4, EP3, ACT1-5
ACT2 = [7, 8, 2, 9, 10, 3, 11]  # ACT2-1, ACT2-2, EP4, ACT2-3, ACT2-4, EP5, ACT2-5

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __call = function() return stub end,
  __concat = function() return '' end,
})
setmetatable(_G, { __index = function() return stub end })
log = { calls = {} }
passed = {}
ActivitiesLogic = { ActivityType = { Swimwear = 7 } }
function ActivitiesLogic.RegisterLogic(name) local t = { sName = name }; ActivitiesLogic.logic = t; return t end
ActivitiesConfig = { Str2Table = function(_, s)
  local t = {}
  for n in string.gmatch(s or '', '%-?%d+') do t[#t + 1] = tonumber(n) end
  return t
end }
me = { GetTaskValue = function(_, group, id) return passed[id] or 0 end }
LuaCall = { Activities_GetSwimwearServerScore = 61, Activities_PassTower = 55,
  CallServer = function(_, cmd, p) log.calls[#log.calls + 1] = { cmd = cmd, tower = p and p.nTowerId } end }
Map = { Get = function() return nil end }
UI = { CloseAndOpen = function() end, Call = function() end, Open = function() end, IsOpen = function() return false end }
GetTime = function() return 0 end
Text = function(s) return s end
Parse2ItemList = function() return {} end
Parse2Item = function() return {} end
Split = function(s) return { s } end
Str2IntArr = function() return {} end
ROWS = {}
LoadTabFile = function() return ROWS end
'''


def table_rows(relative):
    with open(ROOT / 'server/resources/tower' / relative, encoding='utf-8', newline='') as f:
        lines = list(csv.reader(f, delimiter='\t'))
    header = lines[2]
    return [dict(zip(header, line)) for line in lines[3:] if line and line[0].strip()]


def replay(script, rows, tower):
    lua = LuaRuntime(unpack_returned_tuples=True)
    lua.execute(HARNESS)
    lua_rows = lua.eval('ROWS')
    for i, row in enumerate(rows, 1):
        t = lua.table()
        for k, v in row.items():
            t[k] = v
        lua_rows[i] = t
    lua.execute(script)
    logic = lua.eval('ActivitiesLogic.logic')
    logic.TowerId = tower
    logic.LoadSwimwearLevelConfig(logic)
    config = logic.tbSwimwearLevelConfig
    passed = lua.eval('passed')

    def clear(ids):
        for n in ids:
            passed[logic.nSwimwearLevel + n] = 1

    def can(level):
        return bool(lua.eval('function(l, c) return (l:CanEneterSwimwear(c)) end')(logic, config[level]))

    out = {'allPassGate': sorted(k for k in config.keys() if config[k].AllPrePassUnlock == 1)}
    out['ep6AtStart'] = can(6)
    clear(ACT1)
    out['ep6AfterAct1'] = can(6)
    out['sp5AfterAct1'] = can(21)
    out['ep4AfterAct1'] = can(2)
    clear(ACT2)
    out['ep6AfterBoth'] = can(6)
    fight = lua.table()
    fight.LevelType = 0
    logic.tbCurSwimwearLevelConfig = fight
    reply = lua.table()
    reply.tbData = lua.table()
    logic.OnPassTower(logic, reply)
    calls = lua.eval('log.calls')
    out['callsAfterClear'] = [(calls[i].cmd, calls[i].tower) for i in range(1, len(calls) + 1)]
    return out


def run_scripts(scripts, patched):
    out = {}
    for name, text in scripts.items():
        relative, tower = TABLES[name]
        result = replay(text, table_rows(relative), tower)
        assert result['ep6AtStart'] is False and result['ep4AfterAct1'] is False, (name, result)
        assert result['ep6AfterBoth'] is True and result['sp5AfterAct1'] is True, (name, result)
        if patched:
            assert result['allPassGate'] == [6], (name, result)
            assert result['ep6AfterAct1'] is False, (name, result)
            assert result['callsAfterClear'] == [(61, tower)], (name, result)
        else:
            assert result['allPassGate'] == [], (name, result)
            assert result['ep6AfterAct1'] is True, (name, result)
            assert result['callsAfterClear'] == [], (name, result)
        for key, value in result.items():
            out['%s:%s:%s' % ('patched' if patched else 'stock', name, key)] = value
    return out


def run_script(stock):
    """stock: {name: bytes} of the release scripts."""
    out = run_scripts({n: d.decode('utf8') for n, d in stock.items()}, patched=False)
    out.update(run_scripts({n: g.lua_script(n, d).decode('utf8') for n, d in stock.items()}, patched=True))
    return out


def scripts_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    out = {}
    for obj in objects:
        if obj.get('name') in g.LUA_NAMES:
            out[obj['name']] = raw[obj['script_start']:obj['script_start'] + obj['script_length']]
    assert set(out) == g.LUA_NAMES, sorted(out)
    return out


def run_bundle(built):
    scripts = {n: d.decode('utf8') for n, d in scripts_from_bundle(built).items()}
    for name, text in scripts.items():
        assert g.MARK in text, name + ' lacks the summer tower change'
    return run_scripts(scripts, patched=True)


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    for key, value in run_script(scripts_from_bundle(source)).items():
        print(key, '=', value)
