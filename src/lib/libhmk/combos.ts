// Mag Split LP firmware (1.5.0+): modified keys (a keycode sent with
// modifiers, e.g. Ctrl+C) and combos (several keys pressed together send
// another keycode). Layout must match include/common.h (mod_key_t, combo_t).

import { uint8Schema } from "$lib/integer"
import z from "zod"

/** Modified key slots per profile (keycodes SP_MOD_KEY_MIN + slot). */
export const HMK_NUM_MOD_KEYS = 32
/** Combos per profile on each half. */
export const HMK_NUM_COMBOS = 16
export const HMK_COMBO_MAX_KEYS = 4
export const HMK_COMBO_KEY_NONE = 0xff
/** Firmware default when term is 0 [ms]. */
export const HMK_COMBO_DEFAULT_TERM = 50
export const HMK_COMBO_MIN_TERM = 10
export const HMK_COMBO_MAX_TERM = 255

export const MOD_KEY_SIZE = 2
export const COMBO_SIZE = HMK_COMBO_MAX_KEYS + 3

/** HID modifier bits */
export enum HMK_Mod {
  LCTRL = 1 << 0,
  LSHIFT = 1 << 1,
  LALT = 1 << 2,
  LGUI = 1 << 3,
  RCTRL = 1 << 4,
  RSHIFT = 1 << 5,
  RALT = 1 << 6,
  RGUI = 1 << 7,
}

export const hmkModKeySchema = z.object({
  mods: uint8Schema,
  keycode: uint8Schema,
})

export type HMK_ModKey = z.infer<typeof hmkModKeySchema>

export const emptyModKey: HMK_ModKey = { mods: 0, keycode: 0 }

export const hmkComboSchema = z.object({
  /** Key indices (2..4) */
  keys: z.array(uint8Schema).min(2).max(HMK_COMBO_MAX_KEYS),
  keycode: uint8Schema,
  /** ms, 0 = firmware default */
  term: uint8Schema,
  /** Bitmask of the layers the combo works on, 0 = all layers */
  layers: uint8Schema,
})

export type HMK_Combo = z.infer<typeof hmkComboSchema>

/** Short modifier label, e.g. "Ctrl+Shift" (right-hand ones prefixed "R"). */
export function modsLabel(mods: number) {
  const names: [number, string][] = [
    [HMK_Mod.LCTRL | HMK_Mod.RCTRL, "Ctrl"],
    [HMK_Mod.LSHIFT | HMK_Mod.RSHIFT, "Shift"],
    [HMK_Mod.LALT | HMK_Mod.RALT, "Alt"],
    [HMK_Mod.LGUI | HMK_Mod.RGUI, "Win"],
  ]
  return names
    .filter(([bits]) => mods & bits)
    .map(([bits, name]) => (mods & bits & 0xf ? name : `R${name}`))
    .join("+")
}

export function encodeModKeys(modKeys: HMK_ModKey[]) {
  return modKeys.flatMap(({ mods, keycode }) => [mods, keycode])
}

export function decodeModKeys(bytes: Uint8Array) {
  const ret: HMK_ModKey[] = []
  for (let i = 0; i + MOD_KEY_SIZE <= bytes.length; i += MOD_KEY_SIZE)
    ret.push({ mods: bytes[i], keycode: bytes[i + 1] })
  return ret
}

/** Combos -> firmware table of `HMK_NUM_COMBOS` entries (unused: disabled). */
export function encodeCombos(combos: HMK_Combo[], numCombos = HMK_NUM_COMBOS) {
  if (combos.length > numCombos)
    throw new Error(`Too many combos (${combos.length} > ${numCombos}).`)
  const out: number[] = []
  for (let i = 0; i < numCombos; i++) {
    const c = combos[i]
    const keys = Array(HMK_COMBO_MAX_KEYS).fill(HMK_COMBO_KEY_NONE)
    if (c) c.keys.forEach((k, j) => (keys[j] = k))
    out.push(...keys, c?.keycode ?? 0, c?.term ?? 0, c?.layers ?? 0)
  }
  return out
}

/** Firmware table -> the combos in use. */
export function decodeCombos(bytes: Uint8Array) {
  const ret: HMK_Combo[] = []
  for (let i = 0; i + COMBO_SIZE <= bytes.length; i += COMBO_SIZE) {
    const keys = [...bytes.slice(i, i + HMK_COMBO_MAX_KEYS)].filter(
      (k) => k !== HMK_COMBO_KEY_NONE,
    )
    const keycode = bytes[i + HMK_COMBO_MAX_KEYS]
    if (keycode === 0 || keys.length < 2) continue
    ret.push({
      keys,
      keycode,
      term: bytes[i + HMK_COMBO_MAX_KEYS + 1],
      layers: bytes[i + HMK_COMBO_MAX_KEYS + 2],
    })
  }
  return ret
}

/**
 * Slot for `mods` + `keycode`: the slot already holding it, else the first
 * slot that is empty or not used (`used`: slots still referenced). -1 if full.
 */
export function allocModKey(
  modKeys: HMK_ModKey[],
  mods: number,
  keycode: number,
  used: Set<number>,
) {
  const same = modKeys.findIndex(
    (m) => m.mods === mods && m.keycode === keycode,
  )
  if (same !== -1) return same
  const empty = modKeys.findIndex((m) => m.mods === 0 && m.keycode === 0)
  if (empty !== -1 && !used.has(empty)) return empty
  for (let i = 0; i < modKeys.length; i++) if (!used.has(i)) return i
  return -1
}
