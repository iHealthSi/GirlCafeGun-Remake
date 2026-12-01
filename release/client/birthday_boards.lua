
--------------------------------------------------------------------------------
-- offline: birthday boards every year (patch_birthday_boards.py)
-- Each girl's last birthday board (NormalActivity template 6, SodukuActivityBirth.txt) comes back every year
-- around her birthday, with the window length the table gives it. The table dates ended in 2022.
-- [activityId] = { girlId, month, day, beginOffset, endOffset }: seconds from her birthday 00:00, in the
-- server zone (os.time and os.date are shifted to it after login, preload.lua SetTimeGap/OverrideTimeFunc).
-- The server uses the same rows (server/src/game-data/birthday-board-data.ts).
--------------------------------------------------------------------------------
NormalActivityConfig.tbBirthdayBoards = {
    [401] = { 1, 6, 14, -489600, 1310400 },
    [258] = { 2, 12, 28, -403200, 1137600 },
    [277] = { 3, 4, 1, -1353600, 446400 },
    [235] = { 4, 10, 10, -921600, 792000 },
    [271] = { 5, 2, 12, -1440000, 964800 },
    [116] = { 6, 8, 30, -144000, 1051200 },
    [264] = { 7, 1, 18, -1008000, 705600 },
    [208] = { 8, 7, 6, -1267200, 532800 },
    [283] = { 9, 5, 14, -1440000, 360000 },
    [252] = { 10, 12, 2, -936000, 446400 },
    [213] = { 11, 7, 30, 0, 1051200 },
    [242] = { 12, 11, 13, -1008000, 705600 },
    [286] = { 13, 5, 25, -576000, 1224000 },
    [227] = { 14, 9, 12, -259200, 1483200 },
    [274] = { 15, 2, 24, -57600, 1742400 },
}

-- The window that holds nTime, else the next one: begin, end, birthday time.
function NormalActivityConfig:GetBirthdayBoardWindow(tbRow, nTime)
    local nYear = tonumber(os.date('%Y', nTime)) or 0
    for _, nY in ipairs({ nYear - 1, nYear, nYear + 1 }) do
        local nBirthday = os.time({ year = nY, month = tbRow[2], day = tbRow[3], hour = 0, min = 0, sec = 0 })
        if nBirthday and nTime < nBirthday + tbRow[5] then
            return nBirthday + tbRow[4], nBirthday + tbRow[5], nBirthday
        end
    end
end

-- Moves the board's dates to this year's window. Runs only after login, when os.time is the server's.
function NormalActivityConfig:RedateBirthdayBoard(tbConfig)
    local tbRow = tbConfig and self.tbBirthdayBoards[tbConfig.nId]
    if not tbRow or not GetIsLogin or not GetIsLogin() then return end
    local nBegin, nEnd, nBirthday = self:GetBirthdayBoardWindow(tbRow, GetTime())
    if not nBegin then return end
    tbConfig.nShowBeginTime = nBegin
    tbConfig.nBeginTime = nBegin
    tbConfig.nEndTime = nEnd
    tbConfig.nBirthDay = nBirthday
end
