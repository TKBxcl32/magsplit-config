/*
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free Software
 * Foundation, either version 3 of the License, or (at your option) any later
 * version.
 */

// Mag Split LP: per-key calibration (rest / bottom-out readings) shown in the
// Calibration tab, plus the key selection used by its actions.

import { keyboardContext } from "$lib/keyboard"
import type { HMK_KeyCalibration } from "$lib/libhmk/commands/key-calibration"
import { Context } from "runed"

const REFRESH_INTERVAL = 1000
// a key whose travel range is below this fraction of the median is "weak"
export const WEAK_RANGE_RATIO = 0.8

export class KeyCalibrationQuery {
  data = $state<HMK_KeyCalibration[] | null>(null)
  supported = $state<boolean | null>(null)
  selected = $state<number[]>([])

  #keyboard = keyboardContext.get()
  #timer: ReturnType<typeof setTimeout> | null = null
  #enabled = false

  get enabled() {
    return this.#enabled
  }
  set enabled(v: boolean) {
    if (v === this.#enabled) return
    this.#enabled = v
    if (v) this.#poll()
    else if (this.#timer) clearTimeout(this.#timer)
  }

  async #poll() {
    if (!this.#enabled) return
    await this.refresh()
    if (this.#enabled && this.supported !== false)
      this.#timer = setTimeout(() => this.#poll(), REFRESH_INTERVAL)
  }

  async refresh() {
    try {
      this.data = await this.#keyboard.getKeyCalibration()
      this.supported = true
    } catch {
      this.supported = false
    }
  }

  range(key: number) {
    const d = this.data?.[key]
    return d ? Math.max(0, d.bottomOutValue - d.restValue) : 0
  }

  get medianRange() {
    if (!this.data?.length) return 0
    const r = this.data.map((_, i) => this.range(i)).sort((a, b) => a - b)
    return r[Math.floor(r.length / 2)]
  }

  isWeak(key: number) {
    const m = this.medianRange
    return m > 0 && this.range(key) < m * WEAK_RANGE_RATIO
  }

  isSelected(key: number) {
    return this.selected.includes(key)
  }

  toggle(key: number) {
    this.selected = this.isSelected(key)
      ? this.selected.filter((k) => k !== key)
      : [...this.selected, key]
  }

  selectWeak() {
    this.selected = (this.data ?? []).map((_, i) => i).filter((i) => this.isWeak(i))
  }

  async calibrate(rest: boolean, bottom: boolean) {
    await this.#keyboard.calibrateKeys({ keys: this.selected, rest, bottom })
    await this.refresh()
  }
}

export const keyCalibrationQueryContext = new Context<KeyCalibrationQuery>(
  "magsplit-key-calibration-query",
)
