"""Mock test of patch_team_duplicate_guard on the real FormationCommon.lua, UI_ChooseGirl.lua, UI_Formation.lua and
UI_ChooseEquip.lua.

The scripts get patch_gameplay_fixes first (the order of patch_lua.py and of the phone build). The mock team
(EquipSolution, CardGroup) finds and removes cards, weapons and runes by OBJECT, as the game's C# does (CharacterCard
has no Equals of its own). The C# bodies are not known, so every case runs in four models:
- object model: "canon" = the team holds the picker's own objects; "stale" = the team holds another object of the same
  card (same Guid) for the cards and weapons it had before the picker opened (the case of gcg2#177);
- Clear model: CardGroup:Clear() clears the Main card too ("clear"), or keeps it ("keep").
The affection of a girl comes from `aff`; the real UI_ChooseGirl:CanPutDeputyCard decides which Support slots are open
(10, 20, 30).

Named cases (team: slot 1 = Kaanal (affection 20) with Support Yui; slot 2 is edited in the picker):
- pick-main / pick-support (stale): tap Yui. Stock: no question, Yui in two slots, CheckValid says duplicatecard.
  Patched: one question; Cancel keeps the team; Sure moves Yui, CheckValid passes.
- pick-main-same (canon): stock asks its own question and moves Yui; the patched picker asks nothing more.
- girl-in-use: another card of Yui is Main of slot 3: "girlAlreadyExist", nothing changes.
- locked-support (2026-12-06 report): slot 2 = Neptune (affection 5), Support slot 1 chosen (locked), tap Yui: no
  question, nothing changes (the stock question could not be answered: SetDeputyCard returned early).
- swap-main: Main of a slot with Supports becomes a girl with a locked slot: the Supports are off at once.
- same-slot: Yui is Support 1 of the slot, tap her for Support 2: she moves, no copy stays behind.
- weapon: a weapon of slot 1 is tapped for slot 2: the stock question appears, Sure moves it.
- repair: Formation Update / ApplySave / CheckPower and the picker's ApplySave repair a bad team (a Support in a locked
  slot, Supports of a slot with no Main, a card or weapon twice) and go on, with one message.
- fuzz: random taps, removals, slot swaps and weapon taps on random teams; after every step the team has no card,
  weapon or Main girl twice, no Support in a locked slot or slot with no Main, and the real CheckValid agrees.
  Stock (with the gameplay fixes) breaks in the stale model; patched never does.
run_bundle(built) runs the patched cases on the scripts of a built lua.u.
Command: python test_team_duplicate_guard.py <release APK or lua.u>
"""
from pathlib import Path
import sys

from lupa.lua53 import LuaRuntime

import patch_gameplay_fixes
import patch_team_duplicate_guard as g

