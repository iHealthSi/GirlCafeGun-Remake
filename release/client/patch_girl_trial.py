"""The Girl Trial screen (UI_GirlTest) for the prefab of the release, its stage page and its five maps.

Stock UI_GirlTest.lua was written for another prefab: it looks for Right/ImageGirl, Right/Container/Des,
Right/Container/GetStars and a "Scroll View" with a Container. The prefab of the release (ui/ui_girltest_prefab.u)
has none of them: its stage page is a node page (Node/List/Top/BtnGo, Node/List/Below with TitleBg, a Slider, six
goal items and a start button Btn, a RewardItem for the first-clear reward, Right/BtnNext). In OnInit the missing
Right/ImageGirl made `self.imgPic.gameObject` raise, so the stage list was never built and OnOpen raised again on
`self.textName.text`. The screen showed its art and did nothing.

lua_script replaces that script with girl_trial.lua: the same flow on the nodes the prefab has. The stage button and
the arrow show the next of the five stages; the page shows the stage's name, its six goals with the stars won, the
first-clear reward; the start button opens UI_LevelInfoNew as a child, as a stage row of the stock page did, and its
fight button goes on to the formation of the trial and into the map (all stock). It calls UI_Player:ShowOrHide with
the area key '角色试练' that UI_Player checks: with any other value the top bar has no Back and no Home button.

UI_LevelInfoNew.lua (the stage page) gets one branch: goal 34 of the trial table holds the status only (stage 1,
"34 | 1"), but the text stargolddes.34 also wants a count, so string.format raised on goal 4 and goals 4-6 of the page
kept their placeholder text. With no count the page writes stargolddes.34_1 ("Receive no <status> status"), as
GetStarGoalText of Lib.lua does for a count of 0. UI_MissionPause.lua (the pause menu of a trial fight,
UpdateStarGold_GirlTest) has the same goal text code and gets the same branch.

UI_MissionSuccess.lua (the result page of a trial fight: activity.lua OnPass opens it with type 5) runs GirlTestShow.
Its goal texts call GetStarGoalText(type, table.unpack(param)), which raised on that goal too (Lib.lua passes the
missing count to stargolddes.34). The stage clear, LuaCall 203 (stage cleared, first-clear prize, the goal digits),
is the last line of GirlTestShow, so it was never sent: no stage was stored as cleared, no star counted, no prize
paid, and the star reward page had 0 stars. The goal text gets the 34_1 branch, and GirlTestShow becomes a wrapper:
the stock page runs in pcall as GirlTestShowStock; when it stops before its call, the wrapper sends 203 itself (the
goal digits of GirlTestLogic:GetGoldResult), shows the "tap to continue" hint so the page can be closed, and reports
the error to the phone's server log (LuaCall 9605, logged as lua.unhandled with sWhere 'girl trial result').
The first tap on that page shows the prize with ShowAward, which turns off the tap of the page (the Button of Panel);
only the mission flow turns it on again, so the second tap, which closes the page, never arrived. GotoNext's trial
branch turns the tap on again 1 s after the prize.

UI_MissionFailed.lua (the page after a lost fight): a lost trial fight opens it with no activity data, and its
activity branch binds Exit and Try Again only when it has data, so no button did anything (Try Again showed the
prefab's placeholder cost 99). With no data the page hides Try Again and Exit leaves the fight.

The screen's Back button (girl_trial.lua): uiconfig.txt puts UI_GirlTest (layer 101) over UI_Player (99), the top bar
with Back and Home, and UI.Open sets the canvas order to the layer; OnOpen sets it to 82 (UI_FightMode's layer).

build_settings (setting.u): the map rows 10001-10005 of the trial name the scenes GirlTest1_1..GirlTest1_5, which
no scene list of the release has (map/scenepath.txt, bundlescene.txt; no ssc_girltest*.u in version.data, nor in
EN 1.0.9), so Map.LoadById stopped with "Scene GirlTest1_1 is not listed in BundleScene.txt". The map prefabs
(map/girltest1.u: cameras, spawn points, walls) are there. Each row gets the scene its prefab fits: GirlTest1_3 and
GirlTest1_5 copy the nodes of Level4_2.prefab and Level5_12.prefab (23 of 52 and 35 of 35 node positions the same);
for the other three, every spawn point and the player start lie on the NavMesh of the scene named (GirlTest1_1 21/21
and GirlTest1_4 69/69 on Tower1_1, the scene of the Tower1_1_N prefabs; GirlTest1_2 22/22 on Level4_4, the scene of
Tower_21_4). Only the scene field of these five rows changes.
"""
import copy
from pathlib import Path

LUA_NAMES = {'UI_GirlTest.lua', 'UI_LevelInfoNew.lua', 'UI_MissionSuccess.lua', 'UI_MissionPause.lua',
             'UI_MissionFailed.lua'}
MODULE = Path(__file__).with_name('girl_trial.lua')
STOCK_MARKER = "UI.Register('UI_GirlTest')"
STOCK_NODE = 'Right/ImageGirl'
PATCHED_MARKER = 'release recipe patch_girl_trial.py'
PLAYER_AREA = '角色试练'

