// Mag Split LP firmware build info: "MAGSPLIT_FW <semver> <Mmm dd yyyy> <hh:mm:ss>"
// (libhmk-magsplit include/magsplit_version.h). Read from the keyboard with
// COMMAND_GET_BUILD_INFO and found in .bin images by its prefix.

export type BuildInfo = {
  version: string
  // build time as written by the compiler (local time of the build machine)
  built: Date | null
  raw: string
}

const PREFIX = "MAGSPLIT_FW "
const RE = /^MAGSPLIT_FW (\d+\.\d+\.\d+)(?: ([A-Z][a-z]{2}) +(\d{1,2}) (\d{4}) (\d{2}):(\d{2}):(\d{2}))?/
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export function parseBuildInfo(raw: string): BuildInfo | null {
  const m = raw.match(RE)
  if (!m) return null
  const [, version, mon, d, y, hh, mm, ss] = m
  const mi = mon ? MONTHS.indexOf(mon) : -1
  const built = mi >= 0 ? new Date(+y, mi, +d, +hh, +mm, +ss) : null
  return { version, built, raw: m[0] }
}

export function findBuildInfo(image: Uint8Array): BuildInfo | null {
  const needle = new TextEncoder().encode(PREFIX)
  outer: for (let i = 0; i + needle.length <= image.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (image[i + j] !== needle[j]) continue outer
    }
    let end = i
    while (end < image.length && end - i < 64 && image[end] >= 0x20 && image[end] < 0x7f) end++
    const info = parseBuildInfo(new TextDecoder().decode(image.subarray(i, end)))
    if (info) return info
  }
  return null
}

function semver(v: string) {
  return v.split(".").map(Number)
}

/** <0 if a is older than b, 0 if the same build, >0 if newer. */
export function compareBuildInfo(a: BuildInfo, b: BuildInfo): number {
  const [x, y] = [semver(a.version), semver(b.version)]
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  const [ta, tb] = [a.built?.getTime() ?? 0, b.built?.getTime() ?? 0]
  return Math.sign(ta - tb)
}

export function displayBuildInfo(info: BuildInfo) {
  if (!info.built) return `v${info.version}`
  const p = (n: number) => String(n).padStart(2, "0")
  const d = info.built
  return `v${info.version} (${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())})`
}
