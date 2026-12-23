<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.
-->

<!-- Mag Split LP: trackball (PMW3610) settings, saved on the keyboard. Hidden
when neither half reports a trackball (older firmware or left half alone). -->

<script lang="ts">
  import { t } from "$lib/i18n/index.svelte"
  import CommitSlider from "$lib/components/commit-slider.svelte"
  import Switch from "$lib/components/switch.svelte"
  import * as ToggleGroup from "$lib/components/ui/toggle-group"
  import { keyboardContext } from "$lib/keyboard"
  import {
    POINTING_CPI_MAX,
    POINTING_CPI_MIN,
    POINTING_CPI_STEP,
    POINTING_NO_SCROLL_LAYER,
    POINTING_AUTO_LAYER_OFF,
    AUTO_LAYER_DEFAULT_TIMEOUT_MS,
    AUTO_LAYER_DELAY_MAX_MS,
    AUTO_LAYER_TIMEOUT_MAX_MS,
    type HMK_Pointing,
  } from "$lib/libhmk/commands/pointing"
  import { toast } from "svelte-sonner"

  const keyboard = keyboardContext.get()
  const numLayers = keyboard.metadata.numLayers

  let pointing = $state<HMK_Pointing | null>(null)
  let loaded = $state(false)

  $effect(() => {
    keyboard
      .getPointing()
      .then((p) => (pointing = p))
      .catch(() => (pointing = null))
      .finally(() => (loaded = true))
  })

  const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} ${t("s")}`

  async function update(patch: Partial<HMK_Pointing>) {
    if (!pointing) return
    const prev = pointing
    const next = { ...pointing, ...patch }
    pointing = next
    try {
      await keyboard.setPointing({ data: next })
    } catch {
      pointing = prev
      toast.error(t("Failed to save the trackball settings."))
    }
  }
</script>

{#if loaded && pointing}
  {@const p = pointing}
  <div class="flex flex-col gap-4 rounded-md border p-4">
    <div class="grid text-sm text-wrap">
      <span class="font-semibold">{t("Trackball")}</span>
      <span class="text-muted-foreground">
        {t("Saved on the keyboard and applied immediately. This setting applies globally across all profiles.")}
      </span>
    </div>
    <CommitSlider
      title={t("Pointer speed (CPI)")}
      description={t("Lower values move the cursor slower.")}
      min={POINTING_CPI_MIN}
      max={POINTING_CPI_MAX}
      step={POINTING_CPI_STEP}
      committed={p.cpi}
      onCommit={(v) => update({ cpi: v })}
    />
    <div class="flex flex-col gap-3">
      <span class="text-sm font-medium">{t("Direction")}</span>
      <Switch
        id="pointing-swap-xy"
        title={t("Swap X and Y")}
        checked={p.swapXY}
        onCheckedChange={(v) => update({ swapXY: v })}
      />
      <Switch
        id="pointing-invert-x"
        title={t("Invert X (left / right)")}
        checked={p.invertX}
        onCheckedChange={(v) => update({ invertX: v })}
      />
      <Switch
        id="pointing-invert-y"
        title={t("Invert Y (up / down)")}
        checked={p.invertY}
        onCheckedChange={(v) => update({ invertY: v })}
      />
    </div>
    <div class="flex flex-col gap-3">
      <div class="grid text-sm text-wrap">
        <span class="font-medium">{t("Scroll layer")}</span>
        <span class="text-muted-foreground">
          {t("While this layer is active (e.g. hold a key assigned MO of that layer), rolling the ball scrolls instead of moving the cursor.")}
        </span>
      </div>
      <ToggleGroup.Root
        type="single"
        variant="outline"
        class="justify-start"
        bind:value={
          () =>
            p.scrollLayer < numLayers
              ? String(p.scrollLayer)
              : String(POINTING_NO_SCROLL_LAYER),
          (v) => {
            if (v === "") return
            update({ scrollLayer: Number(v) })
          }
        }
      >
        <ToggleGroup.Item value={String(POINTING_NO_SCROLL_LAYER)}>
          {t("None")}
        </ToggleGroup.Item>
        {#each { length: numLayers - 1 }, i (i)}
          <ToggleGroup.Item value={String(i + 1)}>{i + 1}</ToggleGroup.Item>
        {/each}
      </ToggleGroup.Root>
      <CommitSlider
        title={t("Scroll speed")}
        description={t("Ball movement needed for one scroll step. Lower values scroll faster.")}
        min={5}
        max={200}
        step={5}
        committed={p.scrollDivisor}
        onCommit={(v) => update({ scrollDivisor: v })}
      />
      <Switch
        id="pointing-invert-scroll"
        title={t("Invert scroll direction")}
        checked={p.invertScroll}
        onCheckedChange={(v) => update({ invertScroll: v })}
      />
    </div>
    <div class="flex flex-col gap-3">
      <div class="grid text-sm text-wrap">
        <span class="font-medium">{t("Auto mouse layer")}</span>
        <span class="text-muted-foreground">
          {t("This layer turns on while the ball is moving and turns off again a while after it stops. Holding a mouse button keeps it on. Put the mouse buttons on this layer.")}
        </span>
      </div>
      <ToggleGroup.Root
        type="single"
        variant="outline"
        class="justify-start"
        bind:value={
          () =>
            p.autoLayer > 0 && p.autoLayer < numLayers
              ? String(p.autoLayer)
              : String(POINTING_AUTO_LAYER_OFF),
          (v) => {
            if (v === "") return
            const layer = Number(v)
            update({
              autoLayer: layer,
              // configs saved before this setting existed have 0 stored
              ...(layer && p.autoLayerTimeoutMs === 0
                ? { autoLayerTimeoutMs: AUTO_LAYER_DEFAULT_TIMEOUT_MS }
                : {}),
            })
          }
        }
      >
        <ToggleGroup.Item value={String(POINTING_AUTO_LAYER_OFF)}>
          {t("Off")}
        </ToggleGroup.Item>
        {#each { length: numLayers - 1 }, i (i)}
          <ToggleGroup.Item value={String(i + 1)}>{i + 1}</ToggleGroup.Item>
        {/each}
      </ToggleGroup.Root>
      {#if p.autoLayer > 0 && p.autoLayer < numLayers}
        <CommitSlider
          title={t("Delay before the layer turns on")}
          description={t("How long the ball must keep moving before the layer turns on. 0 turns it on immediately; a little delay avoids switching on an accidental touch.")}
          min={0}
          max={Math.min(1000, AUTO_LAYER_DELAY_MAX_MS)}
          step={10}
          committed={p.autoLayerDelayMs}
          display={seconds}
          onCommit={(v) => update({ autoLayerDelayMs: v })}
        />
        <CommitSlider
          title={t("Time until back to the default layer")}
          description={t("How long after the ball stops the layer turns off.")}
          min={100}
          max={Math.min(5000, AUTO_LAYER_TIMEOUT_MAX_MS)}
          step={100}
          committed={p.autoLayerTimeoutMs}
          display={seconds}
          onCommit={(v) => update({ autoLayerTimeoutMs: v })}
        />
      {/if}
    </div>
  </div>
{/if}
