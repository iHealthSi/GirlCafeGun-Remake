"""Mock test of patch_no_friend_prompt on the real UI_MissionSuccess.lua.

replay(script) loads UI_MissionSuccess.lua with stub globals (any unknown global is a callable stub) and calls
ShowAddFriendPanel with helper data present and the helper not a friend, then presses the panel's button if
one was wired. The stock script must show Panel/FriendMessage and send Friend_Add (the test proves the old
behavior); the patched script must do neither.
run_bundle(built) reads UI_MissionSuccess.lua from a built lua.u and checks that it holds the change.
Command: python test_no_friend_prompt.py <release APK or lua.u>
"""
from pathlib import Path
import sys

from lupa.lua53 import LuaRuntime

import patch_no_friend_prompt as g

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __call = function() return stub end,
  __concat = function() return '' end,
})
setmetatable(_G, { __index = function() return stub end })
shown, sent, clicks = false, {}, {}
UI = { Register = function() local t = {}; UI.class = t; return t end, IsOpen = function() return false end }
Game = {
  AssistData = {
    HasData = function() return true end,
    GetRoleId = function() return 9001 end,
    GetName = function() return 'Riku' end,
    GetData = function() return { MainCharacterCard = { D = 4 }, headframeId = 1 } end,
  },
  LuaUtils = { LoadSprite = function() return stub end },
  Timer = { Add = function() return 1 end, Delete = function() end },
}
FriendLogic = { IsFriend = function() return false end }
LuaCall = { Friend_Add = 84, CallServer = function(_, cmd, tb) sent[#sent + 1] = { cmd = cmd, tb = tb } end }
me = { id = 1 }
'''

SCENARIO = r'''
local c = UI.class
c.AddF = { SetActive = function(_, v) shown = v end }
c.GetComponent = function() return stub end
c.Find = function() return stub end
c.OnClick = function(_, path, fn) clicks[#clicks + 1] = fn end
c:ShowAddFriendPanel()
for _, fn in ipairs(clicks) do fn() end
return shown, #sent, (sent[1] or {}).cmd
'''


def replay(script):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    return tuple(lua.execute(SCENARIO))


def run_script(stock):
    stock_result = replay(stock)
    assert stock_result == (True, 1, 84), stock_result
    patched = replay(g.lua_script('UI_MissionSuccess.lua', stock))
    assert patched == (False, 0, None), patched
    return {'stockPanelShown': stock_result[0], 'stockFriendAddSent': stock_result[1],
            'patchedPanelShown': patched[0], 'patchedFriendAddSent': patched[1]}


def script_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    obj = next(o for o in objects if o.get('name') == 'UI_MissionSuccess.lua')
    return raw[obj['script_start']:obj['script_start'] + obj['script_length']]


def run_bundle(built):
    script = script_from_bundle(built).decode('utf8')
    assert g.HEAD_NEW in script, 'UI_MissionSuccess.lua lacks the friend-prompt change'
    assert replay(script) == (False, 0, None)
    return True


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    print(run_script(script_from_bundle(source)))
