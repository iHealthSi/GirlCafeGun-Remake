"""Mock test of patch_dress_labels on the real UI_GirlClothes.lua.

replay(script, widths) loads UI_GirlClothes.lua with stub globals (any unknown global or member is a callable
stub) and runs tbClass:OnInit. The two checkbox labels and their icons are fakes with the prefab's boxes
(ui/ui_girlclothes_prefab.u: ToggleFight Label 104 x 40 at (-32, -8), Img at (46, -8); ToggleGirl Label 95 wide
at (25, 0), Img at (29, -5)); a fake Text measures its text with the widths given (font FZZCHJW at size 24,
measured from the game font: "Combat Outfit" 143, "Main Girl" 93).
The stock script leaves both boxes as they are (the test proves the old behavior: 143 > 104, so the label shows
one line); the patched script widens the Combat label to its text, keeps its left edge, moves the gun icon by
the same amount, and leaves the Main Girl label (93 + 2 <= 95) as it is. A missing icon or a failing measure
leaves the boxes as they are and raises nothing.
run_bundle(built) reads UI_GirlClothes.lua from a built lua.u and checks that it holds the change.
Command: python test_dress_labels.py <release APK or lua.u>
"""
from pathlib import Path
import sys

from lupa.lua53 import LuaRuntime

import patch_dress_labels as g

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
print = function(s) logged[#logged + 1] = s end
U3D = setmetatable({ Vector2 = function(x, y) return { x = x, y = y } end }, { __index = function() return stub end })
TEXT = { ['UI_GirlClothes.Clothes'] = 'Combat Outfit', ['UI_Girl.Signboard'] = 'Main Girl' }
UIText = function(k) return TEXT[k] or k end
UI = { Register = function() local t = setmetatable({}, { __index = function() return stub end }); UI.class = t; return t end }
Game = setmetatable({ Live2DMgr = { TotalTime = 1 } }, { __index = function() return stub end })
'''

SCENARIO = r'''
local widths, mode = ...
local function rect(w, h, x, y) return { sizeDelta = { x = w, y = h }, anchoredPosition = { x = x, y = y } } end
local function text()
  return setmetatable({ text = '' }, { __index = function(t, k)
    if k == 'preferredWidth' then
      if mode == 'measure-fails' then error('no preferredWidth') end
      return widths[rawget(t, 'text')] or 0
    end
  end })
end
local parts = {
  ['Text:Panel/ToggleFight/Label'] = text(),
  ['RectTransform:Panel/ToggleFight/Label'] = rect(104, 40, -32, -8),
  ['RectTransform:Panel/ToggleFight/Img'] = rect(58, 30, 46, -8),
  ['Text:Panel/ToggleGirl/Label'] = text(),
  ['RectTransform:Panel/ToggleGirl/Label'] = rect(95, 0, 25, 0),
  ['RectTransform:Panel/ToggleGirl/Img'] = rect(42, 48, 29, -5),
}
if mode == 'no-icon' then parts['RectTransform:Panel/ToggleFight/Img'] = nil end
local c = UI.class
c.GetComponent = function(_, sType, sPath)
  local key = sType .. ':' .. tostring(sPath)
  if parts[key] ~= nil then return parts[key] end
  if key == 'RectTransform:Panel/ToggleFight/Img' then return nil end
  return stub
end
c.Find = function() return stub end
c.OnClick = function() end
c:OnInit()
local f, fi, gl, gi = parts['RectTransform:Panel/ToggleFight/Label'], parts['RectTransform:Panel/ToggleFight/Img'] or rect(0, 0, 46, -8),
  parts['RectTransform:Panel/ToggleGirl/Label'], parts['RectTransform:Panel/ToggleGirl/Img']
return f.sizeDelta.x, f.sizeDelta.y, f.anchoredPosition.x, f.anchoredPosition.y, fi.anchoredPosition.x,
  gl.sizeDelta.x, gl.anchoredPosition.x, gi.anchoredPosition.x, #logged
'''

WIDTHS = {'Combat Outfit': 143, 'Main Girl': 93}
UNCHANGED = (104, 40, -32, -8, 46, 95, 25, 29)


def replay(script, widths=WIDTHS, mode='normal'):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    return tuple(lua.execute(SCENARIO, lua.table_from(widths), mode))


def run_script(stock):
    stock_result = replay(stock)
    assert stock_result[:8] == UNCHANGED, stock_result
    patched_script = g.lua_script('UI_GirlClothes.lua', stock)
    patched = replay(patched_script)
    # 143 + 2 - 104 = 41: box 145 wide, centre right by 20.5 (left edge stays at -84), gun icon right by 41.
    assert patched == (145, 40, -11.5, -8, 87, 95, 25, 29, 0), patched
    assert patched[2] - patched[0] / 2 == -32 - 104 / 2
    longer = replay(patched_script, {'Combat Outfit': 143, 'Main Girl': 110})
    assert longer[5:8] == (112, 33.5, 46), longer  # the Main Girl box grows the same way when its text is wider
    no_icon = replay(patched_script, mode='no-icon')
    assert no_icon[:4] == UNCHANGED[:4] and no_icon[8] == 0, no_icon
    failing = replay(patched_script, mode='measure-fails')
    assert failing[:8] == UNCHANGED and failing[8] == 2, failing  # one log line per label, the screen as before
    again = g.lua_script('UI_GirlClothes.lua', stock)
    assert again == patched_script
    try:
        g.lua_script('UI_GirlClothes.lua', patched_script)
    except AssertionError as error:
        assert 'already patched' in str(error), error
    else:
        raise AssertionError('a second run was accepted')
    return {'stockCombatBox': stock_result[0], 'patchedCombatBox': patched[0], 'patchedGunIconX': patched[4],
            'mainGirlBoxUnchanged': patched[5] == 95, 'missingIconLeavesScreen': True, 'failingMeasureLogged': True}


def script_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    obj = next(o for o in objects if o.get('name') == 'UI_GirlClothes.lua')
    return raw[obj['script_start']:obj['script_start'] + obj['script_length']]


def run_bundle(built):
    script = script_from_bundle(built).decode('utf8')
    assert 'function tbClass:OfflineFitToggleLabel(' in script and g.CALLS in script, \
        'UI_GirlClothes.lua lacks the dress-label change'
    assert replay(script) == (145, 40, -11.5, -8, 87, 95, 25, 29, 0)
    return True


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    print(run_script(script_from_bundle(source)))
