"""Mock test of patch_bounty_multi on the real ActivitiesLogic.lua.

replay(script) loads ActivitiesLogic.lua with stub globals and plays: Continuous Fight chosen with count 4 on a
bounty level, Join, the server's Join reply (it caps the count to 3), Pass, the key count, then "Again" (a
second Join with no formation in between). The patched script must send nTimes 4, keep the answered 3, send it
with Pass, count 3 keys as used, send 1 for "Again", stop treating a bounty as a looping mode, and leave the
tower loop alone. The stock script must send no nTimes and keep the bounty loop (the test proves the old
behavior and the new one).
run_bundle(built) reads ActivitiesLogic.lua from a built lua.u and checks that it holds the change.
Command: python test_bounty_multi.py <release APK or lua.u>
"""
from pathlib import Path
import sys

from lupa.lua53 import LuaRuntime

import patch_bounty_multi as g

HARNESS = r'''
sent = {}
LuaCall = { Activities_Jion = 50, Activities_Pass = 51,
  CallServer = function(_, cmd, tb) sent[#sent + 1] = { cmd = cmd, tb = tb } end }
GameManager = { SendInfoToServer = function(cmd, tb) sent[#sent + 1] = { cmd = cmd, tb = tb } end }
me = { currentEquipSolutionId = 1 }
CS = { UNet = { ReConnection = {} } }
UI = { PopNotOpenTop = function() end, IsOpen = function() return false end }
ActivitiesConfig = { tbEvents = { [1] = { [3] = { nMonsterCount = 5 } } }, GetMapId = function() return 1002 end }
LevelManager = { SetDropInfo = function() end, PackKillMonster = function() end }
Map = { LoadById = function() end }
Game = { AssistData = { GetRoleId = function() return 0 end } }
'''

SCENARIO = r'''
local L = ActivitiesLogic
local T = L.ActivityType
-- Continuous Fight box: "fight 4 times", then the formation's fnGoFighting
L.nConFightType, L.nConFightAmount, L.nConFightCount = 2, 4, 0
L:SetConFight(true)
local bountyLoops = L:CanConFight(T.Bounty, nil)
local towerLoops = L:CanConFight(T.SmallTower, nil)
L:Join(1, 3)
local joinTimes = sent[#sent].tb.nTimes
L:JoinRsp({ nError = 0, tbData = { id = 1, diff = 3, nTimes = 3 }, tbDrop = {}, tbDropItems = {} })
L:Pass(0, {}, {})
local passTimes = sent[#sent].tb.nTimes
L.UseEventKeyCount = 4
L:UseEventKeySuccess()
local keysLeft = L.UseEventKeyCount
-- "Again" on the result screen: no formation in between, so nothing reset the choice but Join itself
L:Join(1, 3)
local plainTimes = sent[#sent].tb.nTimes
return bountyLoops, towerLoops, joinTimes, passTimes, keysLeft, plainTimes
'''


def replay(script):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    return tuple(lua.execute(SCENARIO))


def run_script(stock):
    before = replay(stock)
    assert before[0] is True and before[1] is True, before  # stock: a bounty loops like a tower
    assert before[2] is None and before[3] is None and before[4] == 3, before
    after = replay(g.lua_script('ActivitiesLogic.lua', stock))
    bounty, tower, join, passed, keys, plain = after
    assert bounty is False and tower is True, after
    assert join == 4 and passed == 3 and keys == 1 and plain == 1, after
    return {'stockBountyLoops': before[0], 'patchedBountyLoops': bounty, 'towerStillLoops': tower,
            'joinSendsCount': join, 'passRepeatsServerCount': passed, 'keysCountedPerClear': 4 - keys,
            'againJoinCount': plain}


def script_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    obj = next(o for o in objects if o.get('name') == 'ActivitiesLogic.lua')
    return raw[obj['script_start']:obj['script_start'] + obj['script_length']]


def run_bundle(built):
    script = script_from_bundle(built).decode('utf8')
    assert 'BountyRunTimes' in script, 'ActivitiesLogic.lua lacks the bounty change'
    bounty, tower, join, passed, keys, plain = replay(script)
    assert bounty is False and tower is True and join == 4 and passed == 3 and keys == 1 and plain == 1
    return True


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    print(run_script(script_from_bundle(source)))
