"""Run the title screens, as patched into the login script, in a mocked UI runtime.

run() needs no client file. It passes a synthetic UI_Login.lua through patch_lua.patch_script, so the release
login edits and the title patch are applied in the order of the build. Then it opens login screens in mocked
clients that hold all, some or none of the extra art, with a seeded random source, and compares each screen
with a second implementation of the choice in this file. Only the anchor lines of the two patches come from
the client. run_bundle() repeats the behavior steps on the module and the function inside a patched lua.u.
"""
from pathlib import Path
import random
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(Path(__file__).resolve().parent), str(ROOT / 'translation/tools/.deps')]
from lupa.lua53 import LuaRuntime
import patch_title as g

NAME = 'UI_Login.lua'
SEED, SCREENS = 20261114, 400
MARKER = '-- Local server settings. Appended to the exact supplied UI_Login TextAsset.\n'
# The lines that patch_lua.py and patch_title.py look for are stock text; everything else is a stand-in.
# CRLF is deliberate: the client stores its scripts that way.
SYNTHETIC = ('''-- Synthetic stand-in for the login screen script.
local tbClass = UI.Register('UI_Login');
local bLoginWait, bVerify, bCheckUpdate = false, false, false
function tbClass:OnInit()
\tself.btnSwitch.onClick:AddListener(function()
\t\tself:OpenSelectZone()
\tend);
\tif Game.Utils.TryOpenGM() and not Game.GM.Get() then \n\t\tGM:LoadUI(); \n\t\tGM.view:Register() \n\tend
\tself:Load2DBG()
end
function tbClass:IsUS()
\treturn Game.Localization.Lang == Game.LangType.en_US;
end
function tbClass:BackgroundAdapter()
\tevents.adapted = events.adapted + 1
end
function tbClass:Connect()
\tif not Game.Login.IsNetworkReachability() then
\t\treturn
\tend
end
function tbClass:Verify()
\tif self:UseSDK() then
\t\tself.sAccount = 'sdk'
\tend
\tbVerify = false;
end
function tbClass:Load2DBG()
\tif self:IsUS() then \n\t\tself.ImgLogoRect.anchoredPosition = U3D.Vector2(1, 2); \n\t\tself.PnlBGEffectParent1.gameObject:SetActive(true)
\t\tself.PnlBGEffectParent2.gameObject:SetActive(true)
\t\tself.PnlBGEffectParent3.gameObject:SetActive(true)

\t\tself:FindObject("PnlBGEffect/eftParent4"):SetActive(false);
\t\tself:FindObject("PnlBGEffect/Image1"):SetActive(true);
\t\tself:FindObject("PnlBGEffect/Image2"):SetActive(true);
\t\tself:FindObject("PnlBGEffect/Image3"):SetActive(false);
\t\treturn;
\tend

\tif Game.Localization.Lang == Game.LangType.ko_KR then return end
\t-- local obj = self:Find("Spine").gameObject;
end
-- Names that the module uses as locals must still resolve to globals here.
function tbClass:Globals() return P, IMAGE, roll, alive, parts, scene, pick, log end
''' + MARKER + '''tbClass.suppliedTail = true
''').replace('\n', '\r\n').encode('utf8')