# UI_LevelInfoNew:Update_GirlTest, the last two branches of the goal text.
STAGE_PAGE_ANCHOR = (
    "        elseif type == 33 then\n"
    "            star_text.text = Text('stargolddes.' .. type,Game.LevelAchieve.CheckSpecialState(tbParam[1]) ,tbParam[2] )\n"
    "        else\n"
    "            star_text.text = Text('stargolddes.' .. type, tbParam[1]);\n")
STAGE_PAGE_BRANCH = (
    "        elseif type == 34 and tbParam[2] == nil then -- release recipe patch_girl_trial.py: goal 34 with no count\n"
    "            star_text.text = Text('stargolddes.34_1', Game.LevelAchieve.CheckSpecialState(tbParam[1]))\n")
# UI_MissionPause:UpdateStarGold_GirlTest has the same last two branches as the stage page.
GOAL_TEXT_PAGES = {'UI_LevelInfoNew.lua', 'UI_MissionPause.lua'}

# UI_MissionSuccess:GirlTestShow (the result page of a trial fight).
RESULT_GOAL_ANCHOR = (
    "        else\n"
    "            star_text.text = GetStarGoalText(type, table.unpack(tbParam));\n")
RESULT_HEAD = "function tbClass:GirlTestShow()\n"
RESULT_CALL = ("    LuaCall:CallServer(LuaCall.GirlTest_LevelPass, {levelID = level_ID, passType = 1,"
               "info = tb_GoldResult });\nend\n")
RESULT_WRAPPER = '''\
-- release recipe patch_girl_trial.py: the stage clear (LuaCall 203) no longer depends on the result page. The stock
-- page (GirlTestShowStock below) sends it on its last line; a goal text that raised before it stored no clear, no
-- star and no first-clear prize. When the page stops before its call, the call goes out here, the page can be
-- closed, and the error goes to the phone's server log (LuaCall 9605, logged as lua.unhandled).
function tbClass:GirlTestShow()
    self.GirlTest_Sent = false
    local ok, err = pcall(self.GirlTestShowStock, self)
    if ok then return end
    if not self.GirlTest_Sent then
        self.GirlTest_Sent = true
        local okGold, info = pcall(GirlTestLogic.GetGoldResult, GirlTestLogic)
        LuaCall:CallServer(LuaCall.GirlTest_LevelPass, { levelID = Game.EquipManagerLocal.GetLevel(), passType = 1,
            info = okGold and info or 'NULL' })
    end
    pcall(self.ShowObjOk, self, true)
    pcall(LuaCall.CallServer, LuaCall, 9605, { sWhere = 'girl trial result', sState = tostring(err) })
end

'''

# UI_MissionSuccess:GotoNext, trial branch, first tap: ShowAward turns off the Button of Panel (the tap of the page)
# and only the mission flow turns it on again (InitStar, after 3.2 s). The trial branch never did, so the second tap,
# the one that closes the page, never arrived and the result page stayed until a restart (release 113).
RESULT_TAP_ANCHOR = (
    "                self.pnlReward.tran.gameObject:SetActive(false);\n"
    "                self:ShowAward( self.tbAwards  );\n")
RESULT_TAP_FIX = (
    "                -- release recipe patch_girl_trial.py: ShowAward turns off the tap of the page; turn it on again\n"
    "                local tapButton = self.rootPanel.gameObject:GetComponent('Button')\n"
    "                Game.Timer.Add(1, function() pcall(function() tapButton.enabled = true end) end)\n")

# UI_MissionFailed:OnOpen. A lost trial fight opens the page with no activity data (activity.lua OnFailed, type 5:
# UI.Open('UI_MissionFailed')), and the trial stage set LevelManager.bActivity. The bActivity branch binds Exit and
# Try Again only `if self.tbActivityData`, so neither button had a listener: the page stayed until a restart, and Try
# Again showed the prefab's placeholder cost "99" (release 115). With no data the page now does what its last
# branch does: Try Again hidden, Exit leaves the fight (OnOk).
FAIL_ANCHOR = (
    "                self:OnClickAndClear(\"Panel/Content/CoopBtns/Btns/BtnExit\", function ()\n"
    "                    self:OnOk( )\n"
    "                end);\n"
    "            end\n"
    "        end\n"
    "    else\n"
    "        self.nMapID = levelinfo.nMapID;\n")
FAIL_FIX = (
    "        else -- release recipe patch_girl_trial.py: no activity data (a Girl Trial fight): Exit only\n"
    "            self:Find(\"Panel/Content/CoopBtns/Btns/BtnContinue\").gameObject:SetActive(false)\n"
    "            self:OnClickAndClear(\"Panel/Content/CoopBtns/Btns/BtnExit\", function ()\n"
    "                self:OnOk( )\n"
    "            end);\n")


def replace_one(text, old, new, name):
    assert text.count(old) == 1, name + ': not the stock script: ' + old[:80]
    return text.replace(old, new)

