-- Event list page (release recipe patch_event_list.py).
-- The Attack menu's event tile (UI_FightMode BtnMission) opens a page that lists every past event this
-- offline server can run. A tap opens that one event alone, by its dates, and enters it the stock way.
-- The page is UI_CoopChoose: its unused Mul panel gets a scroll grid built here.
EventList = EventList or {}
local M = EventList

-- Tower.txt classes that the server answers (LuaCall 53-56 and their own calls).
M.TOWER_CLASSES = {
	SmallTower = true, ChessTower = true, NinthTower = true, TwelfthTower = true, ThirteenthTower = true,
	FourteenthTower = true, SeventeenthTower = true, EighteenthTower = true, NineteenthTower = true,
	TwentiethTower = true, TenthTower = true, FifteenthTower = true, SixteenthTower = true, Swimwear = true,
	AbsorbPeak = true, VariegatedTower = true, NodeTower = true, SeventhTower = true, EleventhTower = true,
	Animalize = true, EighthTower = true, TwentyFirstTower = true,
}

-- Sub-tables that a hub reads with dates of their own. Each spec: rows, filter (optional), ends (end fields).
local function missionRows(logic, event)
	local rows = logic and logic.tbMissionList
	return { rows = rows, ends = { 'endTime' },
		filter = event and function(tb) return tb.missionEvent == event end or nil }
end
-- A hub that runs a Challenge (BuffTower) row of its own, marked NoEntry in bufftower.txt: 1 Concert,
-- 5 second anniversary, 7 Railgun collab. The hub finds it with BuffTowerLogic:GetOpenChallenge.
local function challengeRow(id)
	local rows = BuffTowerLogic and BuffTowerLogic.tbChallengeTowerConfig
	return { rows = { rows and rows[id] }, ends = { 'EndTime', 'ClearTime' } }
end
-- The first Anniversary hub: discovery maps (AnniversaryDiscovery.txt EndTime), puzzle boards
-- (PuzzleCfg.txt CLOSE -> nCloseTime) and the guess game (AnniversaryGuess/TimeList.txt EndTime).
-- Its month missions have no rows for event 1, so they need nothing.
local function anniversaryExtras()
	if GridActLogic and not GridActLogic.Maps and GridActLogic.LoadCfg then pcall(GridActLogic.LoadCfg, GridActLogic) end
	if PuzzleLogic and not PuzzleLogic.tbPuzzleCfg and PuzzleLogic.LoadCfg then pcall(PuzzleLogic.LoadCfg, PuzzleLogic) end
	if AnniversaryGuess and not AnniversaryGuess.tbTimeConfig and AnniversaryGuess.LoadTimeConfig then
		pcall(AnniversaryGuess.LoadTimeConfig, AnniversaryGuess)
	end
	return {
		{ rows = GridActLogic and GridActLogic.Maps, ends = { 'EndTime' } },
		{ rows = PuzzleLogic and PuzzleLogic.tbPuzzleCfg, ends = { 'nCloseTime' } },
		{ rows = AnniversaryGuess and AnniversaryGuess.tbTimeConfig, ends = { 'EndTime' } },
	}
end
local function concertExtras()
	if ConcertExchange and not ConcertExchange.timeListConfig and ConcertExchange.LoadTimeListConfig then
		pcall(ConcertExchange.LoadTimeListConfig, ConcertExchange)
	end
	return { missionRows(MusicMission), { rows = ConcertExchange and ConcertExchange.timeListConfig, ends = { 'EndTime' } },
		challengeRow(1) }
end