# The extra art of the titles, and the clients of the steps below.
ART = {'snow': ('BG/bg_login03.png', 1), 'shards': ('BG/bg_login05.png', 3)}
# The old title needs the Login_Effect prefab and its backdrop sprite; every client below has them unless it says
# rig = false (no prefab), rig = 'raises', backdrop = false or instantiate = 'raises'.
ALL = "textures = { ['BG/bg_login03.png'] = true, ['BG/bg_login05.png'] = true }, suits = { true, true, true }"
NO_SUIT_1 = "textures = { ['BG/bg_login03.png'] = true, ['BG/bg_login05.png'] = true }, suits = { false, true, true }"
TITLES = ('hall', 'sky', 'snow', 'shards', 'old')
FULL = set(TITLES)
CLIENTS = [
    # label, mocked client, titles it can draw
    ('all art, Spine loads on', ALL, FULL),
    ('all art, Spine loads off', ALL + ", spine = 'off'", FULL),
    ('all art, stock background call does nothing', ALL + ", helper = 'ignores'", FULL),
    ('all art, stock background call raises', ALL + ", helper = 'raises'", FULL),
    ('no snow animation: Load raises', NO_SUIT_1 + ", missing = 'raise'", FULL - {'snow'}),
    ('no snow animation: old model destroyed', NO_SUIT_1 + ", missing = 'destroy'", FULL - {'snow'}),
    ('no snow animation: old model stays', NO_SUIT_1 + ", missing = 'keep'", FULL - {'snow'}),
    ('no snow animation: model field cleared', NO_SUIT_1 + ", missing = 'clear'", FULL - {'snow'}),
    # The GirlCafeGun-Remake 0.1.3 client on a phone: Load() does nothing while a model stands.
    ('all art, Load keeps a standing model', ALL + ", guard = true", FULL),
    ('no snow animation, Load keeps a standing model', NO_SUIT_1 + ", guard = true", FULL - {'snow'}),
    ('no shards texture', "textures = { ['BG/bg_login03.png'] = true }, suits = { true, true, true }", FULL - {'shards'}),
    ('no extra art', "textures = {}, suits = { false, true, false }, rig = false", {'hall', 'sky'}),
    # The old title loads no texture: the texture loader does not matter to it, the rest of Game.LuaUtils does.
    ('texture loader raises', ALL + ", loader = 'raises'", {'hall', 'sky', 'old'}),
    ('texture loader returns a destroyed object', ALL + ", loader = 'dead'", {'hall', 'sky', 'old'}),
    ('no texture loader', ALL + ", loader = 'absent'", {'hall', 'sky'}),
    ('prefab without Spine', ALL + ", spine = 'none'", {'hall', 'sky', 'old'}),
    ('Spine without a RectTransform', ALL + ", rect = false", FULL),
    # Its picture cannot be read, so no title of the table is known to be its own: the scene joins as one more.
    ('prefab without a RawImage on Image3', ALL + ", image = false", {'hall', 'prefab', 'old'}),
    ('no old title prefab', ALL + ", rig = false", FULL - {'old'}),
    ('old title prefab load raises', ALL + ", rig = 'raises'", FULL - {'old'}),
    ('old title without its backdrop', ALL + ", backdrop = false", FULL - {'old'}),
    # SetRendererSprite finds no Sprite in the bg bundle (it holds a Texture2D only): one is made from the texture.
    ('old title backdrop only as a texture', "textures = { ['BG/bg_login03.png'] = true, ['BG/bg_login05.png'] = true, "
     "['BG/bg_login02.png'] = true }, suits = { true, true, true }, backdrop = false", FULL),
    ('old title Instantiate raises', ALL + ", instantiate = 'raises'", FULL - {'old'}),
    ('old title, canvas size unreadable', ALL + ", canvas = false", FULL),
    ('prefab with another picture, no sky texture', ALL + ", picture = 'bg_login02'", FULL - {'sky'} | {'prefab'}),
]

