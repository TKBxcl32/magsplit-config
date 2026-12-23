/*
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free Software
 * Foundation, either version 3 of the License, or (at your option) any later
 * version.
 */

// Mag Split LP firmware extension: trackball (PMW3610) settings, stored on the
// keyboard (eeconfig v1.7 `pointing`).

import { DataViewReader } from "$lib/data-view-reader"
import type { Commander } from "$lib/keyboard/commander"
import { HMK_Command } from "."

export const POINTING_CPI_MIN = 200
export const POINTING_CPI_MAX = 3200
export const POINTING_CPI_STEP = 200
// scroll_layer value meaning "no scroll layer" (any value >= numLayers)
export const POINTING_NO_SCROLL_LAYER = 255
// auto_layer value meaning "off" (layer 0 is the base layer)
export const POINTING_AUTO_LAYER_OFF = 0
// firmware stores the auto layer times in these units (one byte each)
export const AUTO_LAYER_DELAY_UNIT_MS = 10
export const AUTO_LAYER_TIMEOUT_UNIT_MS = 20
export const AUTO_LAYER_DELAY_MAX_MS = 255 * AUTO_LAYER_DELAY_UNIT_MS
export const AUTO_LAYER_TIMEOUT_MAX_MS = 255 * AUTO_LAYER_TIMEOUT_UNIT_MS
// used when the auto layer is first enabled on a config that has 0 stored
export const AUTO_LAYER_DEFAULT_TIMEOUT_MS = 1000

export type HMK_Pointing = {
  cpi: number
  swapXY: boolean
  invertX: boolean
  invertY: boolean
  invertScroll: boolean
  scrollDivisor: number
  scrollLayer: number
  /** 0 = off */
  autoLayer: number
  /** ball must keep moving this long before the auto layer turns on */
  autoLayerDelayMs: number
  /** the auto layer turns off this long after the ball stops */
  autoLayerTimeoutMs: number
}

// Firmware without the extension answers COMMAND_UNKNOWN (ignored by the
// commander), so it shows up as a timeout.
const PROBE_TIMEOUT = 800

/** null: this half has no trackball (or the firmware predates the feature) */
export async function getPointing(
  commander: Commander,
): Promise<HMK_Pointing | null> {
  let view: DataView
  try {
    view = await commander.sendCommand({
      command: HMK_Command.GET_POINTING,
      timeout: PROBE_TIMEOUT,
    })
  } catch {
    return null
  }
  const reader = new DataViewReader(view)
  const present = reader.uint8() !== 0
  const cpi = reader.uint16()
  const flags = reader.uint8()
  const scrollDivisor = reader.uint8()
  const scrollLayer = reader.uint8()
  const autoLayer = reader.uint8()
  const autoLayerDelayMs = reader.uint8() * AUTO_LAYER_DELAY_UNIT_MS
  const autoLayerTimeoutMs = reader.uint8() * AUTO_LAYER_TIMEOUT_UNIT_MS
  if (!present) return null
  return {
    cpi,
    swapXY: (flags & 1) !== 0,
    invertX: (flags & 2) !== 0,
    invertY: (flags & 4) !== 0,
    invertScroll: (flags & 8) !== 0,
    scrollDivisor,
    scrollLayer,
    autoLayer,
    autoLayerDelayMs,
    autoLayerTimeoutMs,
  }
}

const byte = (v: number) => Math.min(255, Math.max(0, Math.round(v)))

export function encodePointing(p: HMK_Pointing): number[] {
  const cpi = Math.min(
    POINTING_CPI_MAX,
    Math.max(
      POINTING_CPI_MIN,
      Math.round(p.cpi / POINTING_CPI_STEP) * POINTING_CPI_STEP,
    ),
  )
  const flags =
    (p.swapXY ? 1 : 0) |
    (p.invertX ? 2 : 0) |
    (p.invertY ? 4 : 0) |
    (p.invertScroll ? 8 : 0)
  const divisor = Math.min(255, Math.max(1, Math.round(p.scrollDivisor)))
  const layer = Math.min(255, Math.max(0, Math.round(p.scrollLayer)))
  return [
    cpi & 0xff,
    cpi >> 8,
    flags,
    divisor,
    layer,
    byte(p.autoLayer),
    byte(p.autoLayerDelayMs / AUTO_LAYER_DELAY_UNIT_MS),
    byte(p.autoLayerTimeoutMs / AUTO_LAYER_TIMEOUT_UNIT_MS),
  ]
}

export async function setPointing(
  commander: Commander,
  { data }: { data: HMK_Pointing },
) {
  await commander.sendCommand({
    command: HMK_Command.SET_POINTING,
    payload: encodePointing(data),
  })
}
