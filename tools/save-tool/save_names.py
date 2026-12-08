"""Name map for the save editor: writes tools/save-tool/work/names.json, which save_gui.py reads.

The map turns the ids in a phone save (state.json) into English names and rules: money, player level, girls,
cards, weapons, MODs, items, outfits, stages, unlocks. All of it comes from your own copy of the game APK:

    assets/setting.u   text tables (player/moneydef, player/playerexp, girl/friendliness, item/charactercardbreak,
                       map/chapter, guide/systemunlock), read with tools/l2d-viewer/game_data.py, and the native
                       tables ItemList, CharacterCard, Weapon, Rune, decoded with release/client/asset_tools.py
    assets/lang.u      English text, key -> text (game_data.lang_table)
    this repository    server/src/game-data/card-enhancement-data.ts (card EXP table); the girl names and the
                       feature names below

Run once (Python 3.10+ with UnityPy, as for tools/l2d-viewer):

    python tools/save-tool/save_names.py --apk GCG-Offline-v0.1.3.apk

--setting and --lang take the two files from elsewhere (for example the phone's copies); --out changes the output.
The output is game data: tools/save-tool/work/ is ignored by git. Never commit or share it.
The tool writes nothing else (no cache; everything is built in memory).
MIT, copyright 2026 GCG2-Offline contributors.
"""
import argparse
import contextlib
import io
import zipfile
import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent

# Playable girls -> (English name, code name of girl/girlinfo.txt): names 1-16 are the story speakers of the
# English text table, 27 is the custom girl Neptune, 201-204 the guests of the Railgun banner.
GIRLS = {
    1: ('Rococo', 'aojiao'), 2: ('Cornelia', 'sanwu'), 3: ('Juno', 'yujie'), 4: ('Moon', 'bingjiao'),
    5: ('Su Xiaozhen', 'baozi'), 6: ('Yuki', 'wunv'), 7: ('Irene', 'ailin'), 8: ('Grainne', 'gelanni'),
    9: ('Shi Wuxia', 'shiwuxia'), 10: ('Shi Wuyou', 'shiwuyou'), 11: ('Lida', 'lida'), 12: ('Eksistere', 'yikesi'),
    13: ('Kaanal', 'kaluo'), 14: ('Nie Shirou', 'shirou'), 15: ('Aniya', 'aniya'), 16: ('Yui', 'wei'),
    27: ('Neptune', 'neptune'),
    201: ('Mikoto Misaka', 'meiqin'), 202: ('Kuroko Shirai', 'heizi'), 203: ('Misaki Shokuhou', 'shifeng'),
    204: ('Misaka Imouto', 'meimei'),
}

