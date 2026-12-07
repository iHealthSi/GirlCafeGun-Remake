-- Fight HUD pictures: girl heads, their buff icons and the Support button (release/client/patch_fight_portraits.py).
-- Report 2026-12-07: "Girl portraits sometimes do not display and show either white screen or a placeholder"
-- (screenshot of an event stage, team Grainne, Su Xiaozhen, Lida: Lida's head, the small buff icons beside the
-- heads and the Support button of the helper are white squares).
--
-- How the HUD gets these pictures (libil2cpp of the 0.1.3 APK):
--   head        FightGirlHead.Start loads UI/UI_FightNpc/icon_girl_NN.png and icon_girl_NN_hurt.png (NN =
--               UIFightInterface.GirlInfo.girlId, the card's girl) into iconNormal and iconHurt, and shows
--               iconNormal in Icon and IconRed. OnPlayerHurt shows iconHurt for a moment.
--   buff icon   FightGirlHead.HaveBuffState loads the icon of a state into a pooled Image under the head's Buff.
--   Support     UI_Fight.Awake loads UI/UI_FightNpc/icon_girl_NN.png of the helper's main card into BgIcon.
--   Every load goes through SpriteAtlasMgr (atlas UI_FightNpc, bundle ui_tx/ui_fightnpc.u, SpriteAtlas.GetSprite);
--   the head and buff loads go through AssetCache.objectList first. Neither cache checks that the object it gives
--   back still exists. An Image whose sprite, or whose sprite's atlas texture, does not exist draws a white square.
--   The atlas has the pictures of all stock girls (01-16, 201-204). Neptune (27) has no fight picture.
--
-- While the fight HUD is open, every PERIOD seconds:
--   - A picture that does not exist (no sprite, a destroyed sprite, a sprite with no texture), or a head that shows
--     no girl (a placeholder), is loaded again: the same path first (a dead AssetCache entry for that path is
--     removed first, and a dead UI_FightNpc atlas if the load still fails), then the girl's menu picture
--     (Npc/icon_girl_NN.png, the round head of the menus; Neptune has one).
--   - A head that gets a new picture also gets a new iconNormal and iconHurt, so the hurt flash shows it too.
--   - Each case goes once per fight to the phone's server log (LuaCall 9605: the server logs it as
--     "lua.unhandled" and sends no answer, on purpose): which picture, what was wrong, the state of the cache entry
--     and of the atlas, and what fixed it. A failed load is tried again after RETRY seconds.
-- Pictures that show correctly are not changed. Every step is in pcall: this layer never stops the HUD.
FightPortraits = FightPortraits or {}
local M = FightPortraits

M.PERIOD = 0.5
M.RETRY = 2
M.CMD_REPORT = 9605
M.ATLAS = 'UI_FightNpc'
M.FIGHT_PATH = 'UI/UI_FightNpc/icon_girl_%02d.png'
M.FIGHT_HURT_PATH = 'UI/UI_FightNpc/icon_girl_%02d_hurt.png'
M.MENU_PATH = 'Npc/icon_girl_%02d.png'
M.MENU_HURT_PATH = 'Npc/icon_girl_%02d_hurt.png'
-- Buff pictures of the UI_FightNpc atlas: a buff icon that lost its texture is loaded again by its name.
M.BUFF_PREFIXES = { 'icon_fight_', 'icon_shieldhurt_' }

local function now()
	local ok, t = pcall(function() return U3D.Time.realtimeSinceStartup end)
	if ok and type(t) == 'number' then return t end
	return os.clock()
end

-- A destroyed Unity object equals nil only on the C# side.
local function alive(o)
	if o == nil then return false end
	local ok, gone = pcall(function() return o:Equals(nil) end)
	return ok and not gone
end

local function private(cls)
	pcall(function() xlua.private_accessible(cls) end)
end

-- 'ok', else what is wrong: 'no sprite', 'destroyed', 'no texture'.
function M.SpriteState(sp)
	if sp == nil then return 'no sprite' end
	if not alive(sp) then return 'destroyed' end
	local ok, tex = pcall(function() return sp.texture end)
	if not ok or not alive(tex) then return 'no texture' end
	return 'ok'
end

local function spriteName(sp)
	local ok, name = pcall(function() return sp.name end)
	if ok and type(name) == 'string' then return name end
	return nil
end

-- The girl of a girl picture (icon_girl_11, icon_girl_11_hurt(Clone), icon_n_girl11), else nil.
function M.GirlOfName(name)
	if type(name) ~= 'string' then return nil end
	return tonumber(name:match('^icon_girl_(%d+)') or name:match('^icon_n_girl(%d+)'))
end

