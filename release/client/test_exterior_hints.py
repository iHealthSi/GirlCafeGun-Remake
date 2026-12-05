"""Mock test of patch_exterior_hints on the real UI_OutdoorSelect.lua.

replay(script, templates) loads UI_OutdoorSelect.lua with stub globals (any unknown global or member is a callable
stub), then draws one locked exterior twice with tbClass:UpdateSingleItem (the screen draws its list at open and at
every switch of the training view) and taps the lock button the way the engine does: every listener that the
button holds runs. It returns (listener count, messages shown) per template id.
The stock script keeps both listeners: two windows with "This Exterior is locked" and nothing else (the test
proves the old behavior). The patched script keeps one listener and shows how to get that exterior: Earth Coins
for Summer Island, Winter Resort and Christmas Resort, yen for the other seven, and the stock text for an id that
the table does not know.
run_bundle(built) reads UI_OutdoorSelect.lua from a built lua.u and checks that it holds the change.
Command: python test_exterior_hints.py <release APK or lua.u>
"""
from pathlib import Path
import sys

from lupa.lua53 import LuaRuntime

import patch_exterior_hints as g

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __newindex = function() end,
  __call = function() return stub end,
  __concat = function() return '' end,
})
setmetatable(_G, { __index = function() return stub end })
logged = {}
messages = {}
print = function(s) logged[#logged + 1] = s end
NAMES = { ['item.outdoor03'] = 'Winter Resort', ['item.outdoor04'] = 'Christmas Resort' }
TEXT = { ['UI_OutdoorSelect.Locked'] = 'This Exterior is locked' }
UIText = function(k) return TEXT[k] or k end
UI = { Register = function() local t = setmetatable({}, { __index = function() return stub end }); UI.class = t; return t end }
Game = setmetatable({
  NCafeManager = { Data = { GetItemByTemplate = function() return { Count = 0 } end } },
  MessageBox = { Simple = function(text) messages[#messages + 1] = text end },
  Localization = { Get = function(key) return NAMES[key] or key end },
}, { __index = function() return stub end })
'''

SCENARIO = r'''
local templates = ...
local c = UI.class
c.showTrainDetail = false
local out = {}
for _, id in ipairs(templates) do
  local listeners = {}
  local button = { gameObject = stub }
  button.onClick = {
    AddListener = function(_, fn) listeners[#listeners + 1] = fn end,
    RemoveAllListeners = function() for i = #listeners, 1, -1 do listeners[i] = nil end end,
  }
  c.GetComponent = function(_, sType) if sType == 'Button' then return button end return stub end
  c.Find = function() return stub end
  messages = {}
  local data = { Id = id, Name = 'outdoor02', Icon = 'icon' }
  c:UpdateSingleItem(stub, data)
  c:UpdateSingleItem(stub, data)
  local count = #listeners
  for _, fn in ipairs(listeners) do fn() end
  out[#out + 1] = count .. '|' .. table.concat(messages, '||')
end
return table.concat(out, '\30'), #logged
'''

LOCKED = 'This Exterior is locked'
IDS = [1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 72]
SHOP = '.\nBuy it in the Shop, tab "Ext. Setup": '

EXPECTED = {
    1000: LOCKED + SHOP + '860 Earth Coins.',
    1100: LOCKED + SHOP + '1500 Earth Coins.\nThe same pack also unlocks Christmas Resort.',
    1200: LOCKED + SHOP + '1500 Earth Coins.\nThe same pack also unlocks Winter Resort.',
    1300: LOCKED + SHOP + '60 yen.',
    1400: LOCKED + SHOP + '88 yen.',
    1500: LOCKED + SHOP + '60 yen.',
    1600: LOCKED + SHOP + '88 yen.',
    1700: LOCKED + SHOP + '88 yen.',
    1800: LOCKED + SHOP + '88 yen.',
    1900: LOCKED + SHOP + '88 yen.',
    72: LOCKED,
}


def replay(script, templates=IDS):
    """{template id: (listeners on the lock button, [messages])} and the number of log lines."""
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    text, logged = lua.execute(SCENARIO, lua.table_from(list(templates)))
    result = {}
    for template, line in zip(templates, text.split('\x1e')):
        count, _, messages = line.partition('|')
        result[template] = (int(count), messages.split('||') if messages else [])
    return result, logged


def run_script(stock):
    stock_result, logged = replay(stock)
    # Stock: two draws, two listeners, two identical windows, no hint.
    for template, (count, messages) in stock_result.items():
        assert (count, messages) == (2, [LOCKED, LOCKED]), (template, count, messages)
    assert logged == 0
    patched_script = g.lua_script('UI_OutdoorSelect.lua', stock)
    patched, logged = replay(patched_script)
    for template, text in EXPECTED.items():
        assert patched[template] == (1, [text]), (template, patched[template])
    assert logged == 0
    assert sorted(g.HINTS) == IDS[:-1]
    again = g.lua_script('UI_OutdoorSelect.lua', stock)
    assert again == patched_script
    try:
        g.lua_script('UI_OutdoorSelect.lua', patched_script)
    except AssertionError as error:
        assert 'already patched' in str(error), error
    else:
        raise AssertionError('a second run was accepted')
    return {'stockWindowsPerTap': len(stock_result[1000][1]), 'patchedWindowsPerTap': len(patched[1000][1]),
            'summerIsland': patched[1000][1][0], 'cherryLandscape': patched[1300][1][0],
            'unknownKeepsStock': patched[72][1][0] == LOCKED}


def script_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    obj = next(o for o in objects if o.get('name') == 'UI_OutdoorSelect.lua')
    return raw[obj['script_start']:obj['script_start'] + obj['script_length']]


def run_bundle(built):
    script = script_from_bundle(built).decode('utf8')
    assert 'function tbClass:ExteriorLockHint(' in script and g.LOCK_NEW in script, \
        'UI_OutdoorSelect.lua lacks the exterior hint change'
    patched, logged = replay(script)
    for template, text in EXPECTED.items():
        assert patched[template] == (1, [text]), (template, patched[template])
    assert logged == 0
    return True


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    print(run_script(script_from_bundle(source)))