-- Event pages (NormalActivity/ActivityList.txt): an event screen's Mission button opens the event's own page
-- (UI_MiniTower and the tower screens: DropWay 'UI_NormalActivity;<id>', which refuses with "The event has
-- ended" while NormalActivityConfig:CheckActivityOpening fails; UI_CoopEventInfo: UI_NormalActivity <id>, which
-- falls back to the first open page). A page shows only inside its own dates (NormalActivityConfig:CheckTime),
-- so it opens with its event. Ids: the row's own column (Tower.txt and BuffTower.txt NormalActivityId,
-- MicroTower.txt ActivityId, CoopClientActivities.txt Param[1], WarChessTower.txt NormalActivityId -> ActId),
-- or the ids the hub screens name in their code (ui_concertmain.lua 109, ui_anniversarymain.lua 144,
-- ui_2ndanniversarymain.lua 241 and 251, ui_railgunmain.lua 270, ui_xmasevent.lua 160, ui_coopeventinfosp.lua
-- 175: the second joint event's UIPrefab). The server counts the same pages' missions at any date
-- (server/src/game-data/activity-achievement-data.ts OPEN_EVENT_PAGES).
local function pageField(field) return function(tb) return { tb[field] } end end

-- Opening stories. Some events play a story cutscene at once on the first tap, before any screen of their own
-- (the stock entry code named at each check). Each check is that stock condition, read from the task values
-- before the tap: true while the opening story is not seen yet. The coop, joint and war chess flags are one per
-- family (the server keys them without the event id), so only the first event of such a family plays its
-- opening at once.
local function task(group, id)
	local value = me and me.GetTaskValue and me:GetTaskValue(group, id)
	return type(value) == 'number' and value or 0
end
local function bit(value, n)
	if LoadBits then return LoadBits(value, n, n) end
	return math.floor(value / 2 ^ n) % 2
end
-- Tower.txt classes whose UpdateGetTower plays the opening: animalizelogic.lua and eighthtowerlogic.lua (state
-- Ep = 0 at offset 1006 / 3006 of group 34, episode 1 not passed: bit 1 of 1034 / 3034), sixteenthtowerlogic.lua
-- (level 1, the opening, not passed: group 64, 60100 + 1).
M.TOWER_STORY = {
	Animalize = function() return task(34, 1006) == 0 and bit(task(34, 1034), 1) == 0 end,
	EighthTower = function() return task(34, 3006) == 0 and bit(task(34, 3034), 1) == 0 end,
	SixteenthTower = function() return task(64, 60101) == 0 end,
}

-- The event families of the stock tile (UI_FightMode:CheckEventOpen), with the same entry call each.
-- rows: the family's config rows (each has BeginTime, EndTime, ClearTime as seconds); accept: rows that
-- belong on the page; enter: the stock entry call; label: name when the row has none; together: the hub
-- shows every open row of the family at once, so the page lists the family once and opens all its rows;
-- extras: sub-tables to open with it; pages: the event page ids of a row (a function of the row, or a list
-- by row Id); storyNext: true when a tap plays the event's opening story at once (see M.TOWER_STORY).
M.FAMILIES = {
	{ key = 'tower', label = 'Event', pages = pageField('NormalActivityId'),
		rows = function() return ActivitiesConfig and ActivitiesConfig.tbSmallTowerConfig end,
		accept = function(tb) return M.TOWER_CLASSES[tb.ClassName] end,
		storyNext = function(tb) local check = M.TOWER_STORY[tb.ClassName]; return check ~= nil and check(tb) end,
		enter = function(tb) ActivitiesLogic:GetTower(tb.Id) end },
	{ key = 'micro', label = 'Micro Tower', pages = pageField('ActivityId'),
		rows = function() return MicroClimbTower and MicroClimbTower.tbClimbTowerConfig end,
		accept = function(tb) return tb.InFightMode == 1 end,
		-- FirstTowerLogic:OnGetTower: the opening plays until CheckPlayedStory (group 59, task 403).
		storyNext = function(tb)
			local logic = MicroClimbTower.GetLogic and MicroClimbTower:GetLogic(tb.Id)
			return logic ~= nil and logic.CheckPlayedStory ~= nil and not logic:CheckPlayedStory()
		end,
		enter = function(tb) MicroClimbTower:GetTower(tb.Id) end },
	{ key = 'coop', label = 'Armed Survey',
		pages = function(tb) return { type(tb.param) == 'table' and tb.param[1] or nil } end,
		rows = function() return CoopClientLogic and CoopClientLogic.tbConfig end,
		-- CoopClientEvent:OnGetTower: level 1 is a story (LevelType 2) and not passed (group 68, task 10 + 1).
		storyNext = function(tb)
			local event = CoopClientEvent
			local levels = event and event.tbAllLevelConfig and event.tbAllLevelConfig[tb.Id]
			local first = type(levels) == 'table' and levels[1]
			return type(first) == 'table' and first.LevelType == 2
				and task(event.TaskGroup or 68, (event.nTask_PassLevel or 10) + 1) <= 0
		end,
		enter = function(tb) CoopClientLogic:GetTower(tb.Id) end },
	{ key = 'music', label = 'Concert', together = true, extras = concertExtras, pages = { 109 },
		rows = function() return MusicActivityLogic and MusicActivityLogic.tbMusicTowerTotalConfig end,
		enter = function() MusicActivityLogic:GetTower() end },
	{ key = 'anniversary', label = 'Anniversary', together = true, pages = { 144 },
		extras = anniversaryExtras,
		rows = function() return AnniversaryMainLogic and AnniversaryMainLogic.tbTowerTotalConfig end,
		enter = function() UI.CloseAndOpen('UI_AnniversaryMain') end },
	{ key = 'mix', label = 'Joint Event', pages = { [1] = { 160 }, [2] = { 175 } },
		rows = function() return MixOnlineLogic and MixOnlineLogic.tbActivityConfig end,
		-- MixOnlineLogic:GetTower: node 1 (the opening cartoon of both joint events) not passed (68/1002 bit 1).
		storyNext = function() return not MixOnlineLogic:IsNodePass(1) end,
		-- The server reads the running joint event from task 68/1001 (MixOnlineLogic.nTask_Id).
		enter = function(tb)
			if me and me.SetTaskValue and tb.Id then
				me:SetTaskValue(MixOnlineLogic.nTask_Group or 68, MixOnlineLogic.nTask_Id or 1001, tb.Id)
			end
			MixOnlineLogic:GetTower()
		end },
	{ key = 'buff', label = 'Challenge', pages = pageField('activityId'),
		rows = function() return BuffTowerLogic and BuffTowerLogic.tbChallengeTowerConfig end,
		accept = function(tb) return not tb.noEntry and not tb.NoEntry end,
		enter = function() BuffTowerLogic:GetTower() end },
	{ key = 'linkage', label = 'Collab', pages = { [1] = { 270 } },
		extras = function() return { challengeRow(7) } end,
		rows = function() return LinkageActivityLogic and LinkageActivityLogic.tbTowerConfig end,
		enter = function() UI.CloseAndOpen('UI_RailgunMain') end },
	{ key = 'anniversary2', label = '2nd Anniversary', together = true, pages = { 241, 251 },
		extras = function() return { missionRows(MonthMission, MonthMission and MonthMission.EVENT_TYPE_2YEAR or 2), challengeRow(5) } end,
		rows = function() return SecondAnniversaryTower and SecondAnniversaryTower.tbTotalConfig end,
		enter = function() SecondAnniversaryTower:GetTower() end },
	{ key = 'warchess', label = 'War Chess', pages = pageField('ActId'),
		rows = function() return WarChessTower and WarChessTower.tbTotalConfig end,
		-- WarChessTower:GetTower: the first story level (LevelType 2) is open and not passed (group 97, 110 + id).
		storyNext = function(tb)
			local opLevel
			for _, level in ipairs(WarChessTower.tbTowerLevelConfig[tb.Id] or {}) do
				if level.LevelType == 2 then opLevel = level; break end
			end
			return opLevel ~= nil and WarChessTower:CheckLevelUnLock(tb.Id, opLevel.LevelId) == true
				and not WarChessTower:CheckLevelPass(opLevel.LevelId)
		end,
		enter = function() WarChessTower:GetTower() end },
	-- Girl Trial (UI_GirlTest, runbook L-02): five trial stages of period 1. The stock way in is a gacha
	-- banner's Try button (Gacha:JumpTo 'ToGirlTest'), which no banner row has. The period row keeps its
	-- dates as strings, so the page gets a row of its own with the start in seconds. The server answers 202
	-- with period 1; GirlTestLogic:IsOpen() then needs stage 2-6 cleared.
	{ key = 'girltest', label = 'Girl Trial',
		rows = function()
			local period = GirlTestConfig and GirlTestConfig.tb_GirlTest and GirlTestConfig.tb_GirlTest[1]
			if not period then return nil end
			if not M.girlTestRows then
				local d = period.tb_begintime or {}
				-- Icon: the trial has no poster of its own; the map picture of its own screen (sprite of the atlas
				-- ui_tx/ui_girltest.u, the same UI/<atlas>/<sprite>.png path form as the Lua of the other screens).
				M.girlTestRows = { [1] = { Id = 1, Name = 'Girl Trial', EndTime = 0, ClearTime = 0,
					Icon = 'UI/UI_GirlTest/bg_girltesta1.png',
					BeginTime = os.time({ year = tonumber(d[1]) or 2019, month = tonumber(d[2]) or 1,
						day = tonumber(d[3]) or 1, hour = 0 }) } }
			end
			return M.girlTestRows
		end,
		enter = function()
			local open, reason = GirlTestLogic:IsOpen()
			if not open then
				-- The messages of Gacha:JumpTo('ToGirlTest').
				if reason == 1 then
					Game.MessageBox.Simple(Text('ui.NotOpen'))
				else
					Game.MessageBox.Simple(string.format(Text('ui.UnlockTips'), 2, 6))
				end
				return
			end
			-- The text table has no ui.activity.GirlTest1 or .info: show "Free Trial" (an existing text) instead.
			local period = GirlTestConfig.tb_GirlTest[1]
			for _, field in ipairs({ 'Name', 'Info' }) do
				local key = 'ui.' .. tostring(period[field])
				local text = Text(key)
				if text == nil or text == '' or text == key then period[field] = 'UI_NormalActivity.GoMusic' end
			end
			UI.CloseAndOpen('UI_GirlTest')
		end },
}

-- Families whose server part exists. A family off this list stays off the page: its calls would get no
-- reply and its screens would wait for ever.
M.SERVED = { tower = true, micro = true, coop = true, music = true, anniversary = true, mix = true, buff = true,
	linkage = true, anniversary2 = true, warchess = true, girltest = true }

-- Event shops: the shop of an event opens with it. Shop ids by family and row Id, from the ShopId column of
-- the event's top table (armed survey: the third value of Param; Tower.txt row 201, the rerun of row 1 that the
-- page leaves out, adds 30006 to row 1). Every goods costs the event's own tokens, except one
-- ticket pack per Concert shop (30013, 30014): 10 diamonds, the original price. The server keeps the same shops
-- open at any date (server/src/game-data/shop-data.ts OPEN_EVENT_SHOPS).
M.SHOPS = {
	tower = { [1] = { 30001, 30006 }, [5] = { 30002 }, [9] = { 30003 }, [10] = { 30004 }, [12] = { 30017 },
		[13] = { 30022 }, [14] = { 30027 }, [15] = { 30031 }, [16] = { 30033 }, [17] = { 30034 }, [18] = { 30036 },
		[19] = { 30037 }, [21] = { 30045 }, [101] = { 30005 }, [102] = { 30010 }, [103] = { 30016 },
		[104] = { 30023 }, [105] = { 30030 }, [106] = { 30032 }, [107] = { 30035 }, [303] = { 30038 } },
	coop = { [1] = { 30011 }, [2] = { 30012 }, [3] = { 30015 }, [4] = { 30019 }, [5] = { 30025 }, [7] = { 30039 },
		[8] = { 30043 } },
	music = { [1] = { 30013 }, [2] = { 30014 } },
	anniversary = { [1] = { 30020 }, [2] = { 30021 } },
	-- 30042: the second Anniversary hall (ShowType 1, UI_2ndAnniversaryShop), paid by the hub's Challenge row 5,
	-- its bind activity and its missions.
	anniversary2 = { [1] = { 30040, 30042 }, [2] = { 30041, 30042 } },
	linkage = { [1] = { 30028 } },
	warchess = { [1] = { 30046 }, [2] = { 30047 } },
	mix = { [1] = { 30092 }, [2] = { 30024 } },
}

local DAY = 86400
local ALL = 'all'
M.OPEN_DAYS = 30
M.COLUMNS, M.TILE_W, M.TILE_H, M.LABEL_H, M.GAP, M.TAB_W, M.TAB_H = 4, 250, 168, 70, 20, 330, 52

local function log(msg) print('[events] ' .. tostring(msg)) end

