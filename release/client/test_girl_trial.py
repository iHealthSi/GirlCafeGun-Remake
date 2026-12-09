"""Mock test of patch_girl_trial (the Girl Trial screen) and of the Girl Trial tile of the event list.

The scene is the real prefab of the release (ui/ui_girltest_prefab.u: PREFAB below lists every node under the root
with its components and its active flag). The stage rows, goals and prizes come from the release's own tables
(activities/girltest/*.txt of setting.u), read by the real GirlTestConfig.lua and GirlTestLogic.lua; the task values
are set as the server writes them (stage 1 cleared, goals 1 and 2 of stage 1 won).

replay(script) loads a UI_GirlTest.lua, builds the UI object over that scene and runs OnInit, OnOpen, a tap on the
stage button and on the arrow, the start button and TryReturn.
- the stock script raises in OnInit (Right/ImageGirl is not in the prefab) and again in OnOpen: no stage is ever
  shown and the start button has no handler (the bug);
- the patched script shows stage 1 (name, slider 2/6, goals, first-clear prize), a tap on the stage button or the
  arrow shows the next stage and the fifth wraps to the first, the start button hides the screen, sets the level and
  opens UI_LevelInfoNew as a child with LevelType 5 and that stage's row, TryReturn closes the stage page and
  shows the screen again; OnOpen gives UI_Player the area key that shows the Back and Home buttons.
- the canvas of the screen: UI.Open sets its sortingOrder to the layer of uiconfig.txt (the release's own table,
  read from setting.u) before OnOpen. UI_GirlTest has layer 101, UI_Player (the top bar with Back and Home) 99,
  so the screen covered the bar (the bug). The patched OnOpen puts the canvas under UI_Player and under the
  pages the screen opens (UI_Challenge, UI_CafeImgHelp, UI_ItemNormal).
The goal texts have the placeholders of the release text table (Text is string.format): goal 4 of stage 1 is
"34 | 1", a status with no count.
check_stage_pages runs Update_GirlTest of UI_LevelInfoNew.lua (the stage page) for the five stages: the stock one
raises on that goal and keeps the placeholder text of goals 4-6; the patched one writes every goal.
check_result_pages runs GirlTestShow of UI_MissionSuccess.lua (the result page after a trial fight, opened by
activity.lua OnPass with type 5) with the real GetStarGoalText of Lib.lua, on the nodes of its prefab: the stock
one raises on goal 4 of stage 1 before its last line, the stage clear LuaCall 203, so no clear, no star and no
first-clear prize was stored (the bug); the patched one writes every goal and sends one 203 per stage, and when the
page itself fails (the card list raises here) it still sends 203, lets the page close and reports the error (9605).
check_pause_pages runs UpdateStarGold_GirlTest of UI_MissionPause.lua (the pause menu in a trial fight): the stock
one raises on the same goal, the patched one writes every goal.
check_settings: the five trial map rows of setting.u get scenes that map/scenepath.txt and bundlescene.txt of the
same setting.u list (the GirlTest1_N scenes are in neither); nothing else of the map table changes.
run_tile(event_list_lua) loads event_list.lua and reads the Girl Trial row: it must carry the sprite of an
existing atlas (ui_tx/ui_girltest.u, path UI/UI_GirlTest/<sprite>.png), else the tile shows the "?" picture.
Command: python test_girl_trial.py <release APK>
"""
from pathlib import Path
import sys
import zipfile

from lupa.lua53 import LuaRuntime

import patch_girl_trial as g

# Node|components|active, every node under the root of ui_girltest_prefab.u.
PREFAB = '''
RawImage|RawImage|1
Shadow|RawImage|1
Imggirl|RawImage,UIMultipleAnimation|1
Bg|UIMultipleAnimation|1
Bg/a1|Image|1
Bg/a2|Image|0
Bg/a3|Image|0
Bg/a4|Image|0
Node||1
Node/List|UIMultipleAnimation|1
Node/List/Top||1
Node/List/Top/BtnGo|Image,Button,ButtonAudioPlayer|1
Node/List/Top/BtnGo/Normal|Image|1
Node/List/Top/BtnGo/Boss|Image|1
Node/List/Top/BtnGo/Text|Text|1
Node/List/Top/Line||1
Node/List/Top/Line/LineNormal|Image|1
Node/List/Top/Line/LineNormal/2|Image|1
Node/List/Top/Line/LineBoss|Image|1
Node/List/Top/Line/LineBoss/2|Image|1
Node/List/Below|UIMultipleAnimation|1
Node/List/Below/Bg2|Image|0
Node/List/Below/Bg1|Image|1
Node/List/Below/Other||1
Node/List/Below/Other/Image|Image|1
Node/List/Below/Other/Image (1)|Image|1
Node/List/Below/TitleBg|Image|1
Node/List/Below/TitleBg/Text|Text|1
Node/List/Below/Levelinfo||1
Node/List/Below/Levelinfo/Slider|Slider|1
Node/List/Below/Levelinfo/Slider/Background|Image|1
Node/List/Below/Levelinfo/Slider/Background/Handle|Image|1
Node/List/Below/Levelinfo/Slider/Fill Area||1
Node/List/Below/Levelinfo/Slider/Fill Area/Fill|Image|1
Node/List/Below/Levelinfo/Slider/Handle Slide Area||1
Node/List/Below/Levelinfo/Slider/Handle Slide Area/Handle|Image|1
Node/List/Below/Levelinfo/Slider/Num|Text|1
Node/List/Below/Levelinfo/ItemList|LoopVerticalScrollRect,RectMask2D,Image|0
Node/List/Below/Levelinfo/ItemList/Grid|GridLayoutGroup|1
Node/List/Below/Levelinfo/ItemList/Grid/Item1||1
Node/List/Below/Levelinfo/ItemList/Grid/Item1/Bg|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item1/Star|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item1/Star/Full|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item1/Text|Text|1
Node/List/Below/Levelinfo/ItemList/Grid/Item2||1
Node/List/Below/Levelinfo/ItemList/Grid/Item2/Bg|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item2/Star|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item2/Star/Full|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item2/Text|Text|1
Node/List/Below/Levelinfo/ItemList/Grid/Item3||1
Node/List/Below/Levelinfo/ItemList/Grid/Item3/Bg|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item3/Star|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item3/Star/Full|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item3/Text|Text|1
Node/List/Below/Levelinfo/ItemList/Grid/Item4||1
Node/List/Below/Levelinfo/ItemList/Grid/Item4/Bg|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item4/Star|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item4/Star/Full|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item4/Text|Text|1
Node/List/Below/Levelinfo/ItemList/Grid/Item5||1
Node/List/Below/Levelinfo/ItemList/Grid/Item5/Bg|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item5/Star|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item5/Star/Full|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item5/Text|Text|1
Node/List/Below/Levelinfo/ItemList/Grid/Item6||1
Node/List/Below/Levelinfo/ItemList/Grid/Item6/Bg|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item6/Star|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item6/Star/Full|Image|1
Node/List/Below/Levelinfo/ItemList/Grid/Item6/Text|Text|1
Node/List/Below/Levelinfo/Name|Text,ContentSizeFitter|1
Node/List/Below/Levelinfo/Name/Complete|Image|1
Node/List/Below/Levelinfo/Name/Complete/Text|Text|1
Node/List/Below/Btn|Button,Image,ButtonAudioPlayer|1
Node/List/Below/Btn/Image|Image|1
Node/List/RewardItem|LayoutElement,Button,LoopScrollCallback|1
Node/List/RewardItem/Order|Image|1
Node/List/RewardItem/Icon|Image,Shadow|1
Node/List/RewardItem/TxtNum|Text,Outline|1
Node/List/RewardItem/Get|Image|0
Node/List/RewardItem/Get/Image|Image|1
Node/Normal||0
Node/Normal/Bg|Image|1
Node/Normal/Node|Image,OnEnableEvent,DOTweenAnimation|1
Node/Boss||1
Node/Boss/Bg|Image|1
Node/Boss/Node|Image,OnEnableEvent,DOTweenAnimation|1
Node/SecondNode||1
Node/SecondNode/Boss||0
Node/SecondNode/Boss/Bg|Image|1
Node/SecondNode/Boss/Node|Image,OnEnableEvent,DOTweenAnimation|1
Node/SecondNode/Normal||1
Node/SecondNode/Normal/Bg|Image|1
Node/SecondNode/Normal/Node|Image,OnEnableEvent,DOTweenAnimation|1
Right|UIMultipleAnimation|1
Right/Container|Image|1
Right/Container/Name|RawImage|1
Right/Container/Time||1
Right/Container/Time/Text|Text,Shadow,Outline|1
Right/Container/BtnDes|Image,Button,ButtonAudioPlayer|1
Right/Container/BtnReward|Image,Button,ButtonAudioPlayer|1
Right/BtnNext|Image,Button,ButtonAudioPlayer|1
Right/BtnNext/Image|Image,OnEnableEvent,DOTweenAnimation|1
'''

