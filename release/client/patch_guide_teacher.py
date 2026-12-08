"""Keep the guide's Live2D teacher beside her tip box on screens wider than 16:9.

UI_Guide.UpdateLive2dShow puts the teacher at offsetCamera.x = TxtPos.x - 640. A Live2D offset is a share of the
screen width (Utils.GetLocalScreenPosition: x * Screen.width / 1280), but the tip box of UI_GuideMsg sits TxtPos.x
canvas units from the left edge of a canvas that is 720 units high and wider than 1280 on a wide screen. On a 19.5:9
phone (canvas about 1560 wide) the teacher then stands about 80 units right of the box's start and covers the first
words of the tip (No.7 over the Back Cover Ops guide, 2026-12-08).

The patch puts her at the box's share of the screen: (TxtPos.x / canvas width - 0.5) * 1280, the canvas width read
from the guide's root RectTransform (as UI_NodeTowerInfo reads it). On a 1280-wide canvas this is the stock value.
"""

LUA_NAMES = {"UI_Guide.lua"}

MARK = "-- gcg: guide teacher beside her tip box"

OLD = (
    "self.Live2dGirl.offsetCamera = U3D.Vector3(TxtPos.x - 640, l2dCfg.offset.y, l2dCfg.offset.z);"
)

NEW = (
    MARK
    + "\n\t\tlocal nCanvasW = 1280\n"
    "\t\tlocal rtRoot = self.pRoot and self.pRoot:GetComponent(\"RectTransform\")\n"
    "\t\tif rtRoot and rtRoot.rect.width > 0 then nCanvasW = rtRoot.rect.width end\n"
    "\t\tself.Live2dGirl.offsetCamera = U3D.Vector3((TxtPos.x / nCanvasW - 0.5) * 1280, l2dCfg.offset.y,"
    " l2dCfg.offset.z);"
)


def lua_script(name: str, data: bytes) -> bytes:
    text = data.decode("utf8").replace("\r\n", "\n")
    if name == "UI_Guide.lua":
        assert text.count(OLD) == 1, "UI_Guide teacher position line not found once"
        text = text.replace(OLD, NEW, 1)
    return text.encode("utf8")
