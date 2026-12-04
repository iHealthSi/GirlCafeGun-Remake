"""Mock test of patch_birthday_boards on the real NormalActivityConfig.lua and GirlCommon.lua.

Boards: replay_boards(script) runs the script's NormalActivityConfig:CheckTime (and the appended birthday code of
the patched script) with a logged-in client clock on 2026-12-02 01:00, for Wuyou's 2021 board 252 with its table
dates (2021-11-21 04:00 .. 2021-12-07 04:00, birthday 2021-12-02), for Nailiya's board 258 on 2026-12-02 (opens
2026-12-23) and on 2027-01-05 (still the 2026 window), and for Wuyou's 2020 board 145. The stock script keeps every
board closed; the patched one opens 252 on 2026-11-21 04:00 .. 2026-12-07 04:00 with the gift from 2026-12-02
00:00, opens 258 only in its own window, and keeps 145 closed.
Present: replay_present(script, claimed) runs GirlCommon.CheckBirthdayPresent and PlayBirthdayPlot with stubs: the
present is placed or not, a tap plays the cartoon, its end asks for the present (LuaCall 136), and taps right after
the end and 5 seconds later are counted. Stock: the present is placed even when taken, and every tap replays.
Patched: no present once taken, no replay once taken, no restart within 2 seconds of the end.
Costumes: replay_shop(...) runs the script's IBLogic:GetAllIBShop(101), GetIBShopInfo, CheckTime and
CheckInLockTime with the real GetDate2Time of Lib.lua, on four dress-shop rows as --costume-shop leaves them (no
EndTime, no LockTime): 1029 (city Ikes, Sort 202), 1024 (Wuyou's birthday costume, Sort 192), 1026 (Nellie's
birthday, 12-28) and 1010 (Coco's birthday, 06-14). Stock: all four on sale in Sort order, 1029 first, all year.
Patched: on 2026-12-02 01:00 1024 is first and on sale, 1026 and 1010 are hidden; on 2026-11-25 12:00 1024 is
first and locked (board open, birthday not yet); on 2026-12-10 12:00 (board closed) it is hidden; bought, it is
last (sold out); GetIBShopInfo alone also moves its dates.
run_bundle(built) reads the scripts from a built lua.u and checks that they hold the change.
Command: python test_birthday_boards.py <release APK or lua.u>
"""
from pathlib import Path
import re
import sys

from lupa.lua53 import LuaRuntime

import patch_birthday_boards as g


def function_block(text, header):
    start = text.index(header)
    nxt = re.compile(r'\n(?:function |local function |--------)').search(text, start + len(header))
    return text[start:nxt.start() + 1 if nxt else len(text)]


BOARDS_HARNESS = r'''
NormalActivityConfig = {}
local clock = 0
function SetClock(t) clock = t end
function GetTime() return clock end
function GetIsLogin() return true end
'''

BOARDS_SCENARIO = r'''
local function cfg(id, b, e, bd)
  return { nId = id, isBirthDay = true, nTimeMode = 0, nShowBeginTime = b, nBeginTime = b, nEndTime = e, nBirthDay = bd }
end
local T = function(y, m, d, h) return os.time({ year = y, month = m, day = d, hour = h or 0, min = 0, sec = 0 }) end
local c252 = cfg(252, T(2021, 11, 21, 4), T(2021, 12, 7, 4), T(2021, 12, 2))
local c258 = cfg(258, T(2021, 12, 23, 8), T(2022, 1, 10, 4), T(2021, 12, 28))
local c145 = cfg(145, T(2020, 11, 19, 8), T(2020, 12, 8, 4), T(2020, 12, 2))
SetClock(T(2026, 12, 2, 1))
local open252 = NormalActivityConfig:CheckTime(c252, true)
local okDates = c252.nShowBeginTime == T(2026, 11, 21, 4) and c252.nBeginTime == T(2026, 11, 21, 4)
  and c252.nEndTime == T(2026, 12, 7, 4) and c252.nBirthDay == T(2026, 12, 2)
local open258 = NormalActivityConfig:CheckTime(c258, true)
local open145 = NormalActivityConfig:CheckTime(c145, true)
SetClock(T(2027, 1, 5, 12))
local open258later = NormalActivityConfig:CheckTime(c258, true)
local ok258 = c258.nEndTime == T(2027, 1, 10, 4) and c258.nBirthDay == T(2026, 12, 28)
SetClock(T(2026, 12, 7, 5))
local open252after = NormalActivityConfig:CheckTime(c252, true)
return open252, okDates, open258, open145, open258later, ok258, open252after
'''


def boards_code(script):
    text = script.decode('utf8').replace('\r\n', '\n') if isinstance(script, bytes) else script
    code = function_block(text, 'function NormalActivityConfig:CheckTime( tbConfig, bShowTime )')
    if 'tbBirthdayBoards' in text:
        code += '\n' + text[text.index('NormalActivityConfig.tbBirthdayBoards = {'):]
    return code


def replay_boards(script):
    lua = LuaRuntime()
    lua.execute(BOARDS_HARNESS)
    lua.execute(boards_code(script))
    return tuple(lua.execute(BOARDS_SCENARIO))