MOCK = r'''
events, world, printed = {}, {}, {}
print = function(...) printed[#printed + 1] = table.concat({ ... }, ' ') end
local function unity(name)
  local o = { name = name, destroyed = false }
  o.gameObject = o
  function o:Equals(other) return other == nil and self.destroyed end
  return o
end
local function object(active)
  local o = { activeSelf = active }
  function o:SetActive(v) assert(type(v) == 'boolean'); self.activeSelf = v end
  return o
end
local function button()
  local event = {}
  function event:RemoveAllListeners() self.fn = nil end
  function event:AddListener(fn) self.fn = fn end
  return { gameObject = object(true), onClick = event }
end
local rolls, clock, textures = {}, 0, {}
local Random = setmetatable({}, { __index = function(_, key)
  assert(key == 'value', key)
  events.randomReads = events.randomReads + 1
  if world.random == 'error' then error('Random is not available') end
  if world.random == 'text' then return 'n/a' end
  return table.remove(rolls, 1)
end })
-- The old title: Prefab() loads Login_Effect, Instantiate makes a copy whose root SpriteRenderer has no sprite
-- until SetRendererSprite; its parts are SpriteRenderers with their own orders.
instances = {}
function Prefab(path)
  events.prefabLoads = events.prefabLoads + 1
  assert(path == 'Assets/_Game/AssetBundle/2D Animation/bglogin02_2da/Login_Effect', path)
  if world.rig == 'raises' then error('no such prefab') end
  if world.rig == false then return nil end
  return unity('Login_Effect')
end
function typeof(t) return t end
local function instance(prefab)
  local o = unity(prefab.name .. '(Clone)')
  o.root = { sprite = nil, sortingLayerID = 0, sortingOrder = 0 }
  o.parts = { o.root }
  for i = 1, 3 do o.parts[#o.parts + 1] = { sortingLayerID = 0, sortingOrder = i * 10 } end
  o.transform = { localPosition = 'prefab', localScale = 'prefab', localRotation = 'prefab' }
  function o.transform:SetParent(p) self.parent = p end
  function o:GetComponent(kind) assert(kind == 'SpriteRenderer'); return self.root end
  function o:GetComponentsInChildren(kind, all)
    assert(kind == U3D.SpriteRenderer and all == true)
    local list = { Length = #self.parts }
    for i, r in ipairs(self.parts) do list[i - 1] = r end
    return list
  end
  instances[#instances + 1] = o
  return o
end
U3D = { Vector2 = function(x, y) return { x = x, y = y } end,
  Vector3 = function(x, y, z) return { x = x, y = y, z = z } end,
  Quaternion = { identity = 'identity' }, SpriteRenderer = 'SpriteRenderer',
  Rect = function(x, y, w, h) return { x = x, y = y, width = w, height = h } end,
  Sprite = { Create = function(tex, rect, pivot, ppu)
    assert(rect.width == 1920 and rect.height == 1440 and pivot.x == 0.5 and pivot.y == 0.5 and ppu == 100)
    events.spritesMade = events.spritesMade + 1
    return unity(tex.name .. ' sprite')
  end },
  Screen = { width = 2340, height = 1080 },
  GameObject = { Instantiate = function(prefab)
    if world.instantiate == 'raises' then error('Instantiate failed') end
    return instance(prefab)
  end },
  Object = { DestroyImmediate = function(o) o.destroyed = true end },
  AndroidJavaClass = function() return { CallStatic = function(_, method)
    if method == 'prepareAccount' then events.prepared = events.prepared + 1 end end } end }
os.time = function() return clock end
GameManager = {}
local function texture(path)
  local name = path:match('([^/]+)%.png$')
  textures[path] = textures[path] or unity(name)
  textures[path].width, textures[path].height = 1920, 1440
  return textures[path]
end
local LuaUtils = { LoadTexture2D = function(path)
  events.textureLoads = events.textureLoads + 1
  if world.loader == 'raises' then error('no such asset') end
  if world.loader == 'dead' then
    local gone = unity(path)
    gone.destroyed = true
    return gone
  end
  if world.textures[path] then return texture(path) end
end, SetRendererSprite = function(object, path)
  events.backdrops = events.backdrops + 1
  if world.backdrop ~= false then object.root.sprite = unity(path) end
end }
local current
Game = { Localization = { Lang = 'en_US' }, LangType = { en_US = 'en_US', ko_KR = 'ko_KR' },
  Utils = { TryOpenGM = function() return false end,
    setLayer = function(object, layer) object.layer = layer end,
    SetAndModifyBackground = function(root, path, asset, ratio)
      assert(root == current.pRoot and path == 'PnlBGEffect/Image3')
      events.background = { asset = asset, ratio = ratio }
      if world.helper == 'raises' then error('background call failed') end
      if world.helper ~= 'ignores' then current.raw.texture = texture(asset) end
    end } }
tbClass = {}
UI = { Register = function(name) assert(name == 'UI_Login'); return tbClass end }
-- UI_Default: Find-based lookups return nothing when the path is absent.
function tbClass:FindObject(path) return self.objects[path] end
function tbClass:GetComponent(kind, path)
  if kind == 'RawImage' then
    assert(path == 'PnlBGEffect/Image3')
    if world.image == 'raises' then error('lookup failed') end
    return world.image ~= false and self.raw or nil
  end
  return {}
end
function tbClass:Find() return { gameObject = object(true) } end
function tbClass:BackgroundAdapter() events.adapted = events.adapted + 1 end

-- ShowConcertModel: Load puts a new model object in "spine" for the suit, when the client has that suit.
local function concert()
  local m = { GirlId = 1002, SuitId = 2, Scale = 133, AutoLoad = true }
  function m:Load()
    events.modelLoads = events.modelLoads + 1
    if world.guard and self.spine and not self.spine.destroyed then return end
    if world.suits[self.SuitId] then
      if self.spine then self.spine.destroyed = true end
      self.spine = unity('girl1002_2da0' .. self.SuitId)
      self.spine.suit, self.spine.scale = self.SuitId, self.Scale
      -- Spine skeleton: bones with setup-pose data, as SkeletonAnimation.Skeleton gives them. The client
      -- imports the file at scale 0.01, so runtime y = file y * 0.01.
      local bones = {}
      for name, y in pairs({ ailin_zx = 1233.21, ailin_50 = 853.13, ailin_55 = 869.71, kaluo_zx = 580.84 }) do
        bones[name] = { Data = { Y = y * 0.01 } }
      end
      self.spine.Skeleton = { bones = bones, posed = 0,
        FindBone = function(sk, name) return sk.bones[name] end,
        SetBonesToSetupPose = function(sk) sk.posed = sk.posed + 1 end,
        UpdateWorldTransform = function() end }
      self.playing = nil
    elseif world.missing == 'raise' then error('no model for suit ' .. self.SuitId)
    elseif world.missing == 'destroy' then if self.spine then self.spine.destroyed = true end
    elseif world.missing == 'clear' then
      if self.spine then self.spine.destroyed = true end
      self.spine = nil
    end
  end
  function m:Play(name) self.playing = name end
  return m
end
-- A login screen as the prefab loads it: the scene objects are on, the hall objects are off.
local function screen()
  -- The login canvas: 720 high, 1560 wide on the 2340 x 1080 phone; sorting layer 3, order 40 (stand-ins).
  local root = { gameObject = { layer = 5 } }
  root.transform = root
  function root:GetComponent(kind)
    if kind == 'RectTransform' then
      if world.canvas == false then error('no RectTransform') end
      return { rect = { width = 1560, height = 720 } }
    end
    if kind == 'Canvas' then return { sortingLayerID = 3, sortingOrder = 40 } end
  end
  local logo = { sizeDelta = U3D.Vector2(848, 292), localScale = U3D.Vector3(0.75, 0.75, 1) }
  local s = setmetatable({ ImgLogoRect = logo, pRoot = root, raw = { texture = unity(world.picture or 'bg_login04') }, objects = {
    ['PnlBGEffect/Image1'] = object(false), ['PnlBGEffect/Image2'] = object(false),
    ['PnlBGEffect/Image3'] = object(true), ['PnlBGEffect/eftParent4'] = object(true) } },
    { __index = tbClass })
  if world.spine ~= 'none' then
    local spine, model, awake = object(false), concert(), false
    local rect = { anchoredPosition = U3D.Vector2(-15.5, -106.76) }
    function spine:GetComponent(kind)
      if kind == 'ShowConcertModel' then return model end
      if kind == 'RectTransform' and world.rect ~= false then return rect end
    end
    function spine:SetActive(v)
      self.activeSelf = v
      -- Awake runs once, when the object is first active, and loads the suit that is set then.
      if v and not awake then awake = true; model:Load() end
    end
    if world.spine ~= 'off' then spine:SetActive(true) end
    s.objects.Spine, s.model, s.rect = spine, model, rect
  end
  for i = 1, 3 do s['PnlBGEffectParent' .. i] = { gameObject = object(false) } end
  s.btnSwitch, s.btnMenu = button(), button()
  s.pnlDev, s.serverObj = { gameObject = object(true) }, { gameObject = object(true) }
  return s
end

local HOME = { -15.5, -106.76 }
local SCENES = { bg_login02 = { 'plaza', 2, nil, true, nil, 133, HOME }, bg_login04 = { 'sky', 2, nil, true, nil, 133, HOME },
  bg_login03 = { 'snow', 1, 'idle', false, 4 / 3, 133, { -50.5, -42.5 }, { 300, 212 } },
  bg_login05 = { 'shards', 3, 'Mgirl09_stand', false, 2, 83, { 0, 0 }, { 300, 212 } } }
-- The title on the screen, or what is wrong with the screen.
local function describe(s)
  local o, m = s.objects, s.model
  local image1, image2, image3 = o['PnlBGEffect/Image1'].activeSelf, o['PnlBGEffect/Image2'].activeSelf, o['PnlBGEffect/Image3'].activeSelf
  local petals, at, effects = o['PnlBGEffect/eftParent4'].activeSelf, s.ImgLogoRect.anchoredPosition, 0
  local logo = at ~= nil and ((at.x == 1 and at.y == 2) or (at.x == -17.85 and at.y == -36))
  for i = 1, 3 do if s['PnlBGEffectParent' .. i].gameObject.activeSelf then effects = effects + 1 end end
  local spine = o.Spine == nil and 'absent' or o.Spine.activeSelf and 'on' or 'off'
  -- The old title: one Login_Effect copy on the canvas, with its backdrop; a copy of a failed try is gone.
  local live = {}
  for _, c in ipairs(instances) do if not c.destroyed then live[#live + 1] = c end end
  if #live > 1 then return 'two old title copies', spine end
  if #live == 1 then
    local c, t = live[1], live[1].transform
    if image1 or image2 or image3 or petals or effects ~= 0 or spine == 'on' then return 'old title over another', spine end
    if s.oldTitle ~= c or t.parent ~= s.pRoot or not c.root.sprite then return 'old title not placed', spine end
    -- 1560 x 720 canvas: 81.25 units per prefab unit (the 19.2 wide backdrop fills the width); heads 36 under the
    -- top: 360 - 36 - 3.74 * 81.25 = 20.125, inside the backdrop's range of +-225
    local p, k = t.localPosition, t.localScale
    if p.x ~= 0 or math.abs(p.y - 20.125) > 1e-9 or p.z ~= 0 or k.x ~= 81.25 or k.y ~= 81.25 or k.z ~= 1 then
      return 'old title at a wrong place or size', spine end
    if t.localRotation ~= 'identity' or c.layer ~= 5 then return 'old title turned or on another layer', spine end
    for i, r in ipairs(c.parts) do
      if r.sortingLayerID ~= 3 or r.sortingOrder ~= 40 - 200 + (i - 1) * 10 then return 'old title in front of the canvas', spine end
    end
    -- ImgLogo 848 x 292 at 0.75: centre 28 + 318 from the left edge (-780), 20 + 109.5 under the top (360)
    if not at or at.x ~= -434 or at.y ~= 230.5 then return 'old title with the logo in a wrong place', spine end
    return 'old', spine
  end
  if image1 and image2 and not image3 and not petals and effects == 3 and logo then return 'hall', spine end
  if image1 or image2 or not image3 or effects ~= 0 or logo then return 'mixed hall and scene', spine end
  local want = SCENES[s.raw.texture.name]
  if not want or s.raw.texture.destroyed then return 'unknown picture', spine end
  local title, suit, animation, particles, ratio = want[1], want[2], want[3], want[4], want[5]
  local scale, place, mark = want[6], want[7], want[8]
  if (at and at.x) ~= (mark and mark[1]) or (at and at.y) ~= (mark and mark[2]) then return title .. ' with the logo in a wrong place', spine end
  if petals ~= particles then return title .. ' with wrong particles', spine end
  if m then
    local stands = m.spine and not m.spine.destroyed
    if m.SuitId ~= suit then return title .. ' with suit ' .. m.SuitId, spine end
    if world.suits[suit] and not (stands and m.spine.suit == suit) then return title .. ' without its model', spine end
    if stands and animation and m.playing ~= animation then return title .. ' not playing ' .. animation, spine end
    if m.Scale ~= scale or (stands and m.spine.scale ~= scale) then return title .. ' with scale ' .. tostring(m.Scale), spine end
    -- Snow lifts Irene (ailin_*) and only her; the other titles move no bone.
    if stands then
      local b = m.spine.Skeleton.bones
      local function at(bone, y) return math.abs(b[bone].Data.Y - y * 0.01) < 1e-9 end
      local lifted = at('ailin_zx', 1483.21) and at('ailin_50', 1103.13) and at('ailin_55', 1119.71)
      local still = at('ailin_zx', 1233.21) and at('ailin_50', 853.13) and at('ailin_55', 869.71)
      if not at('kaluo_zx', 580.84) then return title .. ' moved another girl', spine end
      if title == 'snow' and not (lifted and m.spine.Skeleton.posed > 0) then return 'snow without Irene lifted', spine end
      if title ~= 'snow' and not still then return title .. ' with bones moved', spine end
    end
    -- Without a RectTransform to move, the animation stays where the prefab put it.
    local now = s.rect.anchoredPosition
    if world.rect == false then place = HOME end
    if now.x ~= place[1] or now.y ~= place[2] then return title .. ' with the animation in a wrong place', spine end
  end
  if ratio then
    local b = events.background
    if not b or b.asset ~= 'BG/' .. s.raw.texture.name .. '.png' or b.ratio ~= ratio then return title .. ' without the stock background call', spine end
    if events.adapted < 1 then return title .. ' without BackgroundAdapter', spine end
  end
  return title, spine
end
local function set(client, queue, time)
  world, rolls, clock, textures, printed = client, queue, time or 0, {}, {}
  world.textures, world.suits = world.textures or {}, world.suits or { false, true, false }
  events = { prepared = events.prepared or 0, randomReads = 0, textureLoads = 0, modelLoads = 0, adapted = 0, asked = 0,
    prefabLoads = 0, backdrops = 0, spritesMade = 0 }
  instances = {}
  U3D.Random = world.random ~= 'absent' and Random or nil
  Game.LuaUtils = world.loader ~= 'absent' and LuaUtils or nil
  -- The language chooses the title only after an error; the steps count how often it is asked.
  tbClass.IsUS = function() events.asked = events.asked + 1; return world.english ~= false end
end
function play(client, queue, time)
  set(client, queue, time)
  current = screen()
  local ok, err = pcall(current.Load2DBG, current)
  if not ok then return 'raised: ' .. tostring(err), '', 0, 0, '' end
  local title, spine = describe(current)
  return title, spine, events.randomReads, events.asked, table.concat(printed, '|')
end
-- The whole patched script: release OnInit, stock OnInit, Load2DBG, then the release buttons.
function open(client, queue)
  set(client, queue)
  current = screen()
  current:OnInit()
  local title, spine = describe(current)
  return title, spine, current.btnMenu.gameObject.activeSelf and not current.btnSwitch.gameObject.activeSelf
    and not current.serverObj.gameObject.activeSelf and current.btnMenu.onClick.fn ~= nil
end
'''


