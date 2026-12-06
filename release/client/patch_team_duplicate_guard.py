"""Team builder: one card, one weapon, one rune in one place of a team; a Support slot only while the Main girl may use it.

A team (EquipSolution) has three slots; each slot has a Main card, up to three Support cards (slot 1, 2, 3 need the
Main girl's affection 10, 20, 30), a weapon and four runes. FormationCommon:CheckValid refuses a team that holds a
card, weapon or rune twice ("Duplicate item", ui.formation.duplicatecard), a Support slot the Main girl has not
unlocked ("deputycardinvalid") or the same girl as Main twice ("maincarderror"). Start and Back then stop on it.

Why the stock builder lets such a team happen (card gcg2#177, 2026-12-04, and the follow-up 2026-12-06):
- It finds the slot of a card with solution:GetCardGroup / GetDeputyCardGroup / GetWeaponGroup and takes the card out
  with solution:Remove. These compare card OBJECTS (CharacterCard has no Equals of its own). When the team holds
  another object of the same card (same Guid) than the picker's list, the builder sees the card as free: it asks
  nothing, removes nothing, and the card sits in two places [INFER: no log of the C# side exists].
- Support cards are drawn by UpdateGroupCards even in a slot the Main girl has not unlocked. A card that stays in such
  a slot looks like a working Support.
- A Main picked from another slot can leave that slot with Supports and no Main.

This recipe does not depend on how the C# side compares. It checks by Guid and repairs the team:
- FormationCommon:GCG2Enforce(solution, keep) repairs a team in place, by Guid: Supports and weapon of a slot with no
  Main come off; a Support in a slot the Main girl has not unlocked comes off; a card in two places stays in the one
  the player just used (`keep`, else the Main before the Supports, in slot order); a Main girl in two slots keeps her
  first slot; a weapon (or rune) in two slots stays in one; a weapon of the wrong type comes off. It returns one line
  per change; GCG2Fix shows them in one message and writes them to the log (`[gcg2 team] ...`).
- UI_ChooseGirl:ChangeOrSetCard (tap a card): a card that sits in ANOTHER slot, which the game does not see, gets one
  question ("<name> is already <Kaanal's Support> in this team. Remove her from there and put her here?"); Cancel
  changes nothing. A locked Support slot gets no question (nothing can be put there). A card in the SAME slot moves
  without a question, as in the stock builder.
- UI_ChooseGirl.SetMainCard / SetDeputyCard: after every pick GCG2Fix runs with the picked place as `keep`: a new
  Main whose Support slots are locked loses those Supports at once, the old place of the card gets empty.
- UI_ChooseGirl:ApplySave, UI_Formation:ApplySave / CheckPower / Update, UI_ChooseEquip:ApplySave: GCG2Fix runs, so a
  team that was bad before (an old save, another screen) is repaired when it is shown, left or started.
- UI_ChooseEquip finds the owner of a weapon by Guid too, so the stock question "This weapon is in another slot.
  Move it?" appears for a weapon the game did not see.
FormationCommon.lua gets the helpers (appended after the other recipes).
"""

LUA_NAMES = {'FormationCommon.lua', 'UI_ChooseGirl.lua', 'UI_Formation.lua', 'UI_ChooseEquip.lua'}

MARK = '-- gcg2 team duplicate guard'

