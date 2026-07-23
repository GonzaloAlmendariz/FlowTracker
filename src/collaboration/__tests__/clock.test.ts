import { describe, expect, it } from "vitest";
import { compareStamps, initialStamp, mergeStamp, tickStamp } from "../clock";

describe("hybrid logical clock", () => {
  it("stays monotonic when the operating-system clock moves backwards", () => {
    const first = tickStamp(initialStamp("device-a", 1_000), 900);
    const second = tickStamp(first, 800);
    expect(first).toEqual({ wallTime: 1_000, counter: 1, deviceId: "device-a" });
    expect(second).toEqual({ wallTime: 1_000, counter: 2, deviceId: "device-a" });
    expect(compareStamps(first, second)).toBeLessThan(0);
  });

  it("advances beyond a received remote stamp deterministically", () => {
    const local = { wallTime: 1_000, counter: 2, deviceId: "device-a" };
    const remote = { wallTime: 1_100, counter: 4, deviceId: "device-b" };
    expect(mergeStamp(local, remote, 1_050)).toEqual({ wallTime: 1_100, counter: 5, deviceId: "device-a" });
  });
});
