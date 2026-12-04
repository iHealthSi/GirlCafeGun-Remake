
--------------------------------------------------------------------------------
-- offline: birthday costumes (patch_birthday_boards.py)
-- A girl's birthday costume (dress shop, LabelIdx 101) follows her yearly birthday board: shown locked (grey price,
-- grey Buy) from the board's opening to her birthday 00:00, on sale from then until the board closes, at the top of
-- the shop; hidden the rest of the year. A bought one stays sold out (LimitType 4, once per account).
-- [shop row Id] = girlId (the PurchaseIBShop rows 1003..1035 named "birthday ..."; girl from server/src/game-data/
-- costume-shop-data.ts). The window is NormalActivityConfig:GetBirthdayBoardWindow (birthday_boards.lua).
--------------------------------------------------------------------------------
IBLogic.tbBirthdayCostumes = {
    [1003] = 7, [1004] = 5, [1006] = 3, [1009] = 9, [1010] = 1, [1012] = 8, [1014] = 11, [1015] = 6,
    [1016] = 14, [1019] = 4, [1022] = 12, [1024] = 10, [1026] = 2, [1028] = 7, [1030] = 5, [1032] = 15,
    [1033] = 3, [1034] = 9, [1035] = 13,
}
-- Sort of a costume inside its window: above every other row (stock Sort is at most 202); newer row first.
IBLogic.BIRTHDAY_COSTUME_SORT = 10000

-- Shop dates are numbers YYYYMMDDHHMM in the server zone (GetDate2Time reads them back with the same os.time).
local function BirthdayCostumeDate(nTime)
    return tonumber(os.date('%Y%m%d%H%M', nTime))
end

-- Moves each birthday costume row to its girl's window around now (once a minute at most). Runs only after login,
-- when os.time and os.date are the server's.
function IBLogic:RedateBirthdayCostumes()
    if not GetIsLogin or not GetIsLogin() or not self.tbGoods then return end
    local tbBoards = NormalActivityConfig and NormalActivityConfig.tbBirthdayBoards
    if not tbBoards or not NormalActivityConfig.GetBirthdayBoardWindow then return end
    local nNow = GetTime()
    local nMinute = math.floor(nNow / 60)
    if self.nBirthdayCostumeMinute == nMinute then return end
    self.nBirthdayCostumeMinute = nMinute
    local tbBoardOfGirl = {}
    for _, tbRow in pairs(tbBoards) do
        tbBoardOfGirl[tbRow[1]] = tbRow
    end
    for nId, nGirlId in pairs(self.tbBirthdayCostumes) do
        local tbInfo = self.tbGoods[nId]
        local tbRow = tbBoardOfGirl[nGirlId]
        if tbInfo and tbRow then
            local nBegin, nEnd, nBirthday = NormalActivityConfig:GetBirthdayBoardWindow(tbRow, nNow)
            if nBegin then
                if not tbInfo.nStockSort then tbInfo.nStockSort = tbInfo.Sort end
                tbInfo.StartTime = BirthdayCostumeDate(nBirthday)
                tbInfo.EndTime = BirthdayCostumeDate(nEnd)
                if nBegin < nBirthday then
                    tbInfo.LockTime = { BirthdayCostumeDate(nBegin), BirthdayCostumeDate(nBirthday) }
                else
                    tbInfo.LockTime = {}
                end
                if nNow >= nBegin and nNow <= nEnd then
                    tbInfo.Sort = self.BIRTHDAY_COSTUME_SORT + nId
                else
                    tbInfo.Sort = tbInfo.nStockSort
                end
            end
        end
    end
end