-- Story gates (house rule, not from the original game). Each entry opens after a main-story stage on normal
-- difficulty, so an event never shows a girl, a term or a plot point before the main story does, and the events
-- open a few at a time along the story. Key: Kind .. ':' .. Key (a hub that opens all its rows: Kind .. ':all').
-- Value: { chapter, stage }. An entry without a row here is open. Story research behind each gate: the comments
-- of M.GATES and the gcg2#163 card.
-- Each comment: the earliest safe stage the story research found and what sets it ("no story" = the event plays
-- no cutscene, so it fills a quiet stretch of the story); the gate itself is that stage or later, spread out.
M.GATES = {
	-- Chapters 1-3
	['buff:2'] = { 1, 4 },          -- Challenge (2021-02): no story
	['buff:6'] = { 2, 2 },          -- Challenge (2021-12): no story
	['micro:1'] = { 2, 4 },         -- Micro Tower: 2-4, Juno speaks first at 2-4
	['girltest:1'] = { 2, 6 },      -- Girl Trial: no story; the game's own lock (GirlTestLogic:IsOpen)
	['coop:3'] = { 3, 2 },          -- Alice Snow Mountain Resort: 2-6, Luo Zhen (2-interlude)
	['buff:3'] = { 3, 5 },          -- Challenge (2022-06): no story
	-- Chapter 4
	['tower:1'] = { 4, 5 },         -- Coastal Surveillance: 4-5, a talking human-like Alpha (Archdemon reveal 4-5)
	['coop:1'] = { 4, 7 },          -- Pudding cat: 4-5, Moon
	['tower:3'] = { 4, 9 },         -- Back Cover Ops: 4-8, Mizuki Soshi named
	['tower:2'] = { 4, 12 },        -- Swimwear: 4-5, Moon and Su Xiaozhen
	-- Chapter 5
	['tower:4'] = { 5, 2 },         -- Animalize: 4-5, "an Archdemon like Moon"
	['tower:5'] = { 5, 5 },         -- Decisive Advantage: 5-3, Planetary Memory Algorithm Core
	['coop:4'] = { 5, 8 },          -- Halloween 2020: 4-5, Su Xiaozhen
	['tower:8'] = { 5, 12 },        -- Present the Evidence: 5-12, the Bearer defeated
	-- Chapters 6-8
	['coop:8'] = { 6, 3 },          -- Snow Mountain Resort rerun: 2-6, Luo Zhen
	['buff:4'] = { 6, 7 },          -- Challenge (2022-05): no story
	['tower:6'] = { 6, 11 },        -- AbsorbPeak: 6-11, the term Crystallosis (Crystalids at 4-5)
	['coop:7'] = { 7, 2 },          -- Halloween 2021: 4-5, Su Xiaozhen (same story as Halloween 2020)
	['tower:7'] = { 7, 6 },         -- Bay Destruction: 7-4, Cyborg technology
	['tower:102'] = { 7, 10 },      -- Tactical Deduction 1 (2020-06): no story
	['tower:103'] = { 8, 5 },       -- Tactical Deduction 2 (2020-09): no story
	['tower:10'] = { 8, 12 },       -- Rollercoaster Fairytale: 8-12, the end of the Leraje and Forneus arc
	-- Chapters 9-13: the quiet middle of the story gets the Tactical Deduction towers (VariegatedTower, from
	-- chapter 7 on), which play no cutscene, in the order of their dates; their bonus cards show girls of later
	-- chapters, as the gacha does from the start.
	['coop:2'] = { 9, 3 },          -- Donut thief: 7-10, Forneus (8-12 for the fights it names)
	['tower:105'] = { 9, 9 },       -- Tactical Deduction 3 (2021-04): no story (bonus cards up to 4-5)
	['mix:2'] = { 10, 3 },          -- 3P9C (Darwin opening): 7-5, "Little Genius" (Wuxia's past)
	['tower:303'] = { 10, 9 },      -- Tactical Deduction 4 (2021-09): no story
	['tower:11'] = { 11, 5 },       -- Beneath Dazzling Fireworks: 11-5, Catherine reconciled with Juno
	['tower:104'] = { 11, 11 },     -- Tactical Deduction 5 (2022-03): no story
	['tower:101'] = { 12, 4 },      -- Tactical Deduction 6 (2022-04): no story
	['tower:107'] = { 12, 10 },     -- Tactical Deduction 7 (2022-05): no story
	['tower:106'] = { 13, 6 },      -- Tactical Deduction 8 (2022-06): no story (bonus cards up to 4-5)
	['mix:1'] = { 13, 12 },         -- Christmas 2020: 13-12, the fall of Princess Island (13-interlude)
	-- Chapters 14-16: Nie Shirou (14-1), Kaanal and the name Nola (14-2), Aniya (14-3), Yui (after 16-12)
	['tower:15'] = { 14, 1 },       -- Watchful Protector: 14-1, Nie Shirou
	['tower:9'] = { 14, 3 },        -- Beach Chef: 14-3, Aniya
	['music:all'] = { 14, 6 },      -- Concert: 14-3, Aniya (Nie Shirou 14-1)
	['tower:12'] = { 14, 8 },       -- Sword Bearer of the Black Star: 14-2, Nola; the cafe after Princess Island
	['anniversary:all'] = { 14, 11 }, -- 1st Anniversary: 14-3, Aniya
	['tower:13'] = { 15, 1 },       -- Non-anomalous Asylum: 14-2, Nola
	['coop:5'] = { 15, 3 },         -- Born Shopaholic: 14-3, Aniya
	['tower:14'] = { 15, 6 },       -- Westworld Crisis: 14-2, Nola
	['tower:16'] = { 15, 8 },       -- Tonghu Inn: 14-3, Aniya
	['tower:17'] = { 15, 11 },      -- Combat Waltz: 14-3, Aniya
	['tower:18'] = { 16, 1 },       -- The Third Rite of Passage: 14-1, Nie Shirou; Project ONI (12-interlude)
	['tower:19'] = { 16, 4 },       -- Circus Fairy Tale (the Allocer event): 14-3, Aniya
	['tower:20'] = { 16, 7 },       -- Cat Ear Coffee Ticket (Persian Cat Games): 14-2, Kaanal
	['linkage:1'] = { 16, 11 },     -- Railgun collab: 14-3, Aniya; one scene echoes the 16-9..16-11 reveals
	-- The end of the story: Yui first appears in the cartoon after 16-12.
	['tower:21'] = { 16, 12 },      -- E-World Adventure: Yui
	['warchess:1'] = { 16, 12 },    -- War Chess 1: Yui
	['warchess:2'] = { 16, 12 },    -- War Chess 2: Yui, the story after the finale
	['anniversary2:all'] = { 16, 12 }, -- 2nd Anniversary: Yui, all 16 girls
}
-- Story cutscenes per entry: the distinct UI_Cartoon story files the event's tables name (opening, stories
-- before and after fights, ending; a branch counts each route; fight talk and phone chats do not count).
-- Research: .local/events/entry-stories.md of the gcg2 project (2026-12-06). No row = no story.
M.CUTSCENES = {
	['tower:1'] = 12, ['tower:2'] = 6, ['tower:3'] = 6, ['tower:4'] = 5, ['tower:5'] = 5, ['tower:6'] = 6,
	['tower:7'] = 5, ['tower:8'] = 5, ['tower:9'] = 5, ['tower:10'] = 5, ['tower:11'] = 5, ['tower:12'] = 5,
	['tower:13'] = 5, ['tower:14'] = 5, ['tower:15'] = 6, ['tower:16'] = 5, ['tower:17'] = 9, ['tower:18'] = 10,
	['tower:19'] = 5, ['tower:20'] = 5, ['tower:21'] = 5,
	['music:all'] = 28, ['anniversary:all'] = 68, ['linkage:1'] = 12,
	['anniversary2:all'] = 16, -- the tower levels; its 18 letters open from a screen the page does not open
	['warchess:1'] = 21, ['warchess:2'] = 15, ['mix:1'] = 9, ['mix:2'] = 1,
	['micro:1'] = 1, ['coop:1'] = 1, ['coop:2'] = 1, ['coop:3'] = 1, ['coop:4'] = 1, ['coop:5'] = 2,
	['coop:7'] = 1, ['coop:8'] = 1,
}

-- Page names. Sources: the English tile art and the text table (tower.*, ui.*). The Happy Challenge names are
-- the event screens' prefab names (UI_HappyChallengeTower, UI_ChildChallengeTower, UI_HappyChallengeTowerXmas):
-- no English text exists. The Tactical Deduction numbers follow the dates (the tile art has no number).
M.NAMES = {
	['buff:2'] = 'Merit Upgrade', ['buff:3'] = "Happy Challenge (Children's Day)", ['buff:4'] = 'Happy Challenge',
	['buff:6'] = 'Happy Challenge (Christmas)',
	['micro:1'] = 'The Nomads',
	['coop:1'] = 'The Cafe Heist', ['coop:2'] = 'The Cafe Heist (Rerun)', ['coop:3'] = 'Frosty Boot Camp',
	['coop:4'] = 'Piecing Together Dawn', ['coop:5'] = 'Born Shopaholic',
	['coop:7'] = 'Piecing Together Dawn (Rerun)', ['coop:8'] = 'Frosty Boot Camp (Rerun)',
	['tower:102'] = 'Tactical Deduction 1', ['tower:103'] = 'Tactical Deduction 2',
	['tower:105'] = 'Tactical Deduction 3', ['tower:303'] = 'Tactical Deduction 4',
	['tower:104'] = 'Tactical Deduction 5', ['tower:101'] = 'Tactical Deduction 6',
	['tower:107'] = 'Tactical Deduction 7', ['tower:106'] = 'Tactical Deduction 8',
	['tower:19'] = 'Circus Fairy Tale',
	['mix:1'] = 'Her Last Ode', ['mix:2'] = 'Armed Investigation Ready? Go!',
	['warchess:1'] = 'Supreme Cafe Battle α', ['warchess:2'] = 'Supreme Cafe Battle Ω',
	['music:all'] = 'Concert', ['anniversary:all'] = '1st Anniversary', ['anniversary2:all'] = '2nd Anniversary',
	['linkage:1'] = 'Railgun Collab',
}

M.GREY_MATERIAL = 'Assets/_Game/AssetBundle/Materials/Cartoon/UiImageGrey.mat'
M.LOCK_SPRITE = 'UI/Common/common_icon_lock2.png'
M.CONFIRM_TEXT = 'Start "%s"?\nIts opening story plays now.'
M.LOCK_FALLBACK = 'Unlocked after clearing Chapter %d stage %d'