PRESENT_HARNESS = r'''
local stub
stub = setmetatable({}, { __index = function() return stub end, __call = function() return stub end })
log = { placed = 0, cartoons = 0, asks = 0 }
local clock, claimed, ending = 1000, false, nil
function SetClaimed(v) claimed = v end
function Advance(s) clock = clock + s end
function EndCartoon() local f = ending; ending = nil; if f then f() end end
function GetTime() return clock end
GirlCommon = {
  GetBirthdayGirl = function() return { Id = 10, Plot = 'girl10/girl10_bi2021' } end,
  IsGetBirthDayAward = function(self, id) return claimed end,
}
Game = { NCafeManager = { Character = { LoadBirthdayPresent = function(self, id) log.placed = log.placed + 1 end } } }
UI = {
  CloseAll = function() end,
  Open = function(name, plot, fn) if name == 'UI_Cartoon' then log.cartoons = log.cartoons + 1; ending = fn end end,
}
NCafeNet = { ReqGetBirthdayPresent = function(id) log.asks = log.asks + 1; claimed = true end }
'''

PRESENT_SCENARIO = r'''
GirlCommon.CheckBirthdayPresent()
GirlCommon.PlayBirthdayPlot()
EndCartoon()
GirlCommon.PlayBirthdayPlot()   -- the tap that ended the cartoon reaches the present
EndCartoon()
Advance(5)
GirlCommon.PlayBirthdayPlot()   -- a later tap
EndCartoon()
return log.placed, log.cartoons, log.asks
'''


def present_code(script):
    text = script.decode('utf8').replace('\r\n', '\n') if isinstance(script, bytes) else script
    return (function_block(text, 'function GirlCommon.CheckBirthdayPresent()') + '\n'
            + function_block(text, 'function GirlCommon.PlayBirthdayPlot()'))


def replay_present(script, claimed):
    lua = LuaRuntime()
    lua.execute(PRESENT_HARNESS)
    lua.execute(present_code(script))
    lua.globals().SetClaimed(claimed)
    return tuple(lua.execute(PRESENT_SCENARIO))


SHOP_HARNESS = r'''
NormalActivityConfig = {}
IBLogic = { LABELINDEX = 100 }
local clock = 0
bought = {}
function SetClock(t) clock = t end
function GetTime() return clock end
function GetIsLogin() return true end
function RegisterTimeKey() end
PurchaseActivity = { CheckGiftPush = function() return false end }
CycleGiftLogic = { GetGiftNum = function() return 0 end }
function IBLogic:GetIBTask(nId, nType) return bought[nId] or 0 end
'''

# Rows as the --costume-shop settings recipe leaves them: StartTime kept, EndTime and LockTime cleared.
SHOP_ROWS = r'''
local function row(id, sort, start)
  return { Id = id, Sort = sort, StartTime = start, EndTime = 0, LockTime = {}, LabelIdx = 101, IsHide = false,
            LimitType = 4, LimitTimes = 1, BigType = 0, tbGDPL = { 13, 1, 1, 5000 + id } }
end
IBLogic.tbGoods = {}
IBLogic.tbTypeGoods = {}
for i, r in ipairs({ row(1029, 202, 202201260800), row(1024, 192, 202112020000), row(1026, 199, 202112280000),
                     row(1010, 192, 202106140000) }) do
  IBLogic.tbGoods[r.Id] = r
  IBLogic.tbTypeGoods[i] = { r }
end
'''

SHOP_SCENARIO = r'''
local T = function(y, m, d, h) return os.time({ year = y, month = m, day = d, hour = h or 0, min = 0, sec = 0 }) end
local y, m, d, h, onlyInfo = ...
SetClock(T(y, m, d, h))
if onlyInfo then
  local r = IBLogic:GetIBShopInfo(1024)
  return tostring(IBLogic:CheckInLockTime(r) or false), tostring(IBLogic:CheckTime(r.StartTime, r.EndTime))
end
local ids = {}
for _, v in ipairs(IBLogic:GetAllIBShop(101)) do ids[#ids + 1] = tostring(v.Id) end
local lock = IBLogic:CheckInLockTime(IBLogic.tbGoods[1024])
return table.concat(ids, ','), tostring(lock or false)
'''

SHOP_FUNCTIONS = ('function IBLogic:CheckTime(startTime, endTime)',
                  'function IBLogic:GetAllIBShop(nLabel, bNoSellOut, nShowRank)',
                  'function IBLogic:GetIBShopInfo(uId)',
                  'function IBLogic:CheckInLockTime(tbInfo)')


def norm(script):
    return script.decode('utf8').replace('\r\n', '\n') if isinstance(script, bytes) else script


