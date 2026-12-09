"""Event records of the event list (event_list.lua M.RecordOf, M.RequestRecords, M.Record, M.Tap).

BuffTowerLogic and CoopClientEvent keep one task record for all the events of their family, and those events number
their stages from 1, so a clear in Merit Upgrade showed as a clear in every Happy Challenge. The server keeps a
record per event (server/src/game-data/event-records-data.ts, LuaCall 9606).

Checks: the stage part of a Challenge or an armed survey counts only that event's record from the 9606 reply, and
none before the reply; a tap on such an event sends 9606 with its family and id and opens the event only after the
reply; the hubs with a Challenge row of their own select that row; other families open at once.
Mocked: LuaCall (records the calls, replies by hand), the level tables, the stock open (M.TapOpen's callees).
Command: python test_event_records.py
"""
from pathlib import Path

from lupa.lua53 import LuaRuntime

SCENARIO = r'''
SENT = {}
LuaCall = { tbCMD = {}, CallServer = function(self, cmd, p) SENT[#SENT + 1] = { cmd = cmd, p = p } end }
MissionManager = { GetOtherAchieve = function() return nil end }
local function levels(n)
  local out = {}
  for id = 1, n do
    out[id] = {}
    for diff = 1, 3 do out[id][diff] = { LevelType = 0 } end
  end
  return out
end
BuffTowerLogic = { nTask_LevelPass = 5100, tbChallengeLevelConfig = { [2] = levels(5), [4] = levels(5) } }
CoopClientEvent = { nTask_PassLevel = 10, tbAllLevelConfig = { [3] = { [1] = { LevelType = 2 }, [2] = { LevelType = 0 },
  [3] = { LevelType = 0 } }, [1] = { [1] = { LevelType = 0 }, [2] = { LevelType = 0 } } } }
local function family(key) for _, f in ipairs(EventList.FAMILIES) do if f.key == key then return f end end end
local function entry(kind, id)
  return { Kind = kind, Key = id, Id = id, Family = { rows = function() return { [id] = { Id = id } } end, key = kind } }
end
local out = {}
local function stages(e) local p = EventList.Completion(e); return p.stages.done .. '/' .. p.stages.total end

out[#out + 1] = 'beforeReply=' .. stages(entry('buff', 4))
-- the page asks for every record
EventList.RequestRecords({}, nil)
local reply = { nRet = 0, tbRecords = {
  buff = { ['2'] = { ['5101'] = 1, ['5102'] = 1, ['5103'] = 3, ['5104'] = 1, ['5105'] = 1, ['5008'] = 280 }, ['4'] = {} },
  coop = { ['3'] = { ['11'] = 1, ['12'] = 1 } } } }
LuaCall.tbCMD[9606](9606, reply)
out[#out + 1] = 'merit=' .. stages(entry('buff', 2))
out[#out + 1] = 'happy=' .. stages(entry('buff', 4))
out[#out + 1] = 'survey3=' .. stages(entry('coop', 3))
out[#out + 1] = 'survey1=' .. stages(entry('coop', 1))

-- a tap selects the record first and opens after the reply
local opened = {}
EventList.Locked = function() return false end
EventList.TapOpen = function(e) opened[#opened + 1] = e.Kind .. ':' .. tostring(e.Key) end
SENT = {}
EventList.Tap(entry('buff', 4))
out[#out + 1] = 'sent=' .. #SENT .. ':' .. SENT[1].cmd .. ':' .. SENT[1].p.sFamily .. ':' .. SENT[1].p.nId
out[#out + 1] = 'openedBeforeReply=' .. #opened
LuaCall.tbCMD[9606](9606, { nRet = 0, sFamily = 'buff', nId = 4, tbRecords = reply.tbRecords })
out[#out + 1] = 'opened=' .. table.concat(opened, ',')
-- a hub with its own Challenge row selects that row; an event of another family opens at once
SENT = {}
local music = { Kind = 'music', Key = 'all', Id = 0, Family = family('music') }
EventList.Tap(music)
out[#out + 1] = 'music=' .. SENT[1].p.sFamily .. ':' .. SENT[1].p.nId
LuaCall.tbCMD[9606](9606, reply)
SENT = {}
EventList.Tap(entry('mix', 1))
out[#out + 1] = 'mix=' .. #SENT .. ':' .. table.concat(opened, ',')
return table.concat(out, '\n')
'''


def run(module_source):
    lua = LuaRuntime()
    lua.execute(module_source[module_source.index('-- Event list page (release recipe'):])
    result = dict(line.split('=', 1) for line in lua.execute(SCENARIO).split('\n'))
    assert result['beforeReply'] == '0/0', result
    # Merit Upgrade: stages 1-5 Normal and stage 3 Hard of 15; Happy Challenge: nothing.
    assert result['merit'] == '6/15', result
    assert result['happy'] == '0/15', result
    # armed survey 3: stage 1 is a story; 2 cleared of 2 fights. Survey 1 has no record: 0 of 2.
    assert result['survey3'] == '1/2', result
    assert result['survey1'] == '0/2', result
    assert result['sent'] == '1:9606:buff:4', result
    assert result['openedBeforeReply'] == '0', result
    assert result['opened'] == 'buff:4', result
    assert result['music'] == 'buff:1', result
    assert result['mix'] == '0:buff:4,music:all,mix:1', result
    return result


def main():
    print(run(Path(__file__).with_name('event_list.lua').read_text(encoding='utf8')))


if __name__ == '__main__':
    main()
