/*
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free Software
 * Foundation, either version 3 of the License, or (at your option) any later
 * version.
 */

// Minimal WebUSB DfuSe (ST/Artery DFU 1.1a extension) client for the AT32F405
// system bootloader (2E3C:DF11).  Erases only the pages the image covers, so the
// libhmk settings stored at the end of flash survive a firmware update.

export const AT32_DFU_FILTER: USBDeviceFilter = {
  vendorId: 0x2e3c,
  productId: 0xdf11,
}

const DFU_DNLOAD = 1
const DFU_UPLOAD = 2
const DFU_GETSTATUS = 3
const DFU_CLRSTATUS = 4
const DFU_ABORT = 6

const DFUSE_SET_ADDRESS = 0x21
const DFUSE_ERASE_PAGE = 0x41

export enum DfuState {
  appIDLE = 0,
  appDETACH = 1,
  dfuIDLE = 2,
  dfuDNLOAD_SYNC = 3,
  dfuDNBUSY = 4,
  dfuDNLOAD_IDLE = 5,
  dfuMANIFEST_SYNC = 6,
  dfuMANIFEST = 7,
  dfuMANIFEST_WAIT_RESET = 8,
  dfuUPLOAD_IDLE = 9,
  dfuERROR = 10,
}

export type MemorySegment = {
  start: number
  end: number
  pageSize: number
  readable: boolean
  erasable: boolean
  writable: boolean
}

export type MemoryLayout = { name: string; segments: MemorySegment[] }

/** Parse a DfuSe alt-setting name, e.g. "@Internal Flash  /0x08000000/128*02Kg". */
export function parseMemoryLayout(desc: string): MemoryLayout | null {
  const m = desc.match(/^@([^/]+)\/(0x[0-9a-fA-F]+)\/(.+)$/)
  if (!m) return null
  const name = m[1].trim()
  let addr = parseInt(m[2], 16)
  const segments: MemorySegment[] = []
  for (const part of m[3].split(/[,/]/)) {
    const s = part.trim().match(/^(\d+)\*(\d+)\s*([ BKM ]?)([a-g])$/)
    if (!s) {
      // a further "/0x..." address block starts a new region
      const a = part.trim().match(/^0x[0-9a-fA-F]+$/)
      if (a) addr = parseInt(a[0], 16)
      continue
    }
    const mult = { K: 1024, M: 1024 * 1024 }[s[3]] ?? 1
    const count = parseInt(s[1])
    const pageSize = parseInt(s[2]) * mult
    const flags = s[4].charCodeAt(0) - "a".charCodeAt(0) + 1
    segments.push({
      start: addr,
      end: addr + count * pageSize,
      pageSize,
      readable: (flags & 1) !== 0,
      erasable: (flags & 2) !== 0,
      writable: (flags & 4) !== 0,
    })
    addr += count * pageSize
  }
  return { name, segments }
}

/** Remove a trailing DFU file suffix ("UFD" signature) if present. */
export function stripDfuSuffix(image: Uint8Array): Uint8Array {
  if (image.length < 16) return image
  const n = image.length
  const len = image[n - 5]
  if (
    image[n - 8] === 0x55 && // 'U'
    image[n - 7] === 0x46 && // 'F'
    image[n - 6] === 0x44 && // 'D'
    len >= 16 &&
    len <= n
  ) {
    return image.slice(0, n - len)
  }
  return image
}

/** Sanity-check a Cortex-M image: initial SP in SRAM, reset vector in flash, Thumb bit set. */
export function checkVectorTable(image: Uint8Array, flashBase = 0x08000000) {
  if (image.length < 8) return "File is too small to be a firmware image."
  const dv = new DataView(image.buffer, image.byteOffset, image.byteLength)
  const sp = dv.getUint32(0, true)
  const reset = dv.getUint32(4, true)
  if ((sp & 0xff000000) !== 0x20000000)
    return `Initial stack pointer 0x${sp.toString(16)} is not in SRAM.`
  if ((reset & 1) === 0 || reset < flashBase || reset >= flashBase + 0x100000)
    return `Reset vector 0x${reset.toString(16)} is not a Thumb address in flash.`
  return null
}

