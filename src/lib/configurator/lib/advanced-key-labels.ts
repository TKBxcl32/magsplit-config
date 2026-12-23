// What the Remap tab shows on keys that have an Advanced Key on the layer.
import { getKeycodeMetadata } from "$lib/keycodes"
import {
  HMK_AKType,
  HMK_NullBindBehavior,
  type HMK_AdvancedKey,
} from "$lib/libhmk/advanced-keys"

export type AdvancedKeyLabel = {
  type: HMK_AKType
  // short tag drawn in the key's corner
  tag: string
  // main line(s): [label text, role] pairs, role is shown as a small prefix
  lines: { role?: string; text: string }[]
  // index of the Advanced Key (for jumping to it)
  index: number
}

const name = (keycode: number) => getKeycodeMetadata(keycode).name || "—"

const NB_TAG: Record<number, string> = {
  [HMK_NullBindBehavior.LAST]: "SOCD",
  [HMK_NullBindBehavior.PRIMARY]: "SOCD",
  [HMK_NullBindBehavior.SECONDARY]: "SOCD",
  [HMK_NullBindBehavior.NEUTRAL]: "SOCD",
  [HMK_NullBindBehavior.DISTANCE]: "RS",
}

// layer -> key -> label
export function advancedKeyLabels(
  advancedKeys: readonly HMK_AdvancedKey[],
  keymap: readonly (readonly number[])[],
): Map<number, AdvancedKeyLabel>[] {
  const ret = keymap.map(() => new Map<number, AdvancedKeyLabel>())

  advancedKeys.forEach(({ layer, key, action }, index) => {
    const at = ret[layer]
    if (!at) return
    switch (action.type) {
      case HMK_AKType.TAP_HOLD:
        at.set(key, {
          type: action.type,
          tag: "T/H",
          lines: [
            { role: "tap", text: name(action.tapKeycode) },
            { role: "hold", text: name(action.holdKeycode) },
          ],
          index,
        })
        break
      case HMK_AKType.TOGGLE:
        at.set(key, {
          type: action.type,
          tag: "TGL",
          lines: [{ text: name(action.keycode) }],
          index,
        })
        break
      case HMK_AKType.DYNAMIC_KEYSTROKE: {
        const bound = action.keycodes.filter((k) => k !== 0).map(name)
        at.set(key, {
          type: action.type,
          tag: "DKS",
          lines: [{ text: bound.length ? bound.join(" ") : "—" }],
          index,
        })
        break
      }
      case HMK_AKType.MACRO:
        at.set(key, { type: action.type, tag: "MCR", lines: [{ text: "Macro" }], index })
        break
      case HMK_AKType.NULL_BIND: {
        const tag = NB_TAG[action.behavior] ?? "NB"
        const a = keymap[layer]?.[key]
        const b = keymap[layer]?.[action.secondaryKey]
        at.set(key, {
          type: action.type,
          tag,
          lines: [{ text: name(a ?? 0) }, { role: "⇄", text: name(b ?? 0) }],
          index,
        })
        at.set(action.secondaryKey, {
          type: action.type,
          tag,
          lines: [{ text: name(b ?? 0) }, { role: "⇄", text: name(a ?? 0) }],
          index,
        })
        break
      }
    }
  })
  return ret
}
