// Flash the XIAO nRF52840 (Adafruit nRF52 bootloader) over Web Serial.
//
// The bootloader in DFU mode (double-press reset) shows a USB serial port that
// speaks Nordic's legacy serial DFU: SLIP-framed "HCI" packets, each answered
// by an ACK frame. Port of adafruit-nrfutil (nordicsemi/dfu/dfu_transport_serial.py,
// init_packet.py, util/crc16.py) for application images, as the Arduino IDE
// does with `adafruit-nrfutil dfu serial`.

export const XIAO_SERIAL_FILTERS: SerialPortFilter[] = [
  { usbVendorId: 0x2886 }, // Seeed
  { usbVendorId: 0x239a }, // Adafruit
]

// The application starts after the bootloader's SoftDevice region (Zephyr
// board xiao_ble: code partition at 0x27000)
export const APP_START = 0x27000

const DFU_INIT_PACKET = 1
const DFU_START_PACKET = 3
const DFU_DATA_PACKET = 4
const DFU_STOP_DATA_PACKET = 5
const MODE_APPLICATION = 4

const HCI_PACKET_TYPE = 14
const DATA_INTEGRITY_CHECK_PRESENT = 1
const RELIABLE_PACKET = 1

export const DFU_PACKET_MAX_SIZE = 512
const FLASH_PAGE_SIZE = 4096
const FLASH_PAGE_ERASE_TIME = 0.0897
const FLASH_PAGE_WRITE_TIME = (FLASH_PAGE_SIZE / 4) * 0.0001
const ACK_TIMEOUT_MS = 1000

/** Nordic's CRC16 (CCITT, init 0xFFFF) as in adafruit-nrfutil util/crc16.py */
export function crc16(data: Uint8Array, crc = 0xffff): number {
  for (const b of data) {
    crc = ((crc >> 8) & 0x00ff) | ((crc << 8) & 0xff00)
    crc ^= b
    crc ^= (crc & 0x00ff) >> 4
    crc ^= (crc << 12) & 0xffff
    crc ^= ((crc & 0x00ff) << 5) & 0xffff
  }
  return crc & 0xffff
}

export function slipEncode(data: Uint8Array): Uint8Array {
  const out: number[] = []
  for (const b of data) {
    if (b === 0xc0) out.push(0xdb, 0xdc)
    else if (b === 0xdb) out.push(0xdb, 0xdd)
    else out.push(b)
  }
  return Uint8Array.from(out)
}

export function slipDecode(data: Uint8Array): Uint8Array {
  const out: number[] = []
  for (let i = 0; i < data.length; i++) {
    if (data[i] === 0xdb && i + 1 < data.length) {
      out.push(
        data[i + 1] === 0xdc ? 0xc0 : data[i + 1] === 0xdd ? 0xdb : data[i + 1],
      )
      i++
    } else out.push(data[i])
  }
  return Uint8Array.from(out)
}

/** One SLIP-framed HCI packet (adafruit-nrfutil HciPacket) */
export function hciPacket(seq: number, payload: Uint8Array): Uint8Array {
  const len = payload.length
  const h0 =
    seq |
    (((seq + 1) % 8) << 3) |
    (DATA_INTEGRITY_CHECK_PRESENT << 6) |
    (RELIABLE_PACKET << 7)
  const h1 = HCI_PACKET_TYPE | ((len & 0x000f) << 4)
  const h2 = (len & 0x0ff0) >> 4
  const h3 = (~(h0 + h1 + h2) + 1) & 0xff
  const body = new Uint8Array(4 + len + 2)
  body.set([h0, h1, h2, h3])
  body.set(payload, 4)
  const crc = crc16(body.subarray(0, 4 + len))
  body[4 + len] = crc & 0xff
  body[5 + len] = crc >> 8
  const esc = slipEncode(body)
  const out = new Uint8Array(esc.length + 2)
  out[0] = 0xc0
  out.set(esc, 1)
  out[out.length - 1] = 0xc0
  return out
}

const u32 = (v: number) => [
  v & 0xff,
  (v >>> 8) & 0xff,
  (v >>> 16) & 0xff,
  (v >>> 24) & 0xff,
]
const u16 = (v: number) => [v & 0xff, (v >>> 8) & 0xff]

/**
 * Legacy init packet as `adafruit-nrfutil dfu genpkg --dev-type 0x0052
 * --application ...` makes it: device type, revision, app version, required
 * SoftDevices (0xFFFE = any), firmware CRC16.
 */
export function initPacket(firmware: Uint8Array): Uint8Array {
  return Uint8Array.from([
    ...u16(0x0052), // device type
    ...u16(0xffff), // device revision
    ...u32(0xffffffff), // application version
    ...u16(1), // number of required SoftDevices
    ...u16(0xfffe), // any SoftDevice
    ...u16(crc16(firmware)),
  ])
}

