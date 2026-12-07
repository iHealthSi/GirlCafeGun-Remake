"""Online events tile (Attack menu, top right): a weekly rotation of the co-op online events, played solo.

The tile (UI_FightMode BtnCoop2, UpdateOnlineShow) opens the OnlineActivities.txt event whose dates hold today.
Every row ended by 2022-04-28, so the tile stayed locked. The table has 12 rows of 4 kinds: 3P9C co-op events
(rows 1, 3, 4), Eating Chicken (2, 7) and Team Battle (5, 6, 8, 10, 12), both player versus player, and the
Rescue Operation 3P3C co-op events (9, 11).

This recipe:
- OnlineActivities.lua: online_events.lua is appended. One co-op row is open each week, in turn (ROTATION, Monday
  04:00 UTC+8 to the next Monday, all day: no HHMM windows); every other row is closed. GetAllActivities,
  CheckTime, IsOpen and GetOpenTime rewrite the loaded dates first (OnlineEvents.Apply). EnterPvpActivity, the
  tile's tap with one open event, also opens a 3P9C event (the stock call opens only types 2, 3 and 4). The
  tile's own 4-12 lock (UI_UnlockPvp) stays.
- UI_CoopEventInfo.lua (3P9C) and UI_CoopEventInfoSP2.lua (Rescue Operation): Create Team becomes "Solo": the
  Coordinated Attack solo mode (CoopSolo.Start with the event screen as the way back); Quick Match and the
  Public toggle are hidden. The 3P9C story node's LuaCall 260 carries bOnline = 1: the server's 260 also
  serves the joint events' cartoon nodes (UI_CoopEventInfoSP), which send no flag.
- PvP events stay out of the rotation: their opponents were other players, and no Lua bot exists
  (.local/online-events/research-client.md section 3).

Needs --coop-solo (CoopSolo, the solo strength rows 904, 907 and 1001 of setting.u). The server must serve the
same rotation (server/src/game-data/online-events-data.ts: ROTATION and FIRST_WEEK equal to the ones here).
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODULE = HERE / 'online_events.lua'

LUA_NAMES = {'OnlineActivities.lua', 'UI_CoopEventInfo.lua', 'UI_CoopEventInfoSP2.lua'}

# OnlineActivities.txt ids of the co-op events in play order: Darwin 2019 (3P9C, WZKC), White Holiday (3P9C),
# Darwin 2020 (3P9C, WZKC2), Rescue Operation 1 and 2 (3P3C).
ROTATION = (1, 3, 4, 9, 11)
# Their mission pages (OnlineActivities.txt Param[1], ActivityList.txt ids), in ROTATION order. online_events.lua
# OpenPage reads the id from the row; the server lists the same ids in OPEN_EVENT_PAGES (test_online_events.py).
ONLINE_PAGES = (42, 51, 77, 228, 265)
# Week number (OnlineEvents.WeekOf) of Monday 2026-11-30 04:00 UTC+8: row 1 opens that week.
FIRST_WEEK = 2970

STORY_OLD = 'LuaCall:CallServer(LuaCall.ApplyCompleteCoopEvent, {idx = self.curIdx}, 0)'
STORY_NEW = 'LuaCall:CallServer(LuaCall.ApplyCompleteCoopEvent, {idx = self.curIdx, bOnline = 1}, 0)'

# Rec.: the solo run's Rec. by stage type (CoopSolo.RecPower, coop_solo.lua), not one player's BaseZDL.
COOP_POWER_OLD = '\t\tself.txtPower.text = tostring(tbLevel.nBaseZDL);\n'
COOP_POWER_NEW = '\t\tself.txtPower.text = tostring(OnlineEvents.RecPower(tbLevel.nBaseZDL, tbLevel.nType));\n'
RESCUE_POWER_OLD = '    self.txtPower.text = levelInfo.nBaseZDL\n'
RESCUE_POWER_NEW = '    self.txtPower.text = tostring(OnlineEvents.RecPower(levelInfo.nBaseZDL, levelInfo.nType))\n'

COOP_TAIL = r'''

-- ==================================================================== solo (gcg2#185, patch_online_events.py)
function tbClass.onBtnClickCreat()
	if not CheckUpdater:CheckEntryOnlineLevel() then return end;
	local self = tbClass;
	local tb = self.tbConfig and self.tbConfig[self.curIdx];
	if not tb or not tb.tbLevel or not UI.IsOpen(self.sClass) then return end
	if OnlineActivities:IsOpen(self.tbData.Id) == 0 then
		return ShowMsgByKey("ui.Error.20045");
	end
	OnlineEvents.Solo(self, tb.tbLevel.id, Online_CoopEvent:GetDiff(self.curIdx), 'UI_CoopEventInfo', self.tbData);
end

local fnUpdateBtn = tbClass.UpdateBtn;
function tbClass:UpdateBtn()
	fnUpdateBtn(self);
	OnlineEvents.SoloButtons(self);
end
'''

RESCUE_TAIL = r'''

-- ==================================================================== solo (gcg2#185, patch_online_events.py)
function tbClass.onBtnClickCreat()
	if not CheckUpdater:CheckEntryOnlineLevel() then return end
	local self = tbClass;
	if not self.curNode or not UI.IsOpen(self.sClass) then return end
	if OnlineActivities:IsOpen(self.tbData.Id) == 0 then return ShowMsgByKey("ui.Error.20045") end
	OnlineEvents.Solo(self, self.curNode.LevelId, self.curNode.Diff, 'UI_CoopEventInfoSP2', self.tbData);
end

local fnUpdateBtn = tbClass.UpdateBtn;
function tbClass:UpdateBtn()
	fnUpdateBtn(self);
	OnlineEvents.SoloButtons(self);
end
'''


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def module_text():
    text = MODULE.read_text(encoding='utf8')
    text = replace_one(text, '{ --[[ROTATION]] }', '{ %s }' % ', '.join(map(str, ROTATION)))
    return replace_one(text, '--[[FIRST_WEEK]]', str(FIRST_WEEK))


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    assert 'OnlineEvents' not in text, name + ' is already patched'
    if name == 'OnlineActivities.lua':
        assert 'function tbClass:EnterPvpActivity()' in text and 'function tbClass:GetAllActivities()' in text
        text = text.rstrip('\n') + '\n' + module_text()
    elif name == 'UI_CoopEventInfo.lua':
        assert "local tbClass = UI.Register('UI_CoopEventInfo');" in text
        assert 'function tbClass.onBtnClickCreat()' in text and 'function tbClass:UpdateBtn()' in text
        text = replace_one(text, STORY_OLD, STORY_NEW)
        text = replace_one(text, COOP_POWER_OLD, COOP_POWER_NEW)
        text = text.rstrip('\n') + COOP_TAIL
    else:
        assert "local tbClass = UI.Register('UI_CoopEventInfoSP2')" in text
        assert 'function tbClass.onBtnClickCreat()' in text and 'function tbClass:UpdateBtn()' in text
        text = replace_one(text, RESCUE_POWER_OLD, RESCUE_POWER_NEW)
        text = text.rstrip('\n') + RESCUE_TAIL
    return text.encode('utf8')