export type Progress = (phase: "erase" | "write" | "verify", done: number, total: number) => void

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class DfuseDevice {
  device: USBDevice
  interfaceNumber: number
  alternateSetting: number
  layout: MemoryLayout
  transferSize: number

  private constructor(
    device: USBDevice,
    interfaceNumber: number,
    alternateSetting: number,
    layout: MemoryLayout,
    transferSize: number,
  ) {
    this.device = device
    this.interfaceNumber = interfaceNumber
    this.alternateSetting = alternateSetting
    this.layout = layout
    this.transferSize = transferSize
  }

  /** Alt settings seen on the last open() (for error messages / logs). */
  static lastSeen: string[] = []

  static async open(
    device: USBDevice,
    log: (msg: string) => void = () => {},
  ): Promise<DfuseDevice> {
    await device.open()
    if (device.configuration === null) await device.selectConfiguration(1)
    const config = device.configuration!

    // Chrome on Windows often leaves interfaceName null: read the iInterface
    // strings from the descriptors ourselves (as webdfu does).
    const names = await readInterfaceNames(device).catch(() => new Map())

    type Cand = { intf: number; alt: number; name: string; layout: MemoryLayout | null }
    const cands: Cand[] = []
    for (const intf of config.interfaces) {
      for (const alt of intf.alternates) {
        if (alt.interfaceClass !== 0xfe || alt.interfaceSubclass !== 0x01) continue
        const name =
          alt.interfaceName ?? names.get(`${intf.interfaceNumber}:${alt.alternateSetting}`) ?? ""
        cands.push({
          intf: intf.interfaceNumber,
          alt: alt.alternateSetting,
          name,
          layout: parseMemoryLayout(name),
        })
      }
    }
    DfuseDevice.lastSeen = cands.map((c) => `alt ${c.alt}: "${c.name || "(no name)"}"`)
    log(`DFU interfaces: ${DfuseDevice.lastSeen.join(", ") || "(none)"}`)

    let found = cands.find((c) => c.layout && /flash/i.test(c.layout.name))
    if (!found && isAt32Dfu(device)) {
      // names unreadable: the AT32F405 ROM bootloader's flash is alt 0
      const c = cands.find((c) => c.alt === 0) ?? cands[0]
      if (c) {
        found = { ...c, layout: AT32F405_FLASH }
        log("Interface name unreadable: using the AT32F405 flash layout (256 KB, 2 KB pages).")
      }
    }
    if (!found || !found.layout) {
      await device.close()
      throw new Error(
        `No DfuSe 'Internal Flash' interface found on this device (${DfuseDevice.lastSeen.join(", ") || "no DFU interface"}).`,
      )
    }

    await device.claimInterface(found.intf)
    await device.selectAlternateInterface(found.intf, found.alt)
    const transferSize = (await readTransferSize(device)) ?? 1024
    return new DfuseDevice(device, found.intf, found.alt, found.layout, transferSize)
  }

  async close() {
    try {
      await this.device.close()
    } catch {
      /* already gone */
    }
  }

  private async out(request: number, value: number, data?: Uint8Array) {
    const r = await this.device.controlTransferOut(
      {
        requestType: "class",
        recipient: "interface",
        request,
        value,
        index: this.interfaceNumber,
      },
      data as BufferSource | undefined,
    )
    if (r.status !== "ok") throw new Error(`DFU request ${request} failed: ${r.status}`)
  }

  private async in(request: number, value: number, length: number) {
    const r = await this.device.controlTransferIn(
      {
        requestType: "class",
        recipient: "interface",
        request,
        value,
        index: this.interfaceNumber,
      },
      length,
    )
    if (r.status !== "ok" || !r.data) throw new Error(`DFU request ${request} failed: ${r.status}`)
    return r.data
  }

  async getStatus() {
    const d = await this.in(DFU_GETSTATUS, 0, 6)
    return {
      status: d.getUint8(0),
      pollTimeout: d.getUint8(1) | (d.getUint8(2) << 8) | (d.getUint8(3) << 16),
      state: d.getUint8(4) as DfuState,
    }
  }

  /** Poll GETSTATUS until the device leaves the busy state. */
  private async waitIdle(expect: DfuState) {
    for (;;) {
      const s = await this.getStatus()
      if (s.state === DfuState.dfuERROR || s.status !== 0) {
        await this.out(DFU_CLRSTATUS, 0).catch(() => {})
        throw new Error(`DFU error (status ${s.status}, state ${s.state}).`)
      }
      if (s.state === expect) return s
      if (s.state !== DfuState.dfuDNBUSY && s.state !== DfuState.dfuDNLOAD_SYNC) {
        throw new Error(`Unexpected DFU state ${s.state} (expected ${expect}).`)
      }
      await sleep(Math.max(s.pollTimeout, 1))
    }
  }

  /** Bring the device to dfuIDLE. */
  async reset() {
    const s = await this.getStatus()
    if (s.state === DfuState.dfuERROR) await this.out(DFU_CLRSTATUS, 0)
    else if (s.state !== DfuState.dfuIDLE) await this.out(DFU_ABORT, 0)
    const t = await this.getStatus()
    if (t.state !== DfuState.dfuIDLE) throw new Error(`Device is not idle (state ${t.state}).`)
  }

  private async command(cmd: number, address?: number) {
    const buf = new Uint8Array(address === undefined ? 1 : 5)
    buf[0] = cmd
    if (address !== undefined) new DataView(buf.buffer).setUint32(1, address, true)
    await this.out(DFU_DNLOAD, 0, buf)
    await this.waitIdle(DfuState.dfuDNLOAD_IDLE)
  }

  private segmentAt(addr: number) {
    return this.layout.segments.find((s) => addr >= s.start && addr < s.end) ?? null
  }

  async erase(start: number, length: number, progress?: Progress) {
    const pages: number[] = []
    let addr = start
    while (addr < start + length) {
      const seg = this.segmentAt(addr)
      if (!seg) throw new Error(`Address 0x${addr.toString(16)} is outside flash.`)
      if (!seg.erasable) throw new Error(`Segment at 0x${seg.start.toString(16)} is not erasable.`)
      const page = addr - ((addr - seg.start) % seg.pageSize)
      pages.push(page)
      addr = page + seg.pageSize
    }
    for (const [i, page] of pages.entries()) {
      await this.command(DFUSE_ERASE_PAGE, page)
      progress?.("erase", i + 1, pages.length)
    }
  }

  async write(start: number, image: Uint8Array, progress?: Progress) {
    const end = start + image.length
    const seg = this.segmentAt(start)
    if (!seg || !this.segmentAt(end - 1)) throw new Error("Image does not fit in flash.")
    for (let off = 0; off < image.length; off += this.transferSize) {
      const chunk = image.subarray(off, Math.min(off + this.transferSize, image.length))
      await this.command(DFUSE_SET_ADDRESS, start + off)
      await this.out(DFU_DNLOAD, 2, chunk)
      await this.waitIdle(DfuState.dfuDNLOAD_IDLE)
      progress?.("write", off + chunk.length, image.length)
    }
  }

  /** Read back and compare.  Returns false if the bootloader refuses reads. */
  async verify(start: number, image: Uint8Array, progress?: Progress) {
    await this.command(DFUSE_SET_ADDRESS, start)
    await this.out(DFU_ABORT, 0)
    const size = this.transferSize
    for (let block = 0; block * size < image.length; block++) {
      const len = Math.min(size, image.length - block * size)
      let data: DataView
      try {
        data = await this.in(DFU_UPLOAD, block + 2, len)
      } catch {
        return false
      }
      for (let i = 0; i < len; i++) {
        if (data.getUint8(i) !== image[block * size + i]) {
          throw new Error(`Verify failed at 0x${(start + block * size + i).toString(16)}.`)
        }
      }
      progress?.("verify", block * size + len, image.length)
    }
    await this.out(DFU_ABORT, 0)
    return true
  }

  /** Leave DFU and start the application at `start`. */
  async leave(start: number) {
    await this.command(DFUSE_SET_ADDRESS, start)
    await this.out(DFU_DNLOAD, 0, new Uint8Array(0))
    try {
      await this.getStatus() // triggers manifestation; the device usually resets here
    } catch {
      /* device disconnected: expected */
    }
    await this.close()
  }
}

