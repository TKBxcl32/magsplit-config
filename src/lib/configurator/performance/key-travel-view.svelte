<!--
Live key travel view: a switch cross-section that follows the selected key's
distance, a travel scale with the actuation point and the current Rapid
Trigger thresholds, and whether the key is registered (simulated from the
polled distance with the firmware's state machine, see rt-sim.ts).
-->
<script lang="ts">
  import { untrack } from "svelte"
  import { displayDistance, SWITCH_DISTANCE_MM } from "$lib/distance"
  import { t } from "$lib/i18n/index.svelte"
  import { HMK_MAX_DISTANCE } from "$lib/libhmk"
  import {
    initialRTState,
    nextThreshold,
    stepRT,
    type RTState,
  } from "$lib/libhmk/rt-sim"
  import { globalStateContext, performanceStateContext } from "../context.svelte"
  import { actuationQueryContext } from "../queries/actuation-query.svelte"
  import { analogInfoQueryContext } from "../queries/analog-info-query.svelte"

  const globalState = globalStateContext.get()
  const performanceState = performanceStateContext.get()
  const analogInfoQuery = analogInfoQueryContext.get()
  const { current: actuationMap } = $derived(
    actuationQueryContext.get().actuationMap,
  )

  const key = $derived.by(() => {
    const [first] = performanceState.keys
    return first ?? null
  })
  const actuation = $derived(
    key !== null && actuationMap ? actuationMap[key] : null,
  )

  $effect(() => {
    analogInfoQuery.liveView = globalState.tab === "performance" && key !== null
    return () => (analogInfoQuery.liveView = false)
  })

  const distance = $derived(
    key !== null ? (analogInfoQuery.analogInfo.current?.[key]?.distance ?? 0) : 0,
  )

  let rt: RTState = $state(initialRTState)
  let peak = $state(0)
  $effect(() => {
    // restart the simulation when the key or its settings change
    void key
    void actuation
    rt = initialRTState
    peak = 0
  })
  $effect(() => {
    const d = distance
    if (!actuation) return
    const a = actuation
    untrack(() => {
      rt = stepRT(rt, d, a)
      peak = Math.max(peak * 0.995, d)
    })
  })
  const next = $derived(actuation ? nextThreshold(rt, actuation) : null)
  const rtEnabled = $derived((actuation?.rtDown ?? 0) > 0)

  // geometry (SVG units)
  const H = 300
  const TOP = 30
  const TRAVEL = 220
  const y = (d: number) => TOP + (d / HMK_MAX_DISTANCE) * TRAVEL
  const ticks = Array.from({ length: SWITCH_DISTANCE_MM * 2 + 1 }, (_, i) => i / 2)

  const stem = $derived((distance / HMK_MAX_DISTANCE) * 46)
  const springTop = $derived(150 + stem)
  const spring = $derived.by(() => {
    const top = springTop
    const bottom = 228
    const n = 7
    const pts: string[] = []
    for (let i = 0; i <= n * 2; i++) {
      const py = top + ((bottom - top) * i) / (n * 2)
      pts.push(`${i % 2 ? 98 : 62},${py.toFixed(1)}`)
    }
    return pts.join(" ")
  })
</script>

<div class="flex h-full flex-col gap-2">
  <div class="font-semibold">{t("Key Press Visualization")}</div>
  {#if key === null || !actuation}
    <div
      class="grid flex-1 place-items-center rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground"
    >
      {t("Select a key to see its travel.")}
    </div>
  {:else}
    <svg viewBox="0 0 300 {H}" class="w-full max-w-80 select-none">
      <!-- switch cross-section -->
      <g class="text-muted-foreground">
        <!-- bottom housing -->
        <path
          d="M14 170 H146 V240 H120 V252 H40 V240 H14 Z"
          class="fill-muted stroke-current"
          stroke-width="1.5"
        />
        <!-- magnet / sensor -->
        <rect x="66" y="252" width="28" height="10" rx="2" class="fill-current opacity-60" />
        <text x="80" y="278" text-anchor="middle" class="fill-current text-[10px]">
          {t("Sensor")}
        </text>
        <polyline
          points={spring}
          fill="none"
          class="stroke-current"
          stroke-width="2"
          stroke-linejoin="round"
        />
      </g>
      <!-- stem + keycap, moves with the key -->
      <g transform="translate(0 {stem})">
        <rect
          x="10"
          y="70"
          width="140"
          height="22"
          rx="5"
          class={rt.pressed ? "fill-primary" : "fill-muted-foreground/60"}
        />
        <rect
          x="64"
          y="92"
          width="32"
          height="58"
          rx="3"
          class={rt.pressed ? "fill-primary/70" : "fill-muted-foreground/40"}
        />
        <rect x="70" y="140" width="20" height="10" rx="1" class="fill-sky-500" />
      </g>
      <!-- top housing (drawn over the stem) -->
      <path
        d="M24 120 H58 V170 H24 Z M102 120 H136 V170 H102 Z"
        class="fill-muted stroke-muted-foreground"
        stroke-width="1.5"
      />

      <!-- travel scale -->
      <g transform="translate(190 0)">
        {#each ticks as mm (mm)}
          {@const ty = TOP + (mm / SWITCH_DISTANCE_MM) * TRAVEL}
          <line x1="-6" x2="0" y1={ty} y2={ty} class="stroke-muted-foreground" />
          <text
            x="-10"
            y={ty + 3}
            text-anchor="end"
            class="fill-muted-foreground text-[9px] tabular-nums">{mm.toFixed(2)}</text
          >
        {/each}
        <rect
          x="4"
          y={TOP}
          width="20"
          height={TRAVEL}
          rx="3"
          class="fill-muted stroke-muted-foreground"
        />
        <rect
          x="4"
          y={TOP}
          width="20"
          height={Math.max(0, y(distance) - TOP)}
          rx="3"
          class={rt.pressed ? "fill-primary" : "fill-muted-foreground/50"}
        />
        <line x1="2" x2="26" y1={y(peak)} y2={y(peak)} class="stroke-muted-foreground" stroke-dasharray="2 2" />

        <!-- actuation point -->
        <line
          x1="0"
          x2="30"
          y1={y(actuation.actuationPoint)}
          y2={y(actuation.actuationPoint)}
          class="stroke-orange-500"
          stroke-width="2"
        />
        <text x="33" y={y(actuation.actuationPoint) + 3} class="fill-orange-500 text-[10px]">
          {displayDistance(actuation.actuationPoint)}
        </text>

        {#if rtEnabled && next}
          {#if next.release !== null && next.release !== actuation.actuationPoint}
            <line
              x1="0"
              x2="30"
              y1={y(next.release)}
              y2={y(next.release)}
              class="stroke-sky-500"
              stroke-width="2"
              stroke-dasharray="4 2"
            />
            <text x="33" y={y(next.release) + 3} class="fill-sky-500 text-[10px]">
              ↑{displayDistance(next.release)}
            </text>
          {/if}
          {#if next.press !== null && next.press !== actuation.actuationPoint}
            <line
              x1="0"
              x2="30"
              y1={y(next.press)}
              y2={y(next.press)}
              class="stroke-orange-400"
              stroke-width="2"
              stroke-dasharray="4 2"
            />
            <text x="33" y={y(next.press) + 3} class="fill-orange-400 text-[10px]">
              ↓{displayDistance(next.press)}
            </text>
          {/if}
        {/if}
      </g>
    </svg>

    <div class="grid grid-cols-2 gap-2 text-sm">
      <div class="rounded-md border p-2">
        <div class="text-xs text-muted-foreground">{t("Travel")}</div>
        <div class="font-mono text-lg tabular-nums">{displayDistance(distance)}mm</div>
      </div>
      <div class="rounded-md border p-2">
        <div class="text-xs text-muted-foreground">{t("State")}</div>
        <div class="text-lg font-semibold {rt.pressed ? 'text-primary' : 'text-muted-foreground'}">
          {rt.pressed ? t("Pressed") : t("Released")}
        </div>
      </div>
    </div>
    <ul class="space-y-0.5 text-xs text-muted-foreground">
      <li><span class="text-orange-500">━</span> {t("Actuation point")}</li>
      {#if rtEnabled}
        <li><span class="text-sky-500">┅</span> {t("Releases when it rises above this")}</li>
        <li><span class="text-orange-400">┅</span> {t("Presses again when it goes below this")}</li>
      {/if}
      <li>{t("keyview.note")}</li>
    </ul>
  {/if}
</div>