MAP_TABLE = 'map'
# map row -> (scene of the release table, scene its prefab fits)
MAP_SCENES = {
    10001: ('GirlTest1_1', 'Tower1_1'),
    10002: ('GirlTest1_2', 'Level4_4'),
    10003: ('GirlTest1_3', 'Level4_2'),
    10004: ('GirlTest1_4', 'Tower1_1'),
    10005: ('GirlTest1_5', 'Level5_12'),
}


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    assert PATCHED_MARKER not in text, name + ' is already patched'
    if name in GOAL_TEXT_PAGES:
        assert text.count(STAGE_PAGE_ANCHOR) == 1, name + ': the goal text of the trial is not the stock one'
        head, tail = text.split(STAGE_PAGE_ANCHOR)
        cut = STAGE_PAGE_ANCHOR.index('        else\n')
        return (head + STAGE_PAGE_ANCHOR[:cut] + STAGE_PAGE_BRANCH + STAGE_PAGE_ANCHOR[cut:] + tail).encode('utf8')
    if name == 'UI_MissionSuccess.lua':
        text = replace_one(text, RESULT_GOAL_ANCHOR, STAGE_PAGE_BRANCH + RESULT_GOAL_ANCHOR, name)
        text = replace_one(text, RESULT_HEAD, RESULT_WRAPPER + "function tbClass:GirlTestShowStock()\n", name)
        text = replace_one(text, RESULT_CALL, "    self.GirlTest_Sent = true\n" + RESULT_CALL, name)
        cut = RESULT_TAP_ANCHOR.index('                self:ShowAward')
        text = replace_one(text, RESULT_TAP_ANCHOR,
                           RESULT_TAP_ANCHOR[:cut] + RESULT_TAP_FIX + RESULT_TAP_ANCHOR[cut:], name)
        return text.encode('utf8')
    if name == 'UI_MissionFailed.lua':
        cut = FAIL_ANCHOR.index('        end\n    else\n')
        return replace_one(text, FAIL_ANCHOR, FAIL_ANCHOR[:cut] + FAIL_FIX + FAIL_ANCHOR[cut:], name).encode('utf8')
    assert STOCK_MARKER in text and STOCK_NODE in text, name + ' is not the stock script'
    return MODULE.read_text(encoding='utf8').encode('utf8')


# ---------------------------------------------------------------- setting.u

def fix_maps(rows):
    """Map table rows -> (new rows, changes). Raises when a trial row holds an unknown scene."""
    rows = copy.deepcopy(rows)
    by_id = {}
    for row in rows:
        assert row['id'] not in by_id, 'two map rows %d' % row['id']
        by_id[row['id']] = row
    changes = []
    for map_id, (old, new) in sorted(MAP_SCENES.items()):
        row = by_id.get(map_id)
        assert row is not None, 'no map row %d' % map_id
        assert row['prefab'] == old + '.prefab', (map_id, row['prefab'])
        if row['scene'] == new:
            continue
        if row['scene'] != old:
            raise ValueError('map %d: scene is %r, not %r' % (map_id, row['scene'], old))
        row['scene'] = new
        changes.append({'id': map_id, 'old': old, 'new': new, 'prefab': row['prefab']})
    return rows, changes


def map_replacement(raw):
    """-> ({map object id: new bytes}, new table value, changes). asset_tools.configure(apk) must have run."""
    import asset_tools as w
    table = w.typed_tables(raw, {MAP_TABLE})[MAP_TABLE]
    value = copy.deepcopy(table['value'])
    value['list'], changes = fix_maps(value['list'])
    if not changes:
        return {}, value, changes
    return {table['object']['path_id']: w.replace_native(raw, table, value)}, value, changes


def build_settings(source):
    """Patch a released setting.u (encrypted bundle bytes) -> (encrypted bytes, proof). Only the map table changes.
    asset_tools.configure(apk) must have run (IL2CPP type data of FileMapBaseInfo)."""
    import asset_tools as w
    meta, raw, encrypted, plain = w.unity.decode(source)
    assert encrypted
    replacements, value, changes = map_replacement(raw)
    if not replacements:
        return source, {'changes': [], 'onlyChangedObjectIds': []}
    changed = w.unity.pipeline.repack_objects(raw, replacements)
    assert len(meta['nodes']) == 1
    _, _, flags, cab = meta['nodes'][0]
    packed = w.unity.pack({**meta, 'nodes': [(0, len(changed), flags, cab)]}, changed)
    encoded = w.unity.lang.transform(packed)
    _, checked, flag, checked_plain = w.unity.decode(encoded)
    assert flag and checked_plain == packed
    assert w.typed_tables(checked, {MAP_TABLE})[MAP_TABLE]['value'] == value
    before_inv = w.native.serialized_inventory(raw)
    after_inv = w.native.serialized_inventory(checked)
    before = {o['path_id']: raw[o['start']:o['end']] for o in before_inv['objects']}
    after = {o['path_id']: checked[o['start']:o['end']] for o in after_inv['objects']}
    assert before.keys() == after.keys() and {p for p in before if before[p] != after[p]} == set(replacements)
    return encoded, {'changes': changes, 'onlyChangedObjectIds': list(replacements)}
