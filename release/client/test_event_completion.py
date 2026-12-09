"""Completion percent of the event list (event_list.lua M.Completion) on the release's own scripts and tables.

Real: Lib, ShopTabLogicC, GoodsLogicC (GoodsList.txt of the release), the tower class logics SmallTowerLogic
(levels nested by tower id) and ChessTowerLogic (flat levels) with their level tables, loaded the stock way
(ActivitiesLogic:GetTowerLogic -> DoFile). Mocked: task values (me:GetTaskValue), MissionManager states, the
mission page of the tower row, LuaCall.CallServer (records the shop requests).

Checks: stages = the non-story levels of the class table, cleared ones counted from the task values the logic
reads (group 9, 1100 + level for SmallTower); story levels (LevelType 2) left out; the class's current tower is
put back; missions = the page's rows in state 1 or 2; the shop part waits for every shop reply of the event,
counts only goods with a total limit, and a reply rewrites the names; percent = mean of the parts.
Command: python test_event_completion.py <release APK>
"""
from pathlib import Path
import sys
import zipfile

from lupa.lua53 import LuaRuntime

import test_event_list as t

CLASS_SCRIPTS = ('SmallTowerLogic.lua', 'ChessTowerLogic.lua')
TABLES = {
    'Shop/ShopTabList.txt': 'shop/shoptablist.txt',
    'Shop/GoodsList.txt': 'shop/goodslist.txt',
    'Activities/SmallTower/SmallTower/SmallTowerLevel.txt': 'activities/smalltower/smalltower/smalltowerlevel.txt',
    'Activities/SmallTower/ChessTower/ChessTowerLevel.txt': 'activities/smalltower/chesstower/chesstowerlevel.txt',
}

SCENARIO = r'''
TASKS = {}
me = { GetTaskValue = function(self, group, id) return TASKS[group * 1000000 + id] or 0 end }
-- The stock ActivitiesLogic class loader (activitieslogic.lua RegisterLogic, GetTowerLogic, _LoadLua).
-- level loaders parse list columns with ActivitiesConfig:Str2Table (unused here)
function ActivitiesConfig:Str2Table() return {} end
function ActivitiesConfig:Str2Table2() return {} end
ActivitiesLogic = { tbTowerLogic = {}, ActivityType = setmetatable({}, { __index = function() return 0 end }) }
function ActivitiesLogic.RegisterLogic(name) local t = {}; ActivitiesLogic.tbTowerLogic[name] = t; return t end
function ActivitiesLogic:GetTowerLogic(id)
  local cfg = ActivitiesConfig.tbSmallTowerConfig[id]
  if cfg == nil then return nil end
  local logic = self.tbTowerLogic[cfg.ClassName]
  if not logic then
    assert(load(CLASS[cfg.ClassName .. 'Logic.lua']))()
    logic = self.tbTowerLogic[cfg.ClassName]
  end
  logic.TowerId = id
  logic.tbCurTowerConfig = cfg
  return logic
end
-- Mission page of tower row 1 (its NormalActivityId), three missions: one claimed, one to claim, one open.
STATES = { [901] = 2, [902] = 1, [903] = 0 }
MissionManager = {
  GetOtherAchieve = function(self, id) if STATES[id] then return { id = id } end end,
  CheckInfoState = function(self, info) return STATES[info.id] end,
}
SENT = {}
LuaCall = { Shop_ReqGoodsList = 11, CallServer = function(self, cmd, p) SENT[#SENT + 1] = cmd .. ':' .. p.shopid end }

local function family(key) for _, f in ipairs(EventList.FAMILIES) do if f.key == key then return f end end end
local small = ActivitiesConfig.tbSmallTowerConfig[1]
NormalActivityConfig = { tbActivityListConfig = { [small.NormalActivityId or 0] = { tbAchievements = { 901, 902, 903 } } } }
local entry = { Kind = 'tower', Key = 1, Id = 1, Family = family('tower'), Name = 'Event 1', Month = '', Gate = nil }

-- SmallTower levels of tower 1: clear the first two fight levels
local logic = ActivitiesLogic:GetTowerLogic(1)
logic.TowerId = 777
local levels = logic.tbSmallTowerLevelConfig[1]
local fights, stories, ids = 0, 0, {}
for id, level in pairs(levels) do
  if level.LevelType == 2 then stories = stories + 1 else fights = fights + 1; ids[#ids + 1] = id end
end
table.sort(ids)
TASKS[9 * 1000000 + 1100 + ids[1]] = 300
TASKS[9 * 1000000 + 1100 + ids[2]] = 1
local before = EventList.Completion(entry)
local towerKept = logic.TowerId

-- shop replies: 30001 with every limited goods bought up, then 30006 with nothing bought
EventList.Locked = function() return false end
local replies = 0
local sent = EventList.RequestShops({ entry }, function() replies = replies + 1 end)
local function reply(shopId, full)
  local list = {}
  for goodsId, cfg in pairs(GoodsLogicC.allGoodsCFG) do
    if cfg.ShopId == shopId then
      list[#list + 1] = { goodsid = goodsId, buynum = 0, totalbuynum = full and (cfg.TotalLimitNum or 0) or 0 }
    end
  end
  GoodsLogicC:OnReqGoodsList({ shopid = shopId, isopen = 1, refreshcount = 0, goodslist = list })
end
reply(30001, true)
local half = EventList.Completion(entry)
reply(30006, false)
local full = EventList.Completion(entry)
local limited = { [30001] = 0, [30006] = 0 }
for _, cfg in pairs(GoodsLogicC.allGoodsCFG) do
  if limited[cfg.ShopId] and cfg.TotalLimitNum and cfg.TotalLimitNum > 0 then limited[cfg.ShopId] = limited[cfg.ShopId] + 1 end
end

-- ChessTower (flat levels): tower 5, nothing cleared
local chess = EventList.Completion({ Kind = 'tower', Key = 5, Id = 5, Family = family('tower') })
local chessLevels = 0
for _, level in pairs(ActivitiesLogic.tbTowerLogic.ChessTower.tbSmallTowerLevelConfig) do
  if level.LevelType ~= 2 then chessLevels = chessLevels + 1 end
end

return table.concat({
  'fights=' .. fights, 'stories=' .. stories,
  'stages=' .. before.stages.done .. '/' .. before.stages.total,
  'missions=' .. before.missions.done .. '/' .. before.missions.total,
  'shopReadyBefore=' .. tostring(before.shopReady), 'percentBefore=' .. tostring(before.percent),
  'towerKept=' .. tostring(towerKept), 'sent=' .. sent .. ':' .. table.concat(SENT, ','), 'replies=' .. replies,
  'shopReadyHalf=' .. tostring(half.shopReady),
  'shop=' .. full.shop.done .. '/' .. full.shop.total, 'limited=' .. limited[30001] .. '/' .. limited[30006],
  'percent=' .. tostring(full.percent), 'text=' .. EventList.PercentText(entry),
  'chess=' .. chess.stages.done .. '/' .. chess.stages.total .. '/' .. chessLevels,
}, '\n')
'''


