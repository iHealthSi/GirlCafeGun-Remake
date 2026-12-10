"""Checks patch_progress_mode.py on the files of a published APK (lua.u, setting.u, lang.u).

  python test_progress_mode.py <release APK>

The recipe anchors were checked on GCG-Offline-v0.1.3.apk; this repository's pinned client APK is
not public, so run it on the APK you build from. Checks:
- every hook applies once after the whole release chain of patch_lua.py and the result compiles;
- the constants equal the server's (task 42/900, LuaCall 9610, money 95, IB month task base 1000) and
  the price table equals progress_mode_prices.json (server test progress-mode-prices.test.ts keeps that
  file equal to the server catalog);
- the Lua helpers: the mode from task 42/900, Whale prices, unsold packs, the Whale month claim, the picker
  text and its Next / Confirm / reply flow, the back key while the picker is open;
- setting.u: the yen rows go in once (a second build changes nothing); lang.u: the texts go in once
  (a second build drops and adds the same keys).
"""
import re
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import asset_tools as w  # noqa: E402
import patch_progress_mode as recipe  # noqa: E402

BASE_ONLY = {'GameManager.lua'}
SERVER = Path(__file__).resolve().parents[2] / 'server/src/game-data'

HARNESS = '''
IBLogic = {GROUP = 42, TYPE_IBSHOP = 1, TYPE_IBITEM = 2, IBSHOP_TASKID = 10000}
tasks = {}
me = {}
function me:GetTaskValue(group, id) return tasks[group * 65536 + id] or 0 end
function me:GetMoney(id) return 0 end
function IBLogic:GetIBTask(nId, nShopType)
	if nShopType == self.TYPE_IBSHOP then return me:GetTaskValue(self.GROUP, nId + self.IBSHOP_TASKID) end
	return me:GetTaskValue(self.GROUP, nId)
end
now = 1796068800
function GetTime() return now end
LuaCall = {tbCMD = {}, sent = {}}
function LuaCall:CallServer(cmd, tb) self.sent[#self.sent + 1] = {cmd, tb} end
dialogs, simple, timers, uicalls = {}, {}, {}, {}
Game = {Localization = {Get = function(k) return k end},
        MessageBox = {Dialog = function(title, text, b1, f1, b2, f2) dialogs[#dialogs + 1] = {title, text, b1, f1, b2, f2} end,
                      Simple = function(t) simple[#simple + 1] = t end},
        Timer = {Add = function(d, f) timers[#timers + 1] = f end}}
UI = {Call = function(...) uicalls[#uicalls + 1] = {...} end}
'''

SCENARIO = '''
local out = {}
local function add(v) out[#out + 1] = tostring(v) end
add(IBLogic:GCG2Mode())                     -- 0
add(IBLogic:GCG2WhalePrice(131))            -- 1280
add(IBLogic.GCG2_PLAN_YEN[131])             -- 128
-- picker: opens once, Next moves the mark, Confirm sends 9610
IBLogic:GCG2ShowPicker()
IBLogic:GCG2ShowPicker()
add(#dialogs)                               -- 1
add(dialogs[1][2]:find('[X] ui.gcg2_mode_1', 1, true) ~= nil)
dialogs[1][4]()                             -- Next
timers[1]()
add(#dialogs)                               -- 2
add(dialogs[2][2]:find('[X] ui.gcg2_mode_2', 1, true) ~= nil)
dialogs[2][6]()                             -- Confirm
add(LuaCall.sent[1][1] .. ':' .. LuaCall.sent[1][2].nMode)  -- 9610:2
add(IBLogic.gcg2Picking)                    -- true (until the reply)
LuaCall.tbCMD[9610](9610, {nRet = 2, nMode = 0})
timers[2]()
add(#dialogs)                               -- 3: refused, opens again
tasks[42 * 65536 + 900] = 2
LuaCall.tbCMD[9610](9610, {nRet = 0, nMode = 2})
add(IBLogic.gcg2Picking)                    -- false
add(simple[1])                              -- ui.gcg2_mode_set (format of the key text)
add(IBLogic:GCG2Mode())                     -- 2
-- Whale month claim only in Whale
tasks[42 * 65536 + 1000 + 3] = 202612
add(IBLogic:FreeMonthClaimed({Id = 3, Type = 0}))  -- false in Monthly
tasks[42 * 65536 + 900] = 3
add(IBLogic:FreeMonthClaimed({Id = 3, Type = 0}))  -- true
add(IBLogic:FreeMonthClaimed({Id = 3, Type = 1}))  -- false
-- not in mode: Free to play shows 20903, no mode opens the picker
tasks[42 * 65536 + 900] = 1
IBLogic:GCG2NotInMode()
add(simple[#simple])                        -- ui.Error.20903
return table.concat(out, ',')
'''
EXPECTED = '0,1280,128,1,true,2,true,9610:2,true,3,false,ui.gcg2_mode_set,2,false,true,false,ui.Error.20903'