HARNESS = r'''
local stub
stub = setmetatable({}, {
  __index = function() return stub end,
  __newindex = function() end,
  __call = function() return stub end,
  __concat = function() return '' end,
})
setmetatable(_G, { __index = function() return stub end })
MODULE_SERVER = false
dialogs, msgs, calls, logs, boxes = {}, {}, {}, {}, {}
STALE, CLEAR_KEEPS_MAIN = false, false
cards, weapons, runes, aff = {}, {}, {}, {}
LIMIT = { 10, 20, 30 }
print = function(...)
  local t = {}
  for i = 1, select('#', ...) do t[#t + 1] = tostring((select(i, ...))) end
  logs[#logs + 1] = table.concat(t, ' ')
end
UI = { classes = {}, IsOpen = function() return false end, GetClass = function() return nil end, bPoping = false }
function UI.Register(name) local t = {}; UI.classes[name] = t; return t end
UIText = function(k) return k end
Text = function(k) return k end
ShowMsgByKey = function(k) msgs[#msgs + 1] = k end
GuideManager = { IsGuiding = function() return false end, SetStepComplete = function() end }
ChallengeLogic = { LimitCount = 0, HasWeaponLimit = function() return false end }
SystemUnlock = { GetUnlock = function() return true, '' end }
GirlCommon = { Get = function(_, d) return aff[d] or 100 end, CheckIsLinkGirlById = function() return false end }
LuaCall = { ChooseGirl_Update = 77, Formation_Update = 78, ChooseEquip_Update = 79 }
function LuaCall:CallServer(cmd, tb) calls[#calls + 1] = cmd end
Game = {
  EquipSolution = { GROUP_SIZE = 3 },
  CardGroup = { DeputyCardNum = 3, RuneNum = 4 },
  MessageBox = {
    Dialog = function(title, text, b1, f1, b2, f2) dialogs[#dialogs + 1] = { text = text, cancel = f1, sure = f2 } end,
    Simple = function(t) boxes[#boxes + 1] = t end,
  },
  EquipManager = {
    GetCharacterCard = function(guid) return cards[guid] end,
    GetWeapon = function(guid) return weapons[guid] end,
    Instance = { GetRune = function(_, guid) return runes[guid] end },
    IsEquipSolutionEqual = function() return false end,
    GetEquipSolution = function() return nil end,
  },
}

-- items: the pool object is the picker's own object; `Held` gives the object a team holds (a copy when STALE)
function MkCard(guid, d, name, wt)
  local c = { Guid = guid, D = d, Name = name, G = 1, P = 1, L = 1, WeaponType = wt or 1 }
  cards[guid] = c
  return c
end
function MkWeapon(guid, wt, name)
  local w = { Guid = guid, WeaponType = wt or 1, Name = name or ('Weapon' .. guid) }
  weapons[guid] = w
  return w
end
function MkRune(guid, d)
  local r = { Guid = guid, D = d, Name = 'Module' .. guid }
  runes[guid] = r
  return r
end
function Held(item, stale)
  if item == nil then return nil end
  if stale == nil then stale = STALE end
  if not stale then return item end
  local copy = {}
  for k, v in pairs(item) do copy[k] = v end
  return copy
end

function Group()
  local grp = { dep = {}, rune = {} }
  function grp:GetDeputyCharacterCard(i) if i == nil then return nil end return self.dep[i] end
  function grp:SetDeputyCharacterCard(i, c) self.dep[i] = c end
  function grp:GetRuneItem(i) return self.rune[i] end
  function grp:SetRuneItem(i, r) self.rune[i] = r end
  function grp:Clear()
    if not CLEAR_KEEPS_MAIN then self.MainCharacterCard = nil end
    self.Weapon = nil; self.UseSkillCard = nil; self.dep = {}; self.rune = {}
  end
  function grp:GetDeputyIdx(c) for i = 0, 2 do if self.dep[i] == c then return i end end return -1 end
  function grp:GetDeputyCharacterCardCount() local n = 0 for i = 0, 2 do if self.dep[i] then n = n + 1 end end return n end
  return grp
end

function Solution(id)
  local s = { Id = id, groups = { [0] = Group(), Group(), Group() } }
  function s:GetGroup(i) return self.groups[i] end
  function s:Fixed() end
  function s:GetCardGroup(card)
    for i = 0, 2 do local grp = self.groups[i]
      if grp.MainCharacterCard == card then return grp end
      for k = 0, 2 do if grp.dep[k] == card then return grp end end
    end
  end
  function s:GetMainCardGroup(x)
    for i = 0, 2 do local m = self.groups[i].MainCharacterCard
      if m and ((type(x) == 'number' and m.D == x) or m == x) then return self.groups[i] end
    end
  end
  function s:GetDeputyCardGroup(card)
    for i = 0, 2 do for k = 0, 2 do if self.groups[i].dep[k] == card then return self.groups[i] end end end
  end
  function s:GetDeputyCardGroupPos(grp, card) for k = 0, 2 do if grp.dep[k] == card then return k end end return -1 end
  function s:GirlBeUsedGroup(d)
    for i = 0, 2 do local m = self.groups[i].MainCharacterCard if m and m.D == d then return self.groups[i] end end
  end
  function s:GirlBeUsed(d) return self:GirlBeUsedGroup(d) ~= nil end
  function s:GetWeaponGroup(w)
    for i = 0, 2 do if self.groups[i].Weapon == w then return self.groups[i] end end
  end
  function s:ChangePosition(a, b)
    if a == b then return false end
    self.groups[a], self.groups[b] = self.groups[b], self.groups[a]
    return true
  end
  function s:Remove(item)
    for i = 0, 2 do local grp = self.groups[i]
      if grp.MainCharacterCard == item then grp.MainCharacterCard = nil end
      if grp.Weapon == item then grp.Weapon = nil end
      for k = 0, 2 do if grp.dep[k] == item then grp.dep[k] = nil end end
      for k = 0, 3 do if grp.rune[k] == item then grp.rune[k] = nil end end
    end
  end
  return s
end

function State(s)
  local out = {}
  for i = 0, 2 do local grp = s.groups[i]
    local deps = {}
    for k = 0, 2 do if grp.dep[k] then deps[#deps + 1] = tostring(grp.dep[k].Guid) end end
    local w = grp.Weapon and ('w' .. tostring(grp.Weapon.Guid)) or ''
    out[#out + 1] = (grp.MainCharacterCard and tostring(grp.MainCharacterCard.Guid) or '-') .. '/' .. table.concat(deps, ',') .. w
  end
  return table.concat(out, ' ')
end

-- the rules of the game, written down once more (the real CheckValid is run beside them)
function Violations(s)
  local v, seen, mainGirl, seenWeapon = {}, {}, {}, {}
  local function see(c, where)
    if not c then return end
    if seen[c.Guid] then v[#v + 1] = 'card ' .. c.Guid .. ' twice: ' .. seen[c.Guid] .. ' and ' .. where else seen[c.Guid] = where end
  end
  for i = 0, 2 do
    local grp = s.groups[i]
    local m = grp.MainCharacterCard
    see(m, 'main' .. i)
    if m then
      if mainGirl[m.D] then v[#v + 1] = 'girl ' .. m.D .. ' is Main twice' end
      mainGirl[m.D] = true
    end
    for k = 0, 2 do
      local c = grp.dep[k]
      if c then
        see(c, 'sup' .. i .. k)
        if not m then v[#v + 1] = 'Support ' .. c.Guid .. ' in slot ' .. i .. ' with no Main'
        elseif (aff[m.D] or 100) < LIMIT[k + 1] then v[#v + 1] = 'Support ' .. c.Guid .. ' in locked slot ' .. i .. k end
      end
    end
    local w = grp.Weapon
    if w then
      if not m then v[#v + 1] = 'weapon in slot ' .. i .. ' with no Main' end
      if m and w.WeaponType ~= m.WeaponType then v[#v + 1] = 'weapon ' .. w.Guid .. ' does not fit slot ' .. i end
      if seenWeapon[w.Guid] then v[#v + 1] = 'weapon ' .. w.Guid .. ' twice' end
      seenWeapon[w.Guid] = true
    end
  end
  return v
end

function Valid(s)
  msgs = {}
  local ok = FormationCommon:CheckValid(1, FormationCommon:MakeTable(s))
  return ok and 'ok' or (msgs[1] or 'invalid')
end

function Picker(s, idx, selected)
  local c = UI.classes.UI_ChooseGirl
  c.solution, c.groupIdx, c.cardGroup, c.nTeamId, c.IsGirlTest = s, idx, s.groups[idx], s.Id, false
  c.tbCards = setmetatable({
    mainsel = { activeSelf = selected == 'main' }, sub1sel = { activeSelf = selected == 'sub1' },
    sub2sel = { activeSelf = selected == 'sub2' }, sub3sel = { activeSelf = selected == 'sub3' },
  }, { __index = function() return stub end })
  c.CheckMercenaryChangeOrSet = function() return false end
  c.CheckRemakeOtherTeamUse = function() return false end
  c.OnClickAndClear = function() end
  c.UpdateCards = function() end
  c.ShowSkillTip = function() end
  c.ResetSkillInfo = function() end
  c.UpdateSortOrder = function() end
  dialogs, msgs, calls, logs, boxes = {}, {}, {}, {}, {}
  return c
end

function Equip(s, idx)
  local e = UI.classes.UI_ChooseEquip
  e.solution, e.cardGroup, e.groupIdx, e.nTeamId, e.IsGirlTest = s, s.groups[idx], idx, s.Id, false
  e.bInDragging, e.bLongDown = false, false
  e.tbTargetInfo = { rect = { gameObject = 'target' }, data = nil }
  e.IsUseByBigTowerZone = function() return false end
  e.SetTransInfo = function(_, tb, data) tb.data = data end
  e.CheckMercenaryWeaponUse = function() return false end
  e.CheckRemakeWeaponUse = function() return false end
  e.Refresh = function() end
  e.UpdateTarget = function() end
  e.RemakeCheckSave = function() end
  e.UpdateSortOrder = function() end
  dialogs, msgs, calls, logs, boxes = {}, {}, {}, {}, {}
  return e
end

function TapWeapon(s, idx, w)
  local e = Equip(s, idx)
  local T = {}
  e.tbTrans = { [T] = { type = 'list', data = w } }
  e.tbDragInfo = {}
  e.weaponType = w.WeaponType
  UI.classes.UI_ChooseEquip.pPointerUp({ transform = T, gameObject = 'obj' })
end

function Answer(chance)
  local n = 0
  while #dialogs > 0 and n < 20 do
    local d = table.remove(dialogs, 1)
    n = n + 1
    if chance == 'sure' or (type(chance) == 'number' and math.random() < chance) then d.sure() else d.cancel() end
  end
end

-- named teams ---------------------------------------------------------------------------------------------------
-- slot 1 Kaanal (D 2, affection 20) + Support Yui (guid 5, D 1); slots 2 and 3 as asked
function Team(second, third)
  aff = { [1] = 100, [2] = 20, [3] = 5, [4] = 100 }
  cards, weapons, runes = {}, {}, {}
  local kaanal, yui, neptune, yui2 = MkCard(1, 2, 'Kaanal'), MkCard(5, 1, 'Yui'), MkCard(7, 3, 'Neptune'), MkCard(6, 1, 'Yui')
  local z = MkCard(8, 4, 'Zed')
  local s = Solution(1)
  s.groups[0].MainCharacterCard = Held(kaanal)
  s.groups[0].dep[0] = Held(yui)
  if second == 'neptune' then s.groups[1].MainCharacterCard = Held(neptune) end
  if second == 'yui' then s.groups[1].MainCharacterCard = Held(yui) end
  if second == 'zed' then s.groups[1].MainCharacterCard = Held(z) end
  if third == 'yui2' then s.groups[2].MainCharacterCard = Held(yui2) end
  return s
end

function Pick(second, third, selected, answer)
  local s = Team(second, third)
  local c = Picker(s, 1, selected)
  c:ChangeOrSetCard(cards[5])
  local r = { asked = #dialogs, text = dialogs[1] and dialogs[1].text or '', msg = msgs[1] or '', before = State(s) }
  if dialogs[1] and answer then dialogs[1][answer]() end
  r.after = State(s)
  r.valid = Valid(s)
  r.violations = #Violations(s)
  return r
end

-- slot 1 Kaanal + Supports Yui, Zed; slot 2 Neptune (affection 5, no Support slot open) is the girl we swap in
function SwapMain(answer)
  local s = Team(nil, nil)
  aff[2] = 20
  s.groups[0].dep[1] = Held(cards[8])
  local c = Picker(s, 0, 'main')
  c:ChangeOrSetCard(cards[7])
  local r = { asked = #dialogs, text = dialogs[1] and dialogs[1].text or '' }
  if dialogs[1] and answer then dialogs[1][answer]() end
  r.after = State(s)
  r.valid = Valid(s)
  r.violations = #Violations(s)
  return r
end

-- Main is changed with the stock SetMainCard straight (no dialog): the locked Supports must still go
function SetMainDirect()
  local s = Team(nil, nil)
  aff[2] = 20
  s.groups[0].dep[1] = Held(cards[8])
  local c = Picker(s, 0, 'main')
  c.SetMainCard(cards[7])
  return { after = State(s), valid = Valid(s), violations = #Violations(s) }
end

function SameSlot()
  local s = Team(nil, nil)
  local c = Picker(s, 0, 'sub2')
  c:ChangeOrSetCard(cards[5])
  Answer('sure')
  return { after = State(s), valid = Valid(s), violations = #Violations(s) }
end

function WeaponTeam()
  local s = Team('zed', nil)
  local w1, w2 = MkWeapon(31, 1), MkWeapon(32, 1)
  s.groups[0].Weapon = Held(w1)
  s.groups[1].Weapon = Held(w2)
  return s, w1
end

function WeaponTap(answer)
  local s, w1 = WeaponTeam()
  TapWeapon(s, 1, w1)
  local r = { asked = #dialogs, text = dialogs[1] and dialogs[1].text or '', before = State(s) }
  if dialogs[1] and answer then dialogs[1][answer]() end
  r.after = State(s)
  r.valid = Valid(s)
  r.violations = #Violations(s)
  return r
end

-- a bad team: slot 2 Neptune (affection 5) and a slot 1 Kaanal; the kind says what is wrong with it
--   locked: Neptune holds Support Yui in a slot her affection has not opened
--   twice:  Yui is Main of slot 2 and Support of Kaanal
--   orphan: slot 3 has Supports and no Main (a Main that left, as the stock "take from other slot" can leave it)
--   weapon: slot 1 and slot 2 hold the same weapon
function BadTeam(kind)
  local s = Team('neptune', nil)
  if kind == 'locked' then s.groups[1].dep[0] = Held(cards[5], true); s.groups[0].dep[0] = nil end
  if kind == 'twice' then s.groups[1].MainCharacterCard = Held(cards[5], true) end
  if kind == 'orphan' then s.groups[2].dep[0] = Held(cards[8], true); s.groups[2].dep[1] = Held(cards[6], true) end
  if kind == 'weapon' then
    local w = MkWeapon(31, 1)
    s.groups[0].Weapon = Held(w, true)
    s.groups[1].Weapon = Held(w, true)
  end
  return s
end

-- the formation screen without its widgets: the parts of the stock Update the test does not need are no-ops
function FormationScreen(s)
  local f = UI.classes.UI_Formation
  f.solution, f.nTeamId, f.IsGirlTest = s, 1, false
  local noop = function() end
  for _, name in ipairs({ 'SetCardInfo', 'ClearCardShow', 'CleanLive2D', 'DoChangeName', 'UpdateExSkill',
                          'UpdateBtnLock', 'UpdateTips', 'ShowNatureMask' }) do f[name] = noop end
  f.tbLeft = { tbGirl = {} }
  for i = 1, 3 do f.tbLeft.tbGirl[i] = { imgGirl = { transform = {} }, txtPowerValue = { text = '1' } } end
  f.totalPowerValue = {}
  f.CanAssist = function() return false end
  dialogs, msgs, calls, logs, boxes = {}, {}, {}, {}, {}
  return f
end

-- where: formation-update | formation-save | formation-power | picker-save | equip-save
function Repair(kind, where)
  local s = BadTeam(kind)
  local r = { before = State(s), updates = 0 }
  if where == 'formation-update' then
    local f = FormationScreen(s)
    f:Update()
  elseif where == 'formation-save' then
    local f = FormationScreen(s)
    f:ApplySave(function() end)
  elseif where == 'formation-power' then
    local f = FormationScreen(s)
    f:CheckPower(function() end)
  elseif where == 'picker-save' then
    local c = Picker(s, 1, 'main')
    c:ApplySave(function() end)
  elseif where == 'equip-save' then
    local e = Equip(s, 1)
    e:ApplySave(function() end)
  end
  r.after = State(s)
  r.boxes = #boxes
  r.box = boxes[1] or ''
  r.logged = #logs > 0 and logs[1]:sub(1, 11) or ''
  r.called = calls[1] or 0
  r.msg = msgs[1] or ''
  r.violations = #Violations(s)
  r.valid = Valid(s)
  return r
end

-- fuzz --------------------------------------------------------------------------------------------------------
function RandomTeam()
  cards, weapons, runes, aff = {}, {}, {}, {}
  local levels = { 5, 12, 25, 40 }
  for d = 1, 5 do
    aff[d] = levels[math.random(4)]
    for k = 1, 2 do MkCard(d * 10 + k, d, 'G' .. d .. '.' .. k, ((d + k) % 2) + 1) end
  end
  for i = 1, 6 do MkWeapon(100 + i, (i % 2) + 1) end
  local s = Solution(1)
  local usedCard, usedGirl, usedWeapon = {}, {}, {}
  for i = 0, 2 do
    if math.random() < 0.8 then
      local d = math.random(5)
      if not usedGirl[d] then
        local main = cards[d * 10 + math.random(2)]
        usedGirl[d] = true; usedCard[main.Guid] = true
        s.groups[i].MainCharacterCard = Held(main)
      end
    end
  end
  for i = 0, 2 do
    local grp = s.groups[i]
    local main = grp.MainCharacterCard
    if main then
      for k = 0, 2 do
        if aff[main.D] >= LIMIT[k + 1] and math.random() < 0.6 then
          local c = cards[math.random(5) * 10 + math.random(2)]
          if not usedCard[c.Guid] then usedCard[c.Guid] = true; grp.dep[k] = Held(c) end
        end
      end
      local w = weapons[100 + math.random(6)]
      if w.WeaponType == main.WeaponType and not usedWeapon[w.Guid] then
        usedWeapon[w.Guid] = true; grp.Weapon = Held(w)
      end
    end
  end
  return s
end

-- the game refreshes its card data: every object the team holds is replaced by another object of the same card
function Restale(s)
  for i = 0, 2 do
    local grp = s.groups[i]
    if grp.MainCharacterCard then grp.MainCharacterCard = Held(cards[grp.MainCharacterCard.Guid], true) end
    for k = 0, 2 do if grp.dep[k] then grp.dep[k] = Held(cards[grp.dep[k].Guid], true) end end
    if grp.Weapon then grp.Weapon = Held(weapons[grp.Weapon.Guid], true) end
  end
end

function FuzzStep(s)
  local op, idx = math.random(9), math.random(0, 2)
  local card = cards[math.random(5) * 10 + math.random(2)]
  local grp = s.groups[idx]
  local k = math.random(0, 2)
  if STALE and math.random() < 0.15 then Restale(s) end
  if op <= 2 or (op <= 4 and not grp.MainCharacterCard) then
    local c = Picker(s, idx, 'main')
    c:ChangeOrSetCard(card); Answer(0.75)
    return 'main ' .. idx .. ' <- ' .. card.Guid
  elseif op <= 4 then
    local c = Picker(s, idx, 'sub' .. (k + 1))
    c:ChangeOrSetCard(card); Answer(0.75)
    return 'sub ' .. idx .. '.' .. k .. ' <- ' .. card.Guid
  elseif op == 5 then
    grp:SetDeputyCharacterCard(k, nil)
    return 'drop sub ' .. idx .. '.' .. k
  elseif op == 6 then
    local c = Picker(s, idx, 'main')
    c:RemoveMainCard(); Answer(0.8)
    return 'drop main ' .. idx
  elseif op == 7 then
    local a, b = math.random(0, 2), math.random(0, 2)
    s:ChangePosition(a, b)
    return 'swap ' .. a .. ' ' .. b
  elseif op == 8 then
    if not grp.MainCharacterCard then return 'skip' end
    local pool = {}
    for i = 1, 6 do if weapons[100 + i].WeaponType == grp.MainCharacterCard.WeaponType then pool[#pool + 1] = weapons[100 + i] end end
    local w = pool[math.random(#pool)]
    TapWeapon(s, idx, w); Answer(0.75)
    return 'weapon ' .. idx .. ' <- ' .. w.Guid
  else
    local c = Picker(s, idx, 'main')
    c:ApplySave(function() end)
    return 'save ' .. idx
  end
end

-- returns { steps, broken (steps that left a bad team), errors (Lua errors), first (first bad step and why) }
function Fuzz(seed, steps)
  math.randomseed(seed)
  local s = RandomTeam()
  local out = { steps = 0, broken = 0, errors = 0, first = '', mismatch = 0 }
  for i = 1, steps do
    local ok, what = pcall(FuzzStep, s)
    out.steps = out.steps + 1
    if not ok then
      out.errors = out.errors + 1
      if out.first == '' then out.first = 'seed ' .. seed .. ' step ' .. i .. ' ERROR ' .. tostring(what) end
    else
      local v = Violations(s)
      if #v > 0 then
        out.broken = out.broken + 1
        if out.first == '' then out.first = 'seed ' .. seed .. ' step ' .. i .. ' (' .. tostring(what) .. '): ' .. v[1] end
      else
        local valid = Valid(s)
        if valid ~= 'ok' and valid ~= 'ui.formation.invalidteam' then
          out.mismatch = out.mismatch + 1
          if out.first == '' then out.first = 'seed ' .. seed .. ' step ' .. i .. ' (' .. tostring(what) .. '): CheckValid ' .. valid end
        end
      end
    end
  end
  return out
end

function FuzzAll(seeds, steps)
  local total = { steps = 0, broken = 0, errors = 0, mismatch = 0, first = '' }
  for seed = 1, seeds do
    local r = Fuzz(seed, steps)
    total.steps = total.steps + r.steps
    total.broken = total.broken + r.broken
    total.errors = total.errors + r.errors
    total.mismatch = total.mismatch + r.mismatch
    if total.first == '' then total.first = r.first end
  end
  return total
end
'''