def run(scripts, texts, rows, module_source):
    lua = LuaRuntime()
    lua.execute(t.SHOP_HARNESS)
    tables = lua.eval('{}')
    for client_path, text in texts.items():
        tables[client_path] = text
    lua.globals().TABLES = tables
    for name in t.SHOP_SCRIPTS:
        source = scripts[name]
        lua.execute(source.decode('utf8') if isinstance(source, bytes) else source)
    lua.execute(t.towers_lua(rows))
    # towers_lua leaves out NormalActivityId: give tower 1 a page id
    lua.execute('ActivitiesConfig.tbSmallTowerConfig[1].NormalActivityId = 5001')
    cls = lua.eval('{}')
    for name in CLASS_SCRIPTS:
        cls[name] = scripts[name].decode('utf8') if isinstance(scripts[name], bytes) else scripts[name]
    lua.globals().CLASS = cls
    text = module_source.decode('utf8') if isinstance(module_source, bytes) else module_source
    lua.execute(text[text.index('-- Event list page (release recipe'):])
    result = dict(line.split('=', 1) for line in lua.execute(SCENARIO).split('\n'))
    fights, stories = int(result['fights']), int(result['stories'])
    assert fights > 2 and stories > 0, result
    assert result['stages'] == '2/%d' % fights, result
    assert result['missions'] == '2/3', result
    assert result['shopReadyBefore'] == 'false', result
    # stages 2/fights and missions 2/3: the mean of the two parts while the shop has not answered
    want = int((2 / fights + 2 / 3) / 2 * 100 + 0.0001)
    assert result['percentBefore'] == str(want), (result, want)
    assert result['towerKept'] == '777', result
    assert result['sent'] == '2:11:30001,11:30006', result
    assert result['shopReadyHalf'] == 'false' and result['replies'] == '2', result
    a, b = (int(x) for x in result['limited'].split('/'))
    assert a > 0 and b > 0 and result['shop'] == '%d/%d' % (a, a + b), result
    want = int((2 / fights + 2 / 3 + a / (a + b)) / 3 * 100 + 0.0001)
    assert result['percent'] == str(want), (result, want)
    assert result['text'] == '  <color=#FFDB73>%d%%</color>' % want, result
    chess = result['chess'].split('/')
    assert chess[0] == '0' and chess[1] == chess[2] and int(chess[1]) > 0, result
    return {'stages': result['stages'], 'storyLevelsLeftOut': stories, 'missions': result['missions'],
            'shopLimitedGoods': result['limited'], 'shop': result['shop'], 'percent': int(result['percent']),
            'chessFlatLevels': int(chess[1]), 'currentTowerKept': True}


def run_bundle(built_or_stock_lua, setting, module_source=None):
    names = set(t.SHOP_SCRIPTS) | set(CLASS_SCRIPTS)
    scripts = t.scripts_from_bundle(built_or_stock_lua, names)
    texts = {client: t.table_text(setting, path) for client, path in TABLES.items()}
    rows = t.tower_rows(t.tower_text(setting))
    return run(scripts, texts, rows, module_source or Path(__file__).with_name('event_list.lua').read_text(encoding='utf8'))


def main(argv):
    with zipfile.ZipFile(argv[1]) as z:
        print(run_bundle(z.read('assets/lua.u'), z.read('assets/setting.u')))


if __name__ == '__main__':
    main(sys.argv)
