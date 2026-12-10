"""Build a hash-pinned release client overlay without modifying an APK or device.

Python3.10 is required by the reviewed UnityPy dependencies. Inputs may be
overridden; the baseline identity is deliberately pinned to prevent regression.
"""
from pathlib import Path
import argparse,hashlib,json,sys,zipfile,zlib
ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT/'tools/unity-fix/native/testdeps')]
import patch_lua,patch_native,patch_model,patch_settings,patch_card
import patch_index as indexes
import asset_tools
import manifest_paths
from runtime_asset_guard import validate_assetfile
import patch_tracking
import test_tracking
import patch_crasheye
import test_crasheye
import test_login
import test_card_display
import test_gacha
import test_gamepad
import test_gamepad_menu
import patch_selectors
import patch_prose_punctuation
import patch_text_fixes
import patch_combat_labels
import test_selectors
import test_title
import test_offline_web
import test_offline_links
import test_letter_remind_tap
import test_bounty_multi
import test_no_friend_prompt
import test_club_boss
import test_event_list
import test_birthday_boards
import patch_escort_plan
import test_escort_plan
import test_coop_solo
import test_online_events
import test_dress_labels
import test_data_drill
import test_team_duplicate_guard
import test_girl_trial
import test_guide_teacher
import test_summer_towers
import test_exterior_hints
import test_music_unlock
import test_fight_portraits
import test_team_names
import patch_progress_mode
import patch_stage_talk_placeholders
import patch_weapon_names

SOURCE_SHA='d9da0751b540d05a535dd76704a355110b6d63bcf30d8b876d63f3cfdf7c9b78'
CACHE_SHA='a2012a54d479ef5eed6232374a543b9f31b038146202e27705a19199cacf3f5e'
sha=lambda b:hashlib.sha256(b).hexdigest()

