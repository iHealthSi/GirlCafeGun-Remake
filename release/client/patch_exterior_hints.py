"""Tell the player how to unlock a locked backyard exterior (UI_OutdoorSelect, the exterior picker of the cafe).

A locked exterior has a lock button that opens one message, "This Exterior is locked", with no way forward. The
screen also has a bug: UpdateSingleItem adds a new click listener to the lock button every time the list is
drawn (the list is drawn at open and at every switch of the training view), so the message opens once for each
draw (two or more windows in a row).

The lock button now clears its old listeners first and shows the way to get that exterior, by the template id of
the exterior (ncafeitems.txt Type 72, rows 1000..1900):
- 1000 Summer Island, 1100 Winter Resort, 1200 Christmas Resort: Earth Coins, pack 10 (860) and pack 20 (1500,
  one pack gives the Winter Resort and the Christmas Resort) of the shop entry "Ext. Setup"
  (server/src/game-data/exterior-shop-data.ts).
- 1300..1900 (Cherry Landscape, Lively Stage, Schoolfest, Carnival, Grand Mansion, Space Travel, Rebirth Theater):
  yen packs of the same shop entry, 60 or 88 yen (server/src/game-data/yen-shop-data.ts, rows 52, 86, 115, 136,
  164, 206, 257 of PurchaseIBShop).
An exterior that is not in the table keeps the stock message.
"""

LUA_NAMES = {'UI_OutdoorSelect.lua'}

# template id -> (currency, price, name key of the other exterior that the same pack unlocks, or None)
HINTS = {
    1000: ('coins', 860, None),
    1100: ('coins', 1500, 'outdoor04'),
    1200: ('coins', 1500, 'outdoor03'),
    1300: ('yen', 60, None),
    1400: ('yen', 88, None),
    1500: ('yen', 60, None),
    1600: ('yen', 88, None),
    1700: ('yen', 88, None),
    1800: ('yen', 88, None),
    1900: ('yen', 88, None),
}

LOCK_OLD = '''            lockBtn.onClick:AddListener(function ()
                Game.MessageBox.Simple(UIText("UI_OutdoorSelect.Locked"));
            end);
'''
LOCK_NEW = '''            lockBtn.onClick:RemoveAllListeners();
            lockBtn.onClick:AddListener(function ()
                Game.MessageBox.Simple(self:ExteriorLockHint(tbData.Id));
            end);
'''

MARKER = "local tbClass = UI.Register('UI_OutdoorSelect')\n"

HINT_FUNCTION = '''
-- Offline: what the player does to unlock a locked exterior (the stock message only said it is locked).
function tbClass:ExteriorLockHint(templateId)
	local locked = UIText("UI_OutdoorSelect.Locked")
	local hint = ExteriorLockHints[templateId]
	if not hint then
		return locked
	end
	local price
	if hint[1] == "coins" then
		price = string.format("%d Earth Coins", hint[2])
	else
		price = string.format("%d yen", hint[2])
	end
	local text = string.format("%s.\\nBuy it in the Shop, tab \\"Ext. Setup\\": %s.", locked, price)
	if hint[3] then
		text = text .. string.format("\\nThe same pack also unlocks %s.", Game.Localization.Get("item." .. hint[3]))
	end
	return text
end
'''


def hint_table():
    """The Lua table of the unlock hints: template id -> {currency, price, other exterior of the pack}."""
    lines = ['local ExteriorLockHints = {']
    for template in sorted(HINTS):
        currency, price, other = HINTS[template]
        tail = ', "%s"' % other if other else ''
        lines.append('\t[%d] = {"%s", %d%s},' % (template, currency, price, tail))
    lines.append('}')
    return '\n'.join(lines)


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    assert 'ExteriorLockHint' not in text, name + ' is already patched'
    text = replace_one(text, LOCK_OLD, LOCK_NEW)
    text = replace_one(text, MARKER, MARKER + '\n' + hint_table() + '\n')
    return (text.rstrip('\n') + '\n' + HINT_FUNCTION).encode('utf8')
