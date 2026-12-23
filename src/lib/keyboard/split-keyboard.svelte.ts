/*
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free Software
 * Foundation, either version 3 of the License, or (at your option) any later
 * version.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT
 * ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
 * FOR A PARTICULAR PURPOSE. See the GNU General Public License for more
 * details.
 *
 * You should have received a copy of the GNU General Public License along with
 * this program. If not, see <https://www.gnu.org/licenses/>.
 */

// Mag Split LP: each half is its own libhmk device (own USB port).  SplitKeyboard
// presents both as one Keyboard so the stock configurator UI edits them together:
// key indices 0..L-1 are the left half, L..L+R-1 the right half.

import { HMK_AKType, type HMK_AdvancedKey } from "$lib/libhmk/advanced-keys"
import type { CalibrateKeysParams } from "$lib/libhmk/commands/key-calibration"
import { defaultAdvancedKey } from "$lib/libhmk/advanced-keys"
import type {
  DuplicateProfileParams,
  GetActuationMapParams,
  GetAdvancedKeysParams,
  GetGamepadButtonsParams,
  GetGamepadOptionsParams,
  GetKeymapParams,
  GetMacrosParams,
  GetTickRateParams,
  Keyboard,
  ResetProfileParams,
  SetActuationMapParams,
  SetAdvancedKeysParams,
  SetCalibrationParams,
  SetGamepadButtonsParams,
  SetGamepadOptionsParams,
  SetKeymapParams,
  SetMacrosParams,
  GetModKeysParams,
  SetModKeysParams,
  GetCombosParams,
  SetCombosParams,
  SetOptionsParams,
  SetPointingParams,
  SetTickRateParams,
} from "."
import {
  HMK_DEVICE_FILTER,
  isHMKDevice,
  openKeyboard,
  type HMKKeyboard,
} from "./hmk-keyboard.svelte"
import type { KeyboardLayout, KeyboardMetadata } from "./metadata"
import { HMK_NUM_COMBOS, type HMK_Combo } from "$lib/libhmk/combos"

export const MAGSPLIT_VENDOR_ID = 0x1209
export const MAGSPLIT_LEFT_PID = 0x0007
export const MAGSPLIT_RIGHT_PID = 0x0008

/** Gap (key units) drawn between the two halves. */
const HALF_GAP = 1.5

type LayoutKey = KeyboardLayout["keymap"][number][number]
type AbsKey = LayoutKey & { ax: number; ay: number }

/** hmkconf layout (KLE-style relative x / y) -> absolute positions. */
function toAbsolute(layout: KeyboardLayout): AbsKey[] {
  const out: AbsKey[] = []
  let y = 0
  for (const row of layout.keymap) {
    let x = 0
    for (const k of row) {
      x += k.x
      y += k.y
      out.push({ ...k, ax: x, ay: y })
      x += k.w
    }
    y++
  }
  return out
}

/** Absolute positions -> hmkconf rows with relative x / y. */
function toRelative(keys: AbsKey[]): LayoutKey[][] {
  const rows = new Map<number, AbsKey[]>()
  for (const k of keys) {
    const r = Math.round(k.ay * 1000) / 1000
    rows.set(r, [...(rows.get(r) ?? []), k])
  }
  const out: LayoutKey[][] = []
  let cursorY = 0
  for (const ry of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(ry)!.sort((a, b) => a.ax - b.ax)
    let x = 0
    out.push(
      row.map((k, i) => {
        const { ax, ay, ...rest } = k
        const entry = { ...rest, x: ax - x, y: i === 0 ? ay - cursorY : 0 }
        x = ax + k.w
        return entry
      }),
    )
    cursorY = ry + 1
  }
  return out
}

export function mergeMetadata(l: KeyboardMetadata, r: KeyboardMetadata) {
  const left = toAbsolute(l.layout)
  const right = toAbsolute(r.layout)
  const leftWidth = Math.max(...left.map((k) => k.ax + k.w))
  const shifted = right.map((k) => ({
    ...k,
    key: k.key + l.numKeys,
    ax: k.ax + leftWidth + HALF_GAP,
  }))
  const numProfiles = Math.min(l.numProfiles, r.numProfiles)
  const numLayers = Math.min(l.numLayers, r.numLayers)
  const metadata: KeyboardMetadata = {
    ...l,
    name: "Mag Split LP",
    numProfiles,
    numLayers,
    numKeys: l.numKeys + r.numKeys,
    numAdvancedKeys: l.numAdvancedKeys + r.numAdvancedKeys,
    numDynamicKeystrokeMaxBindings: Math.min(
      l.numDynamicKeystrokeMaxBindings,
      r.numDynamicKeystrokeMaxBindings,
    ),
    numMacroNodes: Math.min(l.numMacroNodes, r.numMacroNodes),
    layout: {
      labels: [],
      keymap: toRelative([...left, ...shifted]),
    },
    defaultKeymaps: [...Array(numProfiles)].map((_, p) =>
      [...Array(numLayers)].map((_, layer) => [
        ...l.defaultKeymaps[p][layer],
        ...r.defaultKeymaps[p][layer],
      ]),
    ),
  }
  return metadata
}