# Sprites of the atlas ui_tx/ui_girltest.u.
ATLAS = {
    'bg_girltesta1', 'bg_girltesta2', 'bg_girltesta3', 'bg_girltesta4', 'girltest_arrow', 'girltest_bg_bar',
    'girltest_bg_bar2', 'girltest_bg_bar3', 'girltest_bg_black', 'girltest_bg_black2', 'girltest_bg_boss',
    'girltest_bg_none', 'girltest_bg_normal', 'girltest_bg_star1', 'girltest_bg_star2', 'girltest_bg_white',
    'girltest_btn_arrow', 'girltest_btn_event_Mul', 'girltest_btn_info_Mul', 'girltest_challenge_reward_bg',
    'girltest_line', 'girltest_node_boss', 'girltest_node_boss2', 'girltest_node_normal', 'girltest_node_normal2',
    'girltest_select_boss', 'girltest_select_none', 'girltest_select_normal', 'girltest_title_name_Mul',
}

TABLES = {
    'GirlTest': 'activities/girltest/girltest.txt',
    'GirlTestTeam': 'activities/girltest/girltestteam.txt',
    'GirlTestLevel': 'activities/girltest/girltestlevel.txt',
    'GirlTestStarGold': 'activities/girltest/girlteststargold.txt',
    'GirlTestReward': 'activities/girltest/girltestreward.txt',
}