function M.Report(t)
	t.sWhere = 'portrait';
	local parts = {};
	for k, v in pairs(t) do parts[#parts + 1] = tostring(k) .. '=' .. tostring(v) end
	table.sort(parts);
	pcall(function() Game.Logger.Warn('[FightPortraits] ' .. table.concat(parts, ' ')) end);
	pcall(function() LuaCall:CallServer(M.CMD_REPORT, t) end);
end

-- AssetCache.objectList keeps a sprite by path for the fight and gives it back with no check. A dead entry is
-- removed, so that the next load reads the atlas again. Returns 'none', 'alive' or 'dead entry removed'.
local function dropDeadCache(path)
	local res = 'none';
	pcall(function()
		private(Game.AssetCache);
		local list = Game.AssetCache.Ins.objectList;
		local found, obj = list:TryGetValue(path);
		if found then
			if M.SpriteState(obj) == 'ok' then
				res = 'alive';
			else
				list:Remove(path);
				res = 'dead entry removed';
			end
		end
	end);
	return res;
end

-- SpriteAtlasMgr.lstAtlas keeps the atlas by name and gives it back with no check. Returns 'none', 'alive', 'dead'.
local function atlasState()
	local res = '?';
	pcall(function()
		private(Game.SpriteAtlasMgr);
		local found, atlas = Game.SpriteAtlasMgr.Ins.lstAtlas:TryGetValue(M.ATLAS);
		if not found then res = 'none' elseif alive(atlas) then res = 'alive' else res = 'dead' end
	end);
	return res;
end

local function load(path)
	local ok, sp = pcall(function() return Game.LuaUtils.LoadSprite(path) end);
	if ok and M.SpriteState(sp) == 'ok' then return sp end
	return nil;
end

-- A sprite of the fight atlas by path: the dead cache entry and then the dead atlas are removed when the load fails.
-- note gets sCache, sAtlas. Returns sprite, fix.
local function loadFight(path, note)
	note.sAtlas = note.sAtlas or atlasState();
	note.sCache = dropDeadCache(path);
	local sp = load(path);
	if sp then return sp, 'reloaded' end
	if atlasState() == 'dead' then
		pcall(function() Game.SpriteAtlasMgr.Ins.lstAtlas:Remove(M.ATLAS) end);
		sp = load(path);
		if sp then return sp, 'reloaded after the dead atlas was removed' end
	end
	return nil, 'failed';
end

-- The girl's picture: her fight picture, else her menu picture. Returns sprite, fix.
local function loadGirl(nGirl, hurt, note)
	local sp, fix = loadFight(string.format(hurt and M.FIGHT_HURT_PATH or M.FIGHT_PATH, nGirl), note);
	if sp then return sp, fix end
	sp = load(string.format(hurt and M.MENU_HURT_PATH or M.MENU_PATH, nGirl));
	if not sp and hurt then sp = load(string.format(M.MENU_PATH, nGirl)) end
	if sp then return sp, 'menu picture' end
	return nil, 'failed';
end

-- Per fight HUD (instance id ui): what was reported, when a part may be tried again, the last girl seen on each head.
local F = { reported = {}, retryAt = {}, girl = {} };

local function due(key)
	if now() < (F.retryAt[key] or 0) then return false end
	F.retryAt[key] = now() + M.RETRY;
	return true;
end

local function reportOnce(key, note)
	if F.reported[key] then return end
	F.reported[key] = true;
	M.Report(note);
end

local function girlOfHead(head)
	local nGirl;
	pcall(function()
		private(Game.UIFightInterface);
		nGirl = Game.UIFightInterface.Current:GetGirlInfo(head.index).girlId;
	end);
	return tonumber(nGirl);
end

local function checkHead(k, head)
	local icon = head.Icon;
	if not alive(icon) then return end
	local key = 'head ' .. k;
	local sp = icon.sprite;
	local state = M.SpriteState(sp);
	local name = state == 'ok' and spriteName(sp) or nil;
	if state == 'ok' then
		local nShown = M.GirlOfName(name);
		if nShown then
			-- A girl's picture (after a girl switch it can be another girl): only the hurt and red pictures.
			F.girl[key] = nShown;
			if M.SpriteState(head.iconHurt) ~= 'ok' and due(key .. ' hurt') then
				local note = { sPart = key .. ' hurt', nGirl = nShown, sState = M.SpriteState(head.iconHurt) };
				local hurt, fix = loadGirl(nShown, true, note);
				if hurt then head.iconHurt = hurt end
				note.sFix = fix;
				reportOnce(key .. ' hurt', note);
			end
			local red = head.IconRed;
			if alive(red) and M.SpriteState(red.sprite) ~= 'ok' and M.SpriteState(head.iconNormal) == 'ok' then
				local note = { sPart = key .. ' red', nGirl = nShown, sState = M.SpriteState(red.sprite), sFix = 'iconNormal' };
				red.sprite = head.iconNormal;
				reportOnce(key .. ' red', note);
			end
			return;
		end
		state = 'placeholder';
	end
	local nGirl = girlOfHead(head) or F.girl[key];
	if not nGirl then
		reportOnce(key, { sPart = key, sState = state, sName = name, sFix = 'no girl id' });
		return;
	end
	if not due(key) then return end
	local note = { sPart = key, nGirl = nGirl, sState = state, sName = name };
	local normal, fix = loadGirl(nGirl, false, note);
	if normal then
		local hurt = loadGirl(nGirl, true, {}) or normal;
		head.iconNormal = normal;
		head.iconHurt = hurt;
		icon.sprite = normal;
		local red = head.IconRed;
		if alive(red) then red.sprite = normal end
		F.girl[key] = nGirl;
	end
	note.sFix = fix;
	reportOnce(key, note);
end

local function isBuffPicture(name)
	for _, prefix in ipairs(M.BUFF_PREFIXES) do
		if name:sub(1, #prefix) == prefix then return true end
	end
	return false;
end

-- Buff icons are pooled: an icon is known only by the name of its sprite (gone with a destroyed sprite).
local function checkBuffs(k, head)
	local root;
	pcall(function() root = head.transform:Find('Buff') end);
	if not alive(root) then return end
	local n = 0;
	pcall(function() n = root.childCount end);
	for i = 0, n - 1 do
		local img;
		pcall(function()
			local child = root:GetChild(i);
			if child.gameObject.activeSelf then img = child:GetComponent('Image') end
		end);
		local sp = alive(img) and img.sprite or nil;
		local state = alive(img) and M.SpriteState(sp) or 'ok';
		if state ~= 'ok' then
			local key = 'buff ' .. k .. '.' .. i;
			local base = spriteName(sp);
			base = base and base:gsub('%(Clone%)$', '') or nil;
			local note = { sPart = key, sState = state, sName = base };
			if base and isBuffPicture(base) then
				if due(key) then
					local fixed, fix = loadFight('UI/UI_FightNpc/' .. base .. '.png', note);
					if fixed then img.sprite = fixed end
					note.sFix = fix;
					reportOnce(key, note);
				end
			else
				note.sFix = 'unknown picture';
				reportOnce(key, note);
			end
		end
	end
end

-- The girl the Support button shows: in a solo co-op run the girl a tap brings in, else the helper's main card.
local function supportGirl()
	local nGirl;
	pcall(function()
		local tag = CoopSolo and CoopSolo.tag;
		if tag and tag.btnNext then
			nGirl = tag.girls[tag.btnNext].m.data.card.MainCharacterCard.D;
		elseif Game.AssistData.HasData() then
			nGirl = Game.AssistData.GetData().MainCharacterCard.D;
		end
	end);
	return tonumber(nGirl);
end

local function checkSupport(ui)
	local img;
	pcall(function()
		if ui.objSupport.activeSelf then img = ui.BgIcon:GetComponent('Image') end
	end);
	if not alive(img) then return end
	local sp = img.sprite;
	local state = M.SpriteState(sp);
	local name = state == 'ok' and spriteName(sp) or nil;
	local nGirl = supportGirl();
	if state == 'ok' and (M.GirlOfName(name) or not nGirl) then return end
	if state == 'ok' then state = 'placeholder' end
	if not nGirl then
		reportOnce('support', { sPart = 'support', sState = state, sFix = 'no girl id' });
		return;
	end
	if not due('support') then return end
	local note = { sPart = 'support', nGirl = nGirl, sState = state, sName = name };
	local fixed, fix = loadGirl(nGirl, false, note);
	if fixed then
		img.material = nil;
		img.sprite = fixed;
	end
	note.sFix = fix;
	reportOnce('support', note);
end

function M.Tick()
	private(Game.UI_Fight);
	private(Game.FightGirlHead);
	local ui = Game.UI_Fight.Ins;
	if not alive(ui) then return end
	-- A new fight HUD is a new fight: the pause menu closes and opens the same HUD.
	local id;
	pcall(function() id = ui:GetInstanceID() end);
	if id ~= F.ui then F = { ui = id, reported = {}, retryAt = {}, girl = {} } end
	local heads = ui.girlHeads;
	local n = 0;
	pcall(function() n = heads.Count end);
	for i = 0, n - 1 do
		local head = heads[i];
		if alive(head) then
			local ok, err = pcall(checkHead, i + 1, head);
			if not ok then reportOnce('error head ' .. (i + 1), { sPart = 'head ' .. (i + 1), sError = tostring(err) }) end
			ok, err = pcall(checkBuffs, i + 1, head);
			if not ok then reportOnce('error buff ' .. (i + 1), { sPart = 'buff ' .. (i + 1), sError = tostring(err) }) end
		end
	end
	local ok, err = pcall(checkSupport, ui);
	if not ok then reportOnce('error support', { sPart = 'support', sError = tostring(err) }) end
end

-- UI_Fight:OnOpen. Real time: the pause menu sets the time scale to 0.
function M.Start()
	M.Stop();
	local ok, t = pcall(Game.Timer.Add, M.PERIOD, M.PERIOD, function() pcall(M.Tick) end, true, false);
	if ok then M.timer = t end
end

-- UI_Fight:OnClose.
function M.Stop()
	if M.timer then pcall(Game.Timer.Delete, M.timer) end
	M.timer = nil;
end
