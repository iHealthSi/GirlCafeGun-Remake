"""Mock test of patch_bounty_multi on the real ActivitiesLogic.lua.

replay(script) loads ActivitiesLogic.lua with stub globals and plays: Continuous Fight chosen with count 4 on a
bounty level, Join, the server's Join reply (it caps the count to 3), Pass, the key count, then "Again" (a
second Join with no formation in between). The patched script must send nTimes 4, keep the answered 3, send it
with Pass, count 3 keys as used, send 1 for "Again", stop treating a bounty as a looping mode, and leave the
tower loop alone. run_coop does the same for an armed survey stage (CoopClientEvent.lua Enter, gcg2#207).
The stock script must send no nTimes and keep the bounty loop (the test proves the old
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


# The Continuous Fight box (UI_ConFightBox.lua) with stub UI objects. The box is one object (the stock
# UpdateEnergy uses tbClass as self), opened first on a bounty level, then on a tower.
BOX_HARNESS = r"""
UI = { Close = function() end, Register = function() BOX = {}; return BOX end }
function UIText(key) return '#' .. key end
Game = { MessageBox = { Simple = function(t) lastTip = t end },
  GlobalEvent = { AddLuaEvent = function() end, RemoveLuaEvent = function() end },
  eEventName = { OnNotifyMoneyChange = 1 } }
ActivitiesLogic = { ActivityType = { Bounty = 1, SmallTower = 2, CoopClient = 17, BossRush = 26 },
  GetEeventUsekeyCount = function() return nil end }