FORMATION_COMMON_TAIL = MARK + r'''
-- One card, weapon or rune in two places of a team makes CheckValid answer "Duplicate item"; a Support in a locked
-- slot makes it answer "deputycardinvalid". The game finds the place of an item by the item object; these helpers
-- work by Guid and repair the team.
local function gcg2ItemName(item, fallback)
	local name = item and item.Name;
	if name == nil or name == '' then return fallback end
	return tostring(name);
end

local function gcg2CardName(card)
	return gcg2ItemName(card, 'This character');
end

local function gcg2Guid(item)
	local guid = item and item.Guid;
	if guid == nil or guid == 0 then return nil end
	return guid;
end

-- every place of the card in the team: { group, idx (0-based slot), slot (-1 = Main, 0..2 = Support), owner (Main) }
function FormationCommon:GCG2CardSpots(solution, guid)
	local spots = {};
	if not solution or not guid or guid == 0 then return spots end
	for gi = 0, Game.EquipSolution.GROUP_SIZE - 1 do
		local group = solution:GetGroup(gi);
		if group then
			local main = group.MainCharacterCard;
			if main and main.Guid == guid then
				spots[#spots + 1] = { group = group, idx = gi, slot = -1, owner = main };
			end
			for si = 0, Game.CardGroup.DeputyCardNum - 1 do
				local card = group:GetDeputyCharacterCard(si);
				if card and card.Guid == guid then
					spots[#spots + 1] = { group = group, idx = gi, slot = si, owner = main };
				end
			end
		end
	end
	return spots;
end

-- the group of a weapon: the game's answer, else the group whose weapon has the same Guid
function FormationCommon:GCG2WeaponGroup(solution, weapon)
	if not solution or not weapon then return nil end
	local group = solution:GetWeaponGroup(weapon);
	if group then return group end
	local guid = gcg2Guid(weapon);
	if not guid then return nil end
	for gi = 0, Game.EquipSolution.GROUP_SIZE - 1 do
		local other = solution:GetGroup(gi);
		local held = other and other.Weapon;
		if held and held.Guid == guid then return other end
	end
	return nil;
end

-- how many Support slots (from slot 1) the Main girl has unlocked by her affection
function FormationCommon:GCG2OpenSlots(main)
	if not main or main.D == nil then return 0 end
	local level = GirlCommon:Get(main.D, 'Level') or 0;
	local open = 0;
	for slot = 1, Game.CardGroup.DeputyCardNum do
		local need = FormationCommon.tbDeputyLvLimit[slot];
		if need and level >= need then open = slot end
	end
	return open;
end

function FormationCommon:GCG2SpotText(spot)
	if spot.slot < 0 then
		return string.format('the Main of slot %d', spot.idx + 1);
	end
	if spot.owner then
		return string.format("%s's Support", gcg2CardName(spot.owner));
	end
	return string.format('a Support of slot %d', spot.idx + 1);
end

function FormationCommon:GCG2MoveQuestion(card, spots)
	local where, main = {}, false;
	for _, spot in ipairs(spots) do
		where[#where + 1] = self:GCG2SpotText(spot);
		if spot.slot < 0 then main = true end
	end
	local text = string.format('%s is already %s in this team.\nRemove her from there and put her here?',
		gcg2CardName(card), table.concat(where, ' and '));
	if main then text = text .. '\nThat slot loses its whole loadout.' end
	return text;
end

-- Repairs the team in place and returns one line per change.
-- keep = { group = <the slot the player works on>, slot = -1 (Main) | 0..2 (Support) | nil (any place of that slot) }:
-- on a conflict the place of the player wins.
function FormationCommon:GCG2Enforce(solution, keep)
	local notes = {};
	if not solution then return notes end
	local size = Game.EquipSolution.GROUP_SIZE;
	local depNum = Game.CardGroup.DeputyCardNum;
	local groups = {};
	for gi = 0, size - 1 do
		local group = solution:GetGroup(gi);
		if group then groups[#groups + 1] = { group = group, idx = gi } end
	end
	local function say(fmt, ...) notes[#notes + 1] = string.format(fmt, ...) end
	local function slotCard(g, slot)
		if slot < 0 then return g.group.MainCharacterCard end
		return g.group:GetDeputyCharacterCard(slot);
	end
	local function spotOf(g, slot)
		return { group = g.group, idx = g.idx, slot = slot, owner = g.group.MainCharacterCard };
	end
	local function ordered()
		local list = {};
		for _, g in ipairs(groups) do
			if keep and keep.group == g.group then table.insert(list, 1, g) else list[#list + 1] = g end
		end
		return list;
	end

	-- 1. a slot with no Main girl holds nothing
	for _, g in ipairs(groups) do
		if not g.group.MainCharacterCard then
			local names = {};
			for si = 0, depNum - 1 do
				local card = g.group:GetDeputyCharacterCard(si);
				if card then names[#names + 1] = gcg2CardName(card) end
			end
			if #names > 0 or g.group.Weapon ~= nil then
				g.group:Clear();
				for _, name in ipairs(names) do
					say('%s was taken off: slot %d has no Main girl.', name, g.idx + 1);
				end
			end
		end
	end

	-- 2. a Support slot the Main girl has not unlocked holds nothing
	for _, g in ipairs(groups) do
		local main = g.group.MainCharacterCard;
		if main then
			local open = self:GCG2OpenSlots(main);
			for si = open, depNum - 1 do
				local card = g.group:GetDeputyCharacterCard(si);
				if card then
					g.group:SetDeputyCharacterCard(si, nil);
					say("%s was taken off %s's Support: %s needs affection %d for that slot.", gcg2CardName(card),
						gcg2CardName(main), gcg2CardName(main), FormationCommon.tbDeputyLvLimit[si + 1] or 0);
				end
			end
		end
	end

	-- 3. a card sits in one place only
	local occ, used = {}, {};
	local function add(g, slot)
		local key = g.idx * 8 + slot + 1;
		if used[key] then return end
		used[key] = true;
		occ[#occ + 1] = { g = g, slot = slot };
	end
	if keep and keep.group then
		for _, g in ipairs(groups) do
			if g.group == keep.group then
				if keep.slot ~= nil then
					add(g, keep.slot);
				else
					add(g, -1);
					for si = 0, depNum - 1 do add(g, si) end
				end
			end
		end
	end
	for _, g in ipairs(groups) do add(g, -1) end
	for _, g in ipairs(groups) do
		for si = 0, depNum - 1 do add(g, si) end
	end
	local seen = {};
	for _, o in ipairs(occ) do
		local card = slotCard(o.g, o.slot);
		local guid = gcg2Guid(card);
		if guid then
			if seen[guid] then
				local where = self:GCG2SpotText(spotOf(o.g, o.slot));
				if o.slot < 0 then
					o.g.group.MainCharacterCard = nil; -- as the stock "remove Main": Main off, then the loadout
					o.g.group:Clear();
				else
					o.g.group:SetDeputyCharacterCard(o.slot, nil);
				end
				say('%s was in this team twice. She is off %s now.', gcg2CardName(card), where);
			else
				seen[guid] = true;
			end
		end
	end

	-- 4. a girl is Main of one slot only
	local mainGirl = {};
	for _, g in ipairs(ordered()) do
		local main = g.group.MainCharacterCard;
		if main and main.D ~= nil then
			if mainGirl[main.D] then
				g.group.MainCharacterCard = nil;
				g.group:Clear();
				say('%s was Main of two slots. Slot %d is empty now.', gcg2CardName(main), g.idx + 1);
			else
				mainGirl[main.D] = true;
			end
		end
	end

	-- 5. a weapon is in one slot only, and fits the Main girl
	local seenWeapon = {};
	for _, g in ipairs(ordered()) do
		local weapon = g.group.Weapon;
		local guid = gcg2Guid(weapon);
		if guid then
			local main = g.group.MainCharacterCard;
			if seenWeapon[guid] then
				g.group.Weapon = nil;
				say('%s was equipped twice. It is off %s now.', gcg2ItemName(weapon, 'A weapon'), gcg2CardName(main));
			elseif main and weapon.WeaponType ~= nil and main.WeaponType ~= nil and weapon.WeaponType ~= main.WeaponType then
				g.group.Weapon = nil;
				say('%s does not fit %s. It is off now.', gcg2ItemName(weapon, 'A weapon'), gcg2CardName(main));
			else
				seenWeapon[guid] = true;
			end
		end
	end

	-- 6. a rune is in one slot only
	local seenRune = {};
	for _, g in ipairs(ordered()) do
		for ri = 0, Game.CardGroup.RuneNum - 1 do
			local rune = g.group:GetRuneItem(ri);
			local guid = gcg2Guid(rune);
			if guid then
				if seenRune[guid] then
					g.group:SetRuneItem(ri, nil);
					say('%s was equipped twice. It is off %s now.', gcg2ItemName(rune, 'A module'),
						gcg2CardName(g.group.MainCharacterCard));
				else
					seenRune[guid] = true;
				end
			end
		end
	end
	return notes;
end

-- repairs the team and tells the player in one message; true when something changed
function FormationCommon:GCG2Fix(solution, keep)
	local notes = self:GCG2Enforce(solution, keep);
	if #notes == 0 then return false end
	for _, line in ipairs(notes) do print('[gcg2 team] ' .. line) end
	local shown = {};
	for i = 1, math.min(#notes, 4) do shown[i] = notes[i] end
	if #notes > 4 then shown[#shown + 1] = string.format('... and %d more.', #notes - 4) end
	Game.MessageBox.Simple(table.concat(shown, '\n'));
	return true;
end
'''

