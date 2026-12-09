"""Checks patch_free_purchase.py on the files of a published APK (lang.u, lua.u).

  python test_free_purchase.py <release APK> [<extra dir with a yen-built setting.u and lang.u>]

The recipe anchors were checked on GCG-Offline-v0.1.3.apk; this repository's pinned client APK is
not public, so run it on the APK you build from. Checks:
- every hook applies once and the result compiles, alone and after the recipes that patch the same
  files earlier in the build (patch_birthday_boards: IBLogic.lua, patch_cosmetic_shop: UI_GiftBoxTips.lua);
- IBLogic:FreeMonthKey flips at 04:00 UTC+8 on the 1st, and FreeMonthClaimed reads task 42/(1000 + id)
  only for Type 0 rows;
- the month task base equals the server's IB_ITEM_MONTH_TASK_BASE;
- the lang key is appended;
- setting.u: a stock one passes unchanged; with an extra dir, the yen rows and the yen lang keys go.
"""
import re
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import asset_tools as w  # noqa: E402
import patch_free_purchase as recipe  # noqa: E402

SERVER = Path(__file__).resolve().parents[2] / 'server/src/game-data/ib-shop-data.ts'

HARNESS = '''
IBLogic = {GROUP = 42, TYPE_IBSHOP = 1, TYPE_IBITEM = 2, IBSHOP_TASKID = 10000}
tasks = {}
me = {}
function me:GetTaskValue(group, id) return tasks[group * 65536 + id] or 0 end
function IBLogic:GetIBTask(nId, nShopType)
	if nShopType == self.TYPE_IBSHOP then return me:GetTaskValue(self.GROUP, nId + self.IBSHOP_TASKID) end
	return me:GetTaskValue(self.GROUP, nId)
end
now = 0
function GetTime() return now end
'''

SCENARIO = '''
local out = {}
-- 2026-12-01 04:00 UTC+8 = 2026-11-30 20:00 UTC = 1796068800
now = 1796068800 - 1
out[#out + 1] = IBLogic:FreeMonthKey()
now = 1796068800
out[#out + 1] = IBLogic:FreeMonthKey()
tasks[42 * 65536 + 1000 + 3] = 202612
out[#out + 1] = tostring(IBLogic:FreeMonthClaimed({Id = 3, Type = 0}))
out[#out + 1] = tostring(IBLogic:FreeMonthClaimed({Id = 3, Type = 1}))
out[#out + 1] = tostring(IBLogic:FreeMonthClaimed({Id = 4, Type = 0}))
now = 1796068800 - 1
out[#out + 1] = tostring(IBLogic:FreeMonthClaimed({Id = 3, Type = 0}))
return table.concat(out, ',')
'''


def lua_scripts(source, names):
    meta, raw, _, _ = w.decode(source)
    _, objects = w.serialized_objects(raw)
    return {o['name']: raw[o['script_start']:o['script_start'] + o['script_length']]
            for o in objects if o.get('name') in names}


def server_base():
    text = SERVER.read_text(encoding='utf8')
    found = re.search(r'export const IB_ITEM_MONTH_TASK_BASE = (\d+);', text)
    assert found, 'IB_ITEM_MONTH_TASK_BASE missing in %s' % SERVER
    return int(found.group(1))


def run(apk, extra=None):
    from lupa.lua53 import LuaRuntime
    import patch_birthday_boards
    import patch_cosmetic_shop
    z = zipfile.ZipFile(apk)
    w.configure(apk)
    _, texts = recipe.build_language(z.read('assets/lang.u'))
    earlier = {'IBLogic.lua': patch_birthday_boards, 'UI_GiftBoxTips.lua': patch_cosmetic_shop}
    scripts = lua_scripts(z.read('assets/lua.u'), recipe.LUA_NAMES)
    assert set(scripts) == recipe.LUA_NAMES, sorted(scripts)
    chained = []
    for name, data in sorted(scripts.items()):
        variants = [data]
        if name in earlier:
            variants.append(earlier[name].lua_script(name, data))
            chained.append(name)
        for source in variants:
            out = recipe.lua_script(name, source).decode('utf8')
            LuaRuntime().execute('assert(load(...))', out)
            assert out.count('gcg2 offline') >= 1, name
    ib = recipe.lua_script('IBLogic.lua', scripts['IBLogic.lua']).decode('utf8').replace('\r\n', '\n')
    for part in (recipe.IBLOGIC_NEW, recipe.IBLOGIC_ITEM_NEW, recipe.IBLOGIC_MONTH_NEW, recipe.IBLOGIC_FUNCTIONS):
        assert part in ib
    lua = LuaRuntime()
    lua.execute(HARNESS)
    lua.execute(recipe.IBLOGIC_FUNCTIONS)
    result = lua.execute(SCENARIO)
    assert result == '202611,202612,true,false,false,false', result
    assert server_base() == recipe.IB_ITEM_MONTH_TASK_BASE
    stock_settings = z.read('assets/setting.u')
    same, settings = recipe.build(stock_settings)
    assert same == stock_settings and settings['onlyChangedObjectIds'] == [], settings
    out = {'lang': texts, 'luaCompiles': sorted(scripts), 'chainedAfterEarlierRecipes': chained,
           'monthKey': result, 'stockSettingsUnchanged': True}
    if extra:
        # A release extra dir (setting.u, lang.u) built with patch_yen.py: the yen rows and keys go.
        built, removed = recipe.build((Path(extra) / 'setting.u').read_bytes())
        assert removed['moneyDefRowRemoved'] and removed['itemRowRemoved'], removed
        again, proof = recipe.build(built)
        assert again == built and proof['onlyChangedObjectIds'] == []
        _, lang = recipe.build_language((Path(extra) / 'lang.u').read_bytes())
        assert sorted(lang['droppedKeys']) == sorted(recipe.YEN_KEYS), lang
        out['extra'] = {'settings': removed, 'lang': lang}
    return out


if __name__ == '__main__':
    print(run(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None))
