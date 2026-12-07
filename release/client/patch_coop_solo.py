"""Coordinated Attack (co-op stages) solo mode.

Every official room server is shut down. The co-op stage list (UI_Raid) and the level info screen
(UI_LevelInfoRaid) still offered Create Team and Quick Match; a team got robots that never act, and the fight
never started (the room server is a Unity server build that simulated the stage).

This recipe plays a co-op stage on the phone, alone:
- UI_LevelInfoRaid.lua: Create Team becomes "Solo" (CoopSolo.Start); Quick Match and the Public toggle are
  hidden. Solo opens the team screen with the player's own six teams (UI_Formation, level type Pvp; the stage
  row goes in with nType 0, so not the locked one-girl co-op team), and its Fight button asks the local server
  to start the run (LuaCall 9601). The whole chosen team fights, as in a chapter stage: the girl-switch button
  swaps girls in and out, each girl has her own HP and skills, a fallen girl is out and the next one comes in.
- PvpClient.lua: the CoopSolo module (coop_solo.lua) is appended. On the server's yes it sets
  Online.FightConfig._isOnline = false and loads the stage map. Online.lua then runs the stage script on the
  phone at once (the released "pure local" path).
- Online.lua: replaced by coop_solo_online.lua. The released file is an upstream diagnostic build: a message box
  at each step and a forced local start after 15 s. The new file keeps the online timing fix without them, and
  adds the solo branch: solo enemy strength, time limit x1.5, no team HUD, result through CoopSolo (LuaCall
  9602 pays the run, 9603 closes a lost one), and the fight setup (CoopSolo.InitFight: with the team, the fight
  screens open before SpawnPlayer, as Chapter.lua; girl 1 alone after an error). The fight runs on a scratch
  co-op team (4016), into which CoopSolo.SetFightTeam copies the chosen team before the map loads.
- UI_Formation.lua: the team screen of a solo stage gets the 7th slot that Bounty, Challenge, Club and the other modes
  have: the stage's own team (SolutionBegin + stage id, ids 1-12 = 4001-4012), named like the stage, saved like any
  team (card gcg2#195, Alex 2026-12-06: "a special slot per each stage for our solo mode"). A later stage id
  (event stages) has none.
- setting.u, skill/monsterstrength/BaseStrength (settings stage, needs the APK's IL2CPP type data): one new row
  per strength id of the co-op stages (SOLO_STRENGTH), id 20000 + id, BaseHitPoint x HP_FACTOR (1/4), Attack x
  ATTACK_FACTOR (2, Alex 2026-12-03: "let the enemies do 1.5x damage", then "lets do 2x attack"), every other
  field (Defence, CritRate,
  move speed, energy, Break) unchanged. The stock strength types move HP and attack together (601 vs 804 at level
  64: 2344 vs 4646 HP, 228 vs 452 attack), so only a new row changes them apart. The game finds a row by DicStrengthId -> DicStrengthStr -> name -> Minfos [INFER from the field names of
  BaseStrengthTb and DoBaseStrengthTb.ToObject(Dictionary<string, MonsterStrength>, Dictionary<int, string>)].

Both stages must carry the recipe: the Lua sets the solo strength ids that only the patched setting.u has.
"""
from pathlib import Path
import copy
import hashlib

HERE = Path(__file__).resolve().parent
MODULE = HERE / 'coop_solo.lua'
ONLINE = HERE / 'coop_solo_online.lua'

LUA_NAMES = {'Online.lua', 'PvpClient.lua', 'UI_LevelInfoRaid.lua', 'UI_Formation.lua'}

# The released diagnostic Online.lua (Remake 0.1.3 lua.u). Another text means upstream changed it: review again.
# Hash of the text with LF line ends: the file is CRLF (raw bytes ca7dddd3...), and patch_lua.patch_script hands
# every recipe the LF text.
ONLINE_STOCK_SHA256 = "018aa7c1ee8dccc05822546f58bd8ff9efc7025b585f375362b8296acbe13657"
ONLINE_STOCK_MARKERS = ("local tbClass = Map.Register('Online');", 'FIXDBG_ONLINE', 'forceFightStart@15s')

