import type { Commander } from "$lib/keyboard/commander"
import { HMK_Command } from "."

// Firmware without the command answers COMMAND_UNKNOWN, which shows up as a timeout.
const PROBE_TIMEOUT = 800

/** The MAGSPLIT_BUILD_INFO string, or null on firmware older than the command. */
export async function getBuildInfo(commander: Commander): Promise<string | null> {
  try {
    const view = await commander.sendCommand({
      command: HMK_Command.GET_BUILD_INFO,
      timeout: PROBE_TIMEOUT,
    })
    const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
    const end = bytes.indexOf(0)
    return new TextDecoder().decode(end === -1 ? bytes : bytes.subarray(0, end))
  } catch {
    return null
  }
}