HARNESS = r'''
-- Lib helpers the real scripts use.
function Split(s, sep)
  local out = {}
  if s == nil or s == '' then return out end
  for part in (s .. sep):gmatch('(.-)' .. sep:gsub('%p', '%%%0')) do out[#out + 1] = part end
  return out
end
function LoadBits(v, from, to) return (v >> from) & ((1 << (to - from + 1)) - 1) end
function SetStringValueByIndex(s, i, c) return s:sub(1, i - 1) .. c .. s:sub(i + 1) end
function Eval(s) return load('return ' .. s)() end
function LoadTabFile(path, header)
  local text = TABLE_TEXT[path:lower()]
  assert(text, 'no table ' .. path)
  local lines = {}
  for line in (text .. '\n'):gmatch('([^\r\n]*)\r?\n') do lines[#lines + 1] = line end
  local names = Split(lines[header], '\t')
  local rows = {}
  for i = header + 1, #lines do
    if lines[i] ~= '' then
      local cells, row = Split(lines[i], '\t'), {}
      for k, n in ipairs(names) do row[n] = cells[k] or '' end
      rows[#rows + 1] = row
    end
  end
  return rows
end

TASKS = {}
me = { GetTaskValue = function(self, group, id) return TASKS[group * 100000 + id] or 0 end }
LevelManager = { CheckLevelState = function() return 2 end }
CURRENT_LEVEL = 1
Game = { EquipManagerLocal = {
  GetLevel = function() return CURRENT_LEVEL end,
  SetLevel = function(level) CURRENT_LEVEL = level; LEVEL_SET = level end,
  Instance = { Init = function() end },
} }
Game.ItemMgr = { CreateItem = function() return {} end }
Game.LevelAchieve = setmetatable({ GetKillMonsterBySkill = function() return 0 end },
  { __index = function() return function() return 'x' end end })
TEXT = {}
for i = 1, 5 do
  TEXT['ui.activity.GirlTest1.Stage.' .. i] = 'Trial Stage ' .. i
  TEXT['ui.SP' .. i] = 'Stage ' .. i
end
-- The goal texts the trial uses, with the placeholders of the release text table (Text = string.format).
FMT = {
  ['stargolddes.2'] = 'goal 2 %d', ['stargolddes.3'] = 'goal 3', ['stargolddes.7'] = 'goal 7 %d',
  ['stargolddes.12'] = 'goal 12 %d', ['stargolddes.23'] = 'goal 23 %d%%', ['stargolddes.26'] = 'goal 26 %s',
  ['stargolddes.27'] = 'goal 27 %d %s', ['stargolddes.28'] = 'goal 28 %d/%d', ['stargolddes.29'] = 'goal 29 %d',
  ['stargolddes.32'] = 'goal 32 %d', ['stargolddes.34'] = 'goal 34 %s %d', ['stargolddes.34_1'] = 'goal 34_1 %s',
  ['stargolddes.35'] = 'goal 35 %d%%', ['stargolddes.36'] = 'goal 36 %d', ['stargolddes.37'] = 'goal 37 %d',
  ['stargolddes.38'] = 'goal 38 %d',
}
function Text(key, v1, ...)
  if TEXT[key] then return TEXT[key] end
  if FMT[key] then
    if v1 ~= nil then return string.format(FMT[key], v1, ...) end
    return FMT[key]
  end
  if key:find('^stargolddes%.') then error('no goal text ' .. key) end
  return key
end
function Sprite(path) return { sprite = path } end
function GetItemOrder() return 'order.png' end
function GetSuitName() return 'suit' end
CS = { Game = { ItemMgr = { GetItemInfo = function(g, d, p, l)
  return { G = g, D = d, P = p, L = l, ColorFlag = 1, IconId = 'icon' .. g .. d .. p .. l } end } } }
CardCommon = { IsCard = function() return false end, FullLevel = function() end }
UIREG, OPENED, CALLS = {}, {}, {}
UI = {
  Register = function(name) local t = {}; UIREG[name] = t; return t end,
  Open = function(name, ...) OPENED[#OPENED + 1] = { name = name, args = { ... } } end,
  OpenAsChild = function(name, ...) OPENED[#OPENED + 1] = { name = name, child = true, args = { ... } } end,
  CloseAndOpen = function(name, ...) OPENED[#OPENED + 1] = { name = name, args = { ... } } end,
  Call = function(name, fn, ...)
    CALLS[#CALLS + 1] = name .. ':' .. fn
    if name == 'UI_Player' and fn == 'ShowOrHide' then PLAYER_AREA = ... end
  end,
  IsOpen = function(name) return CHILD_OPEN == name end,
}
function typeof(x) return x end

-- The scene: a transform that is its own game object, with the components the prefab has.
local COMPONENTS = {
  Text = function() return { text = '' } end,
  Image = function() return { sprite = nil } end,
  RawImage = function() return {} end,
  Slider = function() return { value = 0, maxValue = 1 } end,
  Button = function()
    local b = { listeners = {} }
    b.onClick = {
      RemoveAllListeners = function() b.listeners = {} end,
      AddListener = function(_, fn) b.listeners[#b.listeners + 1] = fn end,
    }
    return b
  end,
}
NODES = {}
local function node(path, comps, active)
  local n = { path = path, active = active, comp = {} }
  for _, c in ipairs(comps) do if COMPONENTS[c] then n.comp[c] = COMPONENTS[c]() end end
  n.gameObject = { SetActive = function(_, v) n.active = v end }
  n.transform = n
  n.localScale = { x = 1, y = 1, z = 1 }
  n.position = { x = 0, y = 0, z = 0 }
  n.rect = { xMin = -100, xMax = 100 }
  function n:InverseTransformPoint(p) return p end
  function n:TransformPoint(p) return p end
  function n:Find(rel)
    if rel == '' then return self end
    return NODES[(self.path == '' and '' or self.path .. '/') .. rel]
  end
  function n:GetComponent(kind) return self.comp[kind] end
  function n:SetActive(v) self.active = v end
  NODES[path] = n
  return n
end
function buildScene(lines)
  NODES = {}
  local root = node('', {}, true)
  for line in lines:gmatch('[^\n]+') do
    local path, comps, active = line:match('^(.-)|(.-)|(%d)$')
    local list = {}
    for c in comps:gmatch('[^,]+') do list[#list + 1] = c end
    node(path, list, active == '1')
  end
  return root
end

function newUi(class, root)
  local ui = setmetatable({ pRoot = root }, { __index = class })
  function ui:GetComponent(kind, path, from)
    local trans = from or self.pRoot.transform
    if path and #path > 0 then trans = trans:Find(path) end
    if not trans then return nil end
    return trans:GetComponent(kind)
  end
  function ui:Find(path, from) return (from or self.pRoot.transform):Find(path) end
  function ui:OnClickAndClear(path, fn, from)
    local btn = self:GetComponent('Button', path, from)
    if not btn then return end
    btn.onClick:RemoveAllListeners(); btn.onClick:AddListener(fn)
    return btn
  end
  function ui:ClearChildCache() end
  return ui
end
'''

