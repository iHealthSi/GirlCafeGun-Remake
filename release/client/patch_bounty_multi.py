"""Bounty Continuous Fight: one fight pays several clears (house rule of this build, card gcg2#123).

Stock Continuous Fight (UI_ConFightBox) on a bounty level replays the fight until the count, the vigour or the
keys run out: the best way to farm was to leave the game on auto for hours. With this recipe the box's count
(N, "N times", or the most the vigour allows) goes to the server with the Join call (LuaCall 50, nTimes). The
server caps N by the vigour and the keys, answers it in tbData.nTimes, and the one fight that follows costs N
times the vigour (and N keys on a closed day) and pays N clears. The client no longer loops a bounty fight.

ActivitiesLogic.lua edits:
- CanConFight: Bounty is no longer a looping mode, so the fight, the pause screen and the result screen behave
  as for one fight. Every other mode keeps the stock loop.
- Join sends nTimes (BountyRunTimes: the box's count while Continuous Fight is chosen, else 1) and ends the
  Continuous Fight choice, so the "Again" button of the result and failure screens is one clear: those screens
  check and show the vigour and the key of one clear.
- JoinRsp keeps the count the server answered; Pass repeats it (the server needs it only after a reconnect);
  UseEventKeySuccess counts that many keys as used.

Armed Survey Multi-Clear Fight (card gcg2#207): the same rule for the armed survey events (CoopClient, activity type
17; Frost Camp is events 3 and 8). On a normal stage (LevelType 0 with a Power cost) the box's count goes to the
server with Enter (LuaCall 336, nTimes); the server caps it by the Power, answers it in tbData.nTimes, and the one
fight costs and pays that many clears (server/src/game-data/named-tower-data.ts coopMultiClear).
- ActivitiesLogic.lua CanConFight: CoopClient is no longer a looping mode either.
- CoopClientEvent.lua EnterTower sends nTimes = ActivitiesLogic:BountyRunTimes(): the count is used once, so
  "Again" is one clear.

UI_ConFightBox.lua: bounty_multi_box.lua is appended. On a bounty level and an armed survey normal stage the box
reads as a clear picker: title "Multi-Clear Fight", the header line "Power <cost of the chosen clears> / <Power owned>", "Max: N clears" (the
most the energy and keys allow, capped at the server's 99) or "Choose clears" with the count field, and the
button "Fight xN". The line follows every change of choice, count or energy. A tower open puts the stock texts
back (the box object is reused).
"""
from pathlib import Path

BOX_NAME = 'UI_ConFightBox.lua'
BOX_MODULE = Path(__file__).with_name('bounty_multi_box.lua')
COOP_NAME = 'CoopClientEvent.lua'
LUA_NAMES = {'ActivitiesLogic.lua', BOX_NAME, COOP_NAME}

# CoopMulti: an armed survey fight is not replayed either; one fight pays nTimes clears.
COOP_LOOP_OLD = '        or nType == ActivitiesLogic.ActivityType.CoopClient\n'
COOP_ENTER_OLD = ('    LuaCall:CallServer(LuaCall.CoopClient_EnterTower, {nType = self.ActivityType, nId = nId, '
                  'nLevelId = tbLevelConfig.LevelId,  nFormationId = me.currentEquipSolutionId})\n')
COOP_ENTER_NEW = ('    -- CoopMulti: nTimes = the Continuous Fight box count (used once, so "Again" is one clear).\n'
                  '    LuaCall:CallServer(LuaCall.CoopClient_EnterTower, {nType = self.ActivityType, nId = nId, '
                  'nLevelId = tbLevelConfig.LevelId,  nFormationId = me.currentEquipSolutionId, '
                  'nTimes = ActivitiesLogic:BountyRunTimes()})\n')

CAN_CON_FIGHT_OLD = (
    'function tbLogic:CanConFight(nType, levelConfig)\n'
    '    if nType == ActivitiesLogic.ActivityType.Bounty\n'
    '\t\tor nType == ActivitiesLogic.ActivityType.SmallTower\n'
)
CAN_CON_FIGHT_NEW = (
    'function tbLogic:CanConFight(nType, levelConfig)\n'
    '    -- BountyMulti: a bounty fight is never replayed; one fight pays nTimes clears.\n'
    '    if nType == ActivitiesLogic.ActivityType.SmallTower\n'
)
KEY_USED_OLD = '        self.UseEventKeyCount = self.UseEventKeyCount - 1\n'
KEY_USED_NEW = ('        self.UseEventKeyCount = math.max(0, self.UseEventKeyCount - '
                '((self.tbJoinActivityData and self.tbJoinActivityData.nTimes) or 1))\n')
JOIN_FUNCTION = 'function tbLogic:Join( nActivityId, nDiff , bRestartGame)\n'
RUN_TIMES = (
    '-- BountyMulti: how many clears the next bounty fight pays (the Continuous Fight box count).\n'
    '-- The count is used once: "Again" on the result screen is one clear, as its cost and key text say.\n'
    'function tbLogic:BountyRunTimes()\n'
    '    local nTimes = 1\n'
    '    if self.bConFight and (tonumber(self.nConFightAmount) or 0) > 1 then\n'
    '        nTimes = math.floor(self.nConFightAmount)\n'
    '    end\n'
    '    self.bConFight = false\n'
    '    return nTimes\n'
    'end\n\n'
)
JOIN_CALL_OLD = ('    LuaCall:CallServer(LuaCall.Activities_Jion, {id = nActivityId, diff = nDiff, '
                 'nFormationId = me.currentEquipSolutionId, key = self.EventKeyType})\n')
JOIN_CALL_NEW = ('    LuaCall:CallServer(LuaCall.Activities_Jion, {id = nActivityId, diff = nDiff, '
                 'nFormationId = me.currentEquipSolutionId, key = self.EventKeyType, '
                 'nTimes = self:BountyRunTimes()})\n')
JOIN_DATA_OLD = '        self.tbJoinActivityData = {nActivityId = nId, nDiff = nDiff};\n'
JOIN_DATA_NEW = ('        self.tbJoinActivityData = {nActivityId = nId, nDiff = nDiff, '
                 'nTimes = tonumber(tbParam.tbData.nTimes) or 1};\n')
PASS_KEY_OLD = '    key = self.EventKeyType};\n'
PASS_KEY_NEW = '    key = self.EventKeyType, nTimes = self.tbJoinActivityData.nTimes};\n'


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    if name == BOX_NAME:
        assert 'BountyMulti' not in text, 'UI_ConFightBox.lua is already patched'
        assert text.count('function tbClass.UpdateEnergy()') == 1 and text.count('function tbClass:OnOpen(') == 1
        return (text.rstrip('\n') + '\n' + BOX_MODULE.read_text(encoding='utf8')).encode('utf8')
    if name == COOP_NAME:
        return replace_one(text, COOP_ENTER_OLD, COOP_ENTER_NEW).encode('utf8')
    text = replace_one(text, CAN_CON_FIGHT_OLD, CAN_CON_FIGHT_NEW)
    text = replace_one(text, COOP_LOOP_OLD, '')
    text = replace_one(text, KEY_USED_OLD, KEY_USED_NEW)
    text = replace_one(text, JOIN_FUNCTION, RUN_TIMES + JOIN_FUNCTION)
    text = replace_one(text, JOIN_CALL_OLD, JOIN_CALL_NEW)
    text = replace_one(text, JOIN_DATA_OLD, JOIN_DATA_NEW)
    text = replace_one(text, PASS_KEY_OLD, PASS_KEY_NEW)
    return text.encode('utf8')
