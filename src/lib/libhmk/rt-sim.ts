// Client-side copy of the firmware's per-key Rapid Trigger state machine
// (libhmk src/matrix.c), used to show whether a key would be registered at
// the distance read back from the keyboard.
import type { HMK_Actuation } from "./actuation"

export type RTDirection = "inactive" | "down" | "up"

export type RTState = {
  dir: RTDirection
  extremum: number
  pressed: boolean
}

export const initialRTState: RTState = {
  dir: "inactive",
  extremum: 0,
  pressed: false,
}

export function stepRT(
  s: RTState,
  distance: number,
  { actuationPoint, rtDown, rtUp, continuous }: HMK_Actuation,
): RTState {
  if (rtDown === 0) {
    return { dir: "inactive", extremum: s.extremum, pressed: distance >= actuationPoint }
  }
  const resetPoint = continuous ? 0 : actuationPoint
  const up = rtUp === 0 ? rtDown : rtUp

  switch (s.dir) {
    case "inactive":
      return distance > actuationPoint
        ? { dir: "down", extremum: distance, pressed: true }
        : s
    case "down":
      if (distance <= resetPoint) return { dir: "inactive", extremum: distance, pressed: false }
      if (distance + up < s.extremum) return { dir: "up", extremum: distance, pressed: false }
      return distance > s.extremum ? { ...s, extremum: distance } : s
    case "up":
      if (distance <= resetPoint) return { dir: "inactive", extremum: distance, pressed: false }
      if (s.extremum + rtDown < distance) return { dir: "down", extremum: distance, pressed: true }
      return distance < s.extremum ? { ...s, extremum: distance } : s
  }
}

// The distance at which the key changes state next (null: none, e.g. it is
// already at the bottom and nothing deeper would change it).
export function nextThreshold(
  s: RTState,
  { actuationPoint, rtDown, rtUp, continuous }: HMK_Actuation,
): { release: number | null; press: number | null } {
  if (rtDown === 0 || s.dir === "inactive") {
    return s.pressed
      ? { release: actuationPoint, press: null }
      : { release: null, press: actuationPoint }
  }
  const resetPoint = continuous ? 0 : actuationPoint
  const up = rtUp === 0 ? rtDown : rtUp
  if (s.dir === "down") {
    return { release: Math.max(resetPoint, s.extremum - up), press: null }
  }
  return { release: resetPoint, press: Math.min(255, s.extremum + rtDown) }
}
