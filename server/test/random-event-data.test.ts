import { describe, expect, it } from "vitest";

import * as randomEvent from "../src/game-data/random-event-data.js";

// Runbook L-07 (2026-11-30, Alex: build girl random events): the café random
// event (RandomEvent.lua). LuaCall 170 asks for an event, the reply's
// random_event_ID = {ID, Type, Detail, Plot, GDPLN} (randomevent.lua:71-80,
// 123-188, 290, 344); 171 completes it. Rows: girl/randomevent.txt of the
// 0.1.3 setting.u (132 rows, girls 1-12, Award [kind, amount]: 1 diamonds,
// 2 gold, 3 affection).

const seq = (...values: number[]) => {
  let index = 0;
  return () => values[index++ % values.length]!;
};

describe("random event data", () => {
  it("holds the 132 rows of girl/randomevent.txt", () => {
    expect(randomEvent.RANDOM_EVENT_ROWS).toHaveLength(132);
    expect(randomEvent.randomEventRow(1)).toEqual({
      id: 1,
      girlId: 1,
      talkIndex: 2,
      kind: 3,
      amount: 200,
      probability: 860,
    });
    expect(randomEvent.randomEventRow(40)).toEqual({
      id: 40,
      girlId: 4,
      talkIndex: 11,
      kind: 1,
      amount: 50,
      probability: 700,
    });
    expect(randomEvent.randomEventRow(133)).toBeUndefined();
    expect(randomEvent.LUA_COMMAND_RANDOM_EVENT_COMPLETE).toBe(171);
    expect(randomEvent.RANDOM_EVENT_COOLDOWN_MS).toBe(30 * 60_000);
  });

  it("pays diamonds, gold, or the girl's gift item for an affection row", () => {
    const row = (id: number) => randomEvent.randomEventRow(id)!;
    expect(randomEvent.randomEventAward(row(40))).toEqual([15, 2, 1, 1, 50]);
    expect(randomEvent.randomEventAward(row(2))).toEqual([15, 1, 1, 1, 2500]);
    expect(randomEvent.randomEventAward(row(1))).toEqual([5, 1, 1, 2, 1]);
    expect(randomEvent.randomEventAward(row(132))).toEqual([5, 1, 12, 2, 1]);
  });

  it("builds the client's event object with the girl's line cartoon", () => {
    expect(randomEvent.randomEventMessage(randomEvent.randomEventRow(40)!)).toEqual({
      ID: 40,
      Type: 1,
      Detail: 4,
      Plot: "girl04/girl04_line11",
      GDPLN: "15-2-1-1-50",
    });
    expect(randomEvent.randomEventPlot(randomEvent.randomEventRow(1)!)).toBe(
      "girl01/girl01_line02",
    );
  });

  it("picks an owned girl with rows, then a row by Probability", () => {
    // Owned girls with rows, sorted: [2, 7, 9] (13 and 27 have none).
    // random 0.5 -> girl 7; second random 0 -> girl 7's first row.
    const first = randomEvent.pickRandomEvent([9, 13, 7, 2, 27], seq(0.5, 0));
    expect(first?.girlId).toBe(7);
    expect(first?.id).toBe(
      randomEvent.RANDOM_EVENT_ROWS.find(({ girlId }) => girlId === 7)!.id,
    );
    // The last weight unit of girl 2 -> her last row.
    const last = randomEvent.pickRandomEvent([2], seq(0, 0.999_999));
    const girl2 = randomEvent.RANDOM_EVENT_ROWS.filter(({ girlId }) => girlId === 2);
    expect(last?.id).toBe(girl2[girl2.length - 1]!.id);
    expect(randomEvent.pickRandomEvent([13, 27], Math.random)).toBeNull();
    expect(randomEvent.pickRandomEvent([], Math.random)).toBeNull();
  });
});
