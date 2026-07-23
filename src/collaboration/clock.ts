import type { DeviceId, LogicalStamp } from "./model";

export const initialStamp = (deviceId: DeviceId, wallTime = 0): LogicalStamp => ({
  wallTime,
  counter: 0,
  deviceId
});

/** Advance locally even when the operating-system clock moves backwards. */
export function tickStamp(local: LogicalStamp, observedWallTime: number): LogicalStamp {
  if (observedWallTime > local.wallTime) {
    return { wallTime: observedWallTime, counter: 0, deviceId: local.deviceId };
  }
  return { wallTime: local.wallTime, counter: local.counter + 1, deviceId: local.deviceId };
}

/** Standard HLC receive step; output always belongs to the local device. */
export function mergeStamp(local: LogicalStamp, remote: LogicalStamp, observedWallTime: number): LogicalStamp {
  const wallTime = Math.max(local.wallTime, remote.wallTime, observedWallTime);
  let counter = 0;
  if (wallTime === local.wallTime && wallTime === remote.wallTime) {
    counter = Math.max(local.counter, remote.counter) + 1;
  } else if (wallTime === local.wallTime) {
    counter = local.counter + 1;
  } else if (wallTime === remote.wallTime) {
    counter = remote.counter + 1;
  }
  return { wallTime, counter, deviceId: local.deviceId };
}

export function compareStamps(a: LogicalStamp, b: LogicalStamp): number {
  if (a.wallTime !== b.wallTime) return a.wallTime - b.wallTime;
  if (a.counter !== b.counter) return a.counter - b.counter;
  return a.deviceId.localeCompare(b.deviceId);
}

export const clockIsWithinFutureSkew = (
  stamp: LogicalStamp,
  receivedAt: number,
  maxFutureSkewMs = 5 * 60 * 1000
): boolean => stamp.wallTime <= receivedAt + maxFutureSkewMs;