# Strength ids of the co-op stages (Pvp/Levels.txt rows of Type 1 and 2); the settings stage checks the list.
SOLO_STRENGTH = (702, 802, 803, 804, 904, 907, 1001)
STRENGTH_BASE = 20000
HP_FACTOR = (1, 4)  # numerator, denominator
ATTACK_FACTOR = (2, 1)  # Alex 2026-12-03: x1.5 (release 87) still too easy, "lets do 2x attack"
SOLO_PREFIX = 'tbOnline_CoopSolo_'

CREATE_OLD = (
    '        if not PvpClient.ApplyCreateTeam({id = self.actInfo.Id, diff = self.nActivitySelectDiff}, '
    'self.toggleAccess.isOn) then\n'
    '            PvpClient:TipBackHome();\n'
    '        end\n')
CREATE_NEW = '        CoopSolo.Start(self, self.actInfo.Id, self.nActivitySelectDiff);\n'
JOIN_OLD = (
    '        if not PvpClient.ApplyBeginMatchReq({id = self.actInfo.Id, diff = self.nActivitySelectDiff}) then\n'
    '            PvpClient:TipBackHome();\n'
    '        end\n')
JOIN_NEW = CREATE_NEW
# Rec. of the level info: the solo run's Rec. by stage type (CoopSolo.RecPower), not one player's BaseZDL.
POWER_OLD = '    self.txtPower.text = NumberToString(info.nBaseZDL);\n'
POWER_NEW = '    self.txtPower.text = NumberToString(CoopSolo.RecPower(info.nBaseZDL, info.nType));\n'
OPEN_OLD = '    self.toggleAccess.isOn = true;\nend\n'
OPEN_NEW = '    self.toggleAccess.isOn = true;\n    CoopSolo.SetupLevelInfo(self);\nend\n'

# UI_Formation: the 7th team slot of a solo stage (card gcg2#195). CoopSolo.Start puts the stage's own team id in
# the level config (CoopSoloTeamId); the stock screen already has this slot for Bounty, Challenge, Club and the
# other modes (TeamBtnList[7], nLevelTeamId, LevelTeamName), and the code below sets it up the same way.
# 1. OnOpen: the slot's team, name and visibility (first branch of the mode chain).
SLOT_MODE_OLD = (
    '\tif nLevelType == ActivitiesLogic.ActivityType.Bounty then\n'
    '\t\tself.nLevelTeamId = 1000 + tbLevelConfig.ActivityId;')
SLOT_MODE_NEW = (
    '\tif tbLevelConfig and tbLevelConfig.CoopSoloTeamId then -- gcg2 coop solo slot\n'
    '\t\tself.nLevelTeamId = tbLevelConfig.CoopSoloTeamId;\n'
    '\t\tself.LevelTeamName = tbLevelConfig.Name;\n'
    '\t\tself.MaxShowTeamNum = self.MaxTeamNum;\n'
    '\t\tself.TeamBtnList[7].gameObject:SetActive(true);\n'
    '\telseif nLevelType == ActivitiesLogic.ActivityType.Bounty then\n'
    '\t\tself.nLevelTeamId = 1000 + tbLevelConfig.ActivityId;')
# 2. OnOpen: which team shows first. The stage's own team when the last run used it, else the stock Change (a team id
# above 7 would turn into team 1).
SLOT_OPEN_OLD = (
    '\t\tif nLevelType == ActivitiesLogic.ActivityType.Club then\n'
    '\t\t\tif me.currentEquipSolutionId > self.MaxShowTeamNum then')
SLOT_OPEN_NEW = (
    '\t\tif tbLevelConfig and tbLevelConfig.CoopSoloTeamId then -- gcg2 coop solo slot\n'
    '\t\t\tif me.currentEquipSolutionId == self.nLevelTeamId then\n'
    '\t\t\t\tself:SetTeamId(self.nLevelTeamId);\n'
    '\t\t\telse\n'
    '\t\t\t\tself:Change( me.currentEquipSolutionId );\n'
    '\t\t\tend\n'
    '\t\telseif nLevelType == ActivitiesLogic.ActivityType.Club then\n'
    '\t\t\tif me.currentEquipSolutionId > self.MaxShowTeamNum then')
