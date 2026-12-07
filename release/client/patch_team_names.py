"""Team screen: a team with an empty saved name shows its default name ("Team 2"), not a blank button.

Alex 2026-12-06 (card gcg2#195): on the team screen the names of teams 2, 3, 4 and 6 were blank; only "Initial
Formation" (team 1) and "Team 5" showed. The special slot of other modes (Bounty, Club, Challenge) was blank too.

Cause: the server sends every saved team with a title (formation.title, protobuf field 3), and a team the player saved
without a name has the title "" (save of 2026-12-06: team 1 "Initial Formation", teams 2, 3, 4, 6 and every special
team ""). UI_Formation:DoChangeName takes `Game.EquipManager.GetEquipSolution(id).Name` as the name whenever it is not
nil. In Lua "" is not nil, so the text becomes "" and the button shows nothing. Team 5 has no saved record, its Name is
nil, and the default text "Team 5" (ui.UI_Formation.group) shows. ChangeSpTeamName (the special team tabs of the
Remake and war chess modes) has the same test.

Fix: an empty name counts as no name, at the entry of both functions (a name passed in) and in the lookup of the
saved name. Then the default "Team N" shows for teams 1-6, and the slot 7 of a mode shows its own name
(self.LevelTeamName). A team the player renamed keeps its name.
"""

LUA_NAMES = {'UI_Formation.lua'}

MARK = '-- gcg2 team names'

DO_HEAD = 'function view:DoChangeName(szMapName, nIdx)\n'
DO_HEAD_NEW = DO_HEAD + "\tif szMapName == '' then szMapName = nil end " + MARK + '\n'
SP_HEAD = 'function view:ChangeSpTeamName(szMapName,nIdx, teamId)\n'
SP_HEAD_NEW = SP_HEAD + "\tif szMapName == '' then szMapName = nil end " + MARK + '\n'

# The saved name, in DoChangeName and in ChangeSpTeamName. The text after each block tells them apart.
DO_LOOKUP = (
    '\t\tif getSolution and getSolution.Name then\n'
    '\t\t\tszMapName = getSolution.Name\n'
    '\t\t\tstrNum = ""\n'
    '\t\tend\n'
    '\tend\n'
    '\n'
    '\tlocal textCheck = self.TeamBtnList[nShowIdx]')
DO_LOOKUP_NEW = DO_LOOKUP.replace(
    'if getSolution and getSolution.Name then',
    "if getSolution and getSolution.Name and getSolution.Name ~= '' then " + MARK)
SP_LOOKUP = (
    '\t\tif getSolution and getSolution.Name then\n'
    '\t\t\tszMapName = getSolution.Name\n'
    '\t\t\tstrNum = ""\n'
    '\t\tend\n'
    '\tend\n'
    "\tlocal textCheck = self:Find('Team/TeamToggleGroupSp/Team'")
SP_LOOKUP_NEW = SP_LOOKUP.replace(
    'if getSolution and getSolution.Name then',
    "if getSolution and getSolution.Name and getSolution.Name ~= '' then " + MARK)


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    assert MARK not in text, name + ' already holds the team names fix'
    text = replace_one(text, DO_HEAD, DO_HEAD_NEW)
    text = replace_one(text, SP_HEAD, SP_HEAD_NEW)
    text = replace_one(text, DO_LOOKUP, DO_LOOKUP_NEW)
    text = replace_one(text, SP_LOOKUP, SP_LOOKUP_NEW)
    return text.encode('utf8')
