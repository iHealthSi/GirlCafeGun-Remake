"""Lua added to the mod's boot hook (the "-- GM lua visibility hook" string literal in Assembly-CSharp.dll).

The Zhangfish mod runs that string at boot through Lua; it installs its fixes ([GML] lines in logcat). gcg1.py patch
appends our own fixes to the end of it:

  LuckDraw: the mod's server (LocalServer.dll, ServerCore.Dispatch case 1020) answers LuckDrawCmd with an empty reply
  and sends no result, so UI_LuckDraw waits for ever and every button stays blocked. The hook wraps the global
  CallServer: after the request goes out, it draws prizes and gives them to S2CDispatcher.LuckDrawCmd, the same call
  the official server sent (S2C 623). UI_LuckDraw:ProcCmd reads bTen, tbAwards ({tbGDPLN = {G, D, P, L, N}, bEquip,
  nDecompose}), tbGive and nCash (ui_luckdraw.lua prototypes 43, 46, 60, 68-70).
  The prize pool comes from the client tables: activities/luckdraw/info.txt names the equipment of each mode by
  rarity (PreviewN/R/SR/SSR, the Chinese names of item/equip/equip_weapon.txt and equip_body.txt, column Com1);
  the other prizes are upgrade items of item/itemlist.txt. The odds are ours [INFER]: no server data survives.
  The mod has no save: its server builds the same bag and currency at every login, so prizes are shown but not kept.
"""
import re
import struct

HOOK_HEAD = "-- GM lua visibility hook"
MARK = "-- [GCG1-EN]"

# share of draws that give equipment, and the rarity weights inside it [INFER]
EQUIP_RATE = {1: 0.2, 3: 0.15, 4: 0.2}
RARITY_WEIGHT = {"N": 60, "R": 32, "SR": 7, "SSR": 1}
# the other prizes per mode, G D P L of item/itemlist.txt [INFER]
ITEMS = {
    1: [(12, 1, 1, 2), (12, 1, 1, 3), (12, 1, 1, 4), (12, 1, 2, 1), (12, 2, 1, 1), (12, 2, 2, 2), (12, 2, 3, 2)],
    2: [(12, 1, 1, 1), (12, 1, 1, 2), (12, 1, 3, 1), (12, 3, 1, 1), (12, 3, 2, 1), (12, 3, 3, 1), (12, 3, 4, 1)],
    3: [(12, 1, 1, 1), (12, 1, 1, 2), (12, 1, 1, 3), (12, 1, 3, 1), (12, 2, 1, 1)],
}
ITEMS[4] = ITEMS[1]
EQUIP_FILES = ("item/equip/equip_weapon.txt", "item/equip/equip_body.txt")


def read_table(b, header_first=("Genre", "Mode")):
    """bytes of a client table -> list of {column: cell} below the row whose first cell is an English header."""
    text = b.decode("utf-8-sig", "replace")
    rows = [l.split("\t") for l in re.split(r"\r\n|\n|\r", text)]
    hi = next(i for i, r in enumerate(rows) if r[0].strip() in header_first)
    hdr = [h.strip() for h in rows[hi]]
    return [dict(zip(hdr, r)) for r in rows[hi + 1:] if r and r[0].strip().isdigit()]


def luckdraw_pool(files):
    """files {table path: bytes} of setting.u (the Chinese source) -> {mode: {"equip": {rarity: [gdpl]}, "items",
    "give", "rate"}}"""
    by_name = {}
    for f in EQUIP_FILES:
        for r in read_table(files[f]):
            gdpl = tuple(int(r[k]) for k in ("Genre", "Detail", "Particular", "Level"))
            if r.get("Com1", "").strip():
                by_name.setdefault(r["Com1"].strip(), (gdpl, r.get("Talent", "").strip()))
    pool = {}
    for r in read_table(files["activities/luckdraw/info.txt"]):
        mode = int(r["Mode"])
        equip = {}
        for col in ("PreviewN", "PreviewR", "PreviewSR", "PreviewSSR"):
            for name in re.split(r"\s{2,}|\\n", r.get(col, "")):
                name = name.strip()
                if name and name in by_name:
                    gdpl, talent = by_name[name]
                    rar = col[len("Preview"):]
                    if gdpl not in equip.setdefault(rar, []):
                        equip[rar].append(gdpl)
        give = [int(x) for x in r.get("Give", "").split(",") if x.strip().isdigit()]
        pool[mode] = {"equip": equip, "items": ITEMS.get(mode, ITEMS[1]), "give": give or [12, 1, 1, 2],
                      "rate": EQUIP_RATE.get(mode, 0) if equip else 0}
    return pool


def lua_value(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, str):
        return '"%s"' % v.replace("\\", "\\\\").replace('"', '\\"')
    if isinstance(v, dict):
        return "{" + ", ".join("[%s] = %s" % (lua_value(k), lua_value(x)) for k, x in v.items()) + "}"
    return "{" + ", ".join(lua_value(x) for x in v) + "}"