function M.Gate(entry)
	local gate = M.GATES[tostring(entry.Kind) .. ':' .. tostring(entry.Key)]
	if type(gate) == 'table' then return gate[1], gate[2] end
end

-- The stock check of a cleared stage (GirlTestLogic:IsOpen): CheckLevelState(...) == 2 after a clear.
function M.StageCleared(chapter, stage)
	if not (LevelManager and LevelManager.CheckLevelState) then return true end
	local ok, state = pcall(LevelManager.CheckLevelState, LevelManager, chapter, stage, 1)
	if not ok then
		log('stage check failed: ' .. tostring(state))
		return true
	end
	return state == 2
end

-- locked, chapter, stage
function M.Locked(entry)
	local chapter, stage = M.Gate(entry)
	if not chapter then return false end
	return not M.StageCleared(chapter, stage), chapter, stage
end

-- The stock text of the Attack menu's locked tiles: "Unlocked after clearing Chapter %d stage %d".
function M.LockText(chapter, stage)
	local ok, fmt = pcall(Text, 'ui.UnlockTips')
	if not ok or type(fmt) ~= 'string' or select(2, fmt:gsub('%%d', '')) ~= 2 then fmt = M.LOCK_FALLBACK end
	return string.format(fmt, chapter, stage)
end

-- Unlock order of the page: the gate's stage, then the start date.
local function gateRank(entry)
	local chapter, stage = M.Gate(entry)
	return chapter and (chapter * 100 + stage) or 0
end