SCENARIO = r'''
local script_source = src
local root = buildScene(PREFAB)
load(script_source, 'UI_GirlTest')()
local class = UIREG.UI_GirlTest
local ui = newUi(class, root)
local out = {}
local function try(label, fn)
  local ok, err = pcall(fn)
  out[label] = ok and 'ok' or tostring(err)
  return ok
end
local function text(path) local c = NODES[path] and NODES[path].comp.Text; return c and c.text or nil end
local function active(path) return NODES[path].active end

GirlTestLogic:OnReceive_GirlTest_OpenQi_Now({ Result = 1 })
-- UI.Open: UI.__SetCamera sets the canvas order to the layer of uiconfig.txt, then DoOpen runs OnOpen.
local LAYERS = {}
for _, row in ipairs(LoadTabFile('uiconfig.txt', 2)) do LAYERS[row.Name] = tonumber(row.Layer) end
out.layers = { girlTest = LAYERS.UI_GirlTest, player = LAYERS.UI_Player, challenge = LAYERS.UI_Challenge,
  help = LAYERS.UI_CafeImgHelp, item = LAYERS.UI_ItemNormal }
root.comp.Canvas = { sortingOrder = LAYERS.UI_GirlTest }
-- Unity's Instantiate of the next arrow: a new node Right/BtnPrev with a Button and no listeners.
NODES['Right/BtnNext'].position = { x = 400, y = 7, z = 0 }
CS.UnityEngine = {
  Vector3 = function(x, y, z) return { x = x, y = y, z = z } end,
  Object = { Instantiate = function(go, parent)
    assert(go == NODES['Right/BtnNext'].gameObject and parent == NODES['Right'], 'not a copy of the next arrow')
    local copy = { path = 'Right/BtnPrev', active = true, comp = { Button = nil }, localScale = { x = 1, y = 1, z = 1 },
      position = { x = 400, y = 7, z = 0 } }
    copy.comp.Button = (function()
      local b = { listeners = {} }
      b.onClick = { RemoveAllListeners = function() b.listeners = {} end,
        AddListener = function(_, fn) b.listeners[#b.listeners + 1] = fn end }
      return b end)()
    copy.transform = copy
    copy.gameObject = copy
    function copy:GetComponent(kind) return self.comp[kind] end
    PREV = copy
    return copy
  end },
}
NODES['Right/BtnNext'].parent = NODES['Right']
try('init', function() ui:OnInit() end)
try('open', function() ui:OnOpen() end)
out.canvasOrder = root.comp.Canvas.sortingOrder
out.playerArea = PLAYER_AREA
local B = 'Node/List/Below/'
out.titleAfterOpen = text(B .. 'TitleBg/Text') or ''
out.startListeners = #NODES[B .. 'Btn'].comp.Button.listeners
out.stageListeners = #NODES['Node/List/Top/BtnGo'].comp.Button.listeners
if out.init ~= 'ok' or out.open ~= 'ok' then return out end

out.stage1 = { title = text(B .. 'TitleBg/Text'), short = text(B .. 'Levelinfo/Name'), button = text('Node/List/Top/BtnGo/Text'),
  slider = NODES[B .. 'Levelinfo/Slider'].comp.Slider.value, sliderMax = NODES[B .. 'Levelinfo/Slider'].comp.Slider.maxValue,
  sliderText = text(B .. 'Levelinfo/Slider/Num'), goalsShown = active(B .. 'Levelinfo/ItemList'),
  goal1 = text(B .. 'Levelinfo/ItemList/Grid/Item1/Text'), goal4 = text(B .. 'Levelinfo/ItemList/Grid/Item4/Text'),
  goal6 = text(B .. 'Levelinfo/ItemList/Grid/Item6/Text'),
  full1 = active(B .. 'Levelinfo/ItemList/Grid/Item1/Star/Full'), full3 = active(B .. 'Levelinfo/ItemList/Grid/Item3/Star/Full'),
  complete = active(B .. 'Levelinfo/Name/Complete'), boss = active('Node/List/Top/BtnGo/Boss'),
  rewardShown = active('Node/List/RewardItem'), rewardNum = text('Node/List/RewardItem/TxtNum'),
  rewardIcon = NODES['Node/List/RewardItem/Icon'].comp.Image.sprite and NODES['Node/List/RewardItem/Icon'].comp.Image.sprite.sprite,
  got = active('Node/List/RewardItem/Get'), stars = text('Right/Container/Time/Text'),
  secondNode = active('Node/SecondNode'), bossNode = active('Node/Boss') }

local tap = NODES['Node/List/Top/BtnGo'].comp.Button.listeners[1]
local arrow = NODES['Right/BtnNext'].comp.Button.listeners[1]
tap()
out.afterTap = { title = text(B .. 'TitleBg/Text'), complete = active(B .. 'Levelinfo/Name/Complete'),
  slider = NODES[B .. 'Levelinfo/Slider'].comp.Slider.value }
arrow(); arrow(); arrow()
out.stage5 = { title = text(B .. 'TitleBg/Text'), boss = active('Node/List/Top/BtnGo/Boss'),
  normal = active('Node/List/Top/BtnGo/Normal') }
arrow()
out.wrapped = text(B .. 'TitleBg/Text')
-- the back arrow: from stage 1 to 5, then 4
local prev = PREV and PREV.comp.Button.listeners[1]
if prev then
  prev(); local p1 = text(B .. 'TitleBg/Text')
  prev(); local p2 = text(B .. 'TitleBg/Text')
  arrow(); arrow()
  out.prev = { name = PREV.name, scaleX = PREV.localScale.x, x = PREV.position.x, y = PREV.position.y,
    steps = { p1, p2 }, back = text(B .. 'TitleBg/Text') }
else
  out.prev = { missing = true }
end
tap()
-- stage 2: start
NODES[B .. 'Btn'].comp.Button.listeners[1]()
local child = OPENED[#OPENED]
out.start = { level = LEVEL_SET, name = child.name, child = child.child, type = child.args[1], row = child.args[2].LevelId,
  hidden = not root.active }
CHILD_OPEN = 'UI_LevelInfoNew'
local back = ui:TryReturn()
out.back = { result = back, shown = root.active, call = CALLS[#CALLS] }
CHILD_OPEN = nil
out.backAgain = ui:TryReturn()
-- the two other buttons
NODES['Right/Container/BtnReward'].comp.Button.listeners[1]()
out.rewardPage = OPENED[#OPENED].name
return out
'''


# UI_LevelInfoNew:Update_GirlTest (the stage page) on a page whose nodes all exist, for each of the five stages.
STAGE_PAGE = r'''
function runStagePages(src)
  local body = src:match('(function tbClass:Update_GirlTest%(data%).-\nend\n)')
  assert(body, 'no Update_GirlTest')
  local tbClass = {}
  assert(load('local tbClass = ...\n' .. body))(tbClass)
  GirlTestLogic:OnReceive_GirlTest_OpenQi_Now({ Result = 1 })
  local out = {}
  for stage = 1, 5 do
    local nodes = {}
    local function auto(path)
      local n = nodes[path]
      if not n then
        n = { path = path, text = 'placeholder' }
        n.gameObject = { SetActive = function() end }
        nodes[path] = n
      end
      return n
    end
    local page = setmetatable({}, { __index = tbClass })
    page.obj_Monsters, page.obj_Challenge, page.obj_Target = auto('Monsters'), auto('Challenge'), auto('Target')
    page.obj_List, page.obj_Bottom = auto('List'), auto('Bottom')
    function page:Find(path, from) return auto((from and from.path .. '/' or '') .. path) end
    function page:GetComponent(_, path, from) return auto((from and from.path .. '/' or '') .. path) end
    function page:ShowMonster() end
    local ok, err = pcall(page.Update_GirlTest, page, GirlTestLogic:GetGirlTest_Level_Now(stage))
    local texts = {}
    for k = 1, 6 do texts[k] = auto('Challenge/Stars/Viewport/Container/Star' .. k .. '/Text').text end
    out[stage] = { result = ok and 'ok' or tostring(err), texts = texts }
  end
  return out
end
'''

# Node paths that GirlTestShow (UI_MissionSuccess.lua) and UpdateStarGold_GirlTest (UI_MissionPause.lua) use; every
# one is in the prefab of the release (ui/ui_missionsuccess_prefab.u, ui/ui_missionpause_prefab.u). A path not listed
# here is nil, as Transform.Find gives it in the game.
RESULT_NODES = ['Panel/TxtLevel/Text', 'Panel/Exp', 'Panel/TxtDes1', 'Panel/Stars', 'Panel/ActMission',
                'Panel/ActMission/Line1', 'Panel/ActMission/Line2', 'Panel/ActMission/Score',
                'Panel/ActMission/Line1/Item'] + [
    'Panel/ActMission/Line1/Item/Rank%d%s' % (k, part) for k in range(1, 7)
    for part in ('', '/Text', '/Mask/Get', '/Mask/LatestGet')]
PAUSE_NODES = ['Panel/Stars', 'Panel/Stars2'] + [
    'Panel/%s/Star%d%s' % (row, k, part) for row in ('Stars', 'Stars2') for k in (1, 2, 3)
    for part in ('', '/Text', '/Blank/Full')]