LUCKDRAW_LUA = r"""
-- [GCG1-EN] LuckDraw: the mod's server sends no LuckDrawCmd result; draw here and hand it to the game.
do
  local POOL = %(pool)s
  local WEIGHT = %(weight)s
  pcall(function() math.randomseed(os.time()) end)
  local function pick(t) return t[math.random(#t)] end
  local function rarity(eq)
    local total, list = 0, {}
    for _, r in ipairs({'N', 'R', 'SR', 'SSR'}) do
      if eq[r] ~= nil and #eq[r] > 0 then total = total + WEIGHT[r]; list[#list + 1] = r end
    end
    if total == 0 then return nil end
    local x = math.random() * total
    for _, r in ipairs(list) do
      x = x - WEIGHT[r]
      if x <= 0 then return r end
    end
    return list[#list]
  end
  local function drawOne(p, forceEquip)
    if forceEquip or math.random() < p.rate then
      local r = rarity(p.equip)
      if r ~= nil then
        local g = pick(p.equip[r])
        return {tbGDPLN = {g[1], g[2], g[3], g[4], 1}, bEquip = true, nDecompose = 0, bAlert = false}
      end
    end
    local g = pick(p.items)
    return {tbGDPLN = {g[1], g[2], g[3], g[4], 1}, bEquip = false, nDecompose = 0, bAlert = false}
  end
  function gmLuckDrawResult(mode, bTen)
    local p = POOL[mode] or POOL[1]
    local n = bTen and 10 or 1
    local awards, hasEquip = {}, false
    for i = 1, n do
      awards[i] = drawOne(p, false)
      if awards[i].bEquip then hasEquip = true end
    end
    if bTen and not hasEquip and p.rate > 0 then awards[math.random(n)] = drawOne(p, true) end
    local give = {}
    for i = 1, #p.give do give[i] = p.give[i] end
    return {bTen = bTen and true or false, nMode = mode, tbAwards = awards, tbGive = give, nCash = 0}
  end
  local function install()
    if _G.gmLuckDrawOn then return true end
    if type(CallServer) ~= 'function' then return false end
    local orig = CallServer
    CallServer = function(name, tb, ...)
      local r = orig(name, tb, ...)
      if name == 'LuckDrawCmd' and type(tb) == 'table' then
        local ok, res = pcall(gmLuckDrawResult, tonumber(tb.nMode) or 1, tb.bTen == true)
        glog('LuckDraw: mode=' .. tostring(tb.nMode) .. ' ten=' .. tostring(tb.bTen) .. ' ok=' .. tostring(ok))
        if ok then
          LuaTimer:Add(300, function()
            local ok2, err = pcall(function() S2CDispatcher.LuckDrawCmd(res) end)
            if not ok2 then glog('LuckDraw: result failed: ' .. tostring(err)) end
          end)
        end
      end
      return r
    end
    _G.gmLuckDrawOn = true
    glog('LuckDraw: CallServer wrapped')
    return true
  end
  if not install() then
    local tries = 0
    local function again()
      tries = tries + 1
      if not install() and tries < 20 then pcall(function() LuaTimer:Add(3000, again) end) end
    end
    pcall(function() LuaTimer:Add(3000, again) end)
  end
end
"""


def luckdraw_lua(pool):
    return LUCKDRAW_LUA % {"pool": lua_value(pool), "weight": lua_value(RARITY_WEIGHT)}


# Chapter star reward (the chest of a chapter, "6-star reward"): its Claim button runs UI_LevelsNew.OnGetStarAward,
# which sends CallServerScript("GetAward", {chapid, difficult, pos}) (ui_levelsnew.lua proto 11). The mod's server
# answers sFunction calls with an empty reply (ServerCore.Dispatch case 1020) and nothing else. The screen waits for
# the task "star award taken" (LevelManager:GetStartAwardGroupId / GetStartAwardTaskId(chap, diff, pos)) to change:
# OnTaskValueChanged (proto 38) then reloads the chest and says the award was received. The hook sets that task
# with Player:SetTask (the same call ui_fbsuccess.lua makes); the mod's server echoes task values back (case 557),
# which fires the change. The items themselves are not given (the mod keeps no bag between logins).
STARAWARD_LUA = r"""
-- [GCG1-EN] Chapter star reward: the mod's server ignores GetAward; mark the reward as taken here.
do
  local function wrapLevels()
    local ok, cls = pcall(function() return UIManager:GetClass('UI_LevelsNew') end)
    if not ok or type(cls) ~= 'table' or cls.gmStarAwardOn then return end
    local orig = cls.OnGetStarAward
    if type(orig) ~= 'function' then return end
    cls.OnGetStarAward = function(...)
      local r = orig(...)
      local ok2, err = pcall(function()
        local lm = LevelManager.Instance
        local g = lm:GetStartAwardGroupId()
        local t = lm:GetStartAwardTaskId(cls.currentChapterId, cls.nDiffId, cls.awardIndex)
        Player.Instance:SetTask(g, t, 1)
        glog('StarAward: chap=' .. tostring(cls.currentChapterId) .. ' diff=' .. tostring(cls.nDiffId) ..
             ' pos=' .. tostring(cls.awardIndex) .. ' task=' .. tostring(g) .. '/' .. tostring(t))
      end)
      if not ok2 then glog('StarAward: failed: ' .. tostring(err)) end
      return r
    end
    cls.gmStarAwardOn = true
    glog('StarAward: UI_LevelsNew.OnGetStarAward wrapped')
  end
  local function install()
    if _G.gmStarAwardHook then return true end
    if type(UIManager) ~= 'table' or type(UIManager.Open) ~= 'function' then return false end
    local open = UIManager.Open
    UIManager.Open = function(self, name, ...)
      local r = open(self, name, ...)
      if name == 'UI_LevelsNew' then pcall(wrapLevels) end
      return r
    end
    _G.gmStarAwardHook = true
    glog('StarAward: UIManager.Open wrapped')
    return true
  end
  if not install() then
    local tries = 0
    local function again()
      tries = tries + 1
      if not install() and tries < 20 then pcall(function() LuaTimer:Add(3000, again) end) end
    end
    pcall(function() LuaTimer:Add(3000, again) end)
  end
end
"""


