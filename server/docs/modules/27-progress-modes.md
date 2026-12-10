# Progress modes (Free to play, Monthly budget, Whale)

## Status

Server and client recipe, automated tests only (2026-12-10). Not tried in play.
Replaces the free purchases of gcg2#221 (every real-money good free).

## The modes

The player picks one mode per save, once. The patched client
(`release/client/patch_progress_mode.py`) shows a picker on the main screen
while task 42/900 is 0, and the back key does not close it. Only the save
editor (`tools/remake/save_edit.py`) changes the mode later.

| Mode           | Code | Real-money gift packs (PurchaseIBShop Currency -1)                      | PurchaseIB rows (Earth Coins, hair clips, month card)                                |
| -------------- | ---- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Free to play   | 1    | Not sold (20903)                                                        | Not sold (20903)                                                                     |
| Monthly budget | 2    | CNY price in yen, shop limits; ended offers sold too                    | CNY price in yen; month card 30 yen, days add up to 330                              |
| Whale          | 3    | CNY x 10 Earth Coins less the coins inside, which it then does not give | Free; a Type 0 row once a game month; month card once a game month, not while active |

- Rate: 10 Earth Coins per CNY, the plain price of the largest Earth Coin
  pack (PurchaseIB Id 7: 6480 coins for 648 CNY; bonuses not counted).
- Whale: a pack the shop table sells without a limit is once per game month.
- Escort Plan (pack 131, recruit-plan-data.ts): 128 yen or 1280 Earth Coins.
- A save without a mode buys nothing (20903).
- The daily draw mail is retired in every mode. Mails already in a mailbox
  stay.

## Yen (Monthly budget)

Money id 95; the mail item 15-200-1-1 (ItemNormalCoinAuto, added to the client
tables by the recipe) carries it. At login and at the 04:00 mail refresh the
server mails ¥1000 for every pay date due: the day of month of the pick day,
the last day of a shorter month, one mail per missed month, no cap.

## Requests

- LuaCall 9610 `{ nMode }` (1, 2 or 3) -> `{ nRet, nMode }`. nRet 0 = saved;
  2 = the save has another mode already (nMode = that one); 1 = bad request.
  The task values go out before the reply; a new Monthly pick also sends the
  mail list.
- LuaCall 10000 (DoRecharge) as before; errors 20901 not enough yen, 20903
  not in this mode, 20013 not enough Earth Coins, 20075 limit, 20079 level,
  20021 month card.

## Save fields

- `progress = { mode, since, allowanceThrough? }`: `since` is the game day of
  the pick (04:00 UTC+8), `allowanceThrough` the last pay date mailed.
- Task 42/900: the mode code for the client.
- `ibShop.packPeriods`, `ibShop.cycles`, `ibShop.monthlyItems`: as in gcg2#221
  (monthlyItems is written in Whale only, also for the month card, id 1).

## Client price table

`release/client/progress_mode_prices.json` (Whale prices, unsold packs) is
written by `npx tsx scripts/progress-mode-prices.ts` and checked by
`test/progress-mode-prices.test.ts`.

## Code

`game-data/progress-mode-data.ts`, `game-data/progress-mode-prices.ts`,
`game-data/gift-pack-data.ts`, `PlayerRepository.setProgressMode`,
`reconcileProgress`, `buyGiftPack`, `buyFreeIBItem`, `claimIBItemFree`,
`buyRecruitPlan`, gateway LuaCall 9610. Tests: `progress-modes.test.ts`,
`gift-packs.test.ts`, `monthly-ib-items.test.ts`,
`free-purchases-gateway.test.ts`, `progress-mode-prices.test.ts`.