def release_login_only(source):
    """patch_lua.patch_script with the title hook switched off."""
    import patch_lua
    names, g.LUA_NAMES = g.LUA_NAMES, set()
    try:
        return patch_lua.patch_script(NAME, source)
    finally:
        g.LUA_NAMES = names


def rejected(text):
    try:
        g.lua_script(NAME, text.encode('utf8'))
    except AssertionError:
        return 1
    return 0


def check_injection():
    import patch_lua
    login = release_login_only(SYNTHETIC)
    once = patch_lua.patch_script(NAME, SYNTHETIC)
    # The build order (release login, then title) and the hook on its own give the same script.
    assert once == g.lua_script(NAME, login) and once != login
    # Title first and release login second ends in the same script: the hook then only refreshes its module.
    assert patch_lua.patch_script(NAME, g.lua_script(NAME, SYNTHETIC)) == once
    assert g.lua_script(NAME, once) == once and g.lua_script(NAME, once.replace(b'\n', b'\r\n')) == once
    text, plain = once.decode('utf8'), login.decode('utf8')
    block = g.module_block()
    assert '\r' not in text and text.count(block) == 1
    assert block + g.HEAD + g.TEST + '\t\tself.ImgLogoRect.anchoredPosition = U3D.Vector2(1, 2); \n' in text
    # Nothing else changes: without the module and with the stock test the release login script is back.
    assert text.replace(block, '').replace(g.TEST, g.STOCK_TEST) == plain
    # Both patches are in the result: the release edits, the appended release file, no supplied tail.
    release = Path(__file__).with_name('release_login.lua').read_text(encoding='utf8')
    assert text.endswith('\n' + release) and 'suppliedTail' not in text and MARKER not in text
    assert 'not self:IsReleaseLocalGateway() and not Game.Login.IsNetworkReachability()' in text
    assert text.index(g.END) < text.index(release)
    # A stale module between the markers is replaced; the test line is not edited twice.
    stale = text.replace(block, g.BEGIN + 'local TitleScreens = nil\n' + g.END)
    assert g.lua_script(NAME, stale.encode('utf8')) == once
    count = 0
    for anchor in (g.HEAD + g.STOCK_TEST,) + g.HALL_LINES + (g.CALL,) + g.USES:
        count += rejected(plain.replace(anchor, '')) + rejected(plain.replace(anchor, anchor + anchor))
    assert count == 16, count
    # The hall lines must be inside the branch, in the stock order.
    moved = plain.replace(g.HALL_LINES[3], '') + g.HALL_LINES[3]
    swapped = plain.replace(g.HALL_LINES[1], '').replace(g.HALL_LINES[0], g.HALL_LINES[1] + g.HALL_LINES[0])
    # A stock script that already uses the module's name is not patched; neither is a half-patched one.
    named = plain.replace('\t\treturn;\n', '\t\tTitleScreens = 1\n\t\treturn;\n')
    half = text.replace(g.END, '')
    assert rejected(moved) + rejected(swapped) + rejected(named) + rejected(half) == 4
    assert g.lua_script('Other.lua', SYNTHETIC) == SYNTHETIC.replace(b'\r\n', b'\n')
    return once


