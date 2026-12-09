import { expect, it } from "vitest";

import { encodeLoadingMapId } from "../src/servers/pvp-fight-server.js";

it("encodes a map id as a little-endian u32", () => {
  expect(encodeLoadingMapId(0x01020304)?.toString("hex")).toBe("04030201");
  expect(encodeLoadingMapId(0)?.toString("hex")).toBe("00000000");
  expect(encodeLoadingMapId(0xffffffff)?.toString("hex")).toBe("ffffffff");
});

it("drops a map id that does not fit a u32", () => {
  expect(encodeLoadingMapId(0x100000000)).toBeNull();
  expect(encodeLoadingMapId(-1)).toBeNull();
  expect(encodeLoadingMapId(1.5)).toBeNull();
  expect(encodeLoadingMapId(Number.NaN)).toBeNull();
});