# Unlock keys of guide/systemunlock.txt -> the feature in the player's words.
NAMES = {
    'UI_UnlockMission': 'Missions',
    'UI_UnlockGacha': 'Recruit (gacha)',
    'UI_UnlockTeam': 'Teams',
    'UI_UnlockExchange': 'Buy Power and Crystala',
    'UI_UnlockRole': 'Girls',
    'UI_UnlockStoreHouse': 'Warehouse',
    'UI_UnlockTeamPos2': 'Team: 2nd girl slot',
    'UI_UnlockResetCapter': 'Team: change the team leader',
    'UI_UnlockFightSwitch': 'Switch girls during a battle',
    'UI_UnlockCoffee': 'Cafe',
    'UI_UnlockCardEnhance': 'Card enhance',
    'UI_UnlockTeamPos3': 'Team: 3rd girl slot',
    'UI_UnlockTeam2': 'Team 2',
    'UI_UnlockPhone': 'Phone messages',
    'UI_UnlockAutoFight': 'Auto battle',
    'UI_UnlockGirlMission': 'Girl missions',
    'UI_UnlockGirlInfo': 'Girl files (profile)',
    'UI_UnlockGirlStory': 'Girl stories',
    'UI_UnlockWelfare': 'Activities page',
    'UI_UnlockPhoneReplay': 'Reply to phone messages',
    'UI_UnlockCafeShop': "Cafe shop (Luo's special supply)",
    'UI_UnlockHandbook': 'Staff handbook',
    'UI_UnlockCardRemove': 'Enhance with character cards as material',
    'UI_Unlocksignup': 'Daily sign-in',
    'UI_UnlockShop': 'Shop',
    'UI_UnlockArms': 'Armory (weapons)',
    'UI_UnlockAutoConfig': 'Team: Recommend and Clear buttons',
    'UI_UnlockTeam3-6': 'Teams 3 to 6',
    'UI_UnlockWeaponEnhance': 'Weapon enhance',
    'UI_UnlockWeaponBreak': 'Weapon breakthrough',
    'UI_UnlockGirlGift': 'Gifts for girls',
    'UI_UnlockCafeVisit': 'Visit other cafes',
    'UI_UnlockItemDropWay': 'Item drop sources ("where to get")',
    'UI_UnlockSupport': 'Assist (support) in battle',
    'UI_UnlockGirlTrain': 'Girl special training',
    'UI_UnlockCardDecompose': 'Card decompose',
    'UI_UnlockCardBreak': 'Card breakthrough',
    'UI_UnlockWeaponRecast': 'Weapon calibration',
    'UI_UnlockItemDecompose': 'Item decompose',
    'UI_UnlockEventMode': 'Bounty battles',
    'UI_UnlockClub': 'Club (Dark Sphere Exploration has its own gate)',
    'UI_UnlockHardLevel': 'Hard mode',
    'UI_UnlockActivity36': 'Events tile (each event then has its own gate)',
    'UI_UnlockEnterSmallTower': 'Small tower missions (Matrix)',
    'UI_UnlockChatOnChannel': 'Chat channel',
    'UI_UnlockRiki': 'Encyclopedia',
    'UI_UnlockDeputyCard': 'Sub-cards',
    'UI_UnlockDeputyCard1': 'Sub-card slot 1',
    'UI_UnlockDeputyCard2': 'Sub-card slot 2',
    'UI_UnlockDeputyCard3': 'Sub-card slot 3',
    'UI_UnlockRune': 'MOD (modules)',
    'UI_UnlockPvp': 'Coordinated Attack (co-op; solo in our build)',
    'UI_UnlockChallengeTower': 'Data Drill (the ranking tower)',
    'UI_UnlockPromise': 'Fantasy Oath',
    'UI_UnlockMercenary': 'Mercenary wager event (also needs an open season)',
    'UI_UnlockRemake': 'Shadow Vanguard (stays locked in English); card Refit',
    'UI_UnlockChapterChallenge': 'Story challenge mode',
}

OVERRIDE = {
    1: ('Power', 'Spent to start a stage; refills by 1 every 6 minutes up to a cap that grows with Manager level.'),
    2: ('Crystala', 'Basic currency: pays for card, weapon and MOD upgrades, shop goods and cafe upgrades.'),
    3: ('Earth Coin', 'Free premium currency: Recruit (gacha) pulls, shop goods and Power refills.'),
    4: ('Date Stamina', 'Dating points; spent on girl dates (old feature, no use in the offline build).'),
    5: ('General Information', 'Intel item used to start the normal Information/Intel missions (small tower).'),
    6: ('HD Intel', 'High-definition Intel item used to start the HD Intel missions.'),
    7: ('Coffee Coin', 'Cafe currency: buys cafe furniture and cafe shop goods.'),
    8: ('Popularity', 'Cafe popularity points; they level the cafe up (a cafe stat).'),
    9: ('Comfort', 'Cafe comfort points; a cafe stat that raises customer income.'),
    10: ('Processor Badge', 'Got by dismantling character cards; traded in the shop for card items.'),
    11: ('Clan Contribution', 'Clan currency: earned in clan activities and spent in the clan shop.'),
    12: ('Ether Contract', 'Paid premium currency (Android); same uses as Earth Coin. Offline: no purchase path.'),
    13: ('Power', 'Extra Power ("electric power") that sits on top of normal Power; cap 100.'),
    16: ('Merkel Unit', 'Got by dismantling weapons; used to calibrate weapon parts or trade for weapon items.'),
    17: ('Crystala', 'Paid Crystala (counted as Crystala).'),
    18: ('Ether Contract', 'Paid premium currency (iOS); same as money 12.'),
    61: ('RATDIS', 'Encyclopedia (Riki) story currency; unlocks Encyclopedia stories.'),
    95: ('￥ (Yen)', 'Offline build only: yen for the yen shop (backyard exteriors and cosmetics). Not in the stock game.'),
}

