"""Test of patch_escort_plan on the real 0.1.3 tables and Lua.

run_settings(source): patches setting.u; only PurchaseIBShop row 131 changes, only its Currency (-1 -> -2) and
Cost (128 -> 1280); the Earth Coin Pool rate is 10 per CNY; a second run refuses.
run_lua(source): replays UI_RecruitKR.lua and UI_RecruitCommon.lua (stock and patched) with stub globals:
stock buys on the first tap and keeps the "$" sign; patched asks first ("1280 Earth Coins"), buys pack 131 only
after the confirm, and puts the Earth Coin icon on the buy button. A pack still priced in CNY behaves as stock.
ShowTimer: patched, an Earth Coin plan hides its countdown and keeps the help button until it is bought; a CNY
pack runs the stock code.
NormalActivityConfig:CheckTime (replayed alone with stub globals): stock hides activity 149 40 days after the save
was made unless a bought plan has days left; patched keeps it open while the pack costs Earth Coins and a day is
unclaimed, and closes it when every day is claimed; a CNY pack keeps the stock answer.
run_bundle(built): the scripts of a built lua.u hold the change and replay as patched.
Command: python test_escort_plan.py <release APK>
"""
from pathlib import Path
import sys
import zipfile

from lupa.lua53 import LuaRuntime

import patch_escort_plan as g

