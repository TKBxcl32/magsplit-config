// Modified keys (Ctrl+C etc.): which slots are still in use, and assigning a
// slot for a new combination.

import type { HMK_AdvancedKey } from "$lib/libhmk/advanced-keys"
import {
  allocModKey,
  emptyModKey,
  HMK_NUM_MOD_KEYS,
  type HMK_Combo,
  type HMK_ModKey,
} from "$lib/libhmk/combos"
import { IS_MOD_KEY, Keycode, MK, MK_GET_SLOT } from "$lib/libhmk/keycodes"
import type { HMK_MacroNode } from "$lib/libhmk/macro"

export type ModKeyUsers = {
  keymap?: number[][]
  combos?: HMK_Combo[] | null
  advancedKeys?: HMK_AdvancedKey[]
  macros?: HMK_MacroNode[]
}

function advancedKeyKeycodes({ action }: HMK_AdvancedKey): number[] {
  const out: number[] = []
  if ("keycode" in action) out.push(action.keycode)
  if ("tapKeycode" in action) out.push(action.tapKeycode, action.holdKeycode)
  if ("keycodes" in action) out.push(...action.keycodes)
  return out
}

/** Slots referenced anywhere in the profile. */
export function usedModKeySlots({
  keymap = [],
  combos,
  advancedKeys = [],
  macros = [],
}: ModKeyUsers) {
  const keycodes = [
    ...keymap.flat(),
    ...(combos ?? []).map((c) => c.keycode),
    ...advancedKeys.flatMap(advancedKeyKeycodes),
    ...macros.map((m) => m.keycode),
  ]
  return new Set(keycodes.filter(IS_MOD_KEY).map(MK_GET_SLOT))
}

/** Basic keyboard keys (letters, numbers, F keys, ...) can carry modifiers. */
export function canCarryMods(keycode: number) {
  return Keycode.KC_A <= keycode && keycode <= Keycode.KC_LANGUAGE_5
}

/**
 * Keycode for `mods` + `keycode` and the slot table to write (null when an
 * existing slot already holds it). Throws when all slots are in use.
 */
export function assignModKey(
  modKeys: HMK_ModKey[],
  mods: number,
  keycode: number,
  users: ModKeyUsers,
) {
  const table = [...modKeys]
  while (table.length < HMK_NUM_MOD_KEYS) table.push(emptyModKey)
  const slot = allocModKey(table, mods, keycode, usedModKeySlots(users))
  if (slot === -1) throw new Error("All modified key slots are in use.")
  const unchanged =
    table[slot].mods === mods && table[slot].keycode === keycode
  table[slot] = { mods, keycode }
  return { keycode: MK(slot), table: unchanged ? null : table }
}

/** Modifiers and base keycode of a keymap entry (null: cannot carry mods). */
export function splitModKey(keycode: number, modKeys: HMK_ModKey[]) {
  if (IS_MOD_KEY(keycode)) {
    const mk = modKeys[MK_GET_SLOT(keycode)]
    if (!mk || !canCarryMods(mk.keycode)) return null
    return { mods: mk.mods, keycode: mk.keycode }
  }
  return canCarryMods(keycode) ? { mods: 0, keycode } : null
}

/**
 * Add (or remove) `mods` on several keys of one layer at once. Returns the
 * keymap changes, the slot table to write (null: unchanged) and how many keys
 * were skipped (not a normal key). Throws when the slots run out.
 */
export function bulkModChanges(
  keymap: number[][],
  layer: number,
  keys: Iterable<number>,
  mods: number,
  mode: "add" | "remove",
  modKeys: HMK_ModKey[],
  users: Omit<ModKeyUsers, "keymap"> = {},
) {
  let table = [...modKeys]
  while (table.length < HMK_NUM_MOD_KEYS) table.push(emptyModKey)
  let tableChanged = false
  const rows = keymap.map((r) => [...r])
  const changes = new Map<number, number>()
  let skipped = 0

  for (const key of keys) {
    const parts = splitModKey(rows[layer][key], table)
    if (!parts) {
      skipped++
      continue
    }
    const next = mode === "add" ? parts.mods | mods : parts.mods & ~mods
    let keycode = parts.keycode
    if (next !== 0) {
      // the key's old slot counts as free only when nothing else uses it
      rows[layer][key] = Keycode.KC_NO
      const r = assignModKey(table, next, parts.keycode, {
        ...users,
        keymap: rows,
      })
      if (r.table) {
        table = r.table
        tableChanged = true
      }
      keycode = r.keycode
    }
    rows[layer][key] = keycode
    if (keycode !== keymap[layer][key]) changes.set(key, keycode)
  }
  return { changes, table: tableChanged ? table : null, skipped }
}
