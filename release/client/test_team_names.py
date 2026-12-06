"""Mock test of patch_team_names on the real UI_Formation.lua (DoChangeName and ChangeSpTeamName, as the script holds
them).

The server saves a team without a name with the title "" (card gcg2#195). The mock game returns the saved name as the
C# EquipSolution.Name does: "" for such a team, nil for a team with no record. Stock: the button text becomes "" (the
blank names of the screenshots of 2026-12-06). Patched: the default "Team N", the mode's own name in slot 7, and a
name the player typed stays.

Command: python test_team_names.py <release APK or lua.u>
"""
from pathlib import Path
import sys

from lupa.lua53 import LuaRuntime

import patch_team_names as g

HARNESS = r'''
view = {}
SAVED = {}
local function Button(texts)
  local function Text(path) texts[path] = texts[path] or {}; return { GetComponent = function() return texts[path] end } end
  return { transform = { Find = function(_, path) return Text(path) end } }
end
function Screen()
  local s = setmetatable({ TeamBtnList = {}, TEXTS = {}, nTeamId = 1, nLevelTeamId = 4003, LevelTeamName = 'Psionic' },
                         { __index = view })
  for i = 1, 7 do s.TEXTS[i] = {}; s.TeamBtnList[i] = Button(s.TEXTS[i]) end
  return s
end
Game = {
  Localization = { Get = function() return 'Team %d' end },
  EquipManager = { GetEquipSolution = function(id) if SAVED[id] ~= nil then return { Name = SAVED[id] } end end },
}
-- the text of button i (the normal text; the check mark text is set to the same)
function Shown(s, i)
  local a, b = s.TEXTS[i]['Background/Text'], s.TEXTS[i]['Background/Checkmark/Text']
  assert(a == nil or b == nil or a.text == b.text, 'both texts equal')
  return a and a.text or '<unset>'
end
function SpShown(s, i)
  local a = s.TEXTS[i]['Team/TeamToggleGroupSp/Team' .. i .. '/Background/Text']
  return a and a.text or '<unset>'
end
'''

CASES = r'''
SAVED = { [1] = 'Initial Formation', [2] = '', [3] = 'My team', [4] = '', [6] = '', [4003] = '', [4005] = 'Raid team' }
local out = {}
-- the list: DoChangeName(nil, i) for the buttons 1-6 (team 5 has no record), as OnOpen does
local s = Screen()
for i = 1, 6 do s:DoChangeName(nil, i) end
for i = 1, 6 do out[#out + 1] = Shown(s, i) end
-- the screen of the selected team: Update passes the team's own name (self.solution.Name)
s = Screen(); s.nTeamId = 2; s:DoChangeName('')
out[#out + 1] = Shown(s, 2)
s = Screen(); s.nTeamId = 3; s:DoChangeName('My team')
out[#out + 1] = Shown(s, 3)
-- slot 7: the stage's own team with no name shows the stage name; a team the player renamed shows that name
s = Screen(); s.nTeamId = 4003; s:DoChangeName('')
out[#out + 1] = Shown(s, 7)
s = Screen(); s.nLevelTeamId = 4005; s.nTeamId = 4005; s:DoChangeName('Raid team')
out[#out + 1] = Shown(s, 7)
s = Screen(); s.nLevelTeamId = 4005; s:DoChangeName(nil, 7)
out[#out + 1] = Shown(s, 7)
-- the special team tabs (ChangeSpTeamName): an empty name counts as no name
SAVED = { [4201] = '', [4202] = 'Named' }
s = Screen()
local texts = {}
s.Find = function(_, path) return { GetComponent = function() local t = texts[path] or {}; texts[path] = t; return t end } end
s:ChangeSpTeamName(nil, 1, 4200)
s:ChangeSpTeamName(nil, 2, 4200)
local sp1 = texts['Team/TeamToggleGroupSp/Team1/Background/Text'].text
local sp2 = texts['Team/TeamToggleGroupSp/Team2/Background/Text'].text
out[#out + 1] = sp1
out[#out + 1] = sp2
return table.concat(out, '|')
'''

PATCHED = ('Initial Formation|Team 2|My team|Team 4|Team 5|Team 6|Team 2|My team|Psionic|Raid team|Raid team|'
           'Team 1|Named')


def segments(script):
    """DoChangeName and ChangeSpTeamName as the script text holds them (complete functions)."""
    t = script.decode('utf8') if isinstance(script, bytes) else script
    out = ''
    for head, tail in (('function view:DoChangeName(', '\nfunction view:NotifyIsReturn()'),
                       ('function view:ChangeSpTeamName(', '\nfunction view:UpdateBuffRed()')):
        start = t.index(head)
        end = t.index(tail, start)
        out += t[start:end] + '\n'
    return out


def replay(script):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(segments(script))
    return lua.execute(CASES)


def run_script(stock):
    """stock: the released UI_Formation.lua (bytes) -> proof dict."""
    before = replay(stock)
    after = replay(g.lua_script('UI_Formation.lua', stock))
    # Stock: the saved "" wins over the default name (blank buttons); patched: default names, the mode's name, the
    # typed names stay.
    assert before.split('|')[:6] == ['Initial Formation', '', 'My team', '', 'Team 5', ''], before
    assert after == PATCHED, after
    return {'stockBlankNames': before.split('|')[:6], 'patchedNames': after.split('|')}


def run_bundle(built):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(built))
    _, objects = asset_tools.serialized_objects(raw)
    script = None
    for obj in objects:
        if obj.get('name') == 'UI_Formation.lua':
            script = raw[obj['script_start']:obj['script_start'] + obj['script_length']]
    assert script is not None
    t = script.decode('utf8')
    assert g.MARK in t, 'UI_Formation.lua lacks the team names fix'
    after = replay(script)
    assert after == PATCHED, after
    return {'patchedNames': after.split('|')}


if __name__ == '__main__':
    import json
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(source))
    _, objects = asset_tools.serialized_objects(raw)
    stock = [raw[o['script_start']:o['script_start'] + o['script_length']] for o in objects
             if o.get('name') == 'UI_Formation.lua'][0]
    print(json.dumps(run_script(stock), indent=1))