TEXT_SUPPORT = "Yui is already Kaanal's Support in this team.\nRemove her from there and put her here?"
TEXT_SUPPORT_MAIN = TEXT_SUPPORT + "\nThis slot loses its loadout too."
MODELS = [('canon', 'clear'), ('canon', 'keep'), ('stale', 'clear'), ('stale', 'keep')]
FUZZ_SEEDS, FUZZ_STEPS = 150, 30


def runtime(scripts, stale=False, keep_main=False):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute('STALE, CLEAR_KEEPS_MAIN = %s, %s' % (str(stale).lower(), str(keep_main).lower()))
    for name in ('FormationCommon.lua', 'UI_ChooseGirl.lua', 'UI_Formation.lua', 'UI_ChooseEquip.lua'):
        if name in scripts:
            lua.execute(scripts[name])
    return lua


def table(lua, expr):
    return dict(lua.execute('return ' + expr).items())


def case_patched(lua, stale):
    """Named cases on the patched scripts; the object model is `stale` (canon when false)."""
    out = {}
    # tap a girl who is Support of another slot, for Main: one question, Cancel changes nothing, Sure moves her
    r = table(lua, "Pick(nil, nil, 'main', nil)")
    assert (r['asked'], r['before']) == (1, '1/5 -/ -/'), r
    assert r['text'] == (TEXT_SUPPORT if stale else 'ui.ui_chooseGirl.replaceCard2'), r
    r = table(lua, "Pick(nil, nil, 'main', 'cancel')")
    assert (r['after'], r['valid'], r['violations']) == ('1/5 -/ -/', 'ok', 0), r
    r = table(lua, "Pick(nil, nil, 'main', 'sure')")
    assert (r['after'], r['valid'], r['violations']) == ('1/ 5/ -/', 'ok', 0), r
    out['pickMain'] = r['after']
    # the same for Support slot 1 of an open slot
    r = table(lua, "Pick('zed', nil, 'sub1', 'sure')")
    assert (r['asked'], r['after'], r['valid'], r['violations']) == (1, '1/ 8/5 -/', 'ok', 0), r
    if stale:
        assert r['text'] == TEXT_SUPPORT, r
    out['pickSupport'] = r['after']
    # another card of the same girl is Main of slot 3: "already deployed", nothing changes
    r = table(lua, "Pick(nil, 'yui2', 'main', 'sure')")
    assert (r['asked'], r['msg'], r['after']) == (0, 'ui.ui_chooseGirl.girlAlreadyExist', '1/5 -/ 6/'), r
    out['girlInUse'] = r['msg']
    # a card of the same slot moves from Support 1 to Support 2: no copy stays behind
    r = table(lua, 'SameSlot()')
    assert (r['after'], r['valid'], r['violations']) == ('1/5 -/ -/', 'ok', 0), r
    out['sameSlot'] = r['after']
    # a weapon of another slot: the stock question, Sure moves it
    r = table(lua, 'WeaponTap(nil)')
    assert (r['asked'], r['text'], r['before']) == (1, 'ui.UI_ChooseEquip.ChangeWeaponGroup', '1/5w31 8/w32 -/'), r
    r = table(lua, "WeaponTap('sure')")
    assert (r['after'], r['valid'], r['violations']) == ('1/5 8/w31 -/', 'ok', 0), r
    out['weapon'] = r['after']
    # a locked Support slot (Neptune has affection 5): the lock message, no question, no change (2026-12-06)
    r = table(lua, "Pick('neptune', nil, 'sub1', 'sure')")
    assert (r['asked'], r['after'], r['valid'], r['violations']) == (0, '1/5 7/ -/', 'ok', 0), r
    out['lockedSupport'] = r['after']
    # the Main becomes a girl with locked slots: the Supports go (with the stock question and straight)
    for expr in ("SwapMain('sure')", 'SetMainDirect()'):
        r = table(lua, expr)
        assert (r['after'], r['valid'], r['violations']) == ('7/ -/ -/', 'ok', 0), (expr, r)
    out['swapMain'] = r['after']
    # a team that was bad before is repaired when it is shown, saved or started: one message, no loop
    bad = {'locked': '1/ 7/ -/', 'twice': '1/ 5/ -/', 'orphan': '1/5 7/ -/', 'weapon': '1/5w31 7/ -/'}
    for kind, after in bad.items():
        for where in ('formation-update', 'formation-save', 'formation-power', 'picker-save', 'equip-save'):
            r = table(lua, "Repair('%s', '%s')" % (kind, where))
            want = after
            if kind == 'weapon' and where in ('picker-save', 'equip-save'):
                want = '1/5 7/w31 -/'  # the slot the player works on (slot 2) keeps the weapon
            assert (r['after'], r['boxes'], r['logged'], r['violations'], r['valid']) == (
                want, 1, '[gcg2 team]', 0, 'ok'), (kind, where, r)
            if where.endswith('save'):
                assert r['called'] != 0, (kind, where, r)
    out['repair'] = 'ok'
    return out