# The result page and the pause menu of a trial fight, stage by stage. LuaCall:CallServer is recorded.
FIGHT_PAGES = r'''
LuaCall = { GirlTest_LevelPass = 203, CallServer = function(self, cmd, tb) SENT[#SENT + 1] = { cmd = cmd, tb = tb } end }

local function pageNodes(list)
  local set, nodes = {}, {}
  for line in list:gmatch('[^\n]+') do set[line] = true end
  local function node(path)
    if not set[path] then return nil end
    local n = nodes[path]
    if not n then
      n = { path = path, text = 'placeholder' }
      n.gameObject = { SetActive = function(_, v) n.active = v end }
      function n:Find(rel) return node(self.path .. '/' .. rel) end
      nodes[path] = n
    end
    return n
  end
  return node, nodes
end

local function loadFunctions(src, pattern)
  local tbClass, n = {}, 0
  for body in ('\n' .. src):gmatch(pattern) do
    assert(load('local tbClass = ...\n' .. body))(tbClass)
    n = n + 1
  end
  assert(n > 0, 'no function ' .. pattern)
  return tbClass
end

-- GirlTestShow of UI_MissionSuccess.lua with GetStarGoalText of Lib.lua. failCard: ShowCard raises.
function runResultPages(src, lib, failCard)
  local tbClass = loadFunctions(src, '\n(function tbClass:GirlTestShow%a*%(%)\n.-\nend)\n')
  local fn = ('\n' .. lib):match('\n(function GetStarGoalText%(.-\nend)\n')
  assert(fn, 'no GetStarGoalText')
  assert(load(fn))()
  GirlTestLogic:OnReceive_GirlTest_OpenQi_Now({ Result = 1 })
  local out = {}
  for stage = 1, 5 do
    SENT = {}
    CURRENT_LEVEL = stage
    local node, nodes = pageNodes(RESULT_NODES)
    local page = setmetatable({}, { __index = tbClass })
    function page:Find(path, from) return node((from and from.path .. '/' or '') .. path) end
    function page:GetComponent(_, path, from) return node((from and from.path .. '/' or '') .. path) end
    function page:ShowCard() if failCard then error('card list failed') end end
    function page:ShowObjOk(v) self.okShown = v end
    local ok, err = pcall(page.GirlTestShow, page)
    local texts, calls = {}, {}
    for k = 1, 6 do
      local t = nodes['Panel/ActMission/Line1/Item/Rank' .. k .. '/Text']
      texts[k] = t and t.text or 'not reached'
    end
    for i, c in ipairs(SENT) do
      calls[i] = { cmd = c.cmd, level = c.tb.levelID, pass = c.tb.passType, info = c.tb.info, where = c.tb.sWhere }
    end
    out[stage] = { result = ok and 'ok' or tostring(err), texts = texts, calls = calls, okShown = page.okShown == true }
  end
  return out
end

-- UpdateStarGold_GirlTest of UI_MissionPause.lua.
function runPausePages(src)
  local tbClass = loadFunctions(src, '\n(function tbClass:UpdateStarGold_GirlTest%(%)\n.-\nend)\n')
  GirlTestLogic:OnReceive_GirlTest_OpenQi_Now({ Result = 1 })
  local out = {}
  for stage = 1, 5 do
    CURRENT_LEVEL = stage
    local node, nodes = pageNodes(PAUSE_NODES)
    local page = setmetatable({ reward = { gameObject = { SetActive = function() end } } }, { __index = tbClass })
    function page:Find(path, from) return node((from and from.path .. '/' or '') .. path) end
    function page:GetComponent(_, path, from) return node((from and from.path .. '/' or '') .. path) end
    local ok, err = pcall(page.UpdateStarGold_GirlTest, page)
    local texts = {}
    for k = 1, 6 do
      local t = nodes['Panel/' .. (k <= 3 and 'Stars/Star' .. k or 'Stars2/Star' .. (k - 3)) .. '/Text']
      texts[k] = t and t.text or 'not reached'
    end
    out[stage] = { result = ok and 'ok' or tostring(err), texts = texts }
  end
  return out
end
'''


def lua_table(rt, value):
    """A Python dict as a Lua table of strings."""
    return rt.eval('(function(t) return t end)')(value)


def to_python(table):
    if hasattr(table, 'items'):
        return {k: to_python(v) for k, v in table.items()}
    return table


def table_texts(setting):
    """The five Girl Trial tables and uiconfig.txt (the layer of each UI) of a release setting.u, read once:
    {lower-case Lua path: text}."""
    import asset_tools as w
    _, _, _, plain = w.unity.decode(setting)
    env = w.unity.UnityPy.load(plain)
    out = {}
    for path in TABLES.values():
        text = env.container['assets/_game/settinggen/' + path].deref().read_typetree()['m_Script']
        out['activities/' + path.split('activities/')[1]] = text
    text = env.container['assets/_game/settinggen/uiconfig.txt'].deref().read_typetree()['m_Script']
    out['uiconfig.txt'] = text if isinstance(text, str) else text.decode('utf8')
    return out


def make_runtime(texts, scripts):
    rt = LuaRuntime(unpack_returned_tuples=False)
    rt.globals().TABLE_TEXT = rt.table_from(texts)
    rt.globals().PREFAB = '\n'.join(line.strip() for line in PREFAB.strip().split('\n'))
    rt.execute(HARNESS)
    for name in ('GirlTestConfig.lua', 'GirlTestLogic.lua'):
        rt.execute('(assert(load(...)))()', scripts[name].decode('utf8'))
    return rt


def replay(texts, scripts, ui_script):
    rt = make_runtime(texts, scripts)
    # Stage 1 cleared (digit 1 of task 3 = 1), goals 1 and 2 of stage 1 won (task 11 digits 1, 2: 1 | 2 << 2).
    rt.execute('TASKS[33 * 100000 + 3] = 1; TASKS[33 * 100000 + 11] = 1 | (2 << 2)')
    return to_python(rt.eval('function(src) ' + SCENARIO + ' end')(ui_script.decode('utf8')))


def stage_pages(texts, scripts, page_script):
    rt = make_runtime(texts, scripts)
    rt.execute(STAGE_PAGE)
    out = to_python(rt.eval('runStagePages')(page_script.decode('utf8').replace('\r\n', '\n')))
    return {stage: {'result': r['result'], 'texts': [r['texts'][k] for k in range(1, 7)]} for stage, r in out.items()}


def check_stage_pages(texts, scripts, stock_page, patched_page):
    """Stock: goal 4 of stage 1 (34 with no count) raises in string.format, goals 4-6 keep their placeholder.
    Patched: every goal of the five stages has its text."""
    stock = stage_pages(texts, scripts, stock_page)
    assert stock[1]['result'] != 'ok' and 'format' in stock[1]['result'], stock[1]
    assert stock[1]['texts'][3:] == ['placeholder'] * 3, stock[1]
    got = stage_pages(texts, scripts, patched_page)
    for stage, r in got.items():
        assert r['result'] == 'ok', (stage, r)
        assert all(t.startswith('goal ') for t in r['texts']), (stage, r)
    assert got[1]['texts'][3] == 'goal 34_1 x', got[1]
    return {'stockStage1': stock[1]['result'][:80], 'goals': {s: r['texts'] for s, r in got.items()}}