/** Bytes to the device and SLIP frames back */
export interface DfuLink {
  write(data: Uint8Array): Promise<void>
  /** Next frame from the device (between two 0xC0), rejects on timeout */
  readFrame(timeoutMs: number): Promise<Uint8Array>
  sleep(ms: number): Promise<void>
}

export type NrfDfuProgress = (
  phase: "erase" | "write" | "activate",
  done: number,
  total: number,
) => void

export function eraseWaitMs(size: number) {
  return (
    1000 *
    Math.max(
      0.5,
      (Math.floor(size / FLASH_PAGE_SIZE) + 1) * FLASH_PAGE_ERASE_TIME,
    )
  )
}

/** Dual-bank worst case: erase bank 0 and copy bank 1 -> bank 0 */
export function activateWaitMs(size: number) {
  return (
    eraseWaitMs(size) +
    1000 * (Math.floor(size / FLASH_PAGE_SIZE) + 1) * FLASH_PAGE_WRITE_TIME
  )
}

/** Send an application image. The device reboots into it afterwards. */
export async function nrfDfuFlash(
  link: DfuLink,
  firmware: Uint8Array,
  opts: { progress?: NrfDfuProgress; log?: (msg: string) => void } = {},
) {
  const { progress, log } = opts
  let seq = 0

  const send = async (payload: number[] | Uint8Array, what: string) => {
    seq = (seq + 1) % 8
    await link.write(hciPacket(seq, Uint8Array.from(payload)))
    try {
      await link.readFrame(ACK_TIMEOUT_MS)
    } catch {
      throw new Error(`No reply from the bootloader (${what})`)
    }
  }

  const size = firmware.length
  log?.(`Start DFU: application ${size} bytes`)
  await send(
    [
      ...u32(DFU_START_PACKET),
      ...u32(MODE_APPLICATION),
      ...u32(0),
      ...u32(0),
      ...u32(size),
    ],
    "start",
  )
  progress?.("erase", 0, 1)
  await link.sleep(eraseWaitMs(size))
  progress?.("erase", 1, 1)

  await send(
    [...u32(DFU_INIT_PACKET), ...initPacket(firmware), ...u16(0)],
    "init packet",
  )

  const frames = Math.ceil(size / DFU_PACKET_MAX_SIZE)
  for (let i = 0; i < frames; i++) {
    const chunk = firmware.subarray(
      i * DFU_PACKET_MAX_SIZE,
      (i + 1) * DFU_PACKET_MAX_SIZE,
    )
    const payload = new Uint8Array(4 + chunk.length)
    payload.set(u32(DFU_DATA_PACKET))
    payload.set(chunk, 4)
    await send(payload, `data ${i + 1}/${frames}`)
    progress?.("write", i + 1, frames)
    // every 8 frames (one 4 KB page) the nRF erases + writes flash, CPU blocked
    if (i % 8 === 0) await link.sleep(FLASH_PAGE_WRITE_TIME * 1000)
  }
  await link.sleep(FLASH_PAGE_WRITE_TIME * 1000)
  await send(u32(DFU_STOP_DATA_PACKET), "stop")

  log?.("Activating the new firmware")
  const wait = activateWaitMs(size)
  const steps = 10
  for (let i = 1; i <= steps; i++) {
    await link.sleep(wait / steps)
    progress?.("activate", i, steps)
  }
}

//--------------------------------------------------------------------------
// Images
//--------------------------------------------------------------------------

const UF2_MAGIC0 = 0x0a324655
const UF2_MAGIC1 = 0x9e5d5157

/** Application binary from a .uf2 (blocks must be contiguous from APP_START) */
export function uf2ToBin(uf2: Uint8Array): Uint8Array {
  if (uf2.length % 512 !== 0) throw new Error("Not a UF2 file")
  const dv = new DataView(uf2.buffer, uf2.byteOffset, uf2.byteLength)
  const blocks: { addr: number; data: Uint8Array }[] = []
  for (let off = 0; off < uf2.length; off += 512) {
    if (
      dv.getUint32(off, true) !== UF2_MAGIC0 ||
      dv.getUint32(off + 4, true) !== UF2_MAGIC1
    )
      throw new Error("Not a UF2 file")
    const flags = dv.getUint32(off + 8, true)
    if (flags & 1) continue // not for the main flash
    const addr = dv.getUint32(off + 12, true)
    const n = dv.getUint32(off + 16, true)
    blocks.push({ addr, data: uf2.subarray(off + 32, off + 32 + n) })
  }
  if (!blocks.length) throw new Error("Empty UF2 file")
  blocks.sort((a, b) => a.addr - b.addr)
  if (blocks[0].addr !== APP_START)
    throw new Error(
      `UF2 starts at 0x${blocks[0].addr.toString(16)}, expected 0x${APP_START.toString(16)}`,
    )
  const end =
    blocks[blocks.length - 1].addr + blocks[blocks.length - 1].data.length
  const out = new Uint8Array(end - APP_START).fill(0xff)
  for (const b of blocks) out.set(b.data, b.addr - APP_START)
  return out
}

