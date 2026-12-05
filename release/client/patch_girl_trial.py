"""The Girl Trial screen (UI_GirlTest) for the prefab of the release.

Stock UI_GirlTest.lua was written for another prefab: it looks for Right/ImageGirl, Right/Container/Des,
Right/Container/GetStars and a "Scroll View" with a Container. The prefab of the release (ui/ui_girltest_prefab.u)
has none of them: its stage page is a node page (Node/List/Top/BtnGo, Node/List/Below with TitleBg, a Slider, six
goal items and a start button Btn, a RewardItem for the first-clear reward, Right/BtnNext). In OnInit the missing
Right/ImageGirl made `self.imgPic.gameObject` raise, so the stage list was never built and OnOpen raised again on
`self.textName.text`. The screen showed its art and did nothing.

This recipe replaces the script with girl_trial.lua: the same flow on the nodes the prefab has. The stage button and
the arrow show the next of the five stages; the page shows the stage's name, its six goals with the stars won, the
first-clear reward; the start button opens UI_LevelInfoNew as a child, as a stage row of the stock page did, and its
fight button goes on to the formation of the trial and into the map (all stock).
"""
from pathlib import Path

LUA_NAMES = {'UI_GirlTest.lua'}
MODULE = Path(__file__).with_name('girl_trial.lua')
STOCK_MARKER = "UI.Register('UI_GirlTest')"
STOCK_NODE = 'Right/ImageGirl'
PATCHED_MARKER = 'release recipe patch_girl_trial.py'


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    assert STOCK_MARKER in text and STOCK_NODE in text, name + ' is not the stock script'
    assert PATCHED_MARKER not in text, name + ' is already patched'
    return MODULE.read_text(encoding='utf8').encode('utf8')