# 3. After a rename of the team in the slot the screen stays on that slot (the stock code does that for Bounty only).
SLOT_RENAME_OLD = (
    '\t\tif self.nLevelType == ActivitiesLogic.ActivityType.Bounty and '
    'me.currentEquipSolutionId>self.MaxShowTeamNum then')
SLOT_RENAME_NEW = (
    '\t\tif (self.nLevelType == ActivitiesLogic.ActivityType.Bounty or '
    '(self.tbLevelConfig and self.tbLevelConfig.CoopSoloTeamId)) and '
    'me.currentEquipSolutionId>self.MaxShowTeamNum then')


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def module_text():
    text = MODULE.read_text(encoding='utf8')
    return replace_one(text, '{ --[[SOLO_STRENGTH]] }', '{ %s }' % ', '.join(map(str, SOLO_STRENGTH)))


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    if name == 'Online.lua':
        assert all(m in text for m in ONLINE_STOCK_MARKERS), 'Online.lua is not the released diagnostic build'
        if ONLINE_STOCK_SHA256:
            assert hashlib.sha256(text.encode('utf8')).hexdigest() == ONLINE_STOCK_SHA256, 'Online.lua changed upstream'
        text = ONLINE.read_text(encoding='utf8')
    elif name == 'PvpClient.lua':
        assert 'CoopSolo' not in text
        text = text.rstrip('\n') + '\n\n' + module_text()
    elif name == 'UI_Formation.lua':
        assert 'gcg2 coop solo slot' not in text
        text = replace_one(text, SLOT_MODE_OLD, SLOT_MODE_NEW)
        text = replace_one(text, SLOT_OPEN_OLD, SLOT_OPEN_NEW)
        text = replace_one(text, SLOT_RENAME_OLD, SLOT_RENAME_NEW)
    else:
        text = replace_one(text, CREATE_OLD, CREATE_NEW)
        text = replace_one(text, JOIN_OLD, JOIN_NEW)
        text = replace_one(text, OPEN_OLD, OPEN_NEW)
        text = replace_one(text, POWER_OLD, POWER_NEW)
    return text.encode('utf8')


# ---------------------------------------------------------------- setting.u (settings stage)