/** Split [offset, offset + data.length) at `boundary` into per-half writes. */
export function splitRange<T>(boundary: number, offset: number, data: T[]) {
  const nLeft = Math.max(0, Math.min(data.length, boundary - offset))
  return {
    left: nLeft > 0 ? { offset, data: data.slice(0, nLeft) } : null,
    right:
      nLeft < data.length
        ? {
            offset: Math.max(0, offset - boundary),
            data: data.slice(nLeft),
          }
        : null,
  }
}

export class SplitKeyboard implements Keyboard {
  id: string
  demo = false
  version: number
  metadata: KeyboardMetadata
  left: HMKKeyboard
  right: HMKKeyboard
  onDisconnect?: (keyboard: Keyboard) => void

  /** Combined advanced-key slots as the UI sees them, per profile. */
  #advancedKeys = new Map<number, HMK_AdvancedKey[]>()
  #disconnected = false

  constructor(
    left: HMKKeyboard,
    right: HMKKeyboard,
    onDisconnect?: (keyboard: Keyboard) => void,
  ) {
    this.left = left
    this.right = right
    this.id = `magsplit:${left.id}+${right.id}`
    this.version = Math.min(left.version, right.version)
    this.metadata = mergeMetadata(left.metadata, right.metadata)
    this.onDisconnect = onDisconnect
  }

