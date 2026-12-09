# Free purchases (gift packs, currency packs, cycle gifts)

## Status

Server side only, automated tests only. Not tried on a phone. The client part
(`release/client`) is a separate change.

Model ported from the sssj-new project (`LocalPurchaseService.cs`, MIT,
(c) 2025 luoxiadesu): every product that the original sold for real money is
free here, and the shop rules still hold. This replaces the retired yen wallet
(money id 95).

## Requests

All go through `LuaCall` 10000 (DoRecharge), tbParam `{ Type, Id }`. The reply
is the same call with `tbParam { Type, Id, Error, tbItem }`. The pushes (money,
items, task values) go out before the reply.

| Type | Row                                 | Source table                 | Rule                                                                                                         |
| ---- | ----------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 1    | Currency -1, no EndTime             | `shop/purchaseibshop.txt`    | Gift pack: level, LimitType and LimitTimes with day, week and month resets. Reply `tbItem` = the opened box. |
| 1    | a gift pack that sells a cycle      | `activity/cyclegiftlist.txt` | Pays the Day 0 award, starts the cycle. Refused (20075) while it is active.                                  |
| 2    | Type 0, not hidden (rows 2-7, 9-16) | `shop/purchaseib.txt`        | Free once per game month. Reply `tbItem` = main award plus bonus.                                            |
| 2    | row 1 (month card)                  |                              | Unchanged: free, refused while a card is active (20021).                                                     |

Errors: 20074 unknown row or a pack this server cannot grant (stock text),
20075 limit reached, 20079 level too low.

## Save fields

- `ibShop.packPeriods[packId]`: the day, week or month key of the pack's count.
  The old field `ibShop.yenPeriods` is moved here at login.
- `ibShop.cycles[cycleId] = { start, sent }`: day number of the purchase and
  days mailed. The day number is `floor((unixSeconds + 4 * 3600) / 86400)`, so
  the day flips at 04:00 UTC+8.
- `ibShop.monthlyItems[itemId]`: the game month `yyyy-MM` of the last claim.

## Task values

- Group 42, id `10000 + packId`: gift pack count (as before).
- Group 42, id `itemId`: lifetime count of a currency pack. The client shows
  the first-purchase bonus from it.
- Group 42, id `1000 + itemId`: game month of the last claim as a number,
  `yyyyMM` (for example 202612). The client compares it with the current month.
- Group 89, id `cycleId`: bits 0-15 the last day mailed, bits 16-30 the active
  count (`1 << 16` while days are still to come). Written at purchase and at
  login.

## Cycle gifts

At login, each active cycle mails every due day (`sent < Day <= today - start`):
one mail per day, title "Cycle Gift: Day N", sender "Cafe Staff", attachments =
the row's AwardList. The cycle ends after its last day.

## Retired yen wallet

At login the server removes money id 95, unclaimed mail attachments
`[15,200,1,1,n]` (a mail that held nothing else is deleted) and keeps the
`deliveredCampaigns` entries. The client no longer has MoneyDef 95 or item
15-200-1-1.

## Code

`game-data/gift-pack-data.ts`, `game-data/cycle-gift-data.ts`,
`game-data/ib-shop-data.ts` (`FreeIBItemCatalog`),
`PlayerRepository.buyGiftPack`, `buyFreeIBItem`, `reconcileCycleGifts`,
`removeRetiredYen`, gateway DoRecharge branches. Tests: `gift-packs.test.ts`,
`monthly-ib-items.test.ts`, `free-purchases-gateway.test.ts`.
