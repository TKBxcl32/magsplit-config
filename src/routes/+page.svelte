<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

This program is distributed in the hope that it will be useful, but WITHOUT
ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
FOR A PARTICULAR PURPOSE. See the GNU General Public License for more
details.

You should have received a copy of the GNU General Public License along with
this program. If not, see <https://www.gnu.org/licenses/>.
-->

<script lang="ts">
  import { base } from "$app/paths"
  import {
    CableIcon,
    CheckIcon,
    BluetoothIcon,
    CpuIcon,
    KeyboardIcon,
    ShapesIcon,
  } from "@lucide/svelte"
  import Footer from "$lib/components/footer.svelte"
  import { Button } from "$lib/components/ui/button"
  import Configurator from "$lib/configurator/configurator.svelte"
  import { t } from "$lib/i18n/index.svelte"
  import type { Keyboard } from "$lib/keyboard"
  import { connect } from "$lib/keyboard/hmk-keyboard.svelte"
  import {
    grantedHalf,
    openSplit,
    pickHalf,
    type Side,
  } from "$lib/keyboard/split-keyboard.svelte"
  import { HMK_FIRMWARE_MAX_VERSION } from "$lib/libhmk"
  import { toast } from "svelte-sonner"

  let keyboard: Keyboard | null = $state(null)
  // split connect: which halves have been chosen so far (null = not in progress)
  let picking = $state<{ left: HIDDevice | null; right: HIDDevice | null } | null>(
    null,
  )
  let busy = $state(false)

  const onDisconnect = ({ metadata: { name } }: Keyboard) => {
    toast.success(t("{name} disconnected.", { name }))
    keyboard = null
  }

  const connected = (kb: Keyboard | null) => {
    keyboard = kb
    if (!kb) return
    let message = t("Successfully connected to {name}.", {
      name: kb.metadata.name,
    })
    if (kb.version < HMK_FIRMWARE_MAX_VERSION) {
      message += t(" Newer version of the firmware is available.")
    }
    toast.success(message)
  }

  async function finishSplit() {
    if (!picking?.left || !picking.right) return
    const { left, right } = picking
    picking = null
    connected(await openSplit(left, right, onDisconnect))
  }

  // Opens the chooser for one half; the chooser needs a fresh click, so if the
  // browser refuses (the click "expired" while the user was picking the other
  // half), the button for that half stays on screen.
  async function choose(side: Side) {
    if (!picking) return
    busy = true
    try {
      const dev = await pickHalf(side)
      if (!dev) {
        toast.error(t("No device was selected."))
        return
      }
      picking[side] = dev
      if (side === "left" && !picking.right) {
        toast.success(t("Left half connected."))
        try {
          picking.right = await pickHalf("right")
        } catch {
          /* no user activation left: the "right" button is shown instead */
        }
      }
      await finishSplit()
    } catch (err) {
      toast.error(String(err))
    } finally {
      busy = false
    }
  }

  async function handleConnectSplit() {
    if (!("hid" in navigator)) {
      toast.error(t("WebHID is not supported in this browser."))
      return
    }
    busy = true
    try {
      picking = { left: await grantedHalf("left"), right: await grantedHalf("right") }
      if (picking.left && picking.right) return await finishSplit()
      // both still missing: open the left chooser right away (same click)
      if (!picking.left) await choose("left")
      else await choose("right")
    } catch (err) {
      toast.error(String(err))
    } finally {
      busy = false
    }
  }

  async function handleConnectOne() {
    try {
      connected(await connect(onDisconnect))
    } catch (err) {
      toast.error(String(err))
    }
  }
</script>

{#if keyboard}
  <Configurator {keyboard} />
{:else}
  <main class="py-24">
    <div class="mx-auto max-w-7xl px-6">
      <div class="mx-auto max-w-2xl text-center">
        <h1 class="text-5xl font-semibold tracking-tight">
          {t("Mag Split LP Configurator")}
        </h1>
        <p class="mt-4 text-lg font-medium text-wrap text-muted-foreground">
          {t("landing.desc")}
        </p>
        <p class="mt-2 text-sm text-muted-foreground">
          {t("Based on hmkconf by peppapighs (GPL-3.0).")}
        </p>
        <div class="mt-6 flex flex-wrap items-center justify-center gap-4">
          <Button disabled={busy} onclick={handleConnectSplit} size="lg">
            <CableIcon />
            {t("Connect Both Halves")}
          </Button>
          <Button onclick={handleConnectOne} size="lg" variant="outline">
            <CableIcon />
            {t("Connect One Half")}
          </Button>
          <Button href="{base}/flash" size="lg" variant="outline">
            <CpuIcon />
            {t("Flash Firmware")}
          </Button>
          <Button href="{base}/flash-xiao" size="lg" variant="outline">
            <BluetoothIcon />
            {t("Flash XIAO")}
          </Button>
          <Button href="{base}/keytest" size="lg" variant="outline">
            <KeyboardIcon />
            {t("Key Test")}
          </Button>
          <Button href="{base}/demo" size="lg" variant="outline">
            <ShapesIcon />
            {t("Try Demo")}
          </Button>
        </div>

        {#if picking}
          <div class="mx-auto mt-8 max-w-md rounded-lg border p-4 text-left">
            <div class="mb-3 font-semibold">{t("connect.waiting")}</div>
            <p class="mb-4 text-sm text-muted-foreground">
              {t(picking.left ? "connect.step2" : "connect.step1")}
            </p>
            <div class="flex gap-2">
              {#each ["left", "right"] as const as side (side)}
                <Button
                  class="flex-1"
                  disabled={busy || !!picking[side] || (side === "right" && !picking.left)}
                  onclick={() => choose(side)}
                  variant={picking[side] ? "outline" : "default"}
                >
                  {#if picking[side]}<CheckIcon />{/if}
                  {t(side === "left" ? "Select the LEFT half" : "Select the RIGHT half")}
                </Button>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    </div>
  </main>
  <Footer />
{/if}
