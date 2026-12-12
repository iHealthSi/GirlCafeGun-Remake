"""Checks patch_progress_mode.py on the files of a published APK (lua.u, setting.u, lang.u).

  python test_progress_mode.py <release APK>

The recipe anchors were checked on GCG-Offline-v0.1.3.apk; this repository's pinned client APK is
not public, so run it on the APK you build from. Checks:
- every hook applies once after the whole release chain of patch_lua.py and the result compiles;
- the constants equal the server's (task 42/900, LuaCall 9610, money 95, IB month task base 1000) and
  the price table equals progress_mode_prices.json (server test progress-mode-prices.test.ts keeps that
  file equal to the server catalog);
- the Lua helpers: the mode from task 42/900, Whale prices, unsold packs, the Whale month claim, and the picker
  panel (progress_mode_picker.lua, Unity stubbed): built once, card taps, Confirm only after a pick, one send,
  a refusal keeps it, the saved reply closes it;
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
simple, timers, uicalls, listeners, objects, destroyed = {}, {}, {}, {}, 0, 0
-- Unity stand-in: any field or call gives another stand-in; a function passed to a call is a click listener;
-- Equals(nil) is false (a live object).
local function stub()
	local t = {}
	return setmetatable(t, {
		__index = function(s, k)
			if k == 'Equals' then return function() return false end end
			local v = stub(); rawset(s, k, v); return v
		end,
		__call = function(s, ...)
			for _, a in ipairs({...}) do if type(a) == 'function' then listeners[#listeners + 1] = a end end
			return stub()
		end,
	})
end
U3D = stub()
U3D.GameObject = setmetatable({Destroy = function() destroyed = destroyed + 1 end},
	{__call = function() objects = objects + 1; return stub() end})
U3D.Color = function(r, g, b, a) return {r, g, b, a} end
function Sprite(s) return s end
MoneyLogic = {GetInfo = function(_, id) return 'money' .. id, 'icon' .. id end}
function typeof(x) return x end
Game = {Localization = {Get = function(k) return k end},
        MessageBox = {Simple = function(t) simple[#simple + 1] = t end},
        Timer = {Add = function(d, f) timers[#timers + 1] = f end}}
UI = {Call = function(...) uicalls[#uicalls + 1] = {...} end,
      IsOpen = function(name) return name == 'UI_Login' end,
      GetClass = function(name) if name == 'UI_Main' or name == 'UI_Login' then return {pRoot = stub()} end end}
'''

SCENARIO = '''
local out = {}
local function add(v) out[#out + 1] = tostring(v) end
add(IBLogic:GCG2Mode())                     -- 0
add(IBLogic:GCG2WhalePrice(131))            -- 1280
add(IBLogic.GCG2_PLAN_YEN[131])             -- 128
IBLogic:GCG2ShowPicker()
local built = objects
IBLogic:GCG2ShowPicker()                    -- open already: builds nothing
add(built > 10 and objects == built)        -- true
add(IBLogic.gcg2Picking)                    -- true
add(#listeners)                             -- 4: three cards, Confirm
listeners[4]()                              -- Confirm with no card: nothing sent
add(#LuaCall.sent)                          -- 0
listeners[1]() ; listeners[3]() ; listeners[2]()   -- the last tap wins
add(IBLogic.gcg2Pick)                       -- 2
add(IBLogic.gcg2Cards[2].frame.color[1] == IBLogic.GCG2_PICKER.cardPicked[1])  -- true: picked card lit
listeners[4]()                              -- Confirm
add(LuaCall.sent[1][1] .. ':' .. LuaCall.sent[1][2].nMode)  -- 9610:2
listeners[4]()                              -- a second tap while saving sends nothing
listeners[1]()                              -- and a card tap changes nothing
add(#LuaCall.sent .. ':' .. IBLogic.gcg2Pick)   -- 1:2
LuaCall.tbCMD[9610](9610, {nRet = 1, nMode = 0})   -- refused: the panel stays, Confirm works again
add(IBLogic.gcg2Picking and not IBLogic.gcg2Sending)  -- true
timers[1]()                                 -- the 8 s fallback after a refusal changes nothing
listeners[4]()
tasks[42 * 65536 + 900] = 2
LuaCall.tbCMD[9610](9610, {nRet = 0, nMode = 2})
add(IBLogic.gcg2Picking)                    -- false
add(destroyed)                              -- 1: the panel is gone
add(simple[1])                              -- ui.gcg2_mode_set
add(IBLogic:GCG2Mode())                     -- 2
IBLogic:GCG2ShowPicker()                    -- a save with a mode: no panel
add(objects == built)                       -- true
-- Whale month claim only in Whale
tasks[42 * 65536 + 1000 + 3] = 202612
add(IBLogic:FreeMonthClaimed({Id = 3, Type = 0}))  -- false in Monthly
tasks[42 * 65536 + 900] = 3
add(IBLogic:FreeMonthClaimed({Id = 3, Type = 0}))  -- true
-- not in mode: Free to play shows 20903
tasks[42 * 65536 + 900] = 1
IBLogic:GCG2NotInMode()
add(simple[#simple])                        -- ui.Error.20903
-- title screen: a save with a mode goes on at once; one with none waits for the picker, then goes on
local wentOn = 0
add(IBLogic:GCG2HoldForPicker(function() wentOn = wentOn + 1 end))   -- false
tasks[42 * 65536 + 900] = 0
local before = #listeners
add(IBLogic:GCG2HoldForPicker(function() wentOn = wentOn + 1 end))   -- true
add(IBLogic.gcg2Picking and wentOn == 0)    -- true: the game waits
listeners[before + 3]() ; listeners[before + 4]()   -- Whale, Confirm
add(LuaCall.sent[#LuaCall.sent][2].nMode)   -- 3
tasks[42 * 65536 + 900] = 3
LuaCall.tbCMD[9610](9610, {nRet = 0, nMode = 3})
add(wentOn .. ':' .. tostring(IBLogic.gcg2Picking))   -- 1:false
return table.concat(out, ',')
'''
EXPECTED = ('0,1280,128,true,true,4,0,2,true,9610:2,1:2,true,false,1,ui.gcg2_mode_set,2,true,false,true,'
            'ui.Error.20903,false,true,true,3,1:false')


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
