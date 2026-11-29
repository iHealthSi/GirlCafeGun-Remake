"""Hide the "Send friend request?" panel of the stage result screen (UI_MissionSuccess).

After a stage fought with a Support helper, stock UI_MissionSuccess:ShowAddFriendPanel shows the helper with a
"+" button that sends LuaCall.Friend_Add. The offline helpers are not players, so a friend request can never
be accepted: the panel is noise. This recipe makes ShowAddFriendPanel return at once. Panel/FriendMessage then
stays as the prefab has it (inactive), and no Friend_Add call is sent.
"""

LUA_NAMES = {'UI_MissionSuccess.lua'}

HEAD_OLD = 'function tbClass:ShowAddFriendPanel()\n'
HEAD_NEW = HEAD_OLD + '    do return end -- offline: helpers cannot be friends\n'


def replace_one(text, old, new):
    assert text.count(old) == 1, old[:120]
    return text.replace(old, new)


def lua_script(name, source):
    assert name in LUA_NAMES, name
    text = source.decode('utf8').replace('\r\n', '\n')
    text = replace_one(text, HEAD_OLD, HEAD_NEW)
    return text.encode('utf8')