def fight_runtime(texts, scripts):
    rt = make_runtime(texts, scripts)
    rt.globals().RESULT_NODES = '\n'.join(RESULT_NODES)
    rt.globals().PAUSE_NODES = '\n'.join(PAUSE_NODES)
    # As in replay: stage 1 cleared, goals 1 and 2 of stage 1 won before this fight.
    rt.execute('TASKS[33 * 100000 + 3] = 1; TASKS[33 * 100000 + 11] = 1 | (2 << 2)')
    rt.execute(FIGHT_PAGES)
    return rt


def result_pages(texts, scripts, result_script, lib_script, fail_card=False):
    rt = fight_runtime(texts, scripts)
    out = to_python(rt.eval('runResultPages')(result_script.decode('utf8').replace('\r\n', '\n'),
                                              lib_script.decode('utf8').replace('\r\n', '\n'), fail_card))
    return {stage: {'result': r['result'], 'texts': [r['texts'][k] for k in range(1, 7)],
                    'calls': [r['calls'][i] for i in sorted(r['calls'])], 'okShown': r['okShown']}
            for stage, r in out.items()}


def check_result_pages(texts, scripts, stock_result, patched_result, lib_script):
    """Stock: goal 4 of stage 1 raises before the stage clear call; patched: every stage sends it once, also when
    the page fails."""
    stock = result_pages(texts, scripts, stock_result, lib_script)
    assert stock[1]['result'] != 'ok' and 'format' in stock[1]['result'], stock[1]
    assert stock[1]['calls'] == [] and stock[1]['okShown'] is False, stock[1]
    assert stock[2]['result'] == 'ok' and [c['cmd'] for c in stock[2]['calls']] == [203], stock[2]
    got = result_pages(texts, scripts, patched_result, lib_script)
    for stage, r in got.items():
        assert r['result'] == 'ok' and r['okShown'] is True, (stage, r)
        assert all(t.startswith('goal ') for t in r['texts']), (stage, r)
        assert r['calls'] == [{'cmd': 203, 'level': stage, 'pass': 1, 'info': '221111' if stage == 1 else '111111'}], \
            (stage, r)
    assert got[1]['texts'][3] == 'goal 34_1 x', got[1]
    stock_fail = result_pages(texts, scripts, stock_result, lib_script, fail_card=True)
    assert all(r['calls'] == [] for r in stock_fail.values()), stock_fail
    failed = result_pages(texts, scripts, patched_result, lib_script, fail_card=True)
    for stage, r in failed.items():
        assert r['result'] == 'ok' and r['okShown'] is True, (stage, r)
        clear, report = r['calls']
        assert clear == {'cmd': 203, 'level': stage, 'pass': 1, 'info': '221111' if stage == 1 else '111111'}, r
        assert report['cmd'] == 9605 and report['where'] == 'girl trial result', r
    return {'stockStage1': stock[1]['result'][:80], 'calls': {s: r['calls'][0]['info'] for s, r in got.items()},
            'goals1': got[1]['texts'], 'pageFailedStillSends': True}


# Taps on the result page of a trial fight: GotoNext of UI_MissionSuccess.lua. A tap reaches GotoNext only while the
# Button of Panel is on; ShowAward turns it off on its first line (checked on the stock script below).
RESULT_TAPS = r'''
function runResultTaps(src, haveReward)
  local tbClass = {}
  local body = ('\n' .. src):match('\n(function tbClass:GotoNext%(%)\n.-\nend)\n')
  assert(body, 'no GotoNext')
  assert(load('local tbClass = ...\n' .. body))(tbClass)
  local timers = {}
  Game = { Timer = { Add = function(_, fn) timers[#timers + 1] = fn end } }
  local button = { enabled = true }
  local function obj() return { gameObject = { SetActive = function() end } } end
  local page = setmetatable({ IsGirlTest = true, GirlTest_ClickNum = 0, HaveReward = haveReward, ends = 0,
    delayShow = obj(), pageInfo = obj(), pageInfo_2 = obj(), pnlReward = { tran = obj() },
    rootPanel = { gameObject = { GetComponent = function(_, kind) assert(kind == 'Button'); return button end } } },
    { __index = tbClass })
  function page:ShowAward() button.enabled = false end
  function page:OnEnd() self.ends = self.ends + 1 end
  local function tap() if button.enabled then page:GotoNext() end end
  tap()
  local afterPrize = button.enabled
  for _, fn in ipairs(timers) do fn() end
  tap()
  return { ends = page.ends, enabledAfterPrize = afterPrize, enabledAfterTimer = button.enabled, timers = #timers }
end
'''


def result_taps(result_script, have_reward=True):
    from lupa.lua53 import LuaRuntime
    rt = LuaRuntime(unpack_returned_tuples=True)
    rt.execute(RESULT_TAPS)
    return to_python(rt.eval('runResultTaps')(result_script.decode('utf8').replace('\r\n', '\n'), have_reward))


def check_result_taps(stock_result, patched_result):
    """Stock: the first tap shows the prize, ShowAward turns off the tap of the page and the trial branch never turns
    it on, so the second tap never closes the page (Alex, release 113). Patched: a timer turns it on, the second tap
    closes the page."""
    text = stock_result.decode('utf8').replace('\r\n', '\n')
    show = text[text.index('function tbClass:ShowAward('):]
    assert "self.rootPanel.gameObject:GetComponent('Button').enabled = false;" in show[:400], show[:400]
    stock = result_taps(stock_result)
    assert stock == {'ends': 0, 'enabledAfterPrize': False, 'enabledAfterTimer': False, 'timers': 0}, stock
    got = result_taps(patched_result)
    assert got == {'ends': 1, 'enabledAfterPrize': False, 'enabledAfterTimer': True, 'timers': 1}, got
    no_prize = result_taps(patched_result, have_reward=False)
    # No prize: the first tap already closes the page (OnEnd); the tap is never turned off.
    assert no_prize['ends'] >= 1 and no_prize['timers'] == 0 and no_prize['enabledAfterPrize'] is True, no_prize
    return {'stock': stock, 'patched': got}


