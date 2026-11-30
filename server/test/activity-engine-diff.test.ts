import { describe, expect, it } from "vitest";

import {
  ActivityEngine,
  ActivityRegistry,
  type ActivityHandler,
  type ActivityPlayerState,
} from "../src/activities/activity-engine.js";
import type { DomainEvent } from "../src/activities/domain-events.js";

// Runbook P-02 (2026-11-30): the engine's change list and event order, pinned
// before the diff and the queue drain were rewritten without Set/shift.

const cleared = (chapter: number): DomainEvent => ({
  type: "level.cleared",
  chapter,
  index: 1,
  difficulty: 1,
  stars: 7,
  firstClear: true,
});

function engineWith(handler: ActivityHandler<ActivityPlayerState>) {
  return new ActivityEngine(new ActivityRegistry([handler]));
}

describe("ActivityEngine change list", () => {
  it("lists changed, added and removed numeric ids once each, in ascending order", () => {
    const player: ActivityPlayerState = {
      taskValues: { "10": 1, "2": 5, "1000": 7, "300": 3, name: 1, "4.5": 1 },
    };
    const engine = engineWith({
      id: "edit",
      revision: 1,
      subscriptions: ["level.cleared"],
      onEvent(target) {
        target.taskValues["1000"] = 8; // changed
        target.taskValues["2"] = 5; // same value: not a change
        delete target.taskValues["300"]; // removed
        target.taskValues["65537"] = 1; // added
        target.taskValues["10"] = 2; // changed
        target.taskValues["name"] = 2; // not a safe integer id
        target.taskValues["4.5"] = 2; // not a safe integer id
      },
    });
    const result = engine.dispatch(player, [cleared(1)], 0);
    expect(result).toEqual({
      changedTaskIds: [10, 300, 1000, 65537],
      handledEvents: 1,
    });
  });

  it("returns no ids when nothing changed, for dispatch and reconcile", () => {
    const player: ActivityPlayerState = { taskValues: { "1": 1, "2": 2 } };
    const engine = engineWith({
      id: "noop",
      revision: 1,
      subscriptions: ["level.cleared"],
      reconcile() {},
      onEvent(target) {
        target.taskValues["1"] = 1;
      },
    });
    expect(engine.dispatch(player, [cleared(1), cleared(2)], 0)).toEqual({
      changedTaskIds: [],
      handledEvents: 2,
    });
    expect(engine.reconcile(player, 0)).toEqual({
      changedTaskIds: [],
      handledEvents: 0,
    });
  });

  it("handles emitted events after the queued ones, first in first out", () => {
    const seen: number[] = [];
    const player: ActivityPlayerState = { taskValues: {} };
    const engine = engineWith({
      id: "cascade",
      revision: 1,
      subscriptions: ["level.cleared"],
      reconcile(_target, context) {
        context.emit(cleared(100));
      },
      onEvent(target, event, context) {
        if (event.type !== "level.cleared") return;
        seen.push(event.chapter);
        target.taskValues[String(event.chapter)] = 1;
        if (event.chapter < 3) context.emit(cleared(event.chapter + 10));
      },
    });
    const result = engine.dispatch(player, [cleared(1), cleared(2), cleared(3)], 0);
    expect(seen).toEqual([1, 2, 3, 11, 12]);
    expect(result).toEqual({ changedTaskIds: [1, 2, 3, 11, 12], handledEvents: 5 });
    expect(engine.reconcile(player, 0)).toEqual({
      changedTaskIds: [100],
      handledEvents: 1,
    });
  });

  it("stops a runaway cascade after 256 events", () => {
    const player: ActivityPlayerState = { taskValues: {} };
    const engine = engineWith({
      id: "loop",
      revision: 1,
      subscriptions: ["level.cleared"],
      onEvent(_target, _event, context) {
        context.emit(cleared(1));
      },
    });
    expect(() => engine.dispatch(player, [cleared(1)], 0)).toThrow(
      "Activity event cascade exceeded 256 events",
    );
  });
});