def scaled_curve(points, factor):
    """[level, value, level, value, ...]; value x factor (numerator, denominator), rounded, at least 1."""
    assert len(points) % 2 == 0, points[:6]
    num, den = factor
    out = []
    for level, value in zip(points[0::2], points[1::2]):
        out += [level, max(1, (value * num + den // 2) // den)]
    return out


def solo_hit_points(points):
    """BaseHitPoint is [level, hp, level, hp, ...]; hp x HP_FACTOR, at least 1."""
    return scaled_curve(points, HP_FACTOR)


def solo_attack(points):
    """Attack is [level, attack, ...]; attack x ATTACK_FACTOR."""
    return scaled_curve(points, ATTACK_FACTOR)


def solo_table(value):
    """BaseStrength value -> (new value, proof). Appends one solo row per SOLO_STRENGTH id."""
    names, infos, ids, strs = value['name'], value['Minfos'], value['DicStrengthId'], value['DicStrengthStr']
    assert len(names) == len(infos) and len(ids) == len(strs), 'BaseStrength lists differ in length'
    new = copy.deepcopy(value)
    rows = {}
    for sid in SOLO_STRENGTH:
        assert ids.count(sid) == 1, 'strength %d missing' % sid
        assert STRENGTH_BASE + sid not in ids, 'solo strength %d exists' % (STRENGTH_BASE + sid)
        name = strs[ids.index(sid)]
        assert names.count(name) == 1, name
        info = copy.deepcopy(infos[names.index(name)])
        info['BaseHitPoint'] = solo_hit_points(info['BaseHitPoint'])
        info['Attack'] = solo_attack(info['Attack'])
        solo_name = SOLO_PREFIX + name[len('tbOnline_'):] if name.startswith('tbOnline_') else SOLO_PREFIX + name
        assert solo_name not in names
        new['name'].append(solo_name)
        new['Minfos'].append(info)
        new['DicStrengthId'].append(STRENGTH_BASE + sid)
        new['DicStrengthStr'].append(solo_name)
        old = infos[names.index(name)]['BaseHitPoint']
        old_atk = infos[names.index(name)]['Attack']
        rows[STRENGTH_BASE + sid] = {'from': sid, 'name': solo_name,
                                     'hpLevel1': [old[1], info['BaseHitPoint'][1]],
                                     'hpLast': [old[-1], info['BaseHitPoint'][-1]],
                                     'attackLevel1': [old_atk[1], info['Attack'][1]],
                                     'attackLast': [old_atk[-1], info['Attack'][-1]]}
    return new, rows


def coop_strengths(levels_text):
    """The MonsterStrength of every Pvp/Levels.txt row of Type 1 or 2."""
    lines = levels_text.replace('\r\n', '\n').split('\n')
    head = lines[2].split('\t')
    col = {k: head.index(k) for k in ('Id', 'Type', 'MonsterStrength')}
    found = set()
    for line in lines[3:]:
        f = line.split('\t')
        if len(f) <= max(col.values()) or not f[col['Id']].strip().isdigit():
            continue
        if f[col['Type']].strip() in ('1', '2') and f[col['MonsterStrength']].strip():
            found.add(int(f[col['MonsterStrength']]))
    return found


LEVELS_PATH = 'assets/_game/settinggen/pvp/levels.txt'


def solo_replacement(env, raw):
    """-> ({BaseStrength object id: new bytes}, solo rows, new table value)."""
    import asset_tools as w
    levels = env.container[LEVELS_PATH].deref().read_typetree()['m_Script']
    assert coop_strengths(levels) == set(SOLO_STRENGTH), sorted(coop_strengths(levels))
    table = w.typed_tables(raw, {'BaseStrength'})['BaseStrength']
    value, rows = solo_table(table['value'])
    return {table['object']['path_id']: w.replace_native(raw, table, value)}, rows, value


def settings_objects(env, raw):
    """Replacement for the BaseStrength table of a loaded setting.u -> (replacements, proof).
    env: UnityPy environment of the plain bundle; raw: its serialized file (patch_settings.build has both).
    asset_tools.configure(apk) must have run (IL2CPP type data of BaseStrengthTb)."""
    replacements, rows, _ = solo_replacement(env, raw)
    return replacements, {'soloStrengthRows': rows, 'hpFactor': '%d/%d' % HP_FACTOR,
                          'attackFactor': '%d/%d' % ATTACK_FACTOR}


def build(source):
    """Patch a released setting.u (encrypted bundle bytes) -> (encrypted bytes, proof). Only BaseStrength changes.
    asset_tools.configure(apk) must have run (IL2CPP type data of BaseStrengthTb)."""
    import asset_tools as w
    meta, raw, encrypted, plain = w.unity.decode(source)
    assert encrypted
    env = w.unity.UnityPy.load(plain)
    replacements, rows, value = solo_replacement(env, raw)
    changed = w.unity.pipeline.repack_objects(raw, replacements)
    assert len(meta['nodes']) == 1
    _, _, flags, cab = meta['nodes'][0]
    packed = w.unity.pack({**meta, 'nodes': [(0, len(changed), flags, cab)]}, changed)
    encoded = w.unity.lang.transform(packed)
    _, checked, flag, checked_plain = w.unity.decode(encoded)
    assert flag and checked_plain == packed
    assert w.typed_tables(checked, {'BaseStrength'})['BaseStrength']['value'] == value
    before_inv = w.native.serialized_inventory(raw)
    after_inv = w.native.serialized_inventory(checked)
    before = {o['path_id']: raw[o['start']:o['end']] for o in before_inv['objects']}
    after = {o['path_id']: checked[o['start']:o['end']] for o in after_inv['objects']}
    assert before.keys() == after.keys() and {p for p in before if before[p] != after[p]} == set(replacements)
    return encoded, {'soloStrengthRows': rows, 'hpFactor': '%d/%d' % HP_FACTOR,
                     'attackFactor': '%d/%d' % ATTACK_FACTOR,
                     'onlyChangedObjectIds': list(replacements)}