  get #nLeft() {
    return this.left.metadata.numKeys
  }

  #both<T>(fn: (kb: HMKKeyboard) => Promise<T>) {
    return Promise.all([fn(this.left), fn(this.right)])
  }

  async disconnect() {
    if (this.#disconnected) return
    this.#disconnected = true
    await Promise.allSettled([this.left.disconnect(), this.right.disconnect()])
    this.onDisconnect?.(this)
  }
  async forget() {
    if (this.#disconnected) return
    this.#disconnected = true
    await Promise.allSettled([this.left.forget(), this.right.forget()])
    this.onDisconnect?.(this)
  }

  async reboot() {
    await this.#both((kb) => kb.reboot())
  }
  async bootloader() {
    await this.#both((kb) => kb.bootloader())
  }
  async factoryReset() {
    await this.#both((kb) => kb.factoryReset())
  }
  async recalibrate() {
    await this.#both((kb) => kb.recalibrate())
  }
  async analogInfo() {
    const [l, r] = await this.#both((kb) => kb.analogInfo())
    return [...l, ...r]
  }
  getCalibration() {
    return this.left.getCalibration()
  }
  async setCalibration(params: SetCalibrationParams) {
    await this.#both((kb) => kb.setCalibration(params))
  }
  getProfile() {
    return this.left.getProfile()
  }
  getOptions() {
    return this.left.getOptions()
  }
  async setOptions(params: SetOptionsParams) {
    await this.#both((kb) => kb.setOptions(params))
  }
  async resetProfile(params: ResetProfileParams) {
    this.#advancedKeys.delete(params.profile)
    await this.#both((kb) => kb.resetProfile(params))
  }
  async duplicateProfile(params: DuplicateProfileParams) {
    this.#advancedKeys.delete(params.profile)
    await this.#both((kb) => kb.duplicateProfile(params))
  }
  async saveCalibrationThreshold() {
    await this.#both((kb) => kb.saveCalibrationThreshold())
  }
  async getKeyCalibration() {
    const [l, r] = await this.#both((kb) => kb.getKeyCalibration())
    return [...l, ...r]
  }
  // the trackball sits on one half (right on Mag Split LP): ask both, use the
  // half that reports one
  #pointingHalf: HMKKeyboard | null = null
  async getPointing() {
    const [l, r] = await this.#both((kb) => kb.getPointing())
    this.#pointingHalf = r ? this.right : l ? this.left : null
    return r ?? l
  }
  async setPointing(params: SetPointingParams) {
    if (!this.#pointingHalf) await this.getPointing()
    if (!this.#pointingHalf) throw new Error("No trackball on either half")
    await this.#pointingHalf.setPointing(params)
  }
  async calibrateKeys({ keys, rest, bottom }: CalibrateKeysParams) {
    const nL = this.#nLeft
    const left = keys.filter((k) => k < nL)
    const right = keys.filter((k) => k >= nL).map((k) => k - nL)
    await Promise.all([
      left.length && this.left.calibrateKeys({ keys: left, rest, bottom }),
      right.length && this.right.calibrateKeys({ keys: right, rest, bottom }),
    ])
  }

  // ---- per-key arrays: split at the left/right boundary ----

  async getKeymap(params: GetKeymapParams) {
    const [l, r] = await this.#both((kb) => kb.getKeymap(params))
    return l
      .slice(0, this.metadata.numLayers)
      .map((layer, i) => [...layer, ...r[i]])
  }
  async setKeymap({ profile, layer, offset, data }: SetKeymapParams) {
    const { left, right } = splitRange(this.#nLeft, offset, data)
    await Promise.all([
      left && this.left.setKeymap({ profile, layer, ...left }),
      right && this.right.setKeymap({ profile, layer, ...right }),
    ])
  }
  async getActuationMap(params: GetActuationMapParams) {
    const [l, r] = await this.#both((kb) => kb.getActuationMap(params))
    return [...l, ...r]
  }
  async setActuationMap({ profile, offset, data }: SetActuationMapParams) {
    const { left, right } = splitRange(this.#nLeft, offset, data)
    await Promise.all([
      left && this.left.setActuationMap({ profile, ...left }),
      right && this.right.setActuationMap({ profile, ...right }),
    ])
  }
  async getGamepadButtons(params: GetGamepadButtonsParams) {
    const [l, r] = await this.#both((kb) => kb.getGamepadButtons(params))
    return [...l, ...r]
  }
  async setGamepadButtons({ profile, offset, data }: SetGamepadButtonsParams) {
    const { left, right } = splitRange(this.#nLeft, offset, data)
    await Promise.all([
      left && this.left.setGamepadButtons({ profile, ...left }),
      right && this.right.setGamepadButtons({ profile, ...right }),
    ])
  }

  // ---- advanced keys: combined slots, repacked per half by key position ----

  #toCombinedKey(ak: HMK_AdvancedKey, base: number): HMK_AdvancedKey {
    if (ak.action.type === HMK_AKType.NONE) return ak
    const action =
      ak.action.type === HMK_AKType.NULL_BIND
        ? { ...ak.action, secondaryKey: ak.action.secondaryKey + base }
        : ak.action
    return { ...ak, key: ak.key + base, action }
  }

  #toHalfKey(ak: HMK_AdvancedKey, base: number): HMK_AdvancedKey {
    const action =
      ak.action.type === HMK_AKType.NULL_BIND
        ? { ...ak.action, secondaryKey: ak.action.secondaryKey - base }
        : ak.action
    return { ...ak, key: ak.key - base, action }
  }

  async getAdvancedKeys({ profile }: GetAdvancedKeysParams) {
    const [l, r] = await this.#both((kb) => kb.getAdvancedKeys({ profile }))
    const combined = [
      ...l.map((ak) => this.#toCombinedKey(ak, 0)),
      ...r.map((ak) => this.#toCombinedKey(ak, this.#nLeft)),
    ]
    this.#advancedKeys.set(profile, combined)
    return combined.map((ak) => structuredClone(ak))
  }

  async setAdvancedKeys({ profile, offset, data }: SetAdvancedKeysParams) {
    const cached =
      this.#advancedKeys.get(profile) ??
      (await this.getAdvancedKeys({ profile }))
    const next = [...cached]
    data.forEach((ak, i) => (next[offset + i] = ak))

    const nL = this.#nLeft
    const leftAKs: HMK_AdvancedKey[] = []
    const rightAKs: HMK_AdvancedKey[] = []
    for (const ak of next) {
      if (ak.action.type === HMK_AKType.NONE) continue
      const isRight = ak.key >= nL
      if (
        ak.action.type === HMK_AKType.NULL_BIND &&
        ak.action.secondaryKey >= nL !== isRight
      ) {
        throw new Error(
          "Null Bind across the two halves is not possible: pick two keys on the same half.",
        )
      }
      if (isRight) rightAKs.push(this.#toHalfKey(ak, nL))
      else leftAKs.push(ak)
    }
    const pad = (aks: HMK_AdvancedKey[], n: number, side: string) => {
      if (aks.length > n) {
        throw new Error(
          `Too many advanced keys on the ${side} half (${aks.length} > ${n}).`,
        )
      }
      return [...aks, ...Array(n - aks.length).fill(defaultAdvancedKey)]
    }
    const leftData = pad(leftAKs, this.left.metadata.numAdvancedKeys, "left")
    const rightData = pad(
      rightAKs,
      this.right.metadata.numAdvancedKeys,
      "right",
    )

    await Promise.all([
      this.left.setAdvancedKeys({ profile, offset: 0, data: leftData }),
      this.right.setAdvancedKeys({ profile, offset: 0, data: rightData }),
    ])
    this.#advancedKeys.set(profile, next)
  }

  // ---- profile-wide settings: written to both halves ----

  getTickRate(params: GetTickRateParams) {
    return this.left.getTickRate(params)
  }
  async setTickRate(params: SetTickRateParams) {
    await this.#both((kb) => kb.setTickRate(params))
  }
  getGamepadOptions(params: GetGamepadOptionsParams) {
    return this.left.getGamepadOptions(params)
  }
  async setGamepadOptions(params: SetGamepadOptionsParams) {
    await this.#both((kb) => kb.setGamepadOptions(params))
  }
  // Macros are mirrored so a macro advanced key's node index is valid on either half.
  async getMacros(params: GetMacrosParams) {
    const macros = await this.left.getMacros(params)
    return macros.slice(0, this.metadata.numMacroNodes)
  }
  async setMacros(params: SetMacrosParams) {
    await this.#both((kb) => kb.setMacros(params))
  }

  // Modified keys are mirrored (a keycode MK(slot) means the same on either
  // half); combos live on the half their keys are on.
  async getModKeys(params: GetModKeysParams) {
    const [l, r] = await this.#both((kb) => kb.getModKeys(params))
    return l && r ? l : null
  }
  async setModKeys(params: SetModKeysParams) {
    await this.#both((kb) => kb.setModKeys(params))
  }
  async getCombos(params: GetCombosParams) {
    const [l, r] = await this.#both((kb) => kb.getCombos(params))
    if (!l || !r) return null
    return joinCombos(l, r, this.#nLeft)
  }
  async setCombos({ profile, data }: SetCombosParams) {
    const { left, right } = splitCombos(data, this.#nLeft)
    await Promise.all([
      this.left.setCombos({ profile, data: left }),
      this.right.setCombos({ profile, data: right }),
    ])
  }
}

/** Per-half combos -> keyboard-wide key indices. */
export function joinCombos(l: HMK_Combo[], r: HMK_Combo[], nLeft: number) {
  return [
    ...l,
    ...r.map((c) => ({ ...c, keys: c.keys.map((k) => k + nLeft) })),
  ]
}

/** Keyboard-wide combos -> per-half tables (keys must be on one half). */
export function splitCombos(combos: HMK_Combo[], nLeft: number) {
  const left: HMK_Combo[] = []
  const right: HMK_Combo[] = []
  for (const c of combos) {
    const onRight = c.keys.map((k) => k >= nLeft)
    if (onRight.some((v) => v !== onRight[0])) {
      throw new Error(
        "A combo across the two halves is not possible: pick keys on the same half.",
      )
    }
    if (onRight[0]) right.push({ ...c, keys: c.keys.map((k) => k - nLeft) })
    else left.push(c)
  }
  for (const [side, list] of [
    ["left", left],
    ["right", right],
  ] as const) {
    if (list.length > HMK_NUM_COMBOS) {
      throw new Error(
        `Too many combos on the ${side} half (${list.length} > ${HMK_NUM_COMBOS}).`,
      )
    }
  }
  return { left, right }
}

function sideOf(device: HIDDevice): "left" | "right" | null {
  if (device.vendorId !== MAGSPLIT_VENDOR_ID) return null
  if (device.productId === MAGSPLIT_LEFT_PID) return "left"
  if (device.productId === MAGSPLIT_RIGHT_PID) return "right"
  return null
}

export type Side = "left" | "right"

/** A half the user has already granted to this site, if any. */
export async function grantedHalf(side: Side) {
  const granted = (await navigator.hid.getDevices()).filter(
    (d) => isHMKDevice(d) && sideOf(d) === side,
  )
  return granted[0] ?? null
}

/** Open the browser chooser for one half (needs a recent user click). */
export async function pickHalf(side: Side) {
  const pid = side === "left" ? MAGSPLIT_LEFT_PID : MAGSPLIT_RIGHT_PID
  const picked = await navigator.hid.requestDevice({
    filters: [
      { ...HMK_DEVICE_FILTER, vendorId: MAGSPLIT_VENDOR_ID, productId: pid },
    ],
  })
  return picked.find((d) => isHMKDevice(d) && sideOf(d) === side) ?? null
}

export async function findHalf(side: Side) {
  return (await grantedHalf(side)) ?? (await pickHalf(side))
}

/** Open both halves (already chosen) as one keyboard. */
export async function openSplit(
  leftDev: HIDDevice,
  rightDev: HIDDevice,
  onDisconnect?: (keyboard: Keyboard) => void,
): Promise<SplitKeyboard> {
  const left = await openKeyboard(leftDev)
  let right: HMKKeyboard
  try {
    right = await openKeyboard(rightDev)
  } catch (err) {
    await left.disconnect()
    throw err
  }

  const keyboard = new SplitKeyboard(left, right, onDisconnect)
  navigator.hid.addEventListener("disconnect", async function handler(e) {
    if (e.device !== leftDev && e.device !== rightDev) return
    navigator.hid.removeEventListener("disconnect", handler)
    await keyboard.disconnect()
  })
  return keyboard
}