def stock_expectations(lua):
    """The stock builder (with the gameplay fixes) in the stale model: the bugs of gcg2#177 and 2026-12-06."""
    r = table(lua, "Pick(nil, nil, 'main', nil)")
    assert (r['asked'], r['after'], r['valid']) == (0, '1/5 5/ -/', 'ui.formation.duplicatecard'), r
    s = table(lua, "Pick('zed', nil, 'sub1', nil)")
    assert (s['asked'], s['after'], s['valid']) == (0, '1/5 8/5 -/', 'ui.formation.duplicatecard'), s
    w = table(lua, 'WeaponTap(nil)')
    assert (w['asked'], w['after'], w['valid']) == (0, '1/5w31 8/w31 -/', 'ui.formation.duplicatecard'), w
    d = table(lua, 'SameSlot()')
    assert d['valid'] == 'ui.formation.duplicatecard', d
    return {'stockPickMainStale': r['after'], 'stockPickSupportStale': s['after'], 'stockWeaponStale': w['after']}


def fuzz(scripts, stale, keep_main):
    lua = runtime(scripts, stale, keep_main)
    return table(lua, 'FuzzAll(%d, %d)' % (FUZZ_SEEDS, FUZZ_STEPS))


def run_patched(scripts):
    """scripts: {name: str} of the patched scripts."""
    out = {}
    for model in MODELS:
        stale, clear = model[0] == 'stale', model[1] == 'keep'
        lua = runtime(scripts, stale, clear)
        for key, value in case_patched(lua, stale).items():
            out[key] = value
        result = fuzz(scripts, stale, clear)
        assert (result['broken'], result['errors'], result['mismatch']) == (0, 0, 0), (model, result)
        out['fuzz-%s-%s' % model] = '%d steps, 0 broken' % result['steps']
    return out


