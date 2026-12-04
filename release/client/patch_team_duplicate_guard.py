"""Team builder: a card that already sits in another slot of the team is asked about and moved, never copied.

A team (EquipSolution) has three slots; each slot has a Main card and up to three Support cards. One card may
sit in one place only: FormationCommon:CheckValid answers "Duplicate item" (ui.formation.duplicatecard) when a
card Guid is in the team twice, and the team cannot start or be saved.

Stock UI_ChooseGirl asks "This character has been deployed to another loadout..." and takes the card out of the
other slot only when solution:GetCardGroup(card) finds the card there. That test, and solution:Remove(card),
compare card objects (CharacterCard has no Equals of its own). When the team copy holds another object of the
same card (same Guid), the picker sees the card as free: no question, nothing removed, and the card ends up as
Main of one slot and Support of another. Start then says "Duplicate item".

This recipe adds a check by Guid:
- UI_ChooseGirl:ChangeOrSetCard (a tap on a card in the list): when the card sits in another slot that the game
  does not see, it asks "<name> is already <Kaanal's Support> in this team. Remove her from there and put her
  here?" first. Cancel changes nothing. Sure goes on with the stock pick.
- UI_ChooseGirl.SetMainCard / SetDeputyCard: once the card is in the current slot, a copy left in another slot is
  cleared (a Support slot gets empty; a Main takes its slot's loadout with it, as the stock question says).
- UI_ChooseGirl:ApplySave, UI_Formation:ApplySave and UI_Formation:CheckPower (leave the screen, Start): when the
  team already holds a Support copy of a card that is a Main or an earlier Support of the team, they ask
  "<name> is in this team twice. Remove her from <Kaanal's> Support?" Sure clears that Support slot and goes on.
  Cancel leaves the team as it is (the stock "Duplicate item" check stays behind it).
FormationCommon.lua gets the helpers (appended after the other recipes).
"""

LUA_NAMES = {'FormationCommon.lua', 'UI_ChooseGirl.lua', 'UI_Formation.lua'}

MARK = '-- gcg2 team duplicate guard'

FORMATION_COMMON_TAIL = MARK + r'''
-- One card in two places of a team makes CheckValid answer "Duplicate item". The game finds the slot of a card by
-- the card object; these helpers find it by its Guid.
local function gcg2CardName(card)
	local name = card and card.Name;
	if name == nil or name == '' then return 'This character' end
	return tostring(name);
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

-- a Support place gets empty; a Main place takes its slot's loadout with it (stock "reset the loadout" rule)
function FormationCommon:GCG2ClearSpots(spots)
	for _, spot in ipairs(spots) do
		if spot.slot < 0 then
			spot.group:Clear();
		else
			spot.group:SetDeputyCharacterCard(spot.slot, nil);
		end
	end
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

-- Support places that hold a card which is a Main of the team, or an earlier Support of it
function FormationCommon:GCG2DuplicateSupports(solution)
	local out, mains, seen = {}, {}, {};
	if not solution then return out end
	for gi = 0, Game.EquipSolution.GROUP_SIZE - 1 do
		local group = solution:GetGroup(gi);
		local main = group and group.MainCharacterCard;
		if main then mains[main.Guid] = true end
	end
	for gi = 0, Game.EquipSolution.GROUP_SIZE - 1 do
		local group = solution:GetGroup(gi);
		if group then
			for si = 0, Game.CardGroup.DeputyCardNum - 1 do
				local card = group:GetDeputyCharacterCard(si);
				if card then
					if mains[card.Guid] or seen[card.Guid] then
						out[#out + 1] = { group = group, idx = gi, slot = si, owner = group.MainCharacterCard, card = card };
					end
					seen[card.Guid] = true;
				end
			end
		end
	end
	return out;
end

-- true when it asked (the caller stops; onFixed runs after Sure, once the copies are cleared)
function FormationCommon:GCG2AskDuplicateSupports(solution, onFixed)
	local dup = self:GCG2DuplicateSupports(solution);
	if #dup == 0 then return false end
	local text;
	if #dup == 1 then
		text = string.format('%s is in this team twice.\nRemove her from %s?', gcg2CardName(dup[1].card),
			self:GCG2SpotText(dup[1]));
	else
		local lines = {};
		for _, spot in ipairs(dup) do
			lines[#lines + 1] = string.format('%s: %s', gcg2CardName(spot.card), self:GCG2SpotText(spot));
		end
		text = 'These characters are in this team twice.\nRemove them from Support?\n' .. table.concat(lines, '\n');
	end
	Game.MessageBox.Dialog(UIText("tips"), text,
		Text('ui.cancel'), function() end,
		Text('ui.sure'), function()
			self:GCG2ClearSpots(dup);
			if onFixed then onFixed() end
		end);
	return true;
end
'''