def main():
    # Every check of this build is an assert; python -O would skip them and still write the overlay.
    if not __debug__:sys.exit('Refuse building with python -O: the build checks are asserts')
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--source-apk',type=Path,default=ROOT/'client/GCG-Neptune-Nep-Note-Sequence-Fix-Test.apk')
    ap.add_argument('--source-cache',type=Path,default=ROOT/'client/GCG-Neptune-Nep-Note-Sequence-Fix-Test.cache.zip')
    ap.add_argument('--art',type=Path,default=ROOT/'release/work/card-art/neptune-card-source.jpg')
    ap.add_argument('--output-dir',type=Path,default=ROOT/'release/work/client')
    ap.add_argument('--combat-source-zip',type=Path,required=True,help='Owned full source data ZIP containing files/at/mat.u and files/ui_tx/ui_fight.u')
    ap.add_argument('--combat-donor-obb',type=Path,required=True,help='Owned EN 1.0.9 base OBB; the exact donor members are hash-pinned')
    args=ap.parse_args();out=args.output_dir.resolve()
    assert not (out/'apk-overlay.json').exists() and not (out/'files').exists(),'Refuse overwriting frozen client output'
    assert sha(args.source_apk.read_bytes())==SOURCE_SHA
    assert sha(args.source_cache.read_bytes())==CACHE_SHA
    asset_tools.configure(args.source_apk)
    out.mkdir(parents=True,exist_ok=True);files=out/'files';files.mkdir()
    def write(name,data):
        p=files/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data);assert p.read_bytes()==data;return p
    replacements={};changed={};proofs={}
    with zipfile.ZipFile(args.source_apk) as apk,zipfile.ZipFile(args.source_cache) as cache:
        old_external={n:cache.read(n) for n in cache.namelist()}
        assert len(old_external)==15
        for n,b in old_external.items():
            if n!='version.data':assert apk.read('assets/'+n)==b
        changed['lua.u'],proofs['lua']=patch_lua.build(apk.read('assets/lua.u'))
        proofs['gachaBehavior']=test_gacha.run_bundle(changed['lua.u'])
        proofs['loginBehavior']=test_login.run()
        proofs['cardDisplayBehavior']=test_card_display.run()
        proofs['selectorBehavior']=test_selectors.run()
        proofs['titleBehavior']=test_title.run_bundle(changed['lua.u'])
        proofs['gamepadBehavior']=test_gamepad.run_bundle(changed['lua.u'])
        proofs['gamepadMenuBehavior']=test_gamepad_menu.run_bundle(changed['lua.u'])
        proofs['offlineWebBehavior']=test_offline_web.run_bundle(changed['lua.u'])
        proofs['clubBossBehavior']=test_club_boss.run_bundle(changed['lua.u'])
        proofs['offlineLinksBehavior']=test_offline_links.run_bundle(changed['lua.u'])
        proofs['letterRemindTapBehavior']=test_letter_remind_tap.run_bundle(changed['lua.u'])
        proofs['bountyMultiBehavior']=test_bounty_multi.run_bundle(changed['lua.u'])
        proofs['noFriendPromptBehavior']=test_no_friend_prompt.run_bundle(changed['lua.u'])
        proofs['eventListBehavior']=test_event_list.run_bundle(changed['lua.u'],apk.read('assets/lua.u'),test_event_list.tower_rows(test_event_list.tower_text(apk.read('assets/setting.u'))),apk.read('assets/setting.u'))
        proofs['birthdayBoardsBehavior']=test_birthday_boards.run_bundle(changed['lua.u'])
        proofs['escortPlanBehavior']=test_escort_plan.run_bundle(changed['lua.u'])
        proofs['coopSoloBehavior']=test_coop_solo.run_bundle(changed['lua.u'])
        proofs['onlineEventsBehavior']=test_online_events.run_bundle(changed['lua.u'])
        proofs['dressLabelsBehavior']=test_dress_labels.run_bundle(changed['lua.u'])
        proofs['dataDrillBehavior']=test_data_drill.run_bundle(changed['lua.u'])
        print('Verified release login, title screens, controller layers (fight, menus), offline web, dead links, event list, co-op solo, online events, Data Drill and removed developer Lua',flush=True)
        proofs['teamDuplicateGuardBehavior']=test_team_duplicate_guard.run_bundle(changed['lua.u'])
        proofs['girlTrialBehavior']=test_girl_trial.run_bundle(changed['lua.u'],apk.read('assets/lua.u'),apk.read('assets/setting.u'))
        proofs['exteriorHintsBehavior']=test_exterior_hints.run_bundle(changed['lua.u'])
        proofs['musicUnlockBehavior']=test_music_unlock.run_bundle(changed['lua.u'])
        proofs['fightPortraitsBehavior']=test_fight_portraits.run_bundle(changed['lua.u'])
        proofs['guideTeacherBehavior']=test_guide_teacher.run_bundle(changed['lua.u'])
        proofs['summerTowersBehavior']=test_summer_towers.run_bundle(changed['lua.u'])
        proofs['teamNamesBehavior']=test_team_names.run_bundle(changed['lua.u'])
        changed['setting.u'],plain,proofs['settings']=patch_settings.build(apk.read('assets/setting.u'))
        proofs['coopSoloSettings']=test_coop_solo.check_settings(apk.read('assets/setting.u'),changed['setting.u'])
        proofs['girlTrialSettings']=test_girl_trial.check_settings(apk.read('assets/setting.u'),changed['setting.u'])
        assert proofs['settings']['escortPlan'][patch_escort_plan.PATH]['after']=={'currency':'-2','cost':'1280'}
        proofs['escortPlanServerPrice']=test_escort_plan.server_price()
        changed['lang.u'],proofs['selectorLanguage']=patch_selectors.build_language(apk.read('assets/lang.u'))
        changed['lang.u'],proofs['prosePunctuation']=patch_prose_punctuation.build_language(changed['lang.u'])
        changed['lang.u'],proofs['textFixes']=patch_text_fixes.build_language(changed['lang.u'])
        assert proofs['textFixes']['errorLiteralValuesReplaced']==len(patch_text_fixes.FIXES)
        assert proofs['textFixes']['copiedLinesReplaced']==len(patch_text_fixes.COPIED_LINES)
        # As the phone build: the progress mode texts and yen (gcg2#223), the MESSAGE NOT FOUND placeholders, the PvP weapon names.
        changed['lang.u'],proofs['progressModeLanguage']=patch_progress_mode.build_language(changed['lang.u'])
        changed['lang.u'],talk=patch_stage_talk_placeholders.build_language(changed['lang.u'])
        proofs['stageTalkLanguage']={k:(len(v) if isinstance(v,list) else v) for k,v in talk.items()}
        changed['lang.u'],weapons=patch_weapon_names.build_language(changed['lang.u'])
        proofs['weaponNamesLanguage']={'addedKeys':len(weapons['addedKeys'])}
        replacements['assets/setting_decrypted.u']=write('assets/setting_decrypted.u',plain)
        print('Verified rarity, card layout, lobby schedule, native MagicTb loader',flush=True)
        changed['npc/neptune_roster.u'],proofs['card'],crop=patch_card.build(apk.read('assets/npc/neptune_roster.u'),args.art)
        crop.save(out/'neptune-card-preview.png')
        for name in ('l2d/girl27/l2d01.u','l2d/girl27/l2d9103.u'):
            changed[name],proofs[name]=patch_model.build(apk.read('assets/'+name))
            print('Verified model parameter-only cap: '+name,flush=True)
        for abi in ('arm64-v8a','armeabi-v7a'):
            name='lib/'+abi+'/libil2cpp.so';body,p=patch_native.build(apk.read(name),abi)
            replacements[name]=write(name,body);proofs[name]=p
            print('Verified native developer removal: '+abi,flush=True)
        data,proofs['trackingData']=test_tracking.run_data(apk.read(patch_tracking.DATA))
        replacements[patch_tracking.DATA]=write(patch_tracking.DATA,data)
        print('Verified UAutoSDK listener and Unity analytics off',flush=True)
        proofs['crasheyeBehavior']=test_crasheye.run()
        body,proofs['crasheye']=patch_crasheye.build(apk.read(patch_crasheye.DEX))
        replacements[patch_crasheye.DEX]=write(patch_crasheye.DEX,body)
        print('Verified Crasheye init returns false',flush=True)
        vfx=apk.read('assets/p_skill/neptune_note.u');assert sha(vfx)=='292efa63f877ae354768a974a9191b3387e547855acbe198fc1eec93f1feef8f'
        _,vfx_asset=patch_model.stage.stock.model_objects(vfx)
        proofs['runtimeVfxGuard']=validate_assetfile(vfx_asset)
        paired={name:write('assets/'+name,body) for name,body in changed.items()}
        replacements.update({'assets/'+n:p for n,p in paired.items()})
        with zipfile.ZipFile(args.combat_source_zip) as source_data,zipfile.ZipFile(args.combat_donor_obb) as english_data:
            combat,proofs['combatLabels']=patch_combat_labels.build(
                source_data.read('files/at/mat.u'),
                english_data.read('assets/at/mat1.u'),
                english_data.read('assets/at/mat2.u'),
                source_data.read('files/ui_tx/ui_fight.u'),
                english_data.read('assets/ui_tx/ui_fight.u'))
        assert set(combat)=={'at/mat.u','ui_tx/ui_fight.u'}
        assert not set(combat)&set(paired)
        paired.update({name:write('external/'+name,body) for name,body in combat.items()})
        print('Verified English combat-label textures and combo counter',flush=True)
        indexes.ASSETS={}
        bin_index,proofs['apkBinaryIndex']=indexes.append_binary(apk.read('assets/version.data'),paired)
        json_index,proofs['apkJsonIndex']=indexes.append_json(apk.read('assets/version.zip'),paired)
        external_index,proofs['externalBinaryIndex']=indexes.append_binary(old_external['version.data'],paired)
        card_paths=getattr(patch_card,'ASSET_PATHS',[patch_card.CARD])
        bin_index,proofs['apkCardRoute']=manifest_paths.binary(bin_index,'npc/neptune_roster.u',card_paths)
        json_index,proofs['apkCardJsonRoute']=manifest_paths.compressed(json_index,'npc/neptune_roster.u',card_paths)
        external_index,proofs['externalCardRoute']=manifest_paths.binary(external_index,'npc/neptune_roster.u',card_paths)
        assert all(len(proofs[k]['addedAssetMappings'])==len(card_paths) for k in ('apkCardRoute','apkCardJsonRoute','externalCardRoute'))
        replacements['assets/version.data']=write('assets/version.data',bin_index)
        replacements['assets/version.zip']=write('assets/version.zip',json_index)
        external_paths={**paired,'version.data':write('external/version.data',external_index)}
        # Base-cache edits and the two explicitly checked data-only bundles are
        # merged into the full data set; combat textures are not APK additions.
        assert set(changed)<=set(old_external)
        proofs['preservedBaselineResources']={n:sha(b) for n,b in old_external.items() if n not in set(changed)|{'version.data'}}
        proofs['cubismLibrariesExact']={abi:sha(apk.read('lib/'+abi+'/libLive2DCubismCore.so')) for abi in ('arm64-v8a','armeabi-v7a')}
    def record(p):
        body=p.read_bytes();return {'file':str(p.resolve()),'sha256':sha(body),'bytes':len(body),'crc32':zlib.crc32(body)}
    report={'schemaVersion':1,'sourceApkSha256':SOURCE_SHA,'sourceCacheSha256':CACHE_SHA,
        'account':'gcg-offline-player-v1','httpEndpoint':'http://127.0.0.1:28080','tcpGameplayGateway':31400,
        'apkReplacements':{n:record(p) for n,p in replacements.items()},
        'externalFiles':{n:record(p) for n,p in external_paths.items()},'proofs':proofs,
        'phonePlaytest':'pending','runtimeUnityRenderingClaimed':False}
    (out/'apk-overlay.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
    print(json.dumps({'overlay':str(out/'apk-overlay.json'),'sha256':sha((out/'apk-overlay.json').read_bytes()),'apkReplacements':len(replacements),'externalFiles':len(external_paths)}),flush=True)

if __name__=='__main__':main()