-- The two tabs of the page: story events (M.STORY_MIN cutscenes or more), then battle events (fights, with no
-- story or one or two short scenes). Counts: M.CUTSCENES (story files the event's tables name).
M.STORY_MIN = 3
M.SECTIONS = {
	{ title = 'Story events' },
	{ title = 'Battle events' },
}
-- The tab the page shows: the last one the player picked while the game runs.
M.lastTab = M.lastTab or 1
-- The small line of a tile: how many story scenes the event has ('' for none).
function M.SceneText(entry)
	local count = M.CUTSCENES[tostring(entry.Kind) .. ':' .. tostring(entry.Key)] or 0
	if count <= 0 then return '' end
	return count == 1 and '1 story scene' or (tostring(count) .. ' story scenes')
end

function M.Section(entry)
	local count = M.CUTSCENES[tostring(entry.Kind) .. ':' .. tostring(entry.Key)] or 0
	return count >= M.STORY_MIN and 1 or 2
end

-- First dates of a config row, kept before any change, for the order of the page.
local function original(tb)
	if not tb.__gcgDates then
		tb.__gcgDates = { BeginTime = tb.BeginTime, EndTime = tb.EndTime, ClearTime = tb.ClearTime }
	end
	return tb.__gcgDates
end

-- The page's name of an entry: M.NAMES (English names for rows whose text has none), else the row's own name
-- when the text table had one (a missing text comes back as its key, "Tower.Name12"), else the family label.
local function rowName(family, tb, count, key)
	local own = M.NAMES[family.key .. ':' .. tostring(key)]
	if own then return own end
	local name = tb.Name
	if type(name) == 'string' and name ~= '' and not name:find('^[%w_]+%.[%w_]+$') then return name end
	if family.key == 'tower' or count > 1 then return family.label .. ' ' .. tostring(tb.Id) end
	return family.label
end

local function month(seconds)
	if type(seconds) ~= 'number' or seconds <= 0 then return '' end
	local ok, text = pcall(os.date, '%Y-%m', seconds)
	return ok and text or ''
end

local function familyRows(family)
	local ok, rows = pcall(family.rows)
	if ok and type(rows) == 'table' then return rows end
end

local function accepted(family, tb)
	return type(tb) == 'table' and type(tb.BeginTime) == 'number' and (not family.accept or family.accept(tb))
end

-- Every entry of the served families, in unlock order (M.GATES), then oldest first. Dates do not matter here:
-- all are past.
-- A row that repeats an earlier one of its family (Tower.txt 201 = 1: same class, name, start and tile art) is
-- left out. The Cafe Heist and its rerun (armed survey 1 and 2) share name and start but not the tile art.
function M.Entries()
	local out = {}
	for _, family in ipairs(M.FAMILIES) do
		local rows = M.SERVED[family.key] and familyRows(family)
		if rows then
			local ids, seen, picked = {}, {}, {}
			for id in pairs(rows) do ids[#ids + 1] = id end
			table.sort(ids, function(a, b)
				if type(a) == type(b) then return a < b end
				return tostring(a) < tostring(b)
			end)
			for _, id in ipairs(ids) do
				local tb = rows[id]
				if accepted(family, tb) then
					local dates = original(tb)
					local key = table.concat({ tostring(tb.ClassName), tostring(tb.Name), tostring(dates.BeginTime),
					tostring(tb.Icon) }, '|')
					if not seen[key] then
						seen[key] = true
						picked[#picked + 1] = { id = id, tb = tb }
					end
				end
			end
			if family.together and #picked > 0 then
				local start, icon = nil, nil
				for _, p in ipairs(picked) do
					local begin = original(p.tb).BeginTime or 0
					if not start or begin < start then start = begin end
					if p.tb.Icon and p.tb.Icon ~= '' then icon = p.tb.Icon end
				end
				out[#out + 1] = { Id = 0, Key = ALL, Kind = family.key, Family = family,
					Name = M.NAMES[family.key .. ':' .. ALL] or family.label, Icon = icon, Start = start, Month = month(start) }
			else
				for _, p in ipairs(picked) do
					local dates = original(p.tb)
					out[#out + 1] = { Id = p.tb.Id or p.id, Key = p.id, Kind = family.key, Family = family,
						Name = rowName(family, p.tb, #picked, p.id), Icon = p.tb.Icon,
						Start = dates.BeginTime or 0, Month = month(dates.BeginTime) }
				end
			end
		end
	end
	for _, e in ipairs(out) do
		e.Rank = gateRank(e)
		e.Section = M.Section(e)
	end
	table.sort(out, function(a, b)
		if a.Section ~= b.Section then return a.Section < b.Section end
		if a.Rank ~= b.Rank then return a.Rank < b.Rank end
		if a.Start ~= b.Start then return a.Start < b.Start end
		if a.Kind ~= b.Kind then return a.Kind < b.Kind end
		return tostring(a.Key) < tostring(b.Key)
	end)
	return out
end

-- Opening keeps each row's own start (all are in the past, so content that unlocks day by day after the
-- start is all unlocked) and moves only its end fields to now + OPEN_DAYS. Every change is recorded, and
-- the next tap puts it back first, so only one event is open at a time: lookups that take "the first open
-- row" then find the chosen one.
M.changed = M.changed or {}

local function set(tb, key, value)
	M.changed[#M.changed + 1] = { tb = tb, key = key, value = tb[key] }
	tb[key] = value
end

function M.Restore()
	for i = #M.changed, 1, -1 do
		local c = M.changed[i]
		c.tb[c.key] = c.value
		M.changed[i] = nil
	end
end

-- An end is seconds, or a yyyymmddHHMM number (ConcertExchange time list). 0 means "no end".
local function extend(tb, key, untilSec)
	local value = tb[key]
	if type(value) ~= 'number' or value == 0 then return end
	if value >= 190000000000 and value < 300000000000 then
		local target = tonumber(os.date('%Y%m%d%H%M', untilSec))
		if target and value < target then set(tb, key, target) end
	elseif value < untilSec then
		set(tb, key, untilSec)
	end
end

-- A shop tab (ShopTabLogicC.tbShopTabConfig) keeps each date twice: a string 'yyyy-mm-dd-HH-MM-SS' (beginTime,
-- endTime: CheckShopOpen, GetShopId, CheckShopOpenFlag) and a table for os.time (Begin, End: UI_ShopNew and
-- UI_2ndAnniversaryShop CheckOpen). Goods keep yyyymmddHHMM numbers (GoodsLogicC:CheckGoodInTime).
local function stamp(seconds)
	return os.date('%Y-%m-%d-%H-%M-%S', seconds), os.date('*t', seconds)
end

function M.OpenShop(shopId, now, untilSec)
	local tabs = ShopTabLogicC and ShopTabLogicC.tbShopTabConfig
	local tab = type(tabs) == 'table' and tabs[shopId]
	if type(tab) ~= 'table' then return false end
	local ok, endSec = pcall(os.time, tab.End)
	if not ok or type(endSec) ~= 'number' or endSec < untilSec then
		local text, fields = stamp(untilSec)
		set(tab, 'endTime', text)
		set(tab, 'End', fields)
	end
	local okBegin, beginSec = pcall(os.time, tab.Begin)
	if okBegin and type(beginSec) == 'number' and beginSec > now then
		local text, fields = stamp(now - DAY)
		set(tab, 'beginTime', text)
		set(tab, 'Begin', fields)
	end
	local byType = GoodsLogicC and GoodsLogicC.shopsGoodsCFG
	local goods = type(byType) == 'table' and type(byType[3]) == 'table' and byType[3][shopId]
	for _, g in pairs(type(goods) == 'table' and goods or {}) do
		if type(g) == 'table' then
			extend(g, 'End', untilSec)
			if type(g.Begin) == 'number' and g.Begin > 0 then
				local okStart, startSec = pcall(GetDate2Time, g.Begin)
				if okStart and type(startSec) == 'number' and startSec > now then set(g, 'Begin', 0) end
			end
		end
	end
	return true
end

-- The event page ids of one row of a family (see the pages field of M.FAMILIES).
function M.PagesOf(family, tb, key)
	local pages = family.pages
	if type(pages) == 'function' then
		local ok, ids = pcall(pages, tb)
		return ok and type(ids) == 'table' and ids or {}
	end
	if type(pages) ~= 'table' then return {} end
	local byRow = pages[tb.Id or key]
	if type(byRow) == 'table' then return byRow end
	if family.together then return pages end
	return {}
end

-- An event page (NormalActivityConfig.tbActivityListConfig row) keeps its dates as seconds: nShowBeginTime,
-- nBeginTime, nEndTime (TimeMode 0; TimeMode 1 rows count days from the account start and are left alone).
function M.OpenPage(id, now, untilSec)
	local list = NormalActivityConfig and NormalActivityConfig.tbActivityListConfig
	local tb = type(list) == 'table' and list[id]
	if type(tb) ~= 'table' or (tb.nTimeMode or 0) ~= 0 then return false end
	if type(tb.nEndTime) == 'number' and tb.nEndTime ~= 0 and tb.nEndTime < untilSec then set(tb, 'nEndTime', untilSec) end
	for _, key in ipairs({ 'nShowBeginTime', 'nBeginTime' }) do
		if type(tb[key]) == 'number' and tb[key] > now then set(tb, key, now - DAY) end
	end
	return true
end

function M.Activate(entry)
	local rows = familyRows(entry.Family)
	if not rows then return false end
	M.Restore()
	local now = GetTime()
	local untilSec = now + M.OPEN_DAYS * DAY
	local opened = 0
	local shopsOf = M.SHOPS[entry.Family.key] or {}
	local shops, pages = {}, {}
	for key, tb in pairs(rows) do
		if (entry.Key == ALL and accepted(entry.Family, tb)) or (key == entry.Key and type(tb) == 'table') then
			extend(tb, 'EndTime', untilSec)
			extend(tb, 'ClearTime', untilSec + 3 * DAY)
			opened = opened + 1
			for _, shopId in ipairs(shopsOf[tb.Id or key] or {}) do shops[shopId] = true end
			for _, pageId in ipairs(M.PagesOf(entry.Family, tb, key)) do
				if type(pageId) == 'number' and pageId > 0 then pages[pageId] = true end
			end
		end
	end
	for shopId in pairs(shops) do
		if not M.OpenShop(shopId, now, untilSec) then log('no shop tab ' .. tostring(shopId)) end
	end
	for pageId in pairs(pages) do
		if not M.OpenPage(pageId, now, untilSec) then log('no event page ' .. tostring(pageId)) end
	end
	if entry.Family.extras then
		local ok, specs = pcall(entry.Family.extras)
		for _, spec in ipairs(ok and type(specs) == 'table' and specs or {}) do
			for _, tb in pairs(type(spec.rows) == 'table' and spec.rows or {}) do
				if type(tb) == 'table' and (not spec.filter or spec.filter(tb)) then
					for _, key in ipairs(spec.ends) do extend(tb, key, untilSec) end
				end
			end
		end
	end
	return opened > 0
end

function M.Enter(entry)
	local locked, chapter, stage = M.Locked(entry)
	if locked then
		Game.MessageBox.Simple(M.LockText(chapter, stage))
		return
	end
	if not M.Activate(entry) then
		Game.MessageBox.Simple(UIText('UI_FightMode.tip'))
		return
	end
	log('enter ' .. entry.Kind .. ' ' .. tostring(entry.Key))
	entry.Family.enter(familyRows(entry.Family)[entry.Key])
end

-- True when a tap on the entry plays a story cutscene at once, before any screen of the event (the family's
-- storyNext: the stock check of an opening story not yet seen). A check that fails counts as a story.
function M.StoryNext(entry)
	local check = entry.Family.storyNext
	if not check then return false end
	local rows = familyRows(entry.Family)
	local ok, story = pcall(check, rows and rows[entry.Key], entry)
	if not ok then
		log('story check failed: ' .. tostring(story))
		return true
	end
	return story == true
end

-- A tap on a tile: a locked event names its stage. An open one asks first only when the tap goes straight into
-- a story cutscene; a tap that opens the event's own screen enters at once. An event whose family shares one task
-- record (M.RecordOf) first has the server put its own record in the stock keys, so the opening-story check and the
-- event's screens read it.
function M.Tap(entry)
	local locked, chapter, stage = M.Locked(entry)
	if locked then
		Game.MessageBox.Simple(M.LockText(chapter, stage))
		return
	end
	local family, eventId = M.RecordOf(entry)
	if family and M.RequestRecords({ sFamily = family, nId = eventId }, function() M.TapOpen(entry) end) then return end
	M.TapOpen(entry)
end

function M.TapOpen(entry)
	if not M.StoryNext(entry) then
		M.Enter(entry)
		return
	end
	Game.MessageBox.Dialog(UIText('tips'), string.format(M.CONFIRM_TEXT, tostring(entry.Name)),
		Text('ui.cancel'), function() end,
		Text('ui.sure'), function() M.Enter(entry) end)
end

function M.Open(list)
	UI.OpenAsChild('UI_CoopChoose', { gcgEventList = list })
end

-- Replaces UI_FightMode:CheckEventOpen. Returns true while the page has entries; the stock 3-6 lock
-- (UI_UnlockActivity36) still applies on top of this.
function M.FightModeTile(ui)
	local list = M.Entries()
	if #list == 0 then
		ui.ImgMission.enabled = false
		return false
	end
	ui:OnClickAndClear('', function() M.Open(M.Entries()) end, ui.BtnMission)
	ui.ImgMission.sprite = Sprite('Poster/fightmode_mission0_normal_Mul.png')
	ui.ImgSelectMission.sprite = Sprite('Poster/fightmode_mission0_press_Mul.png')
	ui:UpdateMark(ui.BtnMission, 0, 0, 0, true)
	ui.ImgMission.enabled = true
	return true
end

-- Event records ------------------------------------------------------------------------------------------
-- BuffTowerLogic (group 64: 5008, 5009, 5100 + LevelId, 5200 + ...) and CoopClientEvent (group 68: 5, 10 + LevelId)
-- keep one record for all the events of their family, and those events number their stages from 1. The server keeps
-- a record per event (server/src/game-data/event-records-data.ts). LuaCall 9606 { sFamily, nId } puts one event's
-- record in the stock keys; every reply lists all records: tbRecords[family][eventId][taskKey] = value.
M.RECORDS_CMD = 9606
-- Hubs that run a Challenge (BuffTowerLogic) row of their own (challengeRow above).
M.HUB_CHALLENGE = { music = 1, anniversary2 = 5, linkage = 7 }

-- The record family and event id of an entry: 'buff' or 'coop' and the event, or nil.
function M.RecordOf(entry)
	if entry.Key == ALL and not M.HUB_CHALLENGE[entry.Kind] then return nil end
	if entry.Kind == 'buff' or entry.Kind == 'coop' then
		local id = tonumber(entry.Id)
		if id and id > 0 then return entry.Kind, id end
		return nil
	end
	local challenge = M.HUB_CHALLENGE[entry.Kind]
	if challenge then return 'buff', challenge end
	return nil
end

-- Sends LuaCall 9606; onReply runs once with the reply. False when the call cannot be sent (the caller goes on).
function M.RequestRecords(params, onReply)
	if not (LuaCall and LuaCall.CallServer and LuaCall.tbCMD) then return false end
	if not M.recordsHooked then
		M.recordsHooked = true
		LuaCall.tbCMD[M.RECORDS_CMD] = function(_, tbParam)
			if type(tbParam) == 'table' and type(tbParam.tbRecords) == 'table' then M.records = tbParam.tbRecords end
			local waiting = M.recordWaiters or {}
			M.recordWaiters = {}
			for _, fn in ipairs(waiting) do
				local ok, err = pcall(fn, tbParam)
				if not ok then log('records reply: ' .. tostring(err)) end
			end
		end
	end
	M.recordWaiters = M.recordWaiters or {}
	if onReply then M.recordWaiters[#M.recordWaiters + 1] = onReply end
	local ok, err = pcall(LuaCall.CallServer, LuaCall, M.RECORDS_CMD, params or {})
	if not ok then
		log('records request: ' .. tostring(err))
		if onReply then table.remove(M.recordWaiters) end
		return false
	end
	return true
end

-- One event's record from the last reply ({} for an event with none), or nil before the first reply.
function M.Record(family, eventId)
	local all = type(M.records) == 'table' and M.records[family]
	if type(all) ~= 'table' then return nil end
	local rec = all[tostring(eventId)] or all[tonumber(eventId)]
	return type(rec) == 'table' and rec or {}
end
local function recordValue(rec, key)
	return tonumber(rec[tostring(key)] or rec[key]) or 0
end

-- Completion ---------------------------------------------------------------------------------------------
-- The percent next to an event's name: the mean of the parts the event has, each part = done / total.
-- Stages: every fight stage and difficulty that the event's own logic reports as cleared (story stages,
-- LevelType 2, are left out: some write no clear). Missions: the mission rows of the event's pages (done =
-- MissionManager state 1 or 2), without the daily rows. Shop: the goods with a total buy limit, bought up to it
-- (goods with no limit cannot be bought out and are left out). Clears and missions are task values the client
-- has from the login; shop counts come only with a Shop_ReqGoodsList reply, so the shop part joins when its
-- replies land. Sources: .local/event-completion/research.md (stock Lua file:line per family).

-- The config rows of an entry: one row, or every row of a family the hub shows together.
local function entryRows(entry)
	local ok, rows = pcall(entry.Family.rows)
	if not ok or type(rows) ~= 'table' then return {} end
	if entry.Key == ALL then
		local out = {}
		for id, tb in pairs(rows) do out[#out + 1] = { id = id, tb = tb } end
		return out
	end
	return { { id = entry.Key, tb = rows[entry.Key] } }
end

local function counter() return { done = 0, total = 0 } end
local function add(c, passed)
	c.total = c.total + 1
	if passed then c.done = c.done + 1 end
end
local function isStage(level) return type(level) == 'table' and level.LevelType ~= nil and level.LevelType ~= 2 end

-- Tower.txt classes: the class logic (ActivitiesLogic:GetTowerLogic loads it, no date check), its level table
-- (one per tower id for SmallTower, TwelfthTower, VariegatedTower; flat for the others) and its clear test.
local TOWER_LEVELS = { 'tbSmallTowerLevelConfig', 'tbTwelfthTowerLevelConfig', 'tbAllLevelConfig',
	'tbTenthTowerLevelConfig', 'tbFifteenthTowerLevelConfig', 'tbSixteenthTowerLevelConfig', 'tbSwimwearLevelConfig',
	'tbNodeLevelConfig' }
local function towerPass(logic, levelId)
	if logic.IsLevelPass then return logic:IsLevelPass(levelId) and true or false end
	if logic.IsSwinwearLevelPass then return logic:IsSwinwearLevelPass(levelId) and true or false end
	if logic.GetStars then return (tonumber(logic:GetStars(levelId)) or 0) > 0 end
	if logic.GetLevelScore then return (tonumber(logic:GetLevelScore(levelId)) or 0) > 0 end
	return false
end
local function towerStages(c, tb)
	-- Animalize and EighthTower are a card run with no stage list.
	if tb.ClassName == 'Animalize' or tb.ClassName == 'EighthTower' then return end
	if not (ActivitiesLogic and ActivitiesLogic.GetTowerLogic) then return end
	-- GetTowerLogic sets the class's current tower; put back the one an open event screen may use.
	local loaded = ActivitiesLogic.tbTowerLogic and ActivitiesLogic.tbTowerLogic[tb.ClassName]
	local prevId, prevCfg = loaded and loaded.TowerId, loaded and loaded.tbCurTowerConfig
	local logic = ActivitiesLogic:GetTowerLogic(tb.Id)
	if not logic then return end
	local ok, err = pcall(function()
		for _, field in ipairs(TOWER_LEVELS) do
			local levels = logic[field]
			if type(levels) == 'table' then
				-- nested by tower id when the table has a row for this id that holds level rows
				local own = levels[tb.Id]
				if type(own) == 'table' and own.LevelType == nil and own.LevelId == nil then levels = own end
				for levelId, level in pairs(levels) do
					if isStage(level) then add(c, towerPass(logic, levelId)) end
				end
				return
			end
		end
	end)
	if loaded then logic.TowerId, logic.tbCurTowerConfig = prevId, prevCfg end
	if not ok then error(err) end
end

local function diffStages(c, byLevel, pass)
	for levelId, diffs in pairs(byLevel or {}) do
		if type(diffs) == 'table' then
			for diff, level in pairs(diffs) do
				if isStage(level) then add(c, pass(levelId, diff)) end
			end
		end
	end
end

local function firstNumber(v)
	if type(v) == 'number' then return v end
	if type(v) == 'table' then return tonumber(v[1]) end
	return tonumber(v)
end

M.STAGES = {
	tower = function(c, tb) towerStages(c, tb) end,
	micro = function(c, tb)
		local logic = MicroClimbTower:GetLogic(tb.Id)
		diffStages(c, logic and logic.tbFirstTower and logic.tbFirstTower[tb.Id], function(levelId, diff)
			return (tonumber(logic:GetLevelPass(levelId, diff)) or 0) > 0
		end)
	end,
	-- The armed surveys and the Challenges count from the event's own record (M.Record), none before its reply.
	coop = function(c, tb)
		local event = CoopClientEvent
		local rec = M.Record('coop', tb.Id)
		if not rec then return end
		for levelId, level in pairs(event.tbAllLevelConfig and event.tbAllLevelConfig[tb.Id] or {}) do
			if isStage(level) then add(c, recordValue(rec, (event.nTask_PassLevel or 10) + levelId) > 0) end
		end
	end,
	music = function(c, tb)
		local logic = MusicActivityLogic
		for _, stage in pairs(logic.tbMusicTowerConfig and logic.tbMusicTowerConfig[tb.Id] or {}) do
			local ids = { stage.MainLevelId }
			for _, sub in ipairs(stage.tbSubLevelIds or {}) do ids[#ids + 1] = firstNumber(sub) end
			for _, levelId in ipairs(ids) do
				for diff, level in pairs(levelId and levelId > 0 and logic.tbMusicLevelConfig[levelId] or {}) do
					-- type 6: the interest score game, no clear
					if isStage(level) and level.LevelType ~= 6 then
						add(c, logic:GetLevelState(levelId, diff) == 2)
					end
				end
			end
		end
	end,
	anniversary = function(c, tb)
		if GridActLogic and not GridActLogic.Maps and GridActLogic.LoadCfg then pcall(GridActLogic.LoadCfg, GridActLogic) end
		local logic = AnniversaryMainLogic
		for levelId, level in pairs(logic.tbTowerLevelConfig and logic.tbTowerLevelConfig[tb.Id] or {}) do
			if isStage(level) then
				local grid = (level.LevelType == 1 or level.LevelType == 3) and GridActLogic
				add(c, (grid and grid:CheckLevelPass(tb.Id, levelId) or (not grid and logic:CheckLevelPass(tb.Id, levelId))) and true or false)
			end
		end
	end,
	mix = function(c, tb)
		for nodeId, node in pairs(tb.tbNodeConf or {}) do
			-- type 1: the cartoon (a story)
			if type(node) == 'table' and (node.type == 2 or node.type == 3) then add(c, MixOnlineLogic:IsNodePass(nodeId) and true or false) end
		end
	end,
	buff = function(c, tb)
		local logic = BuffTowerLogic
		local rec = M.Record('buff', tb.Id)
		if not rec then return end
		diffStages(c, logic.tbChallengeLevelConfig and logic.tbChallengeLevelConfig[tb.Id], function(levelId, diff)
			return bit(recordValue(rec, (logic.nTask_LevelPass or 5100) + levelId), diff - 1) > 0
		end)
	end,
	linkage = function(c, tb)
		local logic = LinkageActivityLogic
		diffStages(c, logic.tbLevelConfig, function(levelId, diff) return logic:IsLevelPass(levelId, diff) and true or false end)
	end,
	anniversary2 = function(c, tb)
		local logic = SecondAnniversaryTower
		for levelId, level in pairs(logic.tbTowerLevelConfig and logic.tbTowerLevelConfig[tb.Id] or {}) do
			if isStage(level) then add(c, logic:CheckLevelPass(tb.Id, levelId) and true or false) end
		end
	end,
	warchess = function(c, tb)
		local logic = WarChessTower
		for _, level in ipairs(logic.tbTowerLevelConfig and logic.tbTowerLevelConfig[tb.Id] or {}) do
			if isStage(level) then add(c, logic:CheckLevelPass(level.LevelId) and true or false) end
		end
	end,
	girltest = function(c)
		local ok, pass = pcall(GirlTestLogic.Get_GirlTest_LevelPass, GirlTestLogic)
		if not ok or type(pass) ~= 'string' then return end
		for i = 1, #pass do add(c, pass:sub(i, i) ~= '0') end
	end,
}

-- Missions of a list of mission rows (MusicMission, MonthMission): done = state 1 (to claim) or 2 (claimed).
local function missionDone(info)
	local ok, state = pcall(MissionManager.CheckInfoState, MissionManager, info, 3)
	return ok and (tonumber(state) or 0) >= 1
end
local function entryMissions(c, entry, rows)
	local seen = {}
	for _, r in ipairs(rows) do
		for _, pageId in ipairs(M.PagesOf(entry.Family, r.tb or {}, r.id)) do
			local page = not seen[pageId] and NormalActivityConfig and NormalActivityConfig.tbActivityListConfig
				and NormalActivityConfig.tbActivityListConfig[pageId]
			seen[pageId] = true
			-- event pages (template 11) list their missions; the hub pages list none
			if type(page) == 'table' and type(page.tbAchievements) == 'table' then
				for _, id in ipairs(page.tbAchievements) do
					local info = MissionManager:GetOtherAchieve(id)
					if info then add(c, missionDone(info)) end
				end
			end
		end
	end
	if entry.Kind == 'music' and MusicMission then
		for _, info in ipairs(MusicMission.tbAchieveList or {}) do add(c, missionDone(info)) end
	elseif entry.Kind == 'anniversary2' and MonthMission then
		local event = MonthMission.EVENT_TYPE_2YEAR or 2
		for _, info in ipairs(MonthMission.tbAchieveList or {}) do
			if info.missionEvent == event then add(c, missionDone(info)) end
		end
	end
end

-- Shop counts: shop id -> { [goodsId] = totalbuynum }, filled by the Shop_ReqGoodsList replies.
M.shopCounts = M.shopCounts or {}
function M.ShopIds(entry)
	local byRow = M.SHOPS[entry.Kind]
	if not byRow then return {} end
	local out, seen = {}, {}
	local keys = {}
	if entry.Key == ALL then for key in pairs(byRow) do keys[#keys + 1] = key end else keys[1] = entry.Key end
	for _, key in ipairs(keys) do
		for _, id in ipairs(byRow[key] or {}) do
			if not seen[id] then seen[id] = true; out[#out + 1] = id end
		end
	end
	return out
end
-- The goods of a shop that have a total buy limit: { [goodsId] = limit } (the goods table never changes).
M.limitedCache = M.limitedCache or {}
local function limitedGoods(shopId)
	if M.limitedCache[shopId] then return M.limitedCache[shopId] end
	local out = {}
	for _, shops in pairs(GoodsLogicC and GoodsLogicC.shopsGoodsCFG or {}) do
		for goodsId, cfg in pairs(type(shops) == 'table' and shops[shopId] or {}) do
			local limit = type(cfg) == 'table' and tonumber(cfg.TotalLimitNum)
			if limit and limit > 0 then out[goodsId] = limit end
		end
	end
	M.limitedCache[shopId] = out
	return out
end
local function entryShop(c, entry)
	for _, shopId in ipairs(M.ShopIds(entry)) do
		local counts = M.shopCounts[shopId]
		if not counts then return false end
		for goodsId, limit in pairs(limitedGoods(shopId)) do add(c, (counts[goodsId] or 0) >= limit) end
	end
	return true
end

-- { stages, missions, shop } counters of an entry and its percent (nil when it has no part yet).
function M.Completion(entry)
	local parts = {}
	local rows = entryRows(entry)
	local stages = counter()
	local stageFn = M.STAGES[entry.Kind]
	for _, r in ipairs(rows) do
		if stageFn and type(r.tb) == 'table' then
			local ok, err = pcall(stageFn, stages, r.tb)
			if not ok then log('stages of ' .. tostring(entry.Kind) .. ':' .. tostring(r.id) .. ': ' .. tostring(err)) end
		end
	end
	parts.stages = stages
	local missions = counter()
	local ok, err = pcall(entryMissions, missions, entry, rows)
	if not ok then log('missions of ' .. tostring(entry.Kind) .. ': ' .. tostring(err)) end
	parts.missions = missions
	local shop = counter()
	local okShop, ready = pcall(entryShop, shop, entry)
	parts.shop = shop
	parts.shopReady = okShop and ready
	local sum, n = 0, 0
	for _, key in ipairs({ 'stages', 'missions', 'shop' }) do
		local p = parts[key]
		if p.total > 0 and (key ~= 'shop' or parts.shopReady) then
			sum, n = sum + p.done / p.total, n + 1
		end
	end
	parts.percent = n > 0 and math.floor(sum / n * 100 + 0.0001) or nil
	return parts
end

function M.PercentText(entry)
	local ok, parts = pcall(M.Completion, entry)
	if not ok or not parts.percent then return '' end
	local color = parts.percent >= 100 and '#7CFC8A' or '#FFDB73'
	return string.format('  <color=%s>%d%%</color>', color, parts.percent)
end

-- Ask the server for the buy counts of every event shop on the page; each reply redraws the names.
function M.RequestShops(list, onReply)
	if not (GoodsLogicC and LuaCall and LuaCall.CallServer and LuaCall.Shop_ReqGoodsList) then return 0 end
	if not M.stockOnReqGoodsList then
		M.stockOnReqGoodsList = GoodsLogicC.OnReqGoodsList
		GoodsLogicC.OnReqGoodsList = function(self, tbParam)
			if type(tbParam) == 'table' and type(tbParam.shopid) == 'number' and type(tbParam.goodslist) == 'table' then
				local counts = {}
				for _, good in ipairs(tbParam.goodslist) do
					if type(good) == 'table' and good.goodsid then counts[good.goodsid] = tonumber(good.totalbuynum) or 0 end
				end
				M.shopCounts[tbParam.shopid] = counts
				if M.onShopReply then pcall(M.onShopReply, tbParam.shopid) end
			end
			return M.stockOnReqGoodsList(self, tbParam)
		end
	end
	M.onShopReply = onReply
	local sent, seen = 0, {}
	for _, entry in ipairs(list) do
		if not M.Locked(entry) then
			for _, shopId in ipairs(M.ShopIds(entry)) do
				if not seen[shopId] then
					seen[shopId] = true
					sent = sent + 1
					pcall(LuaCall.CallServer, LuaCall, LuaCall.Shop_ReqGoodsList, { shopid = shopId })
				end
			end
		end
	end
	return sent
end

-- Page --------------------------------------------------------------------------------------------------

local function newObject(name, parent)
	local go = U3D.GameObject(name)
	go:AddComponent(typeof(U3D.RectTransform))
	go.layer = parent.gameObject.layer
	go.transform:SetParent(parent, false)
	return go, go:GetComponent(typeof(U3D.RectTransform))
end

local function place(rt, x, y, w, h)
	local V2 = U3D.Vector2
	rt.anchorMin = V2(0, 1)
	rt.anchorMax = V2(0, 1)
	rt.pivot = V2(0, 1)
	rt.anchoredPosition = V2(x, y)
	rt.sizeDelta = V2(w, h)
end

-- A Text of the prefab, cloned so the page gets the game's font.
local function textTemplate(ui)
	for _, path in ipairs({ 'Panel/Two/Card1/Time/Text', 'Panel/Two/Card1/Sum/Text' }) do
		local ok, tr = pcall(ui.Find, ui, path)
		if ok and tr then return tr end
	end
end

local function label(template, parent, text, x, y, w, h)
	local UGUI = U3D.UI
	local tr = U3D.Object.Instantiate(template.gameObject, parent).transform
	tr.gameObject:SetActive(true)
	local rt = tr:GetComponent(typeof(U3D.RectTransform))
	place(rt, x, y, w, h)
	local t = tr:GetComponent(typeof(UGUI.Text))
	t.text = text
	t.supportRichText = true
	t.alignment = U3D.TextAnchor.UpperCenter
	t.horizontalOverflow = U3D.HorizontalWrapMode.Wrap
	t.verticalOverflow = U3D.VerticalWrapMode.Truncate
	t.fontSize = 22
	t.color = U3D.Color(1, 1, 1, 1)
	t.raycastTarget = false
	return t
end

-- Where each tile goes: each section is a tab with its own list from the top, M.COLUMNS tiles a row.
-- Returns tiles ({ x, y } per list index, y down from the top as a positive number) and the tabs in section
-- order, only the sections with entries ({ section, title, count, height }).
function M.Layout(list)
	local cellW, cellH = M.TILE_W + M.GAP, M.TILE_H + M.LABEL_H + M.GAP
	local tiles, sections = {}, {}
	for i, entry in ipairs(list) do
		local s = sections[entry.Section]
		if not s then
			s = { y = 0, col = 0, count = 0 }
			sections[entry.Section] = s
		end
		tiles[i] = { x = s.col * cellW, y = s.y }
		s.count = s.count + 1
		s.col = s.col + 1
		if s.col == M.COLUMNS then s.col, s.y = 0, s.y + cellH end
	end
	local tabs = {}
	for section, spec in ipairs(M.SECTIONS) do
		local s = sections[section]
		if s then
			tabs[#tabs + 1] = { section = section, title = spec.title, count = s.count,
				height = s.y + (s.col > 0 and cellH or 0) }
		end
	end
	return tiles, tabs
end

-- The text of a tab button: its title and how many events it holds.
function M.TabText(tab)
	return tab.title .. '  <size=20>(' .. tostring(tab.count) .. ')</size>'
end

-- Show one tab: its list in the scroll view, its button lit. Remembered for the next opening of the page.
function M.SelectTab(page, section)
	if not page.tabs[section] then return false end
	for s, tab in pairs(page.tabs) do
		local on = s == section
		tab.content.gameObject:SetActive(on)
		tab.image.color = on and U3D.Color(1, 0.86, 0.45, 0.95) or U3D.Color(0.08, 0.1, 0.18, 0.85)
		if tab.label then tab.label.color = on and U3D.Color(0.1, 0.08, 0.05, 1) or U3D.Color(1, 1, 1, 1) end
	end
	page.scroll.content = page.tabs[section].contentRt
	page.tab = section
	M.lastTab = section
	return true
end

-- The text under a tile: name and completion percent, then the unlock stage or the month and story scenes.
function M.TileText(entry)
	local locked, chapter, stage = M.Locked(entry)
	local text = entry.Name
	if locked then
		return text .. string.format('\n<size=18>Clear %d-%d</size>', chapter, stage)
	end
	text = text .. M.PercentText(entry)
	local small = M.SceneText(entry)
	if entry.Month ~= '' then small = small ~= '' and (entry.Month .. '  ·  ' .. small) or entry.Month end
	if small ~= '' then text = text .. '\n<size=18>' .. small .. '</size>' end
	return text
end

-- Write the names again: all of them, or (shopId) those of the events that sell in that shop.
function M.RefreshNames(page, shopId)
	for _, n in ipairs(page and page.names or {}) do
		local hit = shopId == nil
		if not hit then
			for _, id in ipairs(M.ShopIds(n.entry)) do if id == shopId then hit = true; break end end
		end
		if hit then
			local ok, text = pcall(M.TileText, n.entry)
			if ok then n.label.text = text end
		end
	end
end

local function tile(page, entry, pos, template)
	local UGUI = U3D.UI
	local parent = page.tabs[entry.Section].content
	local go, rt = newObject('Event' .. tostring(entry.Id), parent)
	place(rt, pos.x, -pos.y, M.TILE_W, M.TILE_H)
	local img = go:AddComponent(typeof(UGUI.Image))
	local ok, sprite = pcall(Sprite, entry.Icon)
	if ok and sprite then
		img.sprite = sprite
		img.preserveAspect = true
	else
		img.color = U3D.Color(0.1, 0.12, 0.2, 0.85)
	end
	local locked, chapter, stage = M.Locked(entry)
	if locked then
		-- As the Attack menu's locked tiles: the art in grey (the stock grey UI material), darker, a padlock.
		local okMat, mat = pcall(Material, M.GREY_MATERIAL)
		if okMat and mat then img.material = mat end
		if ok and sprite then img.color = U3D.Color(0.7, 0.7, 0.7, 1) end
		local lockGo, lockRt = newObject('Lock', go.transform)
		lockRt.anchorMin = U3D.Vector2(0.5, 0.5)
		lockRt.anchorMax = U3D.Vector2(0.5, 0.5)
		lockRt.pivot = U3D.Vector2(0.5, 0.5)
		lockRt.anchoredPosition = U3D.Vector2(0, 0)
		lockRt.sizeDelta = U3D.Vector2(52, 60)
		local lockImg = lockGo:AddComponent(typeof(UGUI.Image))
		local okLock, lockSprite = pcall(Sprite, M.LOCK_SPRITE)
		if okLock and lockSprite then
			lockImg.sprite = lockSprite
			lockImg.preserveAspect = true
		else
			lockImg.color = U3D.Color(0, 0, 0, 0)
		end
		lockImg.raycastTarget = false
	end
	local btn = go:AddComponent(typeof(UGUI.Button))
	btn.targetGraphic = img
	btn.onClick:AddListener(function() M.Tap(entry) end)
	if template then
		local t = label(template, parent, M.TileText(entry), pos.x - 10, -pos.y - M.TILE_H - 2, M.TILE_W + 20, M.LABEL_H)
		if locked then t.color = U3D.Color(0.62, 0.62, 0.62, 1) end
		page.names[#page.names + 1] = { label = t, entry = entry }
	end
end

-- Which entries are locked now: the page is drawn again when a clear opens one.
function M.LockSignature(list)
	local flags = {}
	for i, entry in ipairs(list) do flags[i] = M.Locked(entry) and '1' or '0' end
	return table.concat(flags)
end

function M.BuildPage(ui, list)
	local UGUI = U3D.UI
	local mul = ui.transMul
	local old = mul:Find('GcgEventView')
	if old then U3D.Object.DestroyImmediate(old.gameObject) end
	for _, name in ipairs({ 'Bg', 'Btn', 'List' }) do
		local tr = mul:Find(name)
		if tr then tr.gameObject:SetActive(false) end
	end
	local width = M.COLUMNS * (M.TILE_W + M.GAP) - M.GAP
	local view, viewRt = newObject('GcgEventView', mul)
	viewRt.anchorMin = U3D.Vector2(0.5, 0.5)
	viewRt.anchorMax = U3D.Vector2(0.5, 0.5)
	viewRt.pivot = U3D.Vector2(0.5, 0.5)
	viewRt.anchoredPosition = U3D.Vector2(0, -10)
	viewRt.sizeDelta = U3D.Vector2(width + 20, 520)
	-- The scroll area: below the tab buttons, the rest of the old 520 high page.
	local scrollTop = M.TAB_H + 10
	local area, areaRt = newObject('Scroll', view.transform)
	place(areaRt, 0, -scrollTop, width + 20, 520 - scrollTop)
	local hit = area:AddComponent(typeof(UGUI.Image))
	hit.color = U3D.Color(0, 0, 0, 0.01)
	area:AddComponent(typeof(UGUI.RectMask2D))
	local scroll = area:AddComponent(typeof(UGUI.ScrollRect))
	scroll.viewport = areaRt
	scroll.horizontal = false
	scroll.vertical = true
	scroll.movementType = UGUI.ScrollRect.MovementType.Clamped
	scroll.scrollSensitivity = 30
	local tiles, tabs = M.Layout(list)
	local page = { view = view, scroll = scroll, tabs = {}, names = {}, count = #list, locks = M.LockSignature(list) }
	local template = textTemplate(ui)
	for k, tab in ipairs(tabs) do
		local content, contentRt = newObject('Content' .. tab.section, area.transform)
		place(contentRt, 10, 0, width, tab.height)
		content:SetActive(false)
		local btnGo, btnRt = newObject('Tab' .. tab.section, view.transform)
		place(btnRt, 10 + (k - 1) * (M.TAB_W + M.GAP), 0, M.TAB_W, M.TAB_H)
		local img = btnGo:AddComponent(typeof(UGUI.Image))
		local text
		if template then
			text = label(template, btnGo.transform, M.TabText(tab), 0, 0, M.TAB_W, M.TAB_H)
			text.alignment = U3D.TextAnchor.MiddleCenter
			text.fontSize = 26
		end
		page.tabs[tab.section] = { content = content.transform, contentRt = contentRt, image = img, label = text,
			button = btnGo:AddComponent(typeof(UGUI.Button)) }
		page.tabs[tab.section].button.targetGraphic = img
	end
	-- Tiles first, then the tab listeners: a tile's listener keeps its list index.
	for i, entry in ipairs(list) do tile(page, entry, tiles[i], template) end
	for _, tab in ipairs(tabs) do
		local section = tab.section
		page.tabs[section].button.onClick:AddListener(function() M.SelectTab(page, section) end)
	end
	if not M.SelectTab(page, M.lastTab) and tabs[1] then M.SelectTab(page, tabs[1].section) end
	ui.gcgEventPage = page
	log(#list .. ' events on the page')
	return page
end

-- Called from UI_CoopChoose:OnOpen when the event tile opened it.
function M.ShowPage(ui, list)
	ui.gcgEventList = list
	ui.transTwo.gameObject:SetActive(false)
	ui.transMul.gameObject:SetActive(true)
	local page = ui.gcgEventPage
	if not page or page.count ~= #list or page.locks ~= M.LockSignature(list) then
		local ok, err = pcall(M.BuildPage, ui, list)
		if not ok then log('page failed: ' .. tostring(err)) end
	else
		M.RefreshNames(page)
	end
	-- Buy counts of the event shops: each reply writes the names again with the shop part.
	local ok, err = pcall(M.RequestShops, list, function(shopId)
		if ui.gcgEventPage then M.RefreshNames(ui.gcgEventPage, shopId) end
	end)
	if not ok then log('shop requests failed: ' .. tostring(err)) end
	-- Every event's own record (M.RequestRecords): the stage part of the Challenges and armed surveys.
	local okRec, errRec = pcall(M.RequestRecords, {}, function()
		if ui.gcgEventPage then M.RefreshNames(ui.gcgEventPage) end
	end)
	if not okRec then log('records request failed: ' .. tostring(errRec)) end
	return true
end

-- Called from UI_CoopChoose:OnOpen for its stock uses: hide the page so the stock panels show.
function M.HidePage(ui)
	M.onShopReply = nil
	ui.gcgEventList = nil
	ui.gcgEventPage = nil
	local mul = ui.transMul
	local view = mul:Find('GcgEventView')
	if view then U3D.Object.DestroyImmediate(view.gameObject) end
	for _, name in ipairs({ 'Bg', 'Btn', 'List' }) do
		local tr = mul:Find(name)
		if tr then tr.gameObject:SetActive(true) end
	end
	mul.gameObject:SetActive(false)
end