CHOOSE_GIRL_TAIL = MARK + r'''
-- The stock picker asks before it takes a card out of another slot only when solution:GetCardGroup finds the
-- card object there. A team copy can hold another object of the same card (same Guid): then the card ends up in
-- two slots and Start says "Duplicate item". Ask by Guid too, and clear a copy left behind after the pick.
local gcg2StockChangeOrSetCard = view.ChangeOrSetCard;
function view:ChangeOrSetCard(data, notip)
	if notip or not data or not data.Guid or not self.solution or not self.cardGroup or self.groupIdx == nil then
		return gcg2StockChangeOrSetCard(self, data, notip);
	end
	local weight = self:GetCardWeight(data);
	if weight == 1 or weight == 2 then
		return gcg2StockChangeOrSetCard(self, data, notip); -- the game sees the other slot and asks itself
	end
	local others = {};
	for _, spot in ipairs(FormationCommon:GCG2CardSpots(self.solution, data.Guid)) do
		if spot.idx ~= self.groupIdx then others[#others + 1] = spot end
	end
	if #others == 0 then
		return gcg2StockChangeOrSetCard(self, data, notip);
	end
	if self.tbCards['mainsel'].activeSelf then
		local mGroup = self.solution:GirlBeUsedGroup(data.D);
		if mGroup and mGroup ~= self.cardGroup then
			return gcg2StockChangeOrSetCard(self, data, notip); -- "This girl has been deployed already"
		end
	elseif not (self.tbCards['sub1sel'].activeSelf or self.tbCards['sub2sel'].activeSelf
			or self.tbCards['sub3sel'].activeSelf) then
		return gcg2StockChangeOrSetCard(self, data, notip); -- no Support slot chosen: the stock tap does nothing
	end
	Game.MessageBox.Dialog(UIText("tips"), FormationCommon:GCG2MoveQuestion(data, others),
		Text('ui.cancel'), function() end,
		Text('ui.sure'), function()
			gcg2StockChangeOrSetCard(self, data, notip); -- SetMainCard / SetDeputyCard below clear the old place
		end);
end

local function gcg2DropCopies(card)
	local self = view;
	if card == nil or card == view or not self.solution or self.groupIdx == nil then return end
	local guid = card.Guid;
	if not guid or guid == 0 then return end
	local here, others = false, {};
	for _, spot in ipairs(FormationCommon:GCG2CardSpots(self.solution, guid)) do
		if spot.idx == self.groupIdx then here = true else others[#others + 1] = spot end
	end
	if here and #others > 0 then
		FormationCommon:GCG2ClearSpots(others);
		self:UpdateCards();
	end
end

local gcg2StockSetMainCard = view.SetMainCard;
view.SetMainCard = function(card, ...)
	local result = gcg2StockSetMainCard(card, ...);
	gcg2DropCopies(card);
	return result;
end

local gcg2StockSetDeputyCard = view.SetDeputyCard;
view.SetDeputyCard = function(idx, card, ...)
	local result = gcg2StockSetDeputyCard(idx, card, ...);
	gcg2DropCopies(card);
	return result;
end
'''

APPLY_SAVE_HEAD = 'function view:ApplySave(pEnd)\n'
CHOOSE_GIRL_SAVE_GUARD = (
    '\tif not self.IsGirlTest and FormationCommon:GCG2AskDuplicateSupports(self.solution, function() '
    'self:UpdateCards(); self:ApplySave(pEnd) end) then return end ' + MARK + '\n')
FORMATION_SAVE_GUARD = (
    '\tif not self.IsGirlTest and FormationCommon:GCG2AskDuplicateSupports(self.solution, function() '
    'self:Update(); self:ApplySave(pEnd) end) then return end ' + MARK + '\n')
CHECK_POWER_HEAD = 'function view:CheckPower(callBack)\n'
CHECK_POWER_GUARD = (
    '\tif FormationCommon:GCG2AskDuplicateSupports(self.solution, function() '
    'self:Update(); self:CheckPower(callBack) end) then return end ' + MARK + '\n')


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
    else:
        text = replace_one(text, APPLY_SAVE_HEAD, APPLY_SAVE_HEAD + FORMATION_SAVE_GUARD)
        text = replace_one(text, CHECK_POWER_HEAD, CHECK_POWER_HEAD + CHECK_POWER_GUARD)
    return text.encode('utf8')