ICON = 'Item/icon_curr_gem.png'

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __call = function() return stub end,
  __concat = function() return '' end,
})
setmetatable(_G, { __index = function() return stub end })
print = function() end
buys, dialogs = {}, {}
CURRENCY, COST = -2, 1280
UI = { Register = function() local t = {}; UI.class = t; return t end }
IBLogic = {
  GetIBShopInfo = function(_, id) if id == 131 then return { Id = 131, Currency = CURRENCY, Cost = COST } end end,
  GetGiftPrice = function(_, id) return tostring(COST) end,
  DoBuyBox = function(_, id) buys[#buys + 1] = id end,
}
BOUGHT = 0
RecruitKRLogic = {
  GetGiftId = function() return 131 end,
  GetBuyFlag = function() return BOUGHT end,
}
NormalActivityConfig = { GetConfigById = function() return nil end }
deleted = 0
Game_Timer = { Add = function() return 7 end, Delete = function() deleted = deleted + 1 end }
MoneyLogic = {
  GetInfo = function(_, id) return 'Earth Coin', id == 3 and 'Item/icon_curr_gem.png' or 'other' end,
  GetMoneyValue = function(_, id) return id == 3 and 262 or 0 end,
}
Game = { MessageBox = { Dialog = function(...) dialogs[#dialogs + 1] = { ... } end }, Timer = Game_Timer }
Sprite = function(path) return { path = path } end
U3D = { Vector2 = function(x, y) return { x = x, y = y } end }
UIText = function(key) return key end
Text = function(key) return key end
'''

SCENARIO = r'''
CURRENCY, COST = ...
local c = UI.class
local image, rect = { sprite = 'dollar' }, { sizeDelta = 'stock' }
c.nId = 149
c.panel = {}
c.txtBuyNum = {}
c.GetComponent = function(_, kind, path)
  if path == 'BtnBuy/Image' and kind == 'Image' then return image end
  if path == 'BtnBuy/Image' and kind == 'RectTransform' then return rect end
end
c:UpdateBuyButton()
c:ClickBuyBtn()
local buysBeforeConfirm = #buys
local text = dialogs[1] and dialogs[1][2] or ''
if dialogs[1] then dialogs[1][6]() end
local size = type(rect.sizeDelta) == 'table' and (rect.sizeDelta.x .. 'x' .. rect.sizeDelta.y) or rect.sizeDelta
return c.txtBuyNum.text, type(image.sprite) == 'table' and image.sprite.path or image.sprite, size,
  buysBeforeConfirm, #dialogs, text, #buys, buys[#buys]
'''


TIMER_SCENARIO = r'''
CURRENCY, COST, BOUGHT = ...
local c = UI.class
local time, help = { active = 'stock' }, { active = 'stock' }
c.nId = 149
c.transRootTime = { gameObject = { SetActive = function(_, v) time.active = v end } }
c.btnHelp = { gameObject = { SetActive = function(_, v) help.active = v end } }
c.nTimer = 7
c:ShowTimer()
return time.active, help.active, c.nTimer == nil
'''


def replay(script, currency=-2, cost=1280):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    return tuple(lua.execute(SCENARIO, currency, cost))


def replay_timer(script, currency=-2, bought=0):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(script.decode('utf8') if isinstance(script, bytes) else script)
    return tuple(lua.execute(TIMER_SCENARIO, currency, 1280 if currency == -2 else 128, bought))


CONFIG_HARNESS = r'''
NormalActivityConfig = {}
REGISTER = 1794850151
NOW, CURRENCY, BOUGHT, ALL_CLAIMED = REGISTER, -2, 0, false
GetTime = function() return NOW end
function NormalActivityConfig:GetRegisterTime() return REGISTER end
RecruitKRLogic = {
  GetConfig = function(_, id) if id == 149 then return { nGiftId = 131 } end end,
  GetBuyFlag = function() return BOUGHT end,
  IsGetAllReward = function() return ALL_CLAIMED end,
}
IBLogic = { GetIBShopInfo = function(_, id) if id == 131 then return { Currency = CURRENCY } end end }
'''

CONFIG_SCENARIO = r'''
local days, currency, bought, allClaimed = ...
NOW, CURRENCY, BOUGHT, ALL_CLAIMED = REGISTER + days * 86400, currency, bought, allClaimed
-- ActivityList row 149: TimeMode 1, BeginTime 0, EndTime 30 (days), ShowBeginTime 0, Template 26.
local tbConfig = { nId = 149, nTemplate = 26, nTimeMode = 1, nBeginTime = 0, nEndTime = 30 * 86400,
  nShowBeginTime = 0, nMinimumCreateTime = 0 }
return NormalActivityConfig:CheckTime(tbConfig, true), NormalActivityConfig:CheckTime(tbConfig, false)
'''


def function_source(text, header):
    """The source of one top-level Lua function (it ends at the first 'end' in column 0)."""
    start = text.index(header)
    return text[start:text.index('\nend\n', start) + len('\nend\n')]


def replay_config(script, days, currency=-2, bought=0, all_claimed=False):
    text = script.decode('utf8') if isinstance(script, bytes) else script
    text = text.replace('\r\n', '\n')
    lua = LuaRuntime()
    lua.execute(CONFIG_HARNESS)
    lua.execute(function_source(text, 'function NormalActivityConfig:CheckTime('))
    if 'function NormalActivityConfig:EarthCoinPlanOpen(' in text:
        lua.execute(function_source(text, 'function NormalActivityConfig:EarthCoinPlanOpen('))
    return tuple(lua.execute(CONFIG_SCENARIO, days, currency, bought, all_claimed))


# (days after the save was made, currency, bought, all claimed) -> (shown, open) for stock and patched
CONFIG_CASES = [
    ((10, -2, 0, False), (True, True), (True, True)),
    ((40, -2, 0, False), (False, False), (True, True)),
    ((40, -2, 1, False), (True, True), (True, True)),
    ((40, -2, 1, True), (False, False), (False, False)),
    ((10, -2, 1, True), (True, True), (False, False)),
    ((40, -1, 0, False), (False, False), (False, False)),
    ((10, -1, 0, False), (True, True), (True, True)),
]


def run_config(stock):
    for args, want_stock, want_patched in CONFIG_CASES:
        assert replay_config(stock, *args) == want_stock, (args, replay_config(stock, *args))
    patched = g.lua_script(g.CONFIG_NAME, stock)
    for args, _, want_patched in CONFIG_CASES:
        assert replay_config(patched, *args) == want_patched, (args, replay_config(patched, *args))
    try:
        g.lua_script(g.CONFIG_NAME, patched)
    except AssertionError:
        pass
    else:
        raise AssertionError('second run of NormalActivityConfig.lua did not refuse')
    return {'stockClosesAfter30Days': True, 'patchedOpenUntilAllClaimed': True, 'cnyPlanAsStock': True}


STOCK = ('1280', 'dollar', 'stock', 1, 0, '', 1, 131)
PATCHED = ('1280', ICON, '44x44', 0, 1, 'Buy this plan for 1280 Earth Coins?\nYou have 262 Earth Coins.', 1, 131)
PATCHED_CNY = ('128', 'dollar', 'stock', 1, 0, '', 1, 131)


def run_script(name, stock):
    assert replay(stock) == STOCK, (name, replay(stock))
    patched = g.lua_script(name, stock)
    assert replay(patched) == PATCHED, (name, replay(patched))
    assert replay(patched, -1, 128) == PATCHED_CNY, (name, replay(patched, -1, 128))
    # countdown: (time shown, help shown, timer gone); the stub plan has 0 s left in the stock code
    assert replay_timer(patched) == (False, True, True), (name, replay_timer(patched))
    assert replay_timer(patched, -2, 1) == (False, False, True), (name, replay_timer(patched, -2, 1))
    assert replay_timer(patched, -1) == replay_timer(stock, -1) == (False, False, True), name
    try:
        g.lua_script(name, patched)
    except AssertionError:
        pass
    else:
        raise AssertionError('second run of %s did not refuse' % name)
    return {'stockBuysOnFirstTap': True, 'patchedAsksFirst': True, 'patchedEarthCoinIcon': True,
            'cnyPackAsStock': True, 'patchedNoCountdown': True}


def scripts_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    found = {o['name']: raw[o['script_start']:o['script_start'] + o['script_length']]
             for o in objects if o.get('name') in g.LUA_NAMES}
    assert set(found) == g.LUA_NAMES, sorted(found)
    return found


def run_lua(source):
    scripts = scripts_from_bundle(source)
    result = {name: run_script(name, scripts[name]) for name in sorted(g.UI_NAMES)}
    result[g.CONFIG_NAME] = run_config(scripts[g.CONFIG_NAME])
    return result


def run_bundle(built):
    for name, script in scripts_from_bundle(built).items():
        text = script.decode('utf8')
        if name == g.CONFIG_NAME:
            # The birthday recipe may add its line after the same anchor; the change itself must be there.
            assert g.CHECK_TIME_NEW.split('\n', 2)[2] in text, 'NormalActivityConfig.lua lacks the Escort Plan change'
            for args, _, want in CONFIG_CASES:
                assert replay_config(text, *args) == want, (args, replay_config(text, *args))
            continue
        assert g.PRICE_NEW in text and g.BUY_NEW in text and g.TIMER_NEW in text, \
            '%s lacks the Escort Plan change' % name
        assert replay(text) == PATCHED, (name, replay(text))
        assert replay_timer(text) == (False, True, True), (name, replay_timer(text))
    return True


def settings_text(bundle, path):
    import asset_tools as w
    _, _, _, plain = w.unity.decode(bundle)
    env = w.unity.UnityPy.load(plain)
    return env.container[path].deref().read_typetree()['m_Script']


def run_settings(source):
    built, proof = g.build(source)
    before = settings_text(source, g.PATH).split('\r\n' if '\r\n' in settings_text(source, g.PATH) else '\n')
    after_text = settings_text(built, g.PATH)
    after = after_text.split('\r\n' if '\r\n' in after_text else '\n')
    assert len(before) == len(after)
    changed = [i for i, (a, b) in enumerate(zip(before, after)) if a != b]
    assert len(changed) == 1 and after[changed[0]].split('\t')[0] == '131', changed
    old, new = before[changed[0]].split('\t'), after[changed[0]].split('\t')
    columns = [i for i, (a, b) in enumerate(zip(old, new)) if a != b]
    assert columns == [g.CURRENCY, g.COST_COL] and new[g.CURRENCY] == '-2' and new[g.COST_COL] == '1280', columns
    assert proof[g.PATH]['earthCoinsPerYen'] == 10 and len(proof[g.PATH]['earthCoinPoolRows']) == 6, proof
    try:
        g.build(built)
    except AssertionError:
        pass
    else:
        raise AssertionError('second run did not refuse')
    return built, proof


def server_price():
    """The server twin's price (recruit-plan-data.ts) must equal the client table's."""
    source = (Path(__file__).resolve().parents[2] / 'server/src/game-data/recruit-plan-data.ts').read_text('utf8')
    assert 'export const EARTH_COINS_PER_YEN = 10;' in source
    assert 'new Map([[131, 128]])' in source
    return g.YEN_COST * g.EARTH_COINS_PER_YEN == g.COST == 1280


if __name__ == '__main__':
    apk = sys.argv[1]
    import asset_tools
    asset_tools.configure(apk)
    zf = zipfile.ZipFile(apk)
    print({'lua': run_lua(zf.read('assets/lua.u')), 'settings': run_settings(zf.read('assets/setting.u'))[1],
           'serverPrice': server_price()})