def patched_scripts(stock):
    out = {}
    for name, data in stock.items():
        if name in patch_gameplay_fixes.LUA_NAMES:
            data = patch_gameplay_fixes.lua_script(name, data)
        out[name] = g.lua_script(name, data).decode('utf8')
    return out


def gameplay_scripts(stock):
    return {n: (patch_gameplay_fixes.lua_script(n, d) if n in patch_gameplay_fixes.LUA_NAMES else d).decode('utf8')
            for n, d in stock.items()}


def run_stock(scripts):
    out = stock_expectations(runtime(scripts, stale=True))
    broken = {}
    for model in MODELS:
        result = fuzz(scripts, model[0] == 'stale', model[1] == 'keep')
        broken['stockFuzz-%s-%s' % model] = result['broken'] + result['mismatch']
        if model[0] == 'stale':
            assert result['broken'] > 0, (model, result)
    out.update(broken)
    return out


def run_script(stock):
    """stock: {name: bytes} of the release scripts."""
    result = run_stock(gameplay_scripts(stock))
    result.update(run_patched(patched_scripts(stock)))
    return result


def scripts_from_bundle(bundle):
    import asset_tools
    _, raw = asset_tools.unityfs(asset_tools.transform(bundle))
    _, objects = asset_tools.serialized_objects(raw)
    out = {}
    for obj in objects:
        if obj.get('name') in g.LUA_NAMES:
            out[obj['name']] = raw[obj['script_start']:obj['script_start'] + obj['script_length']]
    assert set(out) == g.LUA_NAMES, sorted(out)
    return out


def run_bundle(built):
    scripts = {n: d.decode('utf8') for n, d in scripts_from_bundle(built).items()}
    for name, text in scripts.items():
        assert g.MARK in text, name + ' lacks the team duplicate guard'
    return run_patched(scripts)


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    for key, value in run_script(scripts_from_bundle(source)).items():
        print(key, '=', value)
