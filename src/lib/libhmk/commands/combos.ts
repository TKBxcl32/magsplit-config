// Mag Split LP: COMMAND_GET/SET_MOD_KEYS and COMMAND_GET/SET_COMBOS (staged
// profile protocol: [profile, offset lo, offset hi, len, data...]).

import type { Commander } from "$lib/keyboard/commander"
import { HMK_Command } from "."
import {
  COMBO_SIZE,
  decodeCombos,
  decodeModKeys,
  encodeCombos,
  encodeModKeys,
  HMK_NUM_COMBOS,
  HMK_NUM_MOD_KEYS,
  MOD_KEY_SIZE,
  type HMK_Combo,
  type HMK_ModKey,
} from "../combos"

// Firmware without the extension answers COMMAND_UNKNOWN (ignored by the
// commander), so it shows up as a timeout.
const PROBE_TIMEOUT = 800
const SET_BYTES_PER_PACKET = 59

async function readTable(
  commander: Commander,
  command: HMK_Command,
  profile: number,
  totalBytes: number,
) {
  const buffer = new Uint8Array(totalBytes)
  for (let i = 0; i < totalBytes; ) {
    const view = await commander.sendCommand({
      command,
      payload: [profile, i & 0xff, (i >> 8) & 0xff],
      timeout: i === 0 ? PROBE_TIMEOUT : undefined,
    })
    const n = view.getUint8(0)
    if (n === 0) throw new Error("Empty response")
    buffer.set(new Uint8Array(view.buffer, 1, Math.min(n, totalBytes - i)), i)
    i += n
  }
  return buffer
}

async function writeTable(
  commander: Commander,
  command: HMK_Command,
  profile: number,
  data: number[],
  itemSize: number,
) {
  // whole items per packet (the firmware rejects partial items)
  const step = Math.floor(SET_BYTES_PER_PACKET / itemSize) * itemSize
  for (let i = 0; i < data.length; i += step) {
    const part = data.slice(i, i + step)
    await commander.sendCommand({
      command,
      payload: [profile, i & 0xff, (i >> 8) & 0xff, part.length, ...part],
    })
  }
}

/** null: firmware without modified keys / combos */
export async function getModKeys(
  commander: Commander,
  { profile }: { profile: number },
): Promise<HMK_ModKey[] | null> {
  try {
    const bytes = await readTable(
      commander,
      HMK_Command.GET_MOD_KEYS,
      profile,
      HMK_NUM_MOD_KEYS * MOD_KEY_SIZE,
    )
    return decodeModKeys(bytes)
  } catch {
    return null
  }
}

export async function setModKeys(
  commander: Commander,
  { profile, data }: { profile: number; data: HMK_ModKey[] },
) {
  await writeTable(
    commander,
    HMK_Command.SET_MOD_KEYS,
    profile,
    encodeModKeys(data.slice(0, HMK_NUM_MOD_KEYS)),
    MOD_KEY_SIZE,
  )
}

/** null: firmware without combos */
export async function getCombos(
  commander: Commander,
  { profile }: { profile: number },
): Promise<HMK_Combo[] | null> {
  try {
    const bytes = await readTable(
      commander,
      HMK_Command.GET_COMBOS,
      profile,
      HMK_NUM_COMBOS * COMBO_SIZE,
    )
    return decodeCombos(bytes)
  } catch {
    return null
  }
}

export async function setCombos(
  commander: Commander,
  { profile, data }: { profile: number; data: HMK_Combo[] },
) {
  await writeTable(
    commander,
    HMK_Command.SET_COMBOS,
    profile,
    encodeCombos(data),
    COMBO_SIZE,
  )
}