export const AT32F405_FLASH: MemoryLayout = parseMemoryLayout(
  "@Internal Flash  /0x08000000/128*02Kg",
)!

function isAt32Dfu(device: USBDevice) {
  return (
    device.vendorId === AT32_DFU_FILTER.vendorId &&
    device.productId === AT32_DFU_FILTER.productId
  )
}

async function getDescriptor(device: USBDevice, type: number, index: number, length: number, langId = 0) {
  const r = await device.controlTransferIn(
    { requestType: "standard", recipient: "device", request: 6, value: (type << 8) | index, index: langId },
    length,
  )
  if (r.status !== "ok" || !r.data) throw new Error("GET_DESCRIPTOR failed")
  return r.data
}

/** "<interface>:<alt>" -> iInterface string, read from the configuration descriptor. */
export async function readInterfaceNames(device: USBDevice) {
  const head = await getDescriptor(device, 2, 0, 9)
  const total = head.getUint16(2, true)
  const cfg = await getDescriptor(device, 2, 0, total)
  const wanted: { key: string; index: number }[] = []
  for (let i = 0; i + 1 < cfg.byteLength; ) {
    const len = cfg.getUint8(i)
    if (len === 0) break
    if (cfg.getUint8(i + 1) === 4 && len >= 9) {
      wanted.push({ key: `${cfg.getUint8(i + 2)}:${cfg.getUint8(i + 3)}`, index: cfg.getUint8(i + 8) })
    }
    i += len
  }
  const names = new Map<string, string>()
  if (!wanted.some((w) => w.index)) return names
  const langs = await getDescriptor(device, 3, 0, 255)
  const langId = langs.byteLength >= 4 ? langs.getUint16(2, true) : 0x0409
  for (const { key, index } of wanted) {
    if (!index) continue
    try {
      const d = await getDescriptor(device, 3, index, 255, langId)
      const n = Math.min(d.getUint8(0), d.byteLength)
      let str = ""
      for (let j = 2; j + 1 < n; j += 2) str += String.fromCharCode(d.getUint16(j, true))
      names.set(key, str)
    } catch {
      /* skip this one */
    }
  }
  return names
}

