"""Fight HUD pictures: fight_portraits.lua in the stock fight HUD script.

UI_Fight.lua receives the module once, after its UI.Register line, plus one call at the end of the OnOpen event
registrations and one in OnClose (the anchors of patch_gamepad.py; both recipes can run in either order).
While the HUD is open the module loads again every girl head, buff icon and Support button picture that draws as a
white square or shows no girl, and reports each case to the phone's server log (LuaCall 9605). See the module.
Patching a patched script only refreshes the module.
"""
from pathlib import Path

LUA_NAMES = {'UI_Fight.lua'}
MODULE = Path(__file__).with_name('fight_portraits.lua')
BEGIN = '-- >>> fight_portraits.lua (release/client/patch_fight_portraits.py)\n'
END = '-- <<< fight_portraits.lua\n'
REGISTER = "local tbClass = UI.Register('UI_Fight');\n"
OPEN = 'Game.GlobalEvent.AddLuaEvent(Game.eEventName.OnNotifyUpdateAutoFight, self.OnUpdateAutoFight)\n'
CLOSE = 'Game.GlobalEvent.RemoveLuaEvent(Game.eEventName.OnNotifyUpdateAutoFight, self.OnUpdateAutoFight)\n'
START, STOP = 'FightPortraits.Start()', 'FightPortraits.Stop()'


def call_after(text, anchor, call):
    """Add the call on its own line below the anchor line, with that line's indentation."""
    assert text.count(anchor) == 1, anchor[:120]
    at = text.index(anchor)
    indent = text[text.rfind('\n', 0, at) + 1:at]
    assert not indent.strip(), anchor[:120]
    return text.replace(anchor, anchor + indent + call + '\n')


def module_block():
    module = MODULE.read_text(encoding='utf8').replace('\r\n', '\n')
    assert not any(mark in module for mark in (BEGIN, END, START, STOP))
    # The do-block keeps the module's locals out of the scope of the stock script around it.
    return BEGIN + 'do\n' + module.rstrip('\n') + '\nend\n' + END


def lua_script(name, source):
    text = source.decode('utf8').replace('\r\n', '\n')
    assert name == 'UI_Fight.lua', name
    block = module_block()
    if BEGIN in text:
        head, rest = text.split(BEGIN)
        _, tail = rest.split(END)
        text = head + block + tail
    else:
        assert END not in text and START not in text and STOP not in text
        assert text.count(REGISTER) == 1, REGISTER
        text = text.replace(REGISTER, REGISTER + block)
        text = call_after(text, OPEN, START)
        text = call_after(text, CLOSE, STOP)
    assert text.count(BEGIN) == text.count(END) == 1
    assert text.count(START) == text.count(STOP) == 1
    assert text.index(END) < text.index(START) < text.index(STOP)
    assert text.index(REGISTER) < text.index(BEGIN) < text.index(END)
    return text.encode('utf8')