GENRE = {
    '1': 'Character card', '2': 'Weapon', '3': 'MOD / rune (client says MOD); runeSkills = skill ids',
    '5': 'Gift item for girls (affection EXP)', '6': 'System/function items (Support Position, Story Unlock, backgrounds)',
    '7': 'Card/weapon upgrade materials (EXP items, skill items, break materials)',
    '8': 'Packs / boxes / selection boxes', '9': 'Special event or consumable items (V-Star, Late Login Card, fans)',
    '10': 'Ionus Battery items (Power refill)', '11': 'Cafe furniture', '12': 'Special mission / girl trial items',
    '13': 'Costume gift items (open a genre 19 costume)', '14': 'Shop purchase items (Earth Coin packs, passes, funds)',
    '15': 'Currency items (turn into money on receipt)', '16': '[INFER] skill/ability cards', '17': '[INFER] story/album items',
    '18': 'Videos / schedule items', '19': 'Costume (outfit); ExtParam1 = girlId, ExtParam2 = model id',
    '20': 'Dress Up VIP cards', '21': 'Canned food (cafe pets)', '22': 'Plush/pet toys', '23': 'Emotes'}

TEXT_TABLES = ('player/moneydef.txt', 'player/playerexp.txt', 'girl/friendliness.txt', 'item/charactercardbreak.txt',
               'map/chapter.txt', 'guide/systemunlock.txt')
NATIVE_TABLES = ('ItemList', 'CharacterCard', 'Weapon', 'Rune')


def clean(s):
    s = re.sub(r'<[^>]+>', '', s or '')
    return s.replace('\n', ' ').strip()


def key(r):
    return '%d-%d-%d-%d' % (r['Genre'], r['Detail'], r['Particular'], r['Level'])


def make_tab(texts):
    def tab(path):
        rows = [l.split('\t') for l in texts[path].splitlines()]
        hdr = rows[2]
        return hdr, [dict(zip(hdr, r)) for r in rows[3:] if r and r[0].strip() != '']
    return tab


def load_sources(a):
    sys.path.insert(0, str(ROOT / 'tools' / 'l2d-viewer'))
    import game_data as g
    setting, lang_bytes = a.setting_bytes, a.lang_bytes
    texts = g.text_tables(setting, set(TEXT_TABLES))
    missing = [t for t in TEXT_TABLES if t not in texts]
    if missing:
        raise SystemExit('setting.u has no text table: %s' % ', '.join(missing))
    lang = g.lang_table(lang_bytes)
    client = str(ROOT / 'release' / 'client')
    sys.path.insert(0, client)
    import asset_tools as w
    w.configure(str(a.apk))
    _, raw, _, _ = w.unity.decode(setting)
    nt = w.typed_tables(raw, set(NATIVE_TABLES))
    return texts, lang, {n: nt[n]['value']['list'] for n in NATIVE_TABLES}


