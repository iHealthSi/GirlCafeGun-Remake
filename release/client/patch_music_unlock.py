"""The cafe music game without a time window, and every song in its list (Alex, 2026-12-10, card gcg2#227).

Stock rules:
- The cafe button (UI_NCafe, Coffeeroom/BtnMusicGame) shows while a Concert issue is inside its dates
  (MusicActivityLogic:IsMusicGameOpen) or the player owns the Lively Stage exterior (cafe template 1400,
  MusicActivityLogic:HasByMusicScene). Offline, the event list opens Concert for 30 days, one event at a time, and
  only while the game runs, so the button came and went.
- The song list (UI_MusicSelect:UpdateMyMusic) drops every song that is not IsFree when the player lacks Lively
  Stage (and always from the Concert screen), and adds a "buy" slot that opens the real-money charge page.

Offline rules:
- MusicActivityLogic:GetTower (the Concert screen opens) sends LuaCall 9611 once; the server keeps task 1/3302 = 1
  for good (server/src/game-data/named-tower-data.ts CONCERT_STARTED_TASK_ID). The cafe button also shows while
  that mark is set, so it stays once Concert was started, like it stays once Lively Stage is bought.
- The song list keeps every song. A song that is not IsFree is locked without Lively Stage: its lock overlay
  (music/Locked) shows, and a tap on the lock or on Play says to buy Lively Stage. No "buy" slot.
"""

import re

LUA_NAMES = {'MusicActivityLogic.lua', 'UI_NCafe.lua', 'UI_MusicSelect.lua'}

CONCERT_STARTED_COMMAND = 9611
CONCERT_STARTED_TASK = 3302  # task group 1

LOCK_TEXT = ('This song comes with the Lively Stage cafe exterior.\\n'
             'Buy it in the Shop: Special Supplies, tab \\"Ext. Setup\\".')

# MusicActivityLogic.lua ---------------------------------------------------------------------------------------
TOWER_OPEN = ("    UI.Open('UI_CafetalkBlack', function() "
              "UI.CloseAndOpen(\"UI_ConcertEventMain\", tbAllOpen, nOpenIdx) end)")
TOWER_OPEN_NEW = '    MusicActivityLogic:GcgMarkConcertStarted()\n' + TOWER_OPEN

LOGIC_TAIL = '''

-- Offline (patch_music_unlock.py): the Concert event was started once (task 1/%(task)d, kept by the server).
function MusicActivityLogic:GcgConcertStarted()
    return me:GetTaskValue(1, %(task)d) == 1
end

-- Sends LuaCall %(cmd)d the first time; the server sets the mark and pushes the task value.
function MusicActivityLogic:GcgMarkConcertStarted()
    if self:GcgConcertStarted() then return end
    if not (LuaCall and LuaCall.CallServer) then return end
    if LuaCall.tbCMD and not LuaCall.tbCMD[%(cmd)d] then
        LuaCall.tbCMD[%(cmd)d] = function() end
    end
    pcall(LuaCall.CallServer, LuaCall, %(cmd)d, {})
end
''' % {'task': CONCERT_STARTED_TASK, 'cmd': CONCERT_STARTED_COMMAND}

# UI_NCafe.lua -------------------------------------------------------------------------------------------------
CAFE_OLD = '    if MusicActivityLogic:IsMusicGameOpen() or MusicActivityLogic:HasByMusicScene() then'
CAFE_NEW = ('    if MusicActivityLogic:IsMusicGameOpen() or MusicActivityLogic:HasByMusicScene()\n'
            '        or MusicActivityLogic:GcgConcertStarted() then')

# UI_MusicSelect.lua -------------------------------------------------------------------------------------------
FILTER_OLD = '''	if not self:HasBuy() or self.tbOpenParams.isConcertMain then
		for i = self.ItemList.Count - 1, 0, -1 do
			local one = self.ItemList[i];
			if not one.IsFree then
				self.ItemList:RemoveAt(i)
			end
		end

		if not self:HasBuy() then
			self.ItemList:Add({isBuy = true})
		end
	end
'''
FILTER_NEW = '''	-- Offline (patch_music_unlock.py): every song stays; songs that are not free are locked without Lively Stage.
'''

ITEM_OLD = '''	tb.tbConfig = data;
	tb.tbRikiCfg = Riki:FindByID(data.RikiID);
'''
ITEM_NEW = '''	tb.tbConfig = data;
	if tb.objLock then tb.objLock:SetActive(self:GcgSongLocked(data)) end
	tb.tbRikiCfg = Riki:FindByID(data.RikiID);
'''

LOCK_CLICK_OLD = 'function() ShowMsgByKey("ui.UI_MusicSelect.Lock1") end'
LOCK_CLICK_NEW = 'function() self:GcgLockedTap(tb) end'

PLAY_OLD = 'function view:OnBtnClickPlay(tb)\n'
PLAY_NEW = '''function view:OnBtnClickPlay(tb)
	if tb and self:GcgSongLocked(tb.tbConfig) then
		Game.MessageBox.Simple(self.GcgLockText)
		return
	end
'''

SELECT_TAIL = '''

-- Offline (patch_music_unlock.py): a song that is not free needs the Lively Stage exterior.
view.GcgLockText = "%s"

function view:GcgSongLocked(data)
	return type(data) == 'table' and data.Id ~= nil and not data.IsFree and not self:HasBuy()
end

function view:GcgLockedTap(tb)
	if tb and self:GcgSongLocked(tb.tbConfig) then
		Game.MessageBox.Simple(self.GcgLockText)
	else
		ShowMsgByKey("ui.UI_MusicSelect.Lock1")
	end
end
''' % LOCK_TEXT


def replace_count(text, old, new, count=1):
    assert text.count(old) == count, (count, text.count(old), old[:120])
    return text.replace(old, new)


def replace_block(text, old, new):
    """Replace one block of lines; spaces and tabs at line ends do not count (the stock file has some)."""
    pattern = '\n'.join(re.escape(line.rstrip(' \t')) + '[ \t]*' for line in old.split('\n'))
    found = list(re.finditer(pattern, text))
    assert len(found) == 1, (len(found), old[:120])
    return text[:found[0].start()] + new + text[found[0].end():]


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    assert 'GcgConcertStarted' not in text and 'GcgSongLocked' not in text, name + ' is already patched'
    if name == 'MusicActivityLogic.lua':
        text = replace_count(text, TOWER_OPEN, TOWER_OPEN_NEW)
        text = text.rstrip('\r\n') + '\n' + LOGIC_TAIL
    elif name == 'UI_NCafe.lua':
        text = replace_count(text, CAFE_OLD, CAFE_NEW)
    else:
        text = replace_block(text, FILTER_OLD, FILTER_NEW)
        text = replace_count(text, ITEM_OLD, ITEM_NEW)
        text = replace_count(text, LOCK_CLICK_OLD, LOCK_CLICK_NEW, 2)
        text = replace_count(text, PLAY_OLD, PLAY_NEW)
        text = text.rstrip('\n') + '\n' + SELECT_TAIL
    return text.encode('utf8')