CHOOSE_GIRL_TAIL = MARK + r'''
local function gcg2Target(self)
	local sel = self.tbCards;
	if sel['mainsel'].activeSelf then return -1 end
	if sel['sub1sel'].activeSelf then return 0 end
	if sel['sub2sel'].activeSelf then return 1 end
	if sel['sub3sel'].activeSelf then return 2 end
	return nil;
end

-- The stock picker asks before it takes a card out of another slot only when solution:GetCardGroup finds the card
-- object there. A team can hold another object of the same card (same Guid): then the card ends up in two slots.
-- Ask by Guid too. Sure puts the card here; the pick hooks below take her out of the old place.
local gcg2StockChangeOrSetCard = view.ChangeOrSetCard;
function view:ChangeOrSetCard(data, notip)
	if notip or not data or not data.Guid or not self.solution or not self.cardGroup or self.groupIdx == nil then
		return gcg2StockChangeOrSetCard(self, data, notip);
	end
	local target = gcg2Target(self);
	if target == nil then
		return gcg2StockChangeOrSetCard(self, data, notip); -- no slot chosen: the stock tap does nothing
	end
	if target >= 0 and not self:CanPutDeputyCard(target) then
		-- a locked Support slot: nothing can be put there, so nothing is asked (the stock question could not be
		-- answered: SetDeputyCard returns at once); say why, as the lock icon does
		local need = FormationCommon.tbDeputyLvLimit[target + 1];
		local main = self.cardGroup.MainCharacterCard;
		if need and main and (GirlCommon:Get(main.D, 'Level') or 0) < need then
			Game.MessageBox.Simple(string.format(Text("ui.ui_chooseGirl.lock"), need));
		end
		return;
	end
	local others = {};
	for _, spot in ipairs(FormationCommon:GCG2CardSpots(self.solution, data.Guid)) do
		if spot.idx ~= self.groupIdx then others[#others + 1] = spot end
	end
	if #others == 0 then
		return gcg2StockChangeOrSetCard(self, data, notip);
	end
	local weight = self:GetCardWeight(data);
	if weight == 1 or weight == 2 then
		return gcg2StockChangeOrSetCard(self, data, notip); -- the game sees the other slot and asks itself
	end
	if target < 0 then
		local mGroup = self.solution:GirlBeUsedGroup(data.D);
		local mainCard = mGroup and mGroup.MainCharacterCard;
		if mGroup and mGroup ~= self.cardGroup and not (mainCard and mainCard.Guid == data.Guid) then
			return gcg2StockChangeOrSetCard(self, data, notip); -- another card of this girl is Main: "already deployed"
		end
	end
	if self:CheckMercenaryChangeOrSet(data, target < 0) or self:CheckRemakeOtherTeamUse(data, target < 0) then
		return;
	end
	local text = FormationCommon:GCG2MoveQuestion(data, others);
	if target < 0 then
		local current = self.cardGroup.MainCharacterCard;
		if current and current.D ~= data.D
				and (self.cardGroup:GetDeputyCharacterCardCount() > 0 or self.cardGroup.Weapon) then
			text = text .. '\nThis slot loses its loadout too.';
		end
	end
	Game.MessageBox.Dialog(UIText("tips"), text,
		Text('ui.cancel'), function() end,
		Text('ui.sure'), function()
			if target < 0 then
				local current = self.cardGroup.MainCharacterCard;
				if current and current.D ~= data.D then self.cardGroup:Clear() end
				self.SetMainCard(data, true);
			else
				self:SetSelectedDeputyCard(data, true);
			end
		end);
end

local function gcg2FixPick(solution, keep)
	if not solution or view.IsGirlTest then return end
	if FormationCommon:GCG2Fix(solution, keep) then view.UpdateCards() end
end

-- after every pick: a Main whose Support slots are locked loses those Supports, the card leaves its old place
local gcg2StockSetMainCard = view.SetMainCard;
view.SetMainCard = function(card, noDialog, solution, cardGroup)
	local result = gcg2StockSetMainCard(card, noDialog, solution, cardGroup);
	-- Remake and Mercenary mode fill another team (tempOtherSolution): this screen's slot means nothing there
	local own = solution == nil or solution == view.solution;
	gcg2FixPick(solution or view.solution, own and { group = cardGroup or view.cardGroup, slot = -1 } or nil);
	return result;
end

local gcg2StockSetDeputyCard = view.SetDeputyCard;
view.SetDeputyCard = function(idx, card, noDialog, solution)
	local result = gcg2StockSetDeputyCard(idx, card, noDialog, solution);
	local own = solution == nil or solution == view.solution;
	gcg2FixPick(solution or view.solution, own and { group = view.cardGroup, slot = idx } or nil);
	return result;
end
'''

