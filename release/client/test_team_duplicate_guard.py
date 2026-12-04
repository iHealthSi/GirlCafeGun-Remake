"""Mock test of patch_team_duplicate_guard on the real FormationCommon.lua, UI_ChooseGirl.lua and UI_Formation.lua.

The scripts get patch_gameplay_fixes first (the order of patch_lua.py and of the phone build). The mock team
(EquipSolution, CardGroup) finds and removes cards by object, as the game's C# does (CharacterCard has no Equals
of its own). "copy" means: the team holds another object of the same card (same Guid) than the picker's list.

Team: slot 1 = Kaanal (Guid 1) with Support Yui (Guid 5); slot 2 is edited in the picker.
- pick-main-copy: tap Yui for slot 2 Main. Stock: no question, Yui in two slots, CheckValid says
  ui.formation.duplicatecard. Patched: one question; Cancel keeps the team; Sure moves Yui, CheckValid passes.
- pick-support-copy: slot 2 = Neptune (Guid 7), Support slot 1 chosen, tap Yui. Same as above.
- pick-main-same: the team holds the list's own object. Stock asks its own question (replaceCard2) and moves Yui;
  the patched picker asks nothing more.
- girl-in-use: slot 3 Main is another Yui card (Guid 6). Both say "girlAlreadyExist"; nothing changes.
- save-net: the team already holds Yui twice. Stock ApplySave says duplicatecard and saves nothing; patched asks,
  Sure clears Kaanal's Support and saves the team.
- formation-net: UI_Formation CheckPower / ApplySave on that team: patched asks first and goes on after Sure.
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
dialogs, msgs, calls, cards = {}, {}, {}, {}
UI = { classes = {}, IsOpen = function() return false end, GetClass = function() return nil end }
function UI.Register(name) local t = {}; UI.classes[name] = t; return t end
UIText = function(k) return k end
Text = function(k) return k end
ShowMsgByKey = function(k) msgs[#msgs + 1] = k end
GuideManager = { IsGuiding = function() return false end, SetStepComplete = function() end }
ChallengeLogic = { LimitCount = 0, HasWeaponLimit = function() return false end }
GirlCommon = { Get = function() return 100 end, CheckIsLinkGirlById = function() return false end }
LuaCall = { ChooseGirl_Update = 77, Formation_Update = 78 }
function LuaCall:CallServer(cmd, tb) calls[#calls + 1] = cmd end
Game = {
  EquipSolution = { GROUP_SIZE = 3 },
  CardGroup = { DeputyCardNum = 3, RuneNum = 4 },
  MessageBox = {
    Dialog = function(title, text, b1, f1, b2, f2) dialogs[#dialogs + 1] = { text = text, cancel = f1, sure = f2 } end,
    Simple = function(t) msgs[#msgs + 1] = t end,
  },
  EquipManager = {
    GetCharacterCard = function(guid) return cards[guid] end,
    GetWeapon = function() return nil end,
    Instance = { GetRune = function() return nil end },
    IsEquipSolutionEqual = function() return false end,
    GetEquipSolution = function() return nil end,
  },
}

function Card(guid, d, name) return { Guid = guid, D = d, Name = name, G = 1, P = 1, L = 1, WeaponType = 1 } end

function Group()
  local grp = { dep = {} }
  function grp:GetDeputyCharacterCard(i) if i == nil then return nil end return self.dep[i] end
  function grp:SetDeputyCharacterCard(i, c) self.dep[i] = c end
  function grp:Clear() self.MainCharacterCard = nil; self.Weapon = nil; self.UseSkillCard = nil; self.dep = {} end
  function grp:GetDeputyIdx(c) for i = 0, 2 do if self.dep[i] == c then return i end end return -1 end
  function grp:GetDeputyCharacterCardCount() local n = 0 for i = 0, 2 do if self.dep[i] then n = n + 1 end end return n end
  function grp:GetRuneItem() return nil end
  return grp
end

function Solution(id)
  local s = { Id = id, groups = { [0] = Group(), Group(), Group() } }
  function s:GetGroup(i) return self.groups[i] end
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
  function s:Remove(card)
    for i = 0, 2 do local grp = self.groups[i]
      if grp.MainCharacterCard == card then grp.MainCharacterCard = nil end
      for k = 0, 2 do if grp.dep[k] == card then grp.dep[k] = nil end end
    end
  end
  return s
end

function State(s)
  local out = {}
  for i = 0, 2 do local grp = s.groups[i]
    local deps = {}
    for k = 0, 2 do if grp.dep[k] then deps[#deps + 1] = tostring(grp.dep[k].Guid) end end
    out[#out + 1] = (grp.MainCharacterCard and tostring(grp.MainCharacterCard.Guid) or '-') .. '/' .. table.concat(deps, ',')
  end
  return table.concat(out, ' ')
end

function Valid(s)
  msgs = {}
  local ok = FormationCommon:CheckValid(1, FormationCommon:MakeTable(s))
  return ok and 'ok' or (msgs[1] or 'invalid')
end

-- a team: slot 1 Kaanal + Support Yui; slot 2 (edited) as `second`; slot 3 as `third`
function Team(copy, second, third)
  local kaanal, yui, neptune, yui2 = Card(1, 2, 'Kaanal'), Card(5, 1, 'Yui'), Card(7, 3, 'Neptune'), Card(6, 1, 'Yui')
  cards = { [1] = kaanal, [5] = yui, [7] = neptune, [6] = yui2 }
  local own = function(c) if copy then return Card(c.Guid, c.D, c.Name) end return c end
  local s = Solution(1)
  s.groups[0].MainCharacterCard = own(kaanal)
  s.groups[0].dep[0] = own(yui)
  if second == 'neptune' then s.groups[1].MainCharacterCard = own(neptune) end
  if second == 'yui' then s.groups[1].MainCharacterCard = own(yui) end
  if third == 'yui2' then s.groups[2].MainCharacterCard = own(yui2) end
  return s
end

function Picker(s, selected)
  local c = UI.classes.UI_ChooseGirl
  c.solution, c.groupIdx, c.cardGroup, c.nTeamId = s, 1, s.groups[1], 1
  c.tbCards = { mainsel = { activeSelf = selected == 'main' }, sub1sel = { activeSelf = selected == 'sub1' },
                sub2sel = { activeSelf = false }, sub3sel = { activeSelf = false } }
  c.CheckMercenaryChangeOrSet = function() return false end
  c.CheckRemakeOtherTeamUse = function() return false end
  c.CanPutDeputyCard = function() return true end
  c.UpdateCards = function() end
  c.ShowSkillTip = function() end
  c.UpdateSortOrder = function() end
  dialogs, msgs, calls = {}, {}, {}
  return c
end

function Pick(copy, second, third, selected, answer)
  local s = Team(copy, second, third)
  local c = Picker(s, selected)
  c:ChangeOrSetCard(cards[5])
  local r = { asked = #dialogs, text = dialogs[1] and dialogs[1].text or '', msg = msgs[1] or '',
              before = State(s) }
  if dialogs[1] and answer then dialogs[1][answer]() end
  r.after = State(s)
  r.valid = Valid(s)
  return r
end

function SaveNet()
  local s = Team(true, 'yui')
  local c = Picker(s, 'main')
  local done = 0
  c:ApplySave(function() done = done + 1 end)
  local r = { asked = #dialogs, text = dialogs[1] and dialogs[1].text or '', msg = msgs[1] or '', saved = #calls }
  if dialogs[1] then dialogs[1].sure() end
  r.after = State(s)
  r.savedAfter = #calls
  return r
end

function FormationNet()
  local s = Team(true, 'yui')
  local f = UI.classes.UI_Formation
  f.solution, f.nTeamId = s, 1
  local updates, power, saves = 0, {}, {}
  f.Update = function() updates = updates + 1 end
  dialogs = {}
  f:CheckPower('go')
  local r = { asked = #dialogs, text = dialogs[1] and dialogs[1].text or '' }
  local stockPower = f.CheckPower
  f.CheckPower = function(_, cb) power[#power + 1] = cb end
  dialogs[1].sure()
  r.after, r.updates, r.continued = State(s), updates, power[1] or ''
  f.CheckPower = stockPower
  s = Team(true, 'yui')
  f.solution, dialogs = s, {}
  f:ApplySave('end')
  r.saveAsked = #dialogs
  f.ApplySave = function(_, cb) saves[#saves + 1] = cb end
  dialogs[1].sure()
  r.saveAfter, r.saveContinued = State(s), saves[1] or ''
  return r
end
'''

TEXT_SUPPORT = "Yui is already Kaanal's Support in this team.\nRemove her from there and put her here?"
TEXT_TWICE = "Yui is in this team twice.\nRemove her from Kaanal's Support?"


def runtime(scripts):
    lua = LuaRuntime()
    lua.execute(HARNESS)
    for name in ('FormationCommon.lua', 'UI_ChooseGirl.lua', 'UI_Formation.lua'):
        if name in scripts:
            lua.execute(scripts[name])
    return lua


def table(lua, expr):
    return dict(lua.execute('return ' + expr).items())


def run_patched(lua):
    out = {}
    r = table(lua, "Pick(true, nil, nil, 'main', nil)")
    assert (r['asked'], r['text'], r['before'], r['after']) == (1, TEXT_SUPPORT, '1/5 -/ -/', '1/5 -/ -/'), r
    r = table(lua, "Pick(true, nil, nil, 'main', 'cancel')")
    assert (r['after'], r['valid']) == ('1/5 -/ -/', 'ok'), r
    r = table(lua, "Pick(true, nil, nil, 'main', 'sure')")
    assert (r['after'], r['valid']) == ('1/ 5/ -/', 'ok'), r
    out['pickMainCopy'] = r['after']
    r = table(lua, "Pick(true, 'neptune', nil, 'sub1', 'sure')")
    assert (r['asked'], r['text'], r['after'], r['valid']) == (1, TEXT_SUPPORT, '1/ 7/5 -/', 'ok'), r
    out['pickSupportCopy'] = r['after']
    r = table(lua, "Pick(false, nil, nil, 'main', 'sure')")
    assert (r['asked'], r['text'], r['after'], r['valid']) == (1, 'ui.ui_chooseGirl.replaceCard2', '1/ 5/ -/', 'ok'), r
    out['pickMainSameAsksOnce'] = r['asked']
    r = table(lua, "Pick(true, nil, 'yui2', 'main', 'sure')")
    assert (r['asked'], r['msg'], r['after']) == (0, 'ui.ui_chooseGirl.girlAlreadyExist', '1/5 -/ 6/'), r
    out['girlInUse'] = r['msg']
    r = table(lua, 'SaveNet()')
    assert (r['asked'], r['text'], r['saved'], r['after'], r['savedAfter']) == (1, TEXT_TWICE, 0, '1/ 5/ -/', 1), r
    out['saveNet'] = r['after']
    r = table(lua, 'FormationNet()')
    assert (r['asked'], r['text'], r['after'], r['updates'], r['continued']) == (1, TEXT_TWICE, '1/ 5/ -/', 1, 'go'), r
    assert (r['saveAsked'], r['saveAfter'], r['saveContinued']) == (1, '1/ 5/ -/', 'end'), r
    out['formationNet'] = r['after']
    return out


def run_stock(lua):
    r = table(lua, "Pick(true, nil, nil, 'main', nil)")
    assert (r['asked'], r['after'], r['valid']) == (0, '1/5 5/ -/', 'ui.formation.duplicatecard'), r
    s = table(lua, "Pick(true, 'neptune', nil, 'sub1', nil)")
    assert (s['asked'], s['after'], s['valid']) == (0, '1/5 7/5 -/', 'ui.formation.duplicatecard'), s
    t = table(lua, "Pick(false, nil, nil, 'main', 'sure')")
    assert (t['asked'], t['text'], t['after']) == (1, 'ui.ui_chooseGirl.replaceCard2', '1/ 5/ -/'), t
    v = table(lua, 'SaveNet()')
    assert (v['asked'], v['msg'], v['saved']) == (0, 'ui.formation.duplicatecard', 0), v
    return {'stockPickMainCopy': r['after'], 'stockPickSupportCopy': s['after'], 'stockValid': r['valid']}


def patched_scripts(stock):
    out = {}
    for name, data in stock.items():
        data = patch_gameplay_fixes.lua_script(name, data)
        out[name] = g.lua_script(name, data).decode('utf8')
    return out


def run_script(stock):
    """stock: {name: bytes} of the release scripts."""
    result = run_stock(runtime({n: patch_gameplay_fixes.lua_script(n, d).decode('utf8') for n, d in stock.items()}))
    result.update(run_patched(runtime(patched_scripts(stock))))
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
    return run_patched(runtime(scripts))


if __name__ == '__main__':
    import zipfile
    path = sys.argv[1]
    source = zipfile.ZipFile(path).read('assets/lua.u') if path.endswith('.apk') else Path(path).read_bytes()
    print(run_script(scripts_from_bundle(source)))