# OnOpen of UI_MissionFailed.lua as a lost trial fight opens it (activity.lua OnFailed, type 5): no activity data,
# LevelManager.bActivity set by the trial stage. OnClickAndClear and SetActive are recorded.
FAILED_PAGE = r'''
function runFailedPage(src, withData)
  local tbClass = {}
  local body = ('\n' .. src):match('\n(function tbClass:OnOpen%(tbActivityData%)\n.-\nend)\n')
  assert(body, 'no OnOpen')
  assert(load('local tbClass = ...\n' .. body))(tbClass)
  local types = setmetatable({}, { __index = function(t, k) local v = 1000 + #k; rawset(t, k, v); return v end })
  types.Bounty = 3
  ActivitiesLogic = { ActivityType = types, CurActivityType = withData and 3 or 5, tbCurTowerLevelConfig = {} }
  RemakeActivity = { AutoState = 0 }
  LevelManager = { bActivity = true, GetCurrLevelInfo = function() return nil end }
  CS = { Online = { FightConfig = { IsOnlineClient = false } }, UNet = { ReConnection = {} } }
  Game = { GameMode = { levelType = 5, levelName = 'Trial Stage 2' }, Timer = { Add = function() end } }
  UI = { IsOpen = function() return false end }
  UIText = function(k) return k end
  Text = function(k) return k end
  me = { GetPlayerLevelData = function() return true end }
  local binds, active = {}, {}
  local page = setmetatable({ objBtnReport = { SetActive = function() end }, txtTitle = {}, tips = {}, oks = 0 },
    { __index = tbClass })
  function page:Find(path)
    return { gameObject = { SetActive = function(_, v) active[path] = v end } }
  end
  function page:GetComponent() return {} end
  function page:OnClickAndClear(path, fn, from) if not from then binds[path] = fn end end
  function page:OnOk() self.oks = self.oks + 1 end
  function page:SetEnerge() end
  function page:CloseOther() end
  function page:ShowResourceBar() end
  function page:ReflashTips() end
  page:OnOpen(withData and { tbLevelConfig = {} } or nil)
  local exit = binds['Panel/Content/CoopBtns/Btns/BtnExit']
  if exit then exit() end
  return { exitBound = exit ~= nil, oks = page.oks,
           continueShown = active['Panel/Content/CoopBtns/Btns/BtnContinue'] ~= false }
end
'''


def failed_page(failed_script, with_data=False):
    from lupa.lua53 import LuaRuntime
    rt = LuaRuntime(unpack_returned_tuples=True)
    rt.execute(FAILED_PAGE)
    return to_python(rt.eval('runFailedPage')(failed_script.decode('utf8').replace('\r\n', '\n'), with_data))


def check_failed_pages(stock_failed, patched_failed):
    """Stock: a lost trial fight (no activity data) leaves Exit without a listener and Try Again on screen (Alex,
    release 115). Patched: Exit leaves the fight (OnOk), Try Again hidden; a fight with data (Bounty) unchanged."""
    stock = failed_page(stock_failed)
    assert stock == {'exitBound': False, 'oks': 0, 'continueShown': True}, stock
    got = failed_page(patched_failed)
    assert got == {'exitBound': True, 'oks': 1, 'continueShown': False}, got
    for script in (stock_failed, patched_failed):
        bounty = failed_page(script, with_data=True)
        assert bounty == {'exitBound': True, 'oks': 1, 'continueShown': True}, bounty
    return {'stock': stock, 'patched': got}


def pause_pages(texts, scripts, pause_script):
    rt = fight_runtime(texts, scripts)
    out = to_python(rt.eval('runPausePages')(pause_script.decode('utf8').replace('\r\n', '\n')))
    return {stage: {'result': r['result'], 'texts': [r['texts'][k] for k in range(1, 7)]} for stage, r in out.items()}


def check_pause_pages(texts, scripts, stock_pause, patched_pause):
    stock = pause_pages(texts, scripts, stock_pause)
    assert stock[1]['result'] != 'ok' and 'format' in stock[1]['result'], stock[1]
    assert all(t in ('placeholder', 'not reached') for t in stock[1]['texts'][3:]), stock[1]
    got = pause_pages(texts, scripts, patched_pause)
    for stage, r in got.items():
        assert r['result'] == 'ok' and all(t.startswith('goal ') for t in r['texts']), (stage, r)
    assert got[1]['texts'][3] == 'goal 34_1 x', got[1]
    return {'stockStage1': stock[1]['result'][:80], 'goals1': got[1]['texts']}


def run_tile(event_list_lua):
    rt = LuaRuntime(unpack_returned_tuples=False)
    rt.execute(r'''
local stub
stub = setmetatable({}, { __index = function() return stub end, __newindex = function() end,
  __call = function() return stub end, __concat = function() return '' end })
setmetatable(_G, { __index = function(_, k) return stub end })
EventList = {}
GirlTestConfig = { tb_GirlTest = { [1] = { tb_begintime = { '2019', '01', '01', '00', '00' } } } }
''')
    rt.execute('(assert(load(...)))()', event_list_lua)
    row = rt.eval(r'''function()
  for _, family in ipairs(EventList.FAMILIES) do
    if family.key == 'girltest' then return family.rows()[1] end
  end
end''')()
    return to_python(row)


# The scripts the recipe changes and the ones the checks read.
SCREEN, STAGE_PAGE_NAME, RESULT, PAUSE = 'UI_GirlTest.lua', 'UI_LevelInfoNew.lua', 'UI_MissionSuccess.lua',     'UI_MissionPause.lua'
FAILED = 'UI_MissionFailed.lua'
READ = {'GirlTestConfig.lua', 'GirlTestLogic.lua', 'Lib.lua'}


