"""The two summer beach events (SwimwearLogic.lua, tower 2; AbsorbPeakLogic.lua, tower 6): the last story scene
waits for both paths, and the "Overall strategy progression" bar follows each clear.

Story order. Each event has two paths of five fights (ACT1 and ACT2, level ids 12-16 and 7-11) with two story
scenes on each path (EP2/EP3 on ACT1, EP4/EP5 on ACT2; EP1 opens both). EP6 (level 6) lists both path ends as
its PreLevelId ([11,16]) with AllPrePassUnlock 0, "one of them is enough": a player who clears ACT1-5 sees EP6
before EP4 and EP5 (the phone log of 2026-12-08 played levels 1,12,13,4,14,15,5,16,6 and only then 7,8,2,...).
The loader now sets AllPrePassUnlock 1 for a story level (LevelType 2) with more than one PreLevelId: such a
story opens when every path before it is cleared. In both tables that is level 6 only. CanEneterSwimwear (tap)
and the node screen (lock icon, grey name, the lines in front of it) read the same field, so both follow.

Progression bar. The bar and its event buff (skill level = the percentage, SwimwearLogic:GetSwimwearEquipSkill,
applied to each fight in Activity.lua) use the score the server last sent with LuaCall 53 (event open) or 61
(reward page). Nothing asks again after a fight, so the bar stood still until the event was opened again.
OnPassTower now sends 61 (Activities_GetSwimwearServerScore), as the reward page does; the reply raises the
kept score and refreshes the open screen (OnGetSwimwearServerScore). The server half (an offline target of
30000, the last personal award, instead of 2000000000) is in the server's event tower code, card gcg2#200.
"""

LUA_NAMES = {'SwimwearLogic.lua', 'AbsorbPeakLogic.lua'}
MARK = '-- offline (gcg2#200):'

GATE_ANCHOR = "tb.PreLevelId = ActivitiesConfig:Str2Table(tbRow['PreLevelId'])"
GATE_LINE = (
    "            if tb.LevelType == 2 and #tb.PreLevelId > 1 then tb.AllPrePassUnlock = 1 end "
    + MARK + " a story scene opens after every path before it\n"
)

PASS_OLD = 'function tbLogic:OnPassTower( tbParam )\n'
PASS_NEW = (
    PASS_OLD
    + '    self:GetSwimwearServerScore() ' + MARK + ' the progression bar and its event buff follow the new score\n'
)


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    assert MARK not in text, name
    assert text.count(GATE_ANCHOR) == 1, name
    start = text.index(GATE_ANCHOR)
    end = text.index('\n', start) + 1
    text = text[:end] + GATE_LINE + text[end:]
    text = replace_one(text, PASS_OLD, PASS_NEW)
    assert 'function tbLogic:GetSwimwearServerScore(' in text, name
    return text.encode('utf8')
