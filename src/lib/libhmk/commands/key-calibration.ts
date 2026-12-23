/*
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free Software
 * Foundation, either version 3 of the License, or (at your option) any later
 * version.
 */

// Mag Split LP firmware extension: per-key calibration (rest / bottom-out ADC).

import { DataViewReader } from "$lib/data-view-reader"
import type { Commander } from "$lib/keyboard/commander"
import { HMK_Command } from "."

export type HMK_KeyCalibration = { restValue: number; bottomOutValue: number }

const KEY_CALIBRATION_MAX_ENTRIES = 15
// Stock libhmk answers unknown commands with COMMAND_UNKNOWN, which the
// commander ignores, so an unsupported firmware shows up as a timeout.
const PROBE_TIMEOUT = 800

export async function getKeyCalibration(
  commander: Commander,
  numKeys: number,
): Promise<HMK_KeyCalibration[]> {
  const ret: HMK_KeyCalibration[] = []
  for (let i = 0; i < numKeys; i += KEY_CALIBRATION_MAX_ENTRIES) {
    const reader = new DataViewReader(
      await commander.sendCommand({
        command: HMK_Command.GET_KEY_CALIBRATION,
        payload: [i],
        timeout: PROBE_TIMEOUT,
      }),
    )
    for (let j = 0; j < KEY_CALIBRATION_MAX_ENTRIES && i + j < numKeys; j++) {
      ret.push({ restValue: reader.uint16(), bottomOutValue: reader.uint16() })
    }
  }
  return ret
}

export type CalibrateKeysParams = {
  keys: number[]
  rest: boolean
  bottom: boolean
}

export async function calibrateKeys(
  commander: Commander,
  numKeys: number,
  { keys, rest, bottom }: CalibrateKeysParams,
) {
  const bitmap = Array(Math.ceil(numKeys / 8)).fill(0)
  for (const k of keys) bitmap[k >> 3] |= 1 << (k & 7)
  await commander.sendCommand({
    command: HMK_Command.CALIBRATE_KEYS,
    payload: [(rest ? 1 : 0) | (bottom ? 2 : 0), ...bitmap],
  })
}