/** wTransferSize from the DFU functional descriptor (type 0x21) in the configuration descriptor. */
async function readTransferSize(device: USBDevice): Promise<number | null> {
  const get = (len: number) =>
    device.controlTransferIn(
      { requestType: "standard", recipient: "device", request: 6, value: 0x0200, index: 0 },
      len,
    )
  try {
    const head = await get(9)
    if (!head.data) return null
    const total = head.data.getUint16(2, true)
    const full = await get(total)
    const d = full.data
    if (!d) return null
    for (let i = 0; i + 1 < d.byteLength; ) {
      const len = d.getUint8(i)
      if (len === 0) break
      if (d.getUint8(i + 1) === 0x21 && len >= 7) return d.getUint16(i + 5, true)
      i += len
    }
  } catch {
    /* fall through */
  }
  return null
}

export type FlashOptions = {
  image: Uint8Array
  address?: number
  progress?: Progress
  log?: (msg: string) => void
}

/** Erase, write, verify (if readable) and start the firmware. */
export async function flashFirmware(dfu: DfuseDevice, opts: FlashOptions) {
  const { image, address = 0x08000000, progress, log = () => {} } = opts
  log(
    `${dfu.layout.name}: ${dfu.layout.segments.map((s) => `0x${s.start.toString(16)}-0x${s.end.toString(16)} (${s.pageSize / 1024} KB pages)`).join(", ")}, transfer ${dfu.transferSize} B`,
  )
  await dfu.reset()
  log(`Erasing ${image.length} bytes at 0x${address.toString(16)} ...`)
  await dfu.erase(address, image.length, progress)
  log("Writing ...")
  await dfu.write(address, image, progress)
  log("Verifying ...")
  const verified = await dfu.verify(address, image, progress)
  log(verified ? "Verify OK." : "Bootloader does not allow read-back: verify skipped.")
  await dfu.reset().catch(() => {})
  log("Starting firmware ...")
  await dfu.leave(address)
  return { verified }
}