ActivitiesConfig = { GetAllVigour = function(_, id, diff) return 20 end }
RewardActivityLogic = { GetActivityEnergySale = function(_, n) return n end }
me = { vigour = 175, GetMoney = function() return 0 end }
local function listeners()
  local l = { fns = {} }
  function l:AddListener(f) self.fns[#self.fns + 1] = f end
  function l:RemoveAllListeners() self.fns = {} end
  function l:Fire(...) for _, f in ipairs(self.fns) do f(...) end end
  return l
end
local function gameObject() return { SetActive = function(go, v) go.active = v end } end
texts = {
  ['PanelClubChange/ImgBG/ImgTitleBG/Text'] = { text = 'Cont. Fight Settings' },
  ['PanelClubChange/ImgBG/Line1/Text1'] = { text = 'Termination Conditions' },
  ['PanelClubChange/ImgBG/Toggle/Toggle1/Label'] = { text = 'Power depleted' },
  ['PanelClubChange/ImgBG/Toggle/Toggle2/Label'] = { text = 'Set the number of times' },
  ['PanelClubChange/ImgBG/BtnSure/Text'] = { text = 'Start Cont. Fight' },
}
input = { text = '', onValueChanged = listeners() }
handlers = {}
local function button()
  local push = { onClick = listeners(), onCount = listeners(), onFinish = listeners(), Done = function() end }
  return { GetComponent = function(_, kind)
    if kind == 'Button' then return { onClick = listeners() } end
    return push end, push = push }
end
buttons = { ['PanelClubChange/ImgBG/Toggle/Count/BtnAdd'] = button(),
            ['PanelClubChange/ImgBG/Toggle/Count/BtnDel'] = button() }
function setupBox(c)
  function c:OnClick() end
  function c:OnClickAndClear(path, f) handlers[path] = f end
  function c:OnValueChanged(path, f) handlers[path] = f end
  function c:Find(path) return buttons[path] or { gameObject = gameObject() } end
  function c:GetComponent(kind, path)
    if kind == 'Text' then return texts[path] end
    if kind == 'InputField' then return input end
    if kind == 'Toggle' then return { isOn = false } end
  end
end
"""

BOX_SCENARIO = r"""
local c = BOX
setupBox(c)
c:OnInit()
local fought = 0
-- bounty, 175 energy, 20 a clear: at most 8 clears
c:OnOpen(1, { ActivityId = 1, Difficult = 3 }, function() fought = fought + 1 end)
local function line()
  return table.concat({ texts['PanelClubChange/ImgBG/ImgTitleBG/Text'].text,
    texts['PanelClubChange/ImgBG/Line1/Text1'].text, texts['PanelClubChange/ImgBG/Toggle/Toggle1/Label'].text,
    texts['PanelClubChange/ImgBG/Toggle/Toggle2/Label'].text, texts['PanelClubChange/ImgBG/BtnSure/Text'].text }, '|')
end
local maxLine = line()
handlers['PanelClubChange/ImgBG/Toggle/Toggle2'](true)
local twoLine = line()
buttons['PanelClubChange/ImgBG/Toggle/Count/BtnAdd'].push.onClick:Fire()
local threeLine = line()
input.text = '5'; input.onValueChanged:Fire('5')
local fiveLine = line()
handlers['PanelClubChange/ImgBG/BtnSure']()
local amount = ActivitiesLogic.nConFightAmount
-- the same box on a tower: stock texts again
c:OnOpen(2, { PreCost = 10, Id = 5, LevelId = 1 }, function() end)
local towerLine = line()
-- Frost Camp (armed survey 8) stage 2, Power 12 a clear: at most 14 clears of 175
c:OnOpen(17, { Id = 8, LevelId = 2, LevelType = 0, PreCost = 12, tbOtherCost = {} }, function() end)
local coopLine = line()
-- an armed survey challenge stage (LevelType 1, no Power cost) keeps the stock box
c:OnOpen(17, { Id = 5, LevelId = 5, LevelType = 1, PreCost = 0, tbOtherCost = {} }, function() end)
local coopChallengeLine = line()
return maxLine, twoLine, threeLine, fiveLine, amount, fought, towerLine, coopLine, coopChallengeLine
"""


def replay_box(script):
    lua = LuaRuntime()
    lua.execute(BOX_HARNESS)
    lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    return tuple(lua.execute(BOX_SCENARIO))


STOCK_LINE = 'Cont. Fight Settings|Termination Conditions|#UI_Formation.MultifightStop1|Set the number of times|Start Cont. Fight'


def check_box(patched, stock=None):
    result = replay_box(patched)
    max_line, two, three, five, amount, fought, tower, coop, coop_challenge = result
    assert max_line == 'Multi-Clear Fight|Power 160 / 175|Max: 8 clears|Choose clears|Fight x8', max_line
    assert two == 'Multi-Clear Fight|Power 40 / 175|Max: 8 clears|Choose clears|Fight x2', two
    assert three.endswith('Power 60 / 175|Max: 8 clears|Choose clears|Fight x3'), three
    assert five.endswith('Power 100 / 175|Max: 8 clears|Choose clears|Fight x5'), five
    assert amount == 5 and fought == 1, (amount, fought)
    assert tower == STOCK_LINE, tower
    # The box object keeps the bounty's choice (Choose clears; count 2 at open).
    assert coop == 'Multi-Clear Fight|Power 24 / 175|Max: 14 clears|Choose clears|Fight x2', coop
    assert coop_challenge == STOCK_LINE, coop_challenge
    out = {'boxMax': max_line, 'boxChosen5': five, 'boxSends': amount, 'boxTowerStock': tower == STOCK_LINE,
           'boxCoopStage': coop, 'boxCoopChallengeStock': coop_challenge == STOCK_LINE}
    if stock is not None:
        before = replay_box(stock)
        assert before[0] == STOCK_LINE, before[0]  # stock: the bounty box says nothing of clears or cost
        assert before[7] == STOCK_LINE, before[7]  # stock: nor does the armed survey box
        out['stockBoxBounty'] = before[0]
        out['stockBoxCoop'] = before[7]
    return out


# The armed survey (CoopClientEvent.lua) with the patched ActivitiesLogic.lua: Continuous Fight with count 4 on
# Frost Camp stage 2, Enter, then "Again" (a second Enter with nothing reset in between).
COOP_HARNESS = r'''
RegisterLoginEvents = function() end
MODULE_SERVER = false
'''

COOP_SCENARIO = r'''
local L = ActivitiesLogic
LuaCall.CoopClient_EnterTower = 336
L.nConFightType, L.nConFightAmount, L.nConFightCount = 2, 4, 0
L:SetConFight(true)
local coopLoops = L:CanConFight(L.ActivityType.CoopClient, { LevelType = 0 })
CoopClientEvent:EnterTower(8, { LevelId = 2 })
local enter = sent[#sent]
CoopClientEvent:EnterTower(8, { LevelId = 2 }, true)
local again = sent[#sent].tb.nTimes
return coopLoops, enter.cmd, enter.tb.nTimes, again
'''


def replay_coop(activities, coop):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(COOP_HARNESS)
    for script in (activities, coop):
        lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    return tuple(lua.execute(COOP_SCENARIO))


def run_coop(activities, coop):
    before = replay_coop(activities, coop)
    assert before[0] is True and before[1] == 336 and before[2] is None, before  # stock: the survey loops
    after = replay_coop(g.lua_script('ActivitiesLogic.lua', activities), g.lua_script(g.COOP_NAME, coop))
    loops, cmd, times, again = after
    assert loops is False and cmd == 336 and times == 4 and again == 1, after
    return {'stockCoopLoops': before[0], 'patchedCoopLoops': loops, 'coopEnterSendsCount': times,
            'coopAgainCount': again}


def scripts_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    out = {}
    for name in g.LUA_NAMES:
        obj = next(o for o in objects if o.get('name') == name)
        out[name] = raw[obj['script_start']:obj['script_start'] + obj['script_length']]
    return out


def run_bundle(built):
    scripts = scripts_from_bundle(built)
    script = scripts['ActivitiesLogic.lua'].decode('utf8')
    assert 'BountyRunTimes' in script, 'ActivitiesLogic.lua lacks the bounty change'
    bounty, tower, join, passed, keys, plain = replay(script)
    assert bounty is False and tower is True and join == 4 and passed == 3 and keys == 1 and plain == 1
    assert b'BountyMulti' in scripts[g.BOX_NAME], 'UI_ConFightBox.lua lacks the bounty box'
    check_box(scripts[g.BOX_NAME])
    coop = scripts[g.COOP_NAME].decode('utf8')
    assert 'CoopMulti' in coop, 'CoopClientEvent.lua lacks the armed survey change'
    loops, cmd, times, again = replay_coop(script, coop)
    assert loops is False and cmd == 336 and times == 4 and again == 1
    return True


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    scripts = scripts_from_bundle(source)
    print(run_script(scripts['ActivitiesLogic.lua']))
    print(run_coop(scripts['ActivitiesLogic.lua'], scripts[g.COOP_NAME]))
    print(check_box(g.lua_script(g.BOX_NAME, scripts[g.BOX_NAME]), scripts[g.BOX_NAME]))
