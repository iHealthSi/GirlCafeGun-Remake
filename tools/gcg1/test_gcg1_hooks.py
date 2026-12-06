"""Tests of gcg1_hooks: the LuckDraw Lua runs in LuaJIT (lupa) against stubs of the game's globals.
Run: python -I -m unittest test_gcg1_hooks   (from tools/gcg1; needs the lupa package)"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gcg1_hooks as gh  # noqa: E402


def lua_runtime():
    try:
        import lupa.luajit21 as lupa
    except ImportError:
        import lupa
    return lupa.LuaRuntime(unpack_returned_tuples=True)


def table(header, rows):
    lines = ["INT\tSTR", "注释\t注释", "\t".join(header)] + ["\t".join(r) for r in rows]
    return ("﻿" + "\r\n".join(lines) + "\r\n").encode("utf-8")


WEAPON = table(["Genre", "Detail", "Particular", "Level", "Talent", "BaseZDL", "Com1"],
               [["2", "4", "1", "1", "N", "20", "烈焰放射器"], ["2", "1", "5", "1", "R", "40", "战斗步枪"],
                ["2", "9", "3", "1", "SR", "60", "迷你马格南"]])
BODY = table(["Genre", "Detail", "Particular", "Level", "Talent", "BaseZDL", "Com1"],
             [["1", "2", "1", "1", "N", "20", "制服抵抗"]])
INFO = table(["Mode", "CostOne", "CostTen", "PreviewN", "PreviewR", "PreviewSR", "Give"],
             [["1", "280", "2520", "", "     战斗步枪                未知武器", "     迷你马格南", "12,1,1,3"],
              ["2", "10000", "90000", "", "", "", "12,1,1,2"],
              ["3", "1", "10", "     烈焰放射器      制服抵抗", "     战斗步枪", "", "12,1,1,2"]])
FILES = {"item/equip/equip_weapon.txt": WEAPON, "item/equip/equip_body.txt": BODY,
         "activities/luckdraw/info.txt": INFO}


class PoolTest(unittest.TestCase):
    def test_pool_from_tables(self):
        pool = gh.luckdraw_pool(FILES)
        self.assertEqual(pool[1]["equip"], {"R": [(2, 1, 5, 1)], "SR": [(2, 9, 3, 1)]})
        self.assertEqual(pool[1]["give"], [12, 1, 1, 3])
        self.assertEqual(pool[2]["equip"], {})
        self.assertEqual(pool[2]["rate"], 0)
        self.assertEqual(pool[3]["equip"]["N"], [(2, 4, 1, 1), (1, 2, 1, 1)])


class LuaTest(unittest.TestCase):
    def setUp(self):
        self.lua = lua_runtime()
        self.lua.execute("""
            sent = {}; results = {}; timers = {}; logs = {}
            function glog(m) logs[#logs + 1] = m end
            function CallServer(name, tb) sent[#sent + 1] = name; return 'orig' end
            LuaTimer = {Add = function(self, ms, fn) timers[#timers + 1] = fn end}
            S2CDispatcher = {LuckDrawCmd = function(p) results[#results + 1] = p end}
            function runTimers() local t = timers; timers = {}; for i = 1, #t do t[i]() end end
        """)
        self.lua.execute(gh.luckdraw_lua(gh.luckdraw_pool(FILES)))

    def draw(self, mode, ten):
        r = self.lua.eval("CallServer('LuckDrawCmd', {nMode = %d, bTen = %s})" % (mode, "true" if ten else "false"))
        self.assertEqual(r, "orig")
        self.lua.execute("runTimers()")
        return self.lua.eval("results[#results]")

    def test_ten_draws_have_ten_awards_and_one_equipment(self):
        for _ in range(200):
            res = self.draw(1, True)
            awards = [res["tbAwards"][i] for i in range(1, 11)]
            self.assertIsNone(res["tbAwards"][11])
            self.assertTrue(res["bTen"])
            self.assertTrue(any(a["bEquip"] for a in awards))
            for a in awards:
                g = [a["tbGDPLN"][i] for i in range(1, 6)]
                self.assertEqual(g[4], 1)
                if a["bEquip"]:
                    self.assertIn(tuple(g[:4]), [(2, 1, 5, 1), (2, 9, 3, 1)])
                else:
                    self.assertIn(tuple(g[:4]), gh.ITEMS[1])
            self.assertEqual([res["tbGive"][i] for i in range(1, 5)], [12, 1, 1, 3])
            self.assertEqual(res["nCash"], 0)

    def test_single_draw_and_gold_mode(self):
        res = self.draw(1, False)
        self.assertFalse(res["bTen"])
        self.assertIsNotNone(res["tbAwards"][1])
        self.assertIsNone(res["tbAwards"][2])
        for _ in range(50):
            res = self.draw(2, True)
            self.assertFalse(any(res["tbAwards"][i]["bEquip"] for i in range(1, 11)))

    def test_other_calls_pass_through(self):
        self.assertEqual(self.lua.eval("CallServer('CoffeeDiyCmd', {type = 'x'})"), "orig")
        self.lua.execute("runTimers()")
        self.assertEqual(self.lua.eval("#results"), 0)
        self.assertEqual(self.lua.eval("#sent"), 1)

    def test_installs_later_when_callserver_is_missing(self):
        lua = lua_runtime()
        lua.execute("""
            timers = {}; results = {}
            function glog(m) end
            LuaTimer = {Add = function(self, ms, fn) timers[#timers + 1] = fn end}
            S2CDispatcher = {LuckDrawCmd = function(p) results[#results + 1] = p end}
        """)
        lua.execute(gh.luckdraw_lua(gh.luckdraw_pool(FILES)))
        self.assertFalse(lua.eval("gmLuckDrawOn == true"))
        lua.execute("function CallServer() return 'orig' end; local t = timers; timers = {}; t[1]()")
        self.assertTrue(lua.eval("gmLuckDrawOn"))


class StarAwardTest(unittest.TestCase):
    def setUp(self):
        self.lua = lua = lua_runtime()
        lua.execute("""
            logs = {}; tasks = {}; opened = {}; timers = {}
            function glog(m) logs[#logs + 1] = m end
            LuaTimer = {Add = function(self, ms, fn) timers[#timers + 1] = fn end}
            Levels = {currentChapterId = 3, nDiffId = 2, awardIndex = 1, sent = 0}
            function Levels.OnGetStarAward() Levels.sent = Levels.sent + 1 end
            UIManager = {}
            function UIManager:GetClass(n) if n == 'UI_LevelsNew' then return Levels end end
            function UIManager:Open(n) opened[#opened + 1] = n; return 'shown' end
            LevelManager = {Instance = {}}
            function LevelManager.Instance:GetStartAwardGroupId() return 41 end
            function LevelManager.Instance:GetStartAwardTaskId(c, d, p) return c * 100 + d * 10 + p end
            Player = {Instance = {}}
            function Player.Instance:SetTask(g, t, v) tasks[#tasks + 1] = {g, t, v} end
        """)

    def test_claim_marks_the_reward_task(self):
        lua = self.lua
        lua.execute(gh.STARAWARD_LUA)
        self.assertEqual(lua.eval("UIManager:Open('UI_LevelsNew')"), "shown")
        lua.execute("Levels.OnGetStarAward(Levels)")
        self.assertEqual(lua.eval("Levels.sent"), 1)                      # the request still goes out
        self.assertEqual(lua.eval("#tasks"), 1)
        self.assertEqual([lua.eval("tasks[1][%d]" % i) for i in (1, 2, 3)], [41, 321, 1])

    def test_wraps_once_and_only_for_the_levels_screen(self):
        lua = self.lua
        lua.execute(gh.STARAWARD_LUA)
        lua.execute("UIManager:Open('UI_Main'); Levels.OnGetStarAward()")
        self.assertEqual(lua.eval("#tasks"), 0)
        lua.execute("UIManager:Open('UI_LevelsNew'); UIManager:Open('UI_LevelsNew'); Levels.OnGetStarAward()")
        self.assertEqual(lua.eval("#tasks"), 1)

    def test_installs_later_when_uimanager_is_missing(self):
        lua = self.lua
        lua.execute("UIM = UIManager; UIManager = nil")
        lua.execute(gh.STARAWARD_LUA)
        self.assertFalse(lua.eval("gmStarAwardHook == true"))
        lua.execute("UIManager = UIM; local t = timers; timers = {}; t[1]()")
        self.assertTrue(lua.eval("gmStarAwardHook"))


class HookTest(unittest.TestCase):
    def test_extend_hook_appends_once(self):
        class Asm:
            def us_strings(self):
                return [(5, "other"), (9, gh.HOOK_HEAD + " v2\nglog('hook v4.1 done')\n")]
        new, st = gh.extend_hook(Asm(), FILES)
        self.assertEqual(list(new), [9])
        self.assertTrue(new[9].startswith(gh.HOOK_HEAD))
        self.assertIn(gh.MARK, new[9])
        self.assertEqual(st["hook: LuckDraw equipment in pools"], 5)
        lua_runtime().execute("function glog() end\n" + new[9].split("\n", 2)[2])   # our part parses

    def test_real_tables_match_every_preview_name(self):
        raw = os.environ.get("GCG1_RAW_SETTING")
        if not raw:
            self.skipTest("GCG1_RAW_SETTING not set")
        files = {f: open(os.path.join(raw, *f.split("/")), "rb").read() for f in FILES}
        pool = gh.luckdraw_pool(files)
        self.assertEqual({r: len(v) for r, v in pool[1]["equip"].items()}, {"R": 49, "SR": 7})
        self.assertEqual({r: len(v) for r, v in pool[3]["equip"].items()}, {"N": 20, "R": 50, "SR": 7})


if __name__ == "__main__":
    unittest.main()
