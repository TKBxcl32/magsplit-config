import type { Commander } from "$lib/keyboard/commander"
import { HMK_Command } from "."

// Firmware without the command (or without the split link) answers
// COMMAND_UNKNOWN, which shows up as a timeout.
const TIMEOUT = 800

/**
 * Ask this half's AT32 to tell its XIAO nRF52840 to reboot into the UF2
 * bootloader. Returns false on firmware older than v1.3.0.
 */
export async function requestNrfBootloader(commander: Commander): Promise<boolean> {
  try {
    await commander.sendCommand({ command: HMK_Command.NRF_BOOTLOADER, payload: [0], timeout: TIMEOUT })
    return true
  } catch {
    return false
  }
}

/** The XIAO acknowledged the last request (it resets right after). */
export async function nrfBootloaderAcked(commander: Commander): Promise<boolean> {
  const view = await commander.sendCommand({
    command: HMK_Command.NRF_BOOTLOADER,
    payload: [1],
    timeout: TIMEOUT,
  })
  return view.getUint8(0) === 1
}
