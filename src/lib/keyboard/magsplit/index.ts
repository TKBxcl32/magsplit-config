// keyboard.json copies written by hardware/gen/make_hmk.py (also embedded in the firmware).
import { keyboardMetadataSchema, type KeyboardMetadata } from "../metadata"
import { mergeMetadata } from "../split-keyboard.svelte"
import left from "./left.json"
import right from "./right.json"

type KeyboardJson = typeof left | typeof right

export function metadataFromKeyboardJson(j: KeyboardJson): KeyboardMetadata {
  return keyboardMetadataSchema.parse({
    name: j.name,
    vendorId: j.usb.vid,
    productId: j.usb.pid,
    usbHighSpeed: j.usb.port === "hs",
    adcResolution: 12,
    numProfiles: j.keyboard.num_profiles,
    numLayers: j.keyboard.num_layers,
    numKeys: j.keyboard.num_keys,
    numAdvancedKeys: j.keyboard.num_advanced_keys,
    layout: j.layout,
    defaultKeymap: j.keymap,
  })
}

export const magsplitLeftMetadata = metadataFromKeyboardJson(left)
export const magsplitRightMetadata = metadataFromKeyboardJson(right)
export const magsplitMetadata = mergeMetadata(
  magsplitLeftMetadata,
  magsplitRightMetadata,
)