# Draw tickets: the order screen (UI_LuckDraw, Tickets tab, activities/luckdraw/info.txt mode 3) costs 1 ticket for one
# draw and 10 for ten, and shows "cost / have" through the global GetPlayerItemCount(unpack(COST_ITEM)) (ui_luckdraw.lua
# prototype 32). The ticket is item 14-4-1-4 of item/itemlist.txt (the one with Item/icon_luckdraw_ticket1.png). The mod's
# bag holds none, and its server takes none away, so the hook adds a fixed DRAW_TICKETS to the count it reports.
DRAW_TICKET = (14, 4, 1, 4)
DRAW_TICKETS = 10
TICKETS_LUA = r"""
-- [GCG1-EN] Draw tickets: the mod's bag has none; the Tickets order screen needs 10 for ten draws.
do
  local function install()
    if _G.gmTicketsOn then return true end
    if type(GetPlayerItemCount) ~= 'function' then return false end
    local orig = GetPlayerItemCount
    GetPlayerItemCount = function(g, d, p, l, ...)
      local n = orig(g, d, p, l, ...)
      if tonumber(g) == %(g)d and tonumber(d) == %(d)d and tonumber(p) == %(p)d and tonumber(l) == %(l)d then
        return (tonumber(n) or 0) + %(count)d
      end
      return n
    end
    _G.gmTicketsOn = true
    glog('Tickets: GetPlayerItemCount wrapped')
    return true
  end
  if not install() then
    local tries = 0
    local function again()
      tries = tries + 1
      if not install() and tries < 20 then pcall(function() LuaTimer:Add(3000, again) end) end
    end
    pcall(function() LuaTimer:Add(3000, again) end)
  end
end
""" % {"g": DRAW_TICKET[0], "d": DRAW_TICKET[1], "p": DRAW_TICKET[2], "l": DRAW_TICKET[3], "count": DRAW_TICKETS}

# Gold at login: LocalServer.dll (the mod's server) sends 88888 gold in PlayerNtf, ChapChunk and CollectionChunk
# (decompiled GMServer/Msgs.cs; csc writes the literal as `ldc.i4 88888; conv.i8`). A ten draw for gold costs 90000, so the
# bag could never pay it. The three literals become GOLD_AT_LOGIN (Alex, 2026-12-06: ten times more).
GOLD_OLD = 88888
GOLD_AT_LOGIN = 888880


def boost_gold(dll):
    """LocalServer.dll bytes -> (bytes with the gold literal changed in place, how many sites). Same length: no
    metadata moves. Stops unless there are exactly three sites (another build of the mod)."""
    old = b"\x20" + struct.pack("<i", GOLD_OLD) + b"\x6a"      # ldc.i4 N; conv.i8
    new = b"\x20" + struct.pack("<i", GOLD_AT_LOGIN) + b"\x6a"
    n = dll.count(old)
    if n != 3:
        raise ValueError("expected 3 gold literals in LocalServer.dll, found %d" % n)
    out = dll.replace(old, new)
    assert len(out) == len(dll)
    return out, n


def hook_string(asm):
    """-> (#US offset, text) of the mod's boot hook."""
    hits = [(o, s) for o, s in asm.us_strings() if s.startswith(HOOK_HEAD)]
    if len(hits) != 1:
        raise ValueError("expected one mod hook string, found %d" % len(hits))
    return hits[0]


def extend_hook(asm, setting_files):
    """-> ({#US offset: new hook text}, {"hook: LuckDraw equipment": n})"""
    off, text = hook_string(asm)
    if MARK in text:
        raise ValueError("the hook already holds our Lua")
    pool = luckdraw_pool(setting_files)
    n = sum(len(v) for p in pool.values() for v in p["equip"].values())
    return ({off: text.rstrip("\n") + "\n" + luckdraw_lua(pool) + STARAWARD_LUA + TICKETS_LUA},
            {"hook: LuckDraw equipment in pools": n, "hook: chapter star reward": 1, "hook: draw tickets": 1})