/** Sanity check: Cortex-M vector table of an image linked at APP_START */
export function checkNrfImage(image: Uint8Array): string | null {
  if (image.length < 8) return "Image too small"
  const dv = new DataView(image.buffer, image.byteOffset, image.byteLength)
  const sp = dv.getUint32(0, true)
  const reset = dv.getUint32(4, true)
  if (sp < 0x20000000 || sp > 0x20040000)
    return `Bad initial stack pointer 0x${sp.toString(16)}`
  if (!(reset & 1) || reset < APP_START || reset >= APP_START + 0xc5000)
    return `Reset vector 0x${reset.toString(16)} is not in the application area (0x${APP_START.toString(16)}…)`
  return null
}

// "MAGSPLIT_NRF <semver> <left|right> pair=<hex> <Mmm dd yyyy> <hh:mm:ss>"
// (firmware/magsplit-nrf/src/main.c)
export type NrfBuildInfo = {
  version: string
  half: "left" | "right"
  pairId: string
  built: string
}

export function findNrfBuildInfo(image: Uint8Array): NrfBuildInfo | null {
  const text = new TextDecoder("latin1").decode(image)
  const m = text.match(
    /MAGSPLIT_NRF (\d+\.\d+\.\d+) (left|right) pair=0x([0-9a-f]{8}) ([A-Z][a-z]{2} +\d{1,2} \d{4} \d{2}:\d{2})/,
  )
  return m
    ? {
        version: m[1],
        half: m[2] as "left" | "right",
        pairId: m[3],
        built: m[4],
      }
    : null
}

/**
 * Remove and return the first complete SLIP frame (data between two 0xC0,
 * unescaped) from `buf`, or null. Bytes before the first 0xC0 are dropped;
 * "C0 C0" (end of one frame, start of the next) is not an empty frame.
 */
export function takeSlipFrame(buf: number[]): Uint8Array | null {
  for (;;) {
    const start = buf.indexOf(0xc0)
    if (start < 0) {
      buf.length = 0
      return null
    }
    if (start > 0) buf.splice(0, start)
    const end = buf.indexOf(0xc0, 1)
    if (end < 0) return null
    if (end === 1) {
      buf.splice(0, 1)
      continue
    }
    const frame = buf.splice(0, end + 1).slice(1, -1)
    return slipDecode(Uint8Array.from(frame))
  }
}

//--------------------------------------------------------------------------
// Web Serial link
//--------------------------------------------------------------------------

export class SerialDfuLink implements DfuLink {
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  private buf: number[] = []
  private wake: (() => void) | null = null
  private reading: Promise<void> | null = null
  private closed = false

  private constructor(private port: SerialPort) {}

  static async open(port: SerialPort): Promise<SerialDfuLink> {
    await port.open({ baudRate: 115200 })
    const link = new SerialDfuLink(port)
    await port.setSignals({ dataTerminalReady: true }).catch(() => {})
    link.reading = link.readLoop()
    await link.sleep(100)
    link.buf = []
    return link
  }

  private async readLoop() {
    while (!this.closed && this.port.readable) {
      this.reader = this.port.readable.getReader()
      try {
        for (;;) {
          const { value, done } = await this.reader.read()
          if (done) return
          if (value) {
            for (const b of value) this.buf.push(b)
            this.wake?.()
          }
        }
      } catch {
        // device gone (it reboots after activation)
        return
      } finally {
        this.reader.releaseLock()
      }
    }
  }

  async write(data: Uint8Array) {
    const w = this.port.writable!.getWriter()
    try {
      await w.write(data)
    } finally {
      w.releaseLock()
    }
  }

  async readFrame(timeoutMs: number): Promise<Uint8Array> {
    const deadline = Date.now() + timeoutMs
    for (;;) {
      const frame = takeSlipFrame(this.buf)
      if (frame) return frame
      const left = deadline - Date.now()
      if (left <= 0) throw new Error("timeout")
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, left)
        this.wake = () => {
          clearTimeout(t)
          resolve()
        }
      })
      this.wake = null
    }
  }

  sleep(ms: number) {
    return new Promise<void>((r) => setTimeout(r, ms))
  }

  async close() {
    this.closed = true
    await this.reader?.cancel().catch(() => {})
    await this.reading?.catch(() => {})
    await this.port.close().catch(() => {})
  }
}
