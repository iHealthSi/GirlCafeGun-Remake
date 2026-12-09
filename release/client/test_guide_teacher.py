"""Mock test of patch_guide_teacher on the real UI_Guide.lua.

UI_Guide.UpdateLive2dShow runs under lupa with stubs: a Live2D model that records offsetCamera, a root RectTransform
of a given width, and the No.7 config of the first Back Cover Ops guide step (TxtPos [350, 275], teacher 102-1).
- 16:9 (canvas 1280 wide): the patched x is the stock x, 350 - 640 = -290.
- 19.5:9 (canvas 1560 wide, the S24+): the patched x is (350 / 1560 - 0.5) * 1280, about -353, which
  Utils.GetLocalScreenPosition (x * Screen.width / 1280) turns into the box's left edge; stock keeps -290.
- no RectTransform: the patched x falls back to the stock value.
run_bundle(built) runs the same cases on the UI_Guide.lua of a built lua.u.
Command: python test_guide_teacher.py <release APK or lua.u>
"""
from pathlib import Path
import sys

from lupa.lua53 import LuaRuntime

import patch_guide_teacher as g

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __newindex = function() end,
  __call = function() return stub end,
})
setmetatable(_G, { __index = function() return stub end })
local function stubbed(t) return setmetatable(t, { __index = function() return stub end }) end
UI = stubbed({ Register = function(name) local t = {}; UI_CLASS = t; return t end,
  GetLive2DOrder = function() return 1 end })
U3D = stubbed({ Vector3 = function(x, y, z) return { x = x, y = y, z = z } end })
Game = stubbed({ Live2DConfig = stubbed({ GetUIPos = function()
  return { scale = 9.2, offset = { x = -331, y = -19, z = 0 } } end }) })
'''

RUN = r'''
return function(width)
  local ui = UI_CLASS
  local model = { LoadAnimatorController = function() end, SetIdelType = function() end,
    Play = function() end, SetOrderInLayer = function() end, PlaySoundWithRelativePath = function() end }
  ui.tbStep = { [1] = { TxtPos = { x = 350, y = 275 }, L2DConfig = { "102", "1", "Mgirl102_fangsong" }, Sound = "" } }
  ui.nStepId = 1
  ui.GetPath = function() return nil end
  if width then
    ui.pRoot = { GetComponent = function(_, kind)
      assert(kind == "RectTransform")
      return { rect = { width = width } }
    end }
  else
    ui.pRoot = { GetComponent = function() return nil end }
  end
  ui:UpdateLive2dShow(ui.tbStep[1], model)
  return model.offsetCamera.x
end
'''


def teacher_x(script: str, width):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(script)
    return lua.execute(RUN)(width)


def run_cases(stock: str, patched: str) -> dict:
    assert g.MARK in patched and g.MARK not in stock
    results = {}
    for label, width in (("canvas1280", 1280), ("canvas1560", 1560), ("noRect", None)):
        before = teacher_x(stock, width)
        after = teacher_x(patched, width)
        results[label] = {"stock": before, "patched": after}
        assert before == -290, (label, before)
    assert results["canvas1280"]["patched"] == -290
    assert results["noRect"]["patched"] == -290
    expected = (350 / 1560 - 0.5) * 1280
    assert abs(results["canvas1560"]["patched"] - expected) < 1e-9, results
    # On screen (x * width / 1280 + width / 2) she now stands at the box's left edge, 350 canvas units in.
    share = results["canvas1560"]["patched"] / 1280 + 0.5
    assert abs(share * 1560 - 350) < 1e-6, share
    return results


def scripts_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    out = {}
    for obj in objects:
        if obj.get("name") in g.LUA_NAMES:
            out[obj["name"]] = raw[obj["script_start"]:obj["script_start"] + obj["script_length"]]
    assert set(out) == g.LUA_NAMES, sorted(out)
    return out


def run_script(stock_scripts) -> dict:
    stock = stock_scripts["UI_Guide.lua"].decode("utf8")
    patched = g.lua_script("UI_Guide.lua", stock_scripts["UI_Guide.lua"]).decode("utf8")
    return run_cases(stock, patched)


def run_bundle(built, source=None):
    patched = scripts_from_bundle(built)["UI_Guide.lua"].decode("utf8")
    assert g.MARK in patched, "UI_Guide.lua lacks the guide teacher patch"
    if source is None:
        stock = patched.replace(g.NEW, g.OLD, 1)
    else:
        stock = scripts_from_bundle(source)["UI_Guide.lua"].decode("utf8")
    return run_cases(stock, patched)


if __name__ == "__main__":
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read("assets/lua.u") if path.endswith(".apk") else Path(path).read_bytes()
    for key, value in run_script(scripts_from_bundle(source)).items():
        print(key, "=", value)