def lua_scripts(source, names):
    _, raw, _, _ = w.decode(source)
    _, objects = w.serialized_objects(raw)
    return {o['name']: raw[o['script_start']:o['script_start'] + o['script_length']]
            for o in objects if o.get('name') in names}


def server_number(file, pattern):
    found = re.search(pattern, (SERVER / file).read_text(encoding='utf8'))
    assert found, '%s missing in %s' % (pattern, file)
    return int(found.group(1))


def run(apk):
    from lupa.lua53 import LuaRuntime
    import patch_lua
    z = zipfile.ZipFile(apk)
    w.configure(apk)
    assert server_number('progress-mode-data.ts', r'PROGRESS_MODE_TASK_ID = (\d+);') == recipe.MODE_TASK_ID
    assert server_number('progress-mode-data.ts', r'LUA_COMMAND_PROGRESS_MODE = (\d+);') == recipe.MODE_COMMAND
    assert server_number('progress-mode-data.ts', r'MONEY_YEN = (\d+);') == recipe.MONEY_YEN
    assert server_number('ib-shop-data.ts', r'IB_ITEM_MONTH_TASK_BASE = (\d+);') == recipe.IB_ITEM_MONTH_TASK_BASE
    assert server_number('recruit-plan-data.ts', r'new Map\(\[\[131, (\d+)\]\]\)') == recipe.PLAN_YEN[131]

    scripts = lua_scripts(z.read('assets/lua.u'), recipe.LUA_NAMES)
    assert set(scripts) == recipe.LUA_NAMES, sorted(scripts)
    for name, data in sorted(scripts.items()):
        # The whole release chain: every earlier recipe, then this one last (patch_lua.patch_script). The base
        # GameManager.lua edits of patch_lua.py need the pinned upstream APK; the published one has them already.
        if name in BASE_ONLY:
            out = recipe.lua_script(name, data).decode('utf8')
        else:
            out = patch_lua.patch_script(name, data).decode('utf8')
        LuaRuntime().execute('assert(load(...))', out)
        assert 'gcg2 offline' in out, name
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(recipe.IBLOGIC_FUNCTIONS)
    result = lua.execute(SCENARIO)
    assert result == EXPECTED, result
    whale = lua.eval('IBLogic.GCG2_WHALE')
    assert {str(k): v for k, v in whale.items()} == recipe.PRICES['whale']
    assert sorted(lua.eval('IBLogic.GCG2_UNSOLD').keys()) == sorted(recipe.PRICES['unsold'])

    stock = z.read('assets/setting.u')
    built, proof = recipe.build(stock)
    assert proof['moneyDefRowAdded'] and proof['itemRowAdded'], proof
    again, second = recipe.build(built)
    assert again == built and second['onlyChangedObjectIds'] == [], second
    lang, texts = recipe.build_language(z.read('assets/lang.u'))
    lang2, texts2 = recipe.build_language(lang)
    assert sorted(texts2['droppedKeys']) == sorted(recipe.TEXTS), texts2
    assert texts2['keysAfter'] == texts['keysAfter']
    return {'luaChained': sorted(scripts), 'scenario': result, 'settings': proof, 'lang': texts,
            'whalePrices': len(recipe.PRICES['whale']), 'unsold': recipe.PRICES['unsold']}


if __name__ == '__main__':
    print(run(sys.argv[1]))
