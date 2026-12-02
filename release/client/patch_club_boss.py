"""Give the club boss (Dark Sphere Exploration) a season that repeats, so the offline club can open it.

Stock ClubCommon:GetTimeConfig() returns the Club/ClubBossTime.txt row whose dates hold the clock; the last row
ended on 2022-01-01, so it returns nil and every boss entry stays hidden. Every reader of the season goes
through GetTimeConfig(), so this recipe replaces that function: it computes the season from the clock each
time it is called. A 14-day season starts every other Monday at 04:00 UTC+8, from 2026-11-16. The server
computes the same calendar (server/src/game-data/club-boss-data.ts).

The stage of a season is the server's: it sends it as clubboss.stageid in every club object, and
ClubCommon:SetCurStageId(stageid) loads it. The server picks the stages in story order and opens them with the
main story (stage 1 after chapter 5, 2-6 after chapter 14, 7-10 after chapter 16; CLUB_BOSS_STAGE_CHAPTERS),
because each stage opens with its season cartoon (the table row's StoryName). Stageid 0 means no stage is open
yet: SetCurStageId keeps it here, GetTimeConfig() then returns nil, so the club screen shows the boss locked,
and the tap on it names the chapter the server sent as clubboss.lockchapter (UI_Club:OnClickBoss, and the
"Club_Boss" jump of DropWay).

While the boss is locked, UI_Club:OnOpen also turns its tile grey (ClubCommon:OfflineGreyBoss: the stock
UiImageGrey material and a darker colour on every image of the tile but its padlock and red dot), as the Attack
menu draws its locked tiles; an open tile gets its own colours back.

Phases of a season, from its start S: Show = Begin = S, End = S + 11 days (fights stop), Award = S + 13 days
(grid rewards stop), Clear = S + 14 days = the start of the next season, so there is no second without one.
"""

LUA_NAMES = {'ClubCommon.lua', 'UI_Club.lua', 'DropWay.lua'}

SEASON_ANCHOR = 1_794_772_800  # 2026-11-16 04:00 UTC+8
SEASON_SECONDS = 14 * 86_400
FIGHT_SECONDS = 11 * 86_400
AWARD_SECONDS = 13 * 86_400
LOCK_TIP = 'Clear Chapter %d to unlock Dark Sphere Exploration.'
GREY_MATERIAL = 'Assets/_Game/AssetBundle/Materials/Cartoon/UiImageGrey.mat'  # as UI_AnniversaryEvent, UI_CardMain

TIME_CONFIG_OLD = '''function ClubCommon:GetTimeConfig()
    local curTime = GetTime()
    for _, tb in pairs(self.tbClubBossTimeConfig) do
        if curTime >= tb.ShowTime and curTime <= tb.ClearTime then
            return tb
        end
    end
    return nil
end
'''

TIME_CONFIG_NEW = '''-- Offline club boss seasons (release/client/patch_club_boss.py): 14 days from every other Monday
-- 04:00 UTC+8 since 2026-11-16. The stage is the server's (clubboss.stageid, kept by SetCurStageId);
-- 0 = no stage open yet (the main story opens them), and the boss stays locked.
ClubCommon.OfflineSeasonAnchor = %(anchor)d
ClubCommon.OfflineSeasonLength = %(length)d
ClubCommon.OfflineStageId = 0
function ClubCommon:GetTimeConfig()
    local stageId = self.OfflineStageId or 0
    if stageId <= 0 then return nil end
    local curTime = GetTime()
    local nSeason = math.floor((curTime - self.OfflineSeasonAnchor) / self.OfflineSeasonLength)
    local nStart = self.OfflineSeasonAnchor + nSeason * self.OfflineSeasonLength
    self.tbClubBossTimeConfig = self.tbClubBossTimeConfig or {}
    local tb = self.tbClubBossTimeConfig[stageId] or {}
    self.tbClubBossTimeConfig[stageId] = tb
    tb.StageId = stageId
    tb.ShowTime = nStart
    tb.BeginTime = nStart
    tb.EndTime = nStart + %(fight)d
    tb.AwardTime = nStart + %(award)d
    tb.ClearTime = nStart + self.OfflineSeasonLength
    return tb
end
-- The tap on the locked boss: the chapter that opens it (clubboss.lockchapter).
function ClubCommon:OfflineBossLockTip()
    local boss = self.MyClubInfo and self.MyClubInfo.clubboss
    local chapter = boss and tonumber(boss.lockchapter) or 0
    if chapter > 0 then
        return string.format("%(tip)s", chapter)
    end
    return Text("ui.UI_Club.zanweikaifang")
end
-- The locked boss tile in grey, as the Attack menu's locked tiles (the stock grey UI material on every image
-- of the tile but its padlock and red dot); its own Lock node keeps the padlock on top.
ClubCommon.OfflineGreyMaterial = "%(grey)s"
function ClubCommon:OfflineGreyBoss(transLock, bGrey)
    local transSign = transLock and transLock.parent
    if not transSign then return end
    local mat = nil
    if bGrey then
        local ok, m = pcall(Material, self.OfflineGreyMaterial)
        if ok then mat = m end
    end
    -- Each image's own colour, kept at the first grey, so an opened tile gets it back.
    self.OfflineBossColors = self.OfflineBossColors or {}
    local images = transSign:GetComponentsInChildren(typeof(U3D.UI.Image), true)
    for i = 0, images.Length - 1 do
        local img = images[i]
        local name = img.gameObject.name
        if name ~= "Lock" and name ~= "New" then
            local id = img:GetInstanceID()
            local c = self.OfflineBossColors[id]
            if not c then
                c = img.color
                self.OfflineBossColors[id] = c
            end
            img.material = mat
            img.color = bGrey and U3D.Color(c.r * 0.7, c.g * 0.7, c.b * 0.7, c.a) or c
        end
    end
end
''' % {'anchor': SEASON_ANCHOR, 'length': SEASON_SECONDS, 'fight': FIGHT_SECONDS, 'award': AWARD_SECONDS,
       'tip': LOCK_TIP, 'grey': GREY_MATERIAL}