def check_all(texts, scripts, stock_scripts, patched_scripts, event_list_lua):
    """stock_scripts, patched_scripts: {name: bytes} of SCREEN, STAGE_PAGE_NAME, RESULT, PAUSE; scripts: READ."""
    stock = replay(texts, scripts, stock_scripts[SCREEN])
    assert stock['init'] != 'ok' and stock['open'] != 'ok', stock
    assert stock['titleAfterOpen'] == '' and stock['startListeners'] == 0, stock
    got = replay(texts, scripts, patched_scripts[SCREEN])
    assert got['init'] == 'ok' and got['open'] == 'ok', got
    # The top bar: only this area key shows the Back and Home buttons (UI_Player:ShowOrHide).
    assert got['playerArea'] == g.PLAYER_AREA, got['playerArea']
    # ... and the screen must not cover the bar: the release's layers put it over UI_Player (the bug).
    layers = got['layers']
    assert layers['girlTest'] > layers['player'] and stock['canvasOrder'] == layers['girlTest'], (layers, stock)
    assert got['canvasOrder'] < min(layers['player'], layers['challenge'], layers['help'], layers['item']),         (layers, got['canvasOrder'])
    s1 = got['stage1']
    assert s1['title'] == 'Trial Stage 1' and s1['short'] == 'Stage 1', s1
    assert s1['button'] == 'Stage 1  >' and s1['boss'] is False, s1
    assert s1['slider'] == 2 and s1['sliderMax'] == 6 and s1['sliderText'] == '2/6', s1
    assert s1['goalsShown'] is True and s1['goal1'].startswith('goal 2 ') and s1['goal6'].startswith('goal 35 '), s1
    assert s1['goal4'] == 'goal 34_1 x', s1
    assert s1['full1'] is True and s1['full3'] is False, s1
    assert s1['complete'] is True and s1['rewardShown'] is True and s1['rewardNum'] == '10', s1
    assert s1['rewardIcon'] == 'icon15211' and s1['got'] is True and s1['stars'] == 'Stars 2', s1
    assert s1['secondNode'] is False and s1['bossNode'] is False, s1
    assert got['afterTap']['title'] == 'Trial Stage 2' and got['afterTap']['slider'] == 0, got
    assert got['afterTap']['complete'] is False, got
    assert got['stage5'] == {'title': 'Trial Stage 5', 'boss': True, 'normal': False}, got
    assert got['wrapped'] == 'Trial Stage 1', got
    # The back arrow (Alex, release 117: "I want 5 4 3 2 1"): a copy of the next arrow turned left, on the left of
    # the stage panel at a third of the next arrow's distance; from stage 1 it shows 5, then 4.
    assert got['prev'] == {'name': 'BtnPrev', 'scaleX': -1, 'x': -200, 'y': 7,
                           'steps': {1: 'Trial Stage 5', 2: 'Trial Stage 4'}, 'back': 'Trial Stage 1'}, got['prev']
    assert got['start'] == {'level': 2, 'name': 'UI_LevelInfoNew', 'child': True, 'type': 5, 'row': 2,
                            'hidden': True}, got
    assert got['back'] == {'result': False, 'shown': True, 'call': 'UI_LevelInfoNew:OnClickClose'}, got
    assert got['backAgain'] is True and got['rewardPage'] == 'UI_Challenge', got
    row = run_tile(event_list_lua)
    icon = row.get('Icon') or ''
    assert icon.startswith('UI/UI_GirlTest/') and icon.endswith('.png'), row
    assert icon[len('UI/UI_GirlTest/'):-4] in ATLAS, icon
    pages = check_stage_pages(texts, scripts, stock_scripts[STAGE_PAGE_NAME], patched_scripts[STAGE_PAGE_NAME])
    result = check_result_pages(texts, scripts, stock_scripts[RESULT], patched_scripts[RESULT], scripts['Lib.lua'])
    pause = check_pause_pages(texts, scripts, stock_scripts[PAUSE], patched_scripts[PAUSE])
    taps = check_result_taps(stock_scripts[RESULT], patched_scripts[RESULT])
    failed = check_failed_pages(stock_scripts[FAILED], patched_scripts[FAILED])
    return {'resultTaps': taps, 'failedPage': failed,'stockInit': stock['init'][:60], 'stage1': s1['title'], 'goals1': [s1['goal%d' % k] for k in (1, 4, 6)],
            'tileIcon': icon, 'canvas': {'stock': stock['canvasOrder'], 'patched': got['canvasOrder'],
                                         'player': layers['player']},
            'stagePage': pages, 'resultPage': result, 'pauseMenu': pause}


def run_bundle(built, stock_bundle, setting):
    """The same checks on the scripts of a built lua.u (the scripts of g.LUA_NAMES; the tile's row sits in
    UI_FightMode.lua)."""
    from test_event_list import scripts_from_bundle
    names = g.LUA_NAMES | READ | {'UI_FightMode.lua'}
    stock = scripts_from_bundle(stock_bundle, names)
    patched = scripts_from_bundle(built, names)
    for name in g.LUA_NAMES:
        assert g.PATCHED_MARKER.encode() in patched[name], name
    fight = patched['UI_FightMode.lua'].decode('utf8')
    start = fight.index('EventList = EventList or {}')
    return check_all(table_texts(setting), stock, stock, patched, fight[start:])


# ---------------------------------------------------------------- setting.u

def setting_text(plain, path):
    import asset_tools as w
    env = w.unity.UnityPy.load(plain)
    text = env.container['assets/_game/settinggen/' + path].deref().read_typetree()['m_Script']
    return text if isinstance(text, str) else text.decode('utf8')


def check_settings(before, after):
    """Only the scene of the five trial map rows changes; each new scene is in both scene lists of the same
    setting.u (map/scenepath.txt, bundlescene.txt), the old names are in neither."""
    import json
    import asset_tools as w
    rows = []
    for data in (before, after):
        _, raw, _, plain = w.unity.decode(data)
        rows.append({r['id']: r for r in w.typed_tables(raw, {g.MAP_TABLE})[g.MAP_TABLE]['value']['list']})
    old_rows, new_rows = rows
    paths = json.loads(setting_text(plain, 'map/scenepath.txt'))['sceneToPaths']
    listed = set(json.loads(setting_text(plain, 'bundlescene.txt'))['dicBundleScene'])
    assert old_rows.keys() == new_rows.keys()
    for map_id in old_rows:
        old, new = old_rows[map_id], new_rows[map_id]
        changed = {k for k in old if old[k] != new[k]}
        assert changed == ({'scene'} if map_id in g.MAP_SCENES else set()), (map_id, changed)
    scenes = {}
    for map_id, (old, new) in sorted(g.MAP_SCENES.items()):
        assert old_rows[map_id]['scene'] == old and old not in paths, (map_id, old)
        assert new_rows[map_id]['scene'] == new and paths[new] in listed, (map_id, new)
        assert new_rows[map_id]['prefab'] == old + '.prefab', new_rows[map_id]
        scenes[map_id] = new
    return scenes


def run_settings(encoded):
    """Build on a setting.u (after the other settings recipes) and check it -> (encoded, proof).
    asset_tools.configure(apk) must have run."""
    output, proof = g.build_settings(encoded)
    scenes = check_settings(encoded, output)
    again, proof2 = g.build_settings(output)
    assert again == output and proof2['changes'] == []  # a second run changes nothing
    return output, {**proof, 'scenes': scenes, 'secondRunByteEqual': True}


def main(argv):
    from test_event_list import scripts_from_bundle
    import asset_tools as w
    with zipfile.ZipFile(argv[1]) as z:
        bundle, setting = z.read('assets/lua.u'), z.read('assets/setting.u')
    names = {SCREEN, STAGE_PAGE_NAME, RESULT, PAUSE, FAILED}
    scripts = scripts_from_bundle(bundle, names | READ)
    patched = {name: g.lua_script(name, scripts[name]) for name in names}
    for name in names:
        try:
            g.lua_script(name, patched[name])
        except AssertionError as error:
            assert 'already patched' in str(error), error
        else:
            raise AssertionError('a second run was accepted: ' + name)
    event_list = (Path(__file__).with_name('event_list.lua')).read_text(encoding='utf8')
    print(check_all(table_texts(setting), scripts, scripts, patched, event_list))
    w.configure(Path(argv[1]))
    _, proof = run_settings(setting)
    print(proof)


if __name__ == '__main__':
    main(sys.argv)
