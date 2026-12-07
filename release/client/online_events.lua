
-- ==================================================================== online events, offline (gcg2#185)
-- Appended to OnlineActivities.lua by patch_online_events.py.
-- Every OnlineActivities.txt row ended by 2022, so the Attack menu's online event tile stayed locked. Here one
-- co-op event of the table is open each week, in turn (ROTATION), Monday 04:00 to Monday 04:00 (UTC+8), all
-- day long (no HHMM windows). The PvP events (Eating Chicken, Team Battle) need other players and stay closed.
-- The server (online-events-data.ts) uses the same list and week numbers: the two must agree.
OnlineEvents = OnlineEvents or {};
local OE = OnlineEvents;

OE.ROTATION = { --[[ROTATION]] };
OE.FIRST_WEEK = --[[FIRST_WEEK]];
OE.DAY = 86400;
OE.SHIFT = 4 * 3600;   -- UTC+8 with the day starting at 04:00: unix time + 4 h
OE.LABEL = 'Solo';

-- Week number of a unix time: weeks start on Monday 04:00 UTC+8 (1970-01-01 was a Thursday).
function OE.WeekOf(nTime)
	local nDay = math.floor((nTime + OE.SHIFT) / OE.DAY);
	return math.floor((nDay + 3) / 7);
end

function OE.WeekStart(nWeek)
	return (nWeek * 7 - 3) * OE.DAY - OE.SHIFT;
end

-- -> the open event id of that time, its week number.
function OE.EventOf(nTime)
	local nWeek = OE.WeekOf(nTime);
	local n = #OE.ROTATION;
	return OE.ROTATION[((nWeek - OE.FIRST_WEEK) % n) + 1], nWeek;
end

-- The week's event page (ActivityList.txt row Param[1] of the event, template 11: its missions). The event screen's
-- Mission button opens UI_NormalActivity on that id, and a page shows only inside its own dates
-- (NormalActivityConfig:CheckTime), so the page gets the event's week; else the button opens the first open page.
-- The server counts these pages' missions at any date (activity-achievement-data.ts OPEN_EVENT_PAGES).
function OE.OpenPage(nTime)
	local list = NormalActivityConfig and NormalActivityConfig.tbActivityListConfig;
	local tbConfig = OnlineActivities.tbConfig;
	if type(list) ~= 'table' or type(tbConfig) ~= 'table' then return end
	local nId, nWeek = OE.EventOf(nTime);
	if OE.pageWeek == nWeek and OE.pageList == list then return end
	local tb = tbConfig[nId];
	local nPage = tb and type(tb.param) == 'table' and tb.param[1];
	local page = nPage and list[nPage];
	if type(page) ~= 'table' or (page.nTimeMode or 0) ~= 0 then return end
	OE.pageWeek, OE.pageList = nWeek, list;
	local nBegin = OE.WeekStart(nWeek);
	page.nShowBeginTime, page.nBeginTime, page.nEndTime = nBegin, nBegin, nBegin + 7 * OE.DAY - 1;
end

-- Rec. of a solo run by stage type (CoopSolo.RecPower, coop_solo.lua); one player's BaseZDL without the solo module.
function OE.RecPower(nBase, nType)
	if CoopSolo and CoopSolo.RecPower then return CoopSolo.RecPower(nBase, nType) end
	return tonumber(nBase) or 0;
end

-- Rewrites the dates of the loaded rows: the week's event open all week, every other row closed.
function OE.Apply(nTime)
	local tbConfig = OnlineActivities.tbConfig;
	if not tbConfig then return end
	nTime = nTime or GetTime();
	OE.OpenPage(nTime);
	local nId, nWeek = OE.EventOf(nTime);
	if OE.appliedWeek == nWeek and OE.appliedConfig == tbConfig then return end
	OE.appliedWeek, OE.appliedConfig = nWeek, tbConfig;
	local nBegin = OE.WeekStart(nWeek);
	local nEnd = nBegin + 7 * OE.DAY - 1;
	for id, tb in pairs(tbConfig) do
		if id == nId then
			tb.BeginTime, tb.EndTime, tb.RealEndTime = nBegin, nEnd, nEnd;
			tb.tbTime = { { beginTime = '0000', endTime = '2400' } };
		else
			tb.BeginTime, tb.EndTime, tb.RealEndTime = 0, 0, 0;
		end
	end
end

local tbOnline = OnlineActivities;
for _, sName in ipairs({ 'GetAllActivities', 'CheckTime', 'IsOpen', 'GetOpenTime' }) do
	local fnStock = tbOnline[sName];
	tbOnline[sName] = function(...)
		OE.Apply();
		return fnStock(...);
	end
end

-- The tile's tap with one open event: the stock call opens only the PvP and rescue screens; a 3P9C co-op event
-- goes through EnterActivity (its screen and prefab), as the event chooser does.
local fnEnterPvp = tbOnline.EnterPvpActivity;
function tbOnline:EnterPvpActivity()
	for _, info in pairs(self:GetAllActivities()) do
		if info.Type == self.TypeOnline3P9C then return self:EnterActivity(info.Id) end
	end
	return fnEnterPvp(self);
end

-- Solo run of an event stage: the Coordinated Attack solo mode (CoopSolo, PvpClient.lua); after the fight the
-- Attack menu, then the event screen.
function OE.Solo(view, nId, nDiff, sUI, tbData)
	CoopSolo.Start(view, nId, nDiff, { { 'UI_FightMode' }, { sUI, tbData } });
end

-- The event screen's buttons: Create Team is Solo; Quick Match, its locked twin and the Public toggle are hidden.
function OE.SoloButtons(view)
	pcall(OE.OpenPage, GetTime());
	pcall(function()
		view.btnJoin.gameObject:SetActive(false);
		view.unableJoin:SetActive(false);
		view.toggleAccess.gameObject:SetActive(false);
		if view.txtCreat then view.txtCreat.text = OE.LABEL end
	end);
end
