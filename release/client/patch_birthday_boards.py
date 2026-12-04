"""Girl birthdays offline: the birthday boards come back every year, and the cafe present stops replaying.

1. Birthday boards (NormalActivityConfig.lua). The events list shows an ActivityList row only inside its table
   window (NormalActivityConfig:CheckTime), and every birthday board (template 6 with a SodukuActivityBirth row)
   ended in 2022. CheckTime now first moves the dates of each girl's last board to this year's window around her
   birthday (birthday_boards.lua, appended to the file): show and begin time, end time, and nBirthDay, the time from
   which the board's final gift (her birthday card) can be claimed. Older boards of the same girl stay closed.
   The server pays the lines and the gift (NormalActivityGetAward, NormalActivityMsg nType 6) and resets a board
   when its new year's window opens (server/src/game-data/birthday-board-data.ts, same rows).

2. Cafe birthday present (GirlCommon.lua). On a girl's birthday the cafe shows a present; a tap plays her birthday
   cartoon, and the first viewing asks the server for the present (LuaCall 136). The stock present stays all day,
   and every tap plays the cartoon again, also the tap that ended the cartoon. Now the present is not placed once
   this year's present is taken (task 58/girl = year), a tap on it then does nothing, and a tap within 2 seconds
   of the cartoon's end is ignored. The cartoon stays in the Collection.

3. Birthday costumes (IBLogic.lua). The board's "New Costume" button opens the dress shop (SodukuActivityBirth
   SkinBtnTarget "OpenShopNew;nil,101"). The stock shop sold a girl's birthday costume only around her birthday
   (PurchaseIBShop StartTime/EndTime, locked preview in LockTime), but --costume-shop clears those dates, so all 19
   birthday costumes are on sale all year, sorted by their old Sort (Wuyou's row 1024 sits about 25th of 41).
   IBLogic:GetAllIBShop and IBLogic:GetIBShopInfo now first move each birthday costume row to its girl's board
   window (birthday_costumes.lua, appended to the file): LockTime from the board's opening to her birthday 00:00
   (the stock grey price and grey Buy), StartTime her birthday, EndTime the board's end, and inside that window a
   Sort above every other row. Outside it the row is hidden. A bought row stays sold out (LimitType 4).
"""
from pathlib import Path

LUA_NAMES = {'NormalActivityConfig.lua', 'GirlCommon.lua', 'IBLogic.lua'}

APPENDIX = (Path(__file__).with_name('birthday_boards.lua')).read_text(encoding='utf8').replace('\r\n', '\n')
COSTUME_APPENDIX = (Path(__file__).with_name('birthday_costumes.lua')).read_text(encoding='utf8').replace('\r\n', '\n')

REDATE_LINE = '\tself:RedateBirthdayCostumes() -- offline: birthday costumes around her birthday\n'
SHOP_LIST_OLD = (
    'function IBLogic:GetAllIBShop(nLabel, bNoSellOut, nShowRank)\n'
    '\tlocal tbRet = {};\n'
)
SHOP_LIST_NEW = SHOP_LIST_OLD + REDATE_LINE
SHOP_INFO_OLD = (
    'function IBLogic:GetIBShopInfo(uId)\n'
    '\tif self.tbGoods[uId] then\n'
)
SHOP_INFO_NEW = (
    'function IBLogic:GetIBShopInfo(uId)\n'
    + REDATE_LINE +
    '\tif self.tbGoods[uId] then\n'
)

CHECK_TIME_OLD = (
    'function NormalActivityConfig:CheckTime( tbConfig, bShowTime )\n'
    '    if not tbConfig then return false end\n'
)
CHECK_TIME_NEW = CHECK_TIME_OLD + (
    '    if tbConfig.isBirthDay then self:RedateBirthdayBoard(tbConfig) end -- offline: yearly birthday boards\n'
)

PRESENT_OLD = (
    'function GirlCommon.CheckBirthdayPresent()\n'
    '\tlocal tbData = GirlCommon.GetBirthdayGirl();\n'
    '\tif (tbData) then\n'
)
PRESENT_NEW = (
    'function GirlCommon.CheckBirthdayPresent()\n'
    '\tlocal tbData = GirlCommon.GetBirthdayGirl();\n'
    '\tif (tbData) and GirlCommon:IsGetBirthDayAward(tbData.Id) == false then -- offline: no present once taken\n'
)

PLOT_OLD = (
    'function GirlCommon.PlayBirthdayPlot()\n'
    '\tlocal tbData = GirlCommon.GetBirthdayGirl();\n'
    '\tif (not tbData) then\n'
    '\t\treturn;\n'
    '\tend\n'
    '\n'
    '\tUI.CloseAll();\n'
    '\tUI.Open("UI_Cartoon", tbData.Plot, function()\n'
)
PLOT_NEW = (
    'function GirlCommon.PlayBirthdayPlot()\n'
    '\tlocal tbData = GirlCommon.GetBirthdayGirl();\n'
    '\tif (not tbData) then\n'
    '\t\treturn;\n'
    '\tend\n'
    '\t-- offline: no replay once the present is taken, and no new start from the tap that ended the cartoon\n'
    '\tif GirlCommon:IsGetBirthDayAward(tbData.Id) then return end\n'
    '\tif GirlCommon.nBirthdayPlotEnd and GetTime() - GirlCommon.nBirthdayPlotEnd < 2 then return end\n'
    '\n'
    '\tUI.CloseAll();\n'
    '\tUI.Open("UI_Cartoon", tbData.Plot, function()\n'
    '\t\tGirlCommon.nBirthdayPlotEnd = GetTime()\n'
)


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def lua_script(name, source):
    assert name in LUA_NAMES, name
    raw = source.decode('utf8')
    text = raw.replace('\r\n', '\n')
    if name == 'IBLogic.lua':
        text = replace_one(text, SHOP_LIST_OLD, SHOP_LIST_NEW)
        text = replace_one(text, SHOP_INFO_OLD, SHOP_INFO_NEW)
        assert 'tbBirthdayCostumes' not in text
        text = text.rstrip('\n') + '\n' + COSTUME_APPENDIX
        if '\r\n' in raw:
            text = text.replace('\n', '\r\n')
        return text.encode('utf8')
    if name == 'NormalActivityConfig.lua':
        text = replace_one(text, CHECK_TIME_OLD, CHECK_TIME_NEW)
        assert 'tbBirthdayBoards' not in text
        text = text.rstrip('\n') + '\n' + APPENDIX
    else:
        text = replace_one(text, PRESENT_OLD, PRESENT_NEW)
        text = replace_one(text, PLOT_OLD, PLOT_NEW)
    return text.encode('utf8')