def build(a):
    texts, L, native = load_sources(a)
    tab = make_tab(texts)
    IL, CC, WP, RN = (native[n] for n in NATIVE_TABLES)

    def nm(r):
        text = L.get('item.' + r['DescriptionIndex'])
        return None if not text or text.strip() in ('#N/A', 'N/A') else text  # '#N/A' = no English text

    _, md = tab('player/moneydef.txt')
    item_by_money = collections.defaultdict(list)
    for r in IL:
        if r['Genre'] == 15 and r['ClassName'] == 'ItemNormalCoinAuto':
            item_by_money[int(r['ExtParam2'])].append(r)
    money = {}
    for r in md:
        i = int(r['ID'])
        ui = L.get(r['Name'])
        items_m = item_by_money.get(i, [])
        iname = nm(items_m[0]) if items_m and nm(items_m[0]) else None
        if i in OVERRIDE:
            name, use = OVERRIDE[i]
        else:
            generic = ui in (None, 'Event Token')
            name = iname if (iname and generic) else (ui or iname)
            if not name:
                name = '[no English name] ' + r['DESC']
            d = L.get('item.' + items_m[0]['DescriptionIndex'] + '.desc') if items_m else None
            use = clean(d).split('. ')[0][:160] if d else 'Event currency (spent in an event shop or event mode).'
        money[str(i)] = {'name': name, 'uiKey': r['Name'], 'uiName': ui, 'itemName': iname, 'cnNote': r['DESC'],
                         'max': int(r['MaxValue']), 'use': use}
    # Yen (95) comes from our settings recipe, not the stock table: a stock setting.u lacks the row.
    for i, (name, use) in OVERRIDE.items():
        if str(i) not in money and i == 95:
            money[str(i)] = {'name': name, 'uiKey': None, 'uiName': None, 'itemName': None, 'cnNote': '',
                             'max': 999_999_999, 'use': use}
    for k in ('62', '63'):
        money[k]['name'] = money[k]['itemName']
    money['78']['name'] = 'U-shaped Clip (paid)'
    money['63']['use'] = 'Hairpin item (1 Stylish Clip = 10 U-shaped Clips); spent on hair/cosmetic customization.'
    money['62']['use'] = 'Stylish Clip hairpin item (worth 10 U-shaped Clips); spent on cosmetic customization.'
    money['78']['use'] = 'Paid U-shaped Clips (same item as 63).'

    _, pe = tab('player/playerexp.txt')
    lv = {}
    for r in pe:
        v = list(r.values())
        lv[int(v[0])] = (int(v[1]), int(v[2]), int(v[3]), int(v[4]))
    playerLevel = {
        'label': 'Manager Lv.',
        'labelSource': "lang ui.UI_FundMainKR.LvAward = Reach Manager Lv.%s; ui.UI_LevelInfo.ActitiyLock = Unlocked at Manager Lv.%d; some mission texts say Commander level",
        'maxLevel': 300,
        'expRule': 'save exp = exp gained inside the current level; expToNext[level] is needed to level up; exp is 0 at level 300',
        'expToNext': {str(k): v[0] for k, v in lv.items() if k >= 1},
        'maxPower': {str(k): v[1] for k, v in lv.items() if k >= 1},
        'powerRefillOnLevelUp': {str(k): v[2] for k, v in lv.items() if k >= 1},
        'fightPowerLabel': 'Proficiency (ui.UI_Formation.PowerValue = Proficiency: %d; ui.itemsort.zdl = Prof.)',
        'fightPower': {
            'field': 'players[].fightPower', 'label': 'Proficiency',
            'rule': 'server stores the highest team total over all saved formations and only ever raises it; formula in formation-power-data.ts (maximumFormationPower)',
            'recomputed': 'getOrCreate (player load), markLogin, and after card/weapon/rune upgrade or break and after updateFormation (player-repository.ts:8175, 8244, 8329, 12266-12744); never lowered'},
    }

    _, fr = tab('girl/friendliness.txt')
    gexp = {}
    lexp = {}
    for r in fr:
        l = int(r['Level'])
        gexp[str(l)] = int(r['Exp']) if r['Exp'] else 0
        if r['LinkExp']:
            lexp[str(l)] = int(r['LinkExp'])
    girlNames = {}
    for gid, (short, code) in GIRLS.items():
        girlNames[str(gid)] = {'name': short, 'fullName': L.get('_GirlInfo.%d.GirlName' % gid), 'code': code}
    girlNames['27']['fullName'] = 'Neptune (custom girl, docs/16)'
    girls = {
        'fields': {
            'girlId': 'girl number (see names)',
            'level': 'Affection Lv. (lang ui.itemsort.girllevel = Affection Lv.; ui.UI_GirlLovePop.Level = Affection: Lv.%d)',
            'exp': 'Affection EXP inside the current level (need expToNext[level]; 0 at max level)',
            'modelId': 'outfit/model the girl wears now (card Particular, or costume model id such as 5001, 7001, 8001, 9101)',
            'moodValue': '[INFER] not shown by the client: it reads only girl.Vigor; server sets 100 on create and never changes it',
            'vigor': 'Mood (lang ui.UI_Formation.Mood = Mood); 0-100; falls while working in the cafe, rises while resting; low icon below 10, lowest at 0',
            'flag': '1 = new-girl badge (girlcommon.lua Flag: new girl); 0 normally'},
        'maxLevel': 100, 'linkGirlMaxLevel': 50, 'linkGirlIds': [201, 202, 203, 204],
        'maxMood': 100, 'expToNext': gexp, 'linkExpToNext': lexp, 'names': girlNames}

    _, bt = tab('item/charactercardbreak.txt')
    brk = {}
    for r in bt:
        t = int(r['Type'])
        mx = [int(r['MaxLevel0'])]
        for n in (1, 2, 3):
            v = r.get('MaxLevel%d' % n)
            if v:
                mx.append(int(v))
        brk[t] = mx
    cardsrc = (ROOT / 'server' / 'src' / 'game-data' / 'card-enhancement-data.ts').read_text(encoding='utf-8')
    m = re.search(r'CARD_EXP_TO_NEXT_LEVEL = \[(.*?)\]', cardsrc, re.S)
    cexp = [int(x.replace('_', '')) for x in re.findall(r'[\d_]+', m.group(1))]
    cards = {}
    for r in CC:
        g = r['Detail']
        cards[key(r)] = {'name': nm(r) or '%s card %d' % (girlNames.get(str(g), {}).get('name') or 'Girl %d' % g, r['Particular']), 'girlId': g, 'girl': girlNames.get(str(g), {}).get('name'), 'rarity': r['Rarity'],
                         'breakType': r['BreakType'], 'maxLevelByBreak': brk.get(r['BreakType'], [len(cexp) + 1])}
    cardsBlock = {
        'identity': 'inventory row (genre=1, detail=girlId, particular=card number, templateLevel=table Level) -> key 1-detail-particular-templateLevel',
        'maxEnhanceLevel': len(cexp) + 1, 'enhanceExpToNext': {str(i + 1): v for i, v in enumerate(cexp)},
        'enhanceExpRule': 'enhanceExp = exp inside the current card level; need enhanceExpToNext[enhanceLevel] to level up; the card level cap is maxLevelByBreak[breakLevel]',
        'breakLevel': 'Limit Break count (lang ui.UI_Card.Break = L.Break; Limit Break materials); 0-3; level cap 40/50/60/70 (see maxLevelByBreak)',
        'maxBreakLevel': 3, 'breakTypes': {str(k): v for k, v in brk.items()},
        'cardSkillLevels': 'array, one entry per card skill (4 in the sample); each 1..4',
        'cardSkillMaxLevel': 4, 'templates': cards,
        'cardSkillSlotOrder': ['Tactical', 'Passive1', 'Passive2', 'Resistance'],
        'cardSkillNote': 'cardSkillLevels may be missing = all 1; slots with no skill are ignored; max 4 (card-skill-data.ts:7, :17-19)'}
    weapons = {}
    for r in WP:
        weapons[key(r)] = {'name': nm(r), 'rarity': r['Rarity'], 'detail': r['Detail'],
                           'maxLevelByBreak': [40 + 10 * b for b in range(0, (4 if r['Rarity'] >= 3 else 3) + 1)]}
    runes = {key(r): {'name': nm(r), 'rarity': r['Rarity'], 'breakConfigId': r['BreakConfigID']} for r in RN}
    items = {key(r): {'name': nm(r), 'class': r['ClassName']} for r in IL}
    costumes = {}
    for r in IL:
        if r['Genre'] == 19:
            costumes[key(r)] = {'name': nm(r) or 'Outfit %s' % r['ExtParam2'], 'girlId': int(r['ExtParam1']), 'girl': girlNames.get(r['ExtParam1'], {}).get('name'),
                                'modelId': int(r['ExtParam2'])}

    _, ch = tab('map/chapter.txt')
    chapters = []
    stageInfo = {}
    grp = collections.OrderedDict()
    for r in ch:
        c, i, d = int(r['Chapter']), int(r['Index']), int(r['Difficult'])
        sid = (c << 16) | (i << 8) | d
        part = int(r['Part']) if r['Part'].strip() else 0
        grp.setdefault((c, d, part), []).append(sid)
        stageInfo[str(sid)] = {
            'chapter': c, 'index': i, 'difficulty': d, 'part': part,
            'name': L.get('map.Level%d_%d.name' % (c, i)) or r['name'], 'type': {'1': 'normal', '3': 'boss'}.get(r['Type'], r['Type']),
            'commanderLevelReq': int(r['LevelLimit'] or 0), 'story': r['StoryID'] or None, 'power': int(r['Vigour'] or 0)}
    for (c, d, part), ids in grp.items():
        if c == 100:
            name = 'Oath stages (Fantasy Oath), chapter 100'
        else:
            base = 'ui.chapter.%s.%d' % ('normal' if d == 1 else 'hard', c)
            k = base + (str(part) if part else '')
            name = L.get(k) or L.get(base) or ('Chapter %d' % c)
        if d == 3 and 'Challenge' in name:
            name += ' [difficulty 3: Challenge]'
        chapters.append({'id': '%d-%d-%d' % (c, d, part), 'chapter': c, 'difficulty': d, 'part': part, 'name': name, 'stages': ids})
    stages = {
        'decode': 'levels[].id = (chapter << 16) | (index << 8) | difficulty; 65793 = 0x010101 = chapter 1, stage 1, difficulty 1 (server player-repository.ts:2421 makeLevelId)',
        'star': 'levels[].star = (clearCount << 3) | starMask; starMask = 3 bits, one per stage objective (7 = all three); clearCount > 0 = cleared (player-repository.ts:13915-13947). 15 = cleared once with 3 stars; 23 = cleared twice; 55 = cleared 6 times',
        'clearValue': 15,
        'difficulties': {
            '1': {'zh': '普通', 'english': 'Standard / Normal story'},
            '2': {'zh': '精英', 'english': 'Hard (Command Skills Challenge)'},
            '3': {'zh': '挑战', 'english': 'Challenge'},
            '10': {'english': 'Oath stage (chapter 100 only)'}},
        'difficultyLabelWarning': 'English labels differ by screen: UI_Level.Difficulty1/2/3 = Easy/Standard/Hard, but dropwayregister.lua maps 1/2/3 to Standard/Hard/Challenge. [INFER] the story tabs are Standard and Hard.',
        'chapters': chapters, 'stageInfo': stageInfo,
        'missingFromTable': 'ui.chapter.normal.171/172/181/182 exist in lang (Chapter 17/18, Return / Girl Cafe Gun) but map/chapter.txt (531 rows) has chapters 1-16 and 100 only',
        'storyProgress': {
            'main': 'players[].levels (stage clears). Chapter stars chest task values are rebuilt from levels on load (reconcileChapterStarTaskValues, player-repository.ts:1792).',
            'other': 'phone letters/topics are decided by phone-event conditions (levels, girls, inventory, level, taskValues, cafe, fightPower; phone-event-data.ts:7-25) and stored in players[].phone.letters; girl stories use girl taskValues (group 3/4/7)',
            'clearAllUpTo': 'for every stage id of chapters 1..N with difficulty 1 set star = 15 (clearCount 1, three stars); the client unlock check is SystemUnlock:CheckLevel -> me:GetPlayerLevelData(chapter,index,diff) (systemunlock.lua.txt:73-79)'}}

    _, su = tab('guide/systemunlock.txt')
    unlocks = [{'key': r['Key'], 'name': NAMES.get(r['Key']), 'clearChapter': int(r['Chapter']), 'clearStage': int(r['Index']),
                'difficulty': int(r['Diff']), 'levelId': (int(r['Chapter']) << 16) | (int(r['Index']) << 8) | int(r['Diff'])}
               for r in su if r['Key'].strip() and r['Key'] != 'key']

    return {'_about': 'Name map for a GCG save editor, built by tools/save-tool/save_names.py. English = lang.u text of the game.',
            'money': money, 'playerLevel': playerLevel, 'girls': girls, 'cards': cardsBlock, 'weapons': weapons, 'runes': runes,
            'genres': GENRE, 'items': items, 'stages': stages, 'unlocks': unlocks, 'costumes': costumes}


def read_inputs(a):
    """setting.u and lang.u: --setting / --lang, else assets/ of the APK."""
    with zipfile.ZipFile(a.apk) as z:
        a.setting_bytes = Path(a.setting).read_bytes() if a.setting else z.read('assets/setting.u')
        a.lang_bytes = Path(a.lang).read_bytes() if a.lang else z.read('assets/lang.u')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--apk', required=True, help='your copy of the game APK (GCG-Offline-v0.1.3.apk)')
    ap.add_argument('--setting', help='setting.u to read instead of the one in the APK')
    ap.add_argument('--lang', help='lang.u to read instead of the one in the APK')
    ap.add_argument('--out', default=str(HERE / 'work' / 'names.json'))
    a = ap.parse_args()
    read_inputs(a)
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with contextlib.redirect_stdout(io.StringIO()):  # UnityPy reports its first (unswapped) read of setting.u
        result = build(a)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding='utf-8')
    print('wrote %s (%d bytes)' % (out, out.stat().st_size))


if __name__ == '__main__':
    main()