# UI_Club:OnOpen shows the boss tile's padlock while the boss is shut; the tile turns grey with it.
GREY_OLD = '''    local bBossOpen = ClubCommon:IsClubBossShow()
    self.clubBossLock.gameObject:SetActive(not bBossOpen)
'''

GREY_NEW = GREY_OLD + '''    ClubCommon:OfflineGreyBoss(self.clubBossLock, not bBossOpen)
'''

SET_STAGE_OLD = '''function ClubCommon:SetCurStageId(nStage)
    if nStage and nStage > 0 and self.nStageId ~= nStage then
'''

SET_STAGE_NEW = '''function ClubCommon:SetCurStageId(nStage)
    self.OfflineStageId = tonumber(nStage) or 0
    if nStage and nStage > 0 and self.nStageId ~= nStage then
'''

LOCK_TAP_OLD = '''        if ClubCommon:IsClubBossShow() then
            LuaCall:CallServer(LuaCall.Club_CheckInBoss)
        else
            Game.MessageBox.Simple(Text("ui.UI_Club.zanweikaifang"));
'''

LOCK_TAP_NEW = '''        if ClubCommon:IsClubBossShow() then
            LuaCall:CallServer(LuaCall.Club_CheckInBoss)
        else
            Game.MessageBox.Simple(ClubCommon:OfflineBossLockTip());
'''

# The "Club_Boss" jump of an item's drop list (DropWay:Jump): the same tip.
DROP_WAY_OLD = '''\t\t\tif ClubCommon:IsClubBossShow() then
\t\t\t\tLuaCall:CallServer(LuaCall.Club_CheckInBoss)
\t\t\telse
\t\t\t\tGame.MessageBox.Simple(Text("ui.UI_Club.zanweikaifang"));
'''

DROP_WAY_NEW = '''\t\t\tif ClubCommon:IsClubBossShow() then
\t\t\t\tLuaCall:CallServer(LuaCall.Club_CheckInBoss)
\t\t\telse
\t\t\t\tGame.MessageBox.Simple(ClubCommon:OfflineBossLockTip());
'''


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    if name == 'ClubCommon.lua':
        text = replace_one(text, TIME_CONFIG_OLD, TIME_CONFIG_NEW)
        text = replace_one(text, SET_STAGE_OLD, SET_STAGE_NEW)
    elif name == 'UI_Club.lua':
        text = replace_one(text, LOCK_TAP_OLD, LOCK_TAP_NEW)
        text = replace_one(text, GREY_OLD, GREY_NEW)
    else:
        text = replace_one(text, DROP_WAY_OLD, DROP_WAY_NEW)
    return text.encode('utf8')


def season(now):
    """(season index, start) of the season that holds `now` (seconds); the Lua and server agree."""
    index = (now - SEASON_ANCHOR) // SEASON_SECONDS
    return index, SEASON_ANCHOR + index * SEASON_SECONDS