FORMATION_TAIL = MARK + r'''
-- every time the team is shown: a team that was bad before (an old save, another screen) is repaired
local gcg2StockUpdate = view.Update;
function view:Update(...)
	if not self.IsGirlTest and self.solution then FormationCommon:GCG2Fix(self.solution) end
	return gcg2StockUpdate(self, ...);
end
'''

APPLY_SAVE_HEAD = 'function view:ApplySave(pEnd)\n'
CHOOSE_GIRL_SAVE_GUARD = (
    '\tif not self.IsGirlTest and self.solution then FormationCommon:GCG2Fix(self.solution, '
    '{ group = self.cardGroup }) end ' + MARK + '\n')
FORMATION_SAVE_GUARD = (
    '\tif not self.IsGirlTest and self.solution then FormationCommon:GCG2Fix(self.solution) end ' + MARK + '\n')
CHECK_POWER_HEAD = 'function view:CheckPower(callBack)\n'
CHECK_POWER_GUARD = (
    '\tif not self.IsGirlTest and self.solution then FormationCommon:GCG2Fix(self.solution) end ' + MARK + '\n')

WEAPON_GROUP_PICK = 'local group = self.solution:GetWeaponGroup(self.tbDragInfo.data);'
WEAPON_GROUP_PICK_NEW = 'local group = FormationCommon:GCG2WeaponGroup(self.solution, self.tbDragInfo.data); ' + MARK
WEAPON_GROUP_LIST = 'local group = self.solution:GetWeaponGroup(data);'
WEAPON_GROUP_LIST_NEW = 'local group = FormationCommon:GCG2WeaponGroup(self.solution, data); ' + MARK


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    assert MARK not in text, name + ' already holds the team duplicate guard'
    if name == 'FormationCommon.lua':
        text = text.rstrip('\n') + '\n\n' + FORMATION_COMMON_TAIL
    elif name == 'UI_ChooseGirl.lua':
        text = replace_one(text, APPLY_SAVE_HEAD, APPLY_SAVE_HEAD + CHOOSE_GIRL_SAVE_GUARD)
        text = text.rstrip('\n') + '\n\n' + CHOOSE_GIRL_TAIL
    elif name == 'UI_ChooseEquip.lua':
        text = replace_one(text, APPLY_SAVE_HEAD, APPLY_SAVE_HEAD + CHOOSE_GIRL_SAVE_GUARD)
        text = replace_one(text, WEAPON_GROUP_PICK, WEAPON_GROUP_PICK_NEW)
        text = replace_one(text, WEAPON_GROUP_LIST, WEAPON_GROUP_LIST_NEW)
    else:
        text = replace_one(text, APPLY_SAVE_HEAD, APPLY_SAVE_HEAD + FORMATION_SAVE_GUARD)
        text = replace_one(text, CHECK_POWER_HEAD, CHECK_POWER_HEAD + CHECK_POWER_GUARD)
        text = text.rstrip('\n') + '\n\n' + FORMATION_TAIL
    return text.encode('utf8')