def runtime(chunk):
    lua = LuaRuntime(unpack_returned_tuples=True)
    lua.execute(MOCK)
    lua.execute(chunk)
    return lua


def chosen(rolls, client, weights=None):
    """A second implementation of the choice: the title the module must show, and the rolls it reads."""
    weights = dict(dict.fromkeys(TITLES + ('prefab',), 1), **(weights or {}))
    titles, read = [t for t in TITLES if weights[t] > 0], 0
    if 'prefab' in client and titles: titles.append('prefab')
    while titles:
        at = rolls[read] * sum(weights[t] for t in titles)
        read += 1
        title = titles[-1]
        for candidate in titles:
            at -= weights[candidate]
            if at < 0:
                title = candidate
                break
        titles.remove(title)
        if title in client:
            return title, read
    return 'prefab', read


def weighted(chunk, weights):
    """The same module with other weights in its table."""
    for title, weight in weights.items():
        old = "name = '%s', weight = 1" % title
        assert chunk.count(old) == 1, old
        chunk = chunk.replace(old, "name = '%s', weight = %s" % (title, weight))
    return chunk


def run(script=None, report=None):
    synthetic = script is None
    if synthetic:
        script = check_injection()
    else:
        assert g.lua_script(NAME, script) == script
    text = script.decode('utf8')
    block = g.module_block()
    assert text.count(block + g.HEAD + g.TEST) == 1
    LuaRuntime().execute('assert(load(...))', text)
    # A complete stock script cannot run in the mock, so a bundle contributes the module and Load2DBG only.
    start = text.index(block)
    chunk = text[start:text.index('\nend\n', start + len(block)) + len('\nend\n')]
    lua = runtime(chunk)
    play = lua.globals().play
    source, counts = random.Random(SEED), {}
    for label, client, can in CLIENTS:
        counts[label], tried = dict.fromkeys(sorted(can), 0), set()
        for _ in range(SCREENS):
            rolls = [source.random() for _ in range(6)]
            want, reads = chosen(rolls, can)
            title, spine, read, asked, log = play(lua.eval('{ %s }' % client), lua.table_from(rolls))
            # "Spine" is on with a scene and off with the hall, whatever the prefab loaded.
            want_spine = 'absent' if "spine = 'none'" in client else 'off' if want in ('hall', 'old') else 'on'
            # The scene of the prefab shows the picture it loaded with.
            picture = {'prefab': 'plaza' if 'bg_login02' in client else 'sky'}.get(want, want)
            assert (title, spine, read, asked) == (picture, want_spine, reads, 0), (label, rolls, title, spine, read, asked, log)
            # The old title logs its canvas, scale and place before its name.
            info = [l for l in log.split('|') if l.startswith('[title] old: canvas ')]
            assert len(info) == (want == 'old'), (label, log)
            lines = [l for l in log.split('|') if l not in info]
            assert lines[-1] == '[title] ' + ('scene of the prefab' if want == 'prefab' else want), (label, log)
            # Every earlier line names a title that this client cannot draw, with the reason.
            for line in lines[:-1]:
                name, _, why = line[len('[title] '):].partition(' left out: ')
                assert line.startswith('[title] ') and name in FULL - can and why, (label, log)
                tried.add(name)
            counts[label][want] += 1
        assert tried == FULL - can, (label, tried)
        assert min(counts[label].values()) > SCREENS // (2 * len(can)), (label, counts[label])
        if report: report('ok %-44s %d screens -> %s' % (label, SCREENS, counts[label]))
    # The ends of the random range, with all art: the first and the last title of the table.
    full = '{ %s }' % ALL
    assert play(lua.eval(full), lua.table_from([0.0]))[0] == 'hall'
    assert play(lua.eval(full), lua.table_from([1.0]))[0] == 'old'
    # No usable UnityEngine.Random: the clock chooses, and the screen still opens.
    for mode in ('absent', 'error', 'text'):
        got = [play(lua.eval("{ %s, random = '%s' }" % (ALL, mode)), lua.table_from([]), t)[0]
               for t in (1763100010, 1763100030, 1763100050, 1763100070, 1763100099)]
        assert got == list(TITLES), (mode, got)
        if report: report('ok random source %-6s -> clock: %s' % (mode, ' '.join(got)))
    # An error inside the module gives the stock answer: the language chooses, as before the patch.
    for english, want in ((True, 'hall'), (False, 'sky')):
        title, spine, _, asked, log = play(lua.eval("{ %s, image = 'raises', english = %s }" % (ALL, str(english).lower())), lua.table_from([0.5]))
        assert (title, spine, asked) == (want, 'on', 1) and '[title] failed, stock title: ' in log, (title, spine, asked, log)
    # Weights: 0 removes a title, and no title at all leaves the scene of the prefab.
    for weights, can in (({'hall': 0}, FULL - {'hall'}), ({'snow': 0, 'shards': 0}, {'hall', 'sky', 'old'}),
                         ({'sky': 3}, FULL), (dict.fromkeys(TITLES, 0), set())):
        other, seen = runtime(weighted(chunk, weights)), set()
        for _ in range(SCREENS):
            rolls = [source.random() for _ in range(6)]
            want, reads = chosen(rolls, can, weights) if can else ('sky', 0)
            title, _, read, _, log = other.globals().play(other.eval(full), other.table_from(rolls))
            assert (title, read) == (want, reads), (weights, rolls, title, read, log)
            assert 'scene of the prefab' not in log or not can, log
            seen.add(title)
        assert seen == (can or {'sky'}), (weights, seen)
        if not can: assert log == '[title] scene of the prefab', log
        if report: report('ok weights %-52s -> %s' % (weights, sorted(seen)))
    opened = None
    if synthetic:
        # The whole script: the release OnInit still runs around the stock one, and the title is chosen in it.
        lua = runtime(text)
        opened = [lua.globals().open(lua.eval(full), lua.table_from([r])) for r in (0.1, 0.3, 0.5, 0.7, 0.9)]
        assert opened == [('hall', 'off', True), ('sky', 'on', True), ('snow', 'on', True), ('shards', 'on', True),
                          ('old', 'off', True)], opened
        assert lua.eval('events.prepared') == 5 and lua.eval('GameManager.gcgEmbeddedPlayerAccount') == 'gcg-offline-player-v1'
        lua.execute('P, IMAGE, roll, alive, parts, scene, pick, log = 1, 2, 3, 4, 5, 6, 7, 8')
        assert lua.eval('tbClass:Globals()') == (1, 2, 3, 4, 5, 6, 7, 8)
        if report: report('ok release OnInit + stock OnInit + Load2DBG: %s' % (opened,))
    return {'titlesChosenInMockRuntime': True, 'syntheticLoginSource': synthetic,
            'mockedClients': len(CLIENTS), 'screensPerClient': SCREENS, 'titlesShown': counts,
            'titleWithoutItsArtNeverShown': True, 'prefabStateRestoredAfterFailedTitle': True,
            'clockFallbackWithoutUnityRandom': True, 'stockTitleAfterModuleError': True,
            'eachAnchorRequiredExactlyOnce': True, 'patchIdempotent': True,
            'moduleLocalsDoNotLeakIntoLoginScript': synthetic, 'releaseLoginPatchAppliedFirst': synthetic,
            'releaseInitRunsAroundTitle': bool(opened), 'patchedLuaSyntaxPassed': True}


def run_bundle(source):
    import asset_tools as w
    _, raw = w.unityfs(w.transform(source))
    _, objects = w.serialized_objects(raw)
    script, = [raw[o['script_start']:o['script_start'] + o['script_length']]
               for o in objects if o.get('name') == NAME]
    return run(script)


if __name__ == '__main__':
    print(run(report=print))