def shop_code(ib_script, cfg_script, lib_script):
    ib, cfg, lib = norm(ib_script), norm(cfg_script), norm(lib_script)
    code = (function_block(lib, 'function GetDate2Time(nDate, tb, key)') + '\n'
            + function_block(lib, 'function GetSecFromNowData(tbData)') + '\n')
    if 'tbBirthdayBoards' in cfg:
        code += cfg[cfg.index('NormalActivityConfig.tbBirthdayBoards = {'):] + '\n'
    code += '\n'.join(function_block(ib, header) for header in SHOP_FUNCTIONS) + '\n'
    if 'tbBirthdayCostumes' in ib:
        code += ib[ib.index('IBLogic.tbBirthdayCostumes = {'):]
    return code


def replay_shop(ib_script, cfg_script, lib_script, when, bought=(), only_info=False):
    lua = LuaRuntime()
    lua.execute(SHOP_HARNESS)
    lua.execute(shop_code(ib_script, cfg_script, lib_script))
    lua.execute(SHOP_ROWS)
    for nId in bought:
        lua.globals().bought[nId] = 1
    return tuple(lua.execute(SHOP_SCENARIO, *when, only_info))


def check_shop(ib, cfg, lib):
    birthday, before, after = (2026, 12, 2, 1), (2026, 11, 25, 12), (2026, 12, 10, 12)
    out = {
        'birthday': replay_shop(ib, cfg, lib, birthday),
        'beforeBirthday': replay_shop(ib, cfg, lib, before),
        'afterBoard': replay_shop(ib, cfg, lib, after),
        'boughtOnBirthday': replay_shop(ib, cfg, lib, birthday, bought=(1024,)),
        'infoOnlyBeforeBirthday': replay_shop(ib, cfg, lib, before, only_info=True),
    }
    return out


def run_script(scripts):
    stock_cfg, stock_girl = scripts['NormalActivityConfig.lua'], scripts['GirlCommon.lua']
    stock_ib, lib = scripts['IBLogic.lua'], scripts['Lib.lua']
    stock_shop = check_shop(stock_ib, stock_cfg, lib)
    assert stock_shop['birthday'] == ('1029,1026,1010,1024', 'false'), stock_shop
    assert stock_shop['afterBoard'] == ('1029,1026,1010,1024', 'false'), stock_shop
    patched_ib = g.lua_script('IBLogic.lua', stock_ib)
    patched_cfg_for_shop = g.lua_script('NormalActivityConfig.lua', stock_cfg)
    shop = check_shop(patched_ib, patched_cfg_for_shop, lib)
    assert shop == {
        'birthday': ('1024,1029', 'false'),
        'beforeBirthday': ('1024,1029', 'true'),
        'afterBoard': ('1029', 'false'),
        'boughtOnBirthday': ('1029,1024', 'false'),
        'infoOnlyBeforeBirthday': ('true', 'false'),
    }, shop
    stock = replay_boards(stock_cfg)
    assert stock[0] is False and stock[2] is False and stock[3] is False and stock[4] is False, stock
    patched_cfg = g.lua_script('NormalActivityConfig.lua', stock_cfg)
    patched = replay_boards(patched_cfg)
    assert patched == (True, True, False, False, True, True, False), patched
    stock_new = replay_present(stock_girl, False)
    stock_taken = replay_present(stock_girl, True)
    assert stock_new == (1, 3, 1) and stock_taken == (1, 3, 0), (stock_new, stock_taken)
    patched_girl = g.lua_script('GirlCommon.lua', stock_girl)
    new = replay_present(patched_girl, False)
    taken = replay_present(patched_girl, True)
    assert new == (1, 1, 1) and taken == (0, 0, 0), (new, taken)
    return {'stockBoards': stock, 'patchedBoards': patched, 'stockPresent': [stock_new, stock_taken],
            'patchedPresent': [new, taken], 'stockShop': stock_shop, 'patchedShop': shop}


# Lib.lua: read only, for the real GetDate2Time of the shop replay.
TEST_NAMES = g.LUA_NAMES | {'Lib.lua'}


def scripts_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    out = {}
    for o in objects:
        if o.get('name') in TEST_NAMES:
            out[o['name']] = raw[o['script_start']:o['script_start'] + o['script_length']]
    assert set(out) == TEST_NAMES, sorted(out)
    return out


def run_bundle(built):
    scripts = scripts_from_bundle(built)
    text = {k: v.decode('utf8').replace('\r\n', '\n') for k, v in scripts.items()}
    assert g.CHECK_TIME_NEW in text['NormalActivityConfig.lua'] and 'tbBirthdayBoards' in text['NormalActivityConfig.lua']
    assert g.PRESENT_NEW in text['GirlCommon.lua'] and g.PLOT_NEW in text['GirlCommon.lua']
    assert g.SHOP_LIST_NEW in text['IBLogic.lua'] and g.SHOP_INFO_NEW in text['IBLogic.lua']
    assert replay_boards(scripts['NormalActivityConfig.lua'])[0] is True
    assert replay_present(scripts['GirlCommon.lua'], True) == (0, 0, 0)
    shop = replay_shop(scripts['IBLogic.lua'], scripts['NormalActivityConfig.lua'], scripts['Lib.lua'], (2026, 12, 2, 1))
    assert shop == ('1024,1029', 'false'), shop
    return True


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    print(run_script(scripts_from_bundle(source)))
