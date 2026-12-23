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
  import * as KeyboardEditor from "$lib/components/keyboard-editor"
  import type { WithoutChildren } from "$lib/utils"
  import type { ComponentProps } from "svelte"
  import RemapKeyboard from "./remap-keyboard.svelte"
  import RemapMenu from "./remap-menu.svelte"
  import RemapMenubar from "./remap-menubar.svelte"
  import { t } from "$lib/i18n/index.svelte"
  import { toast } from "svelte-sonner"
  import {
    displayLayoutContext,
    globalStateContext,
    remapStateContext,
  } from "../context.svelte"
  import { keymapQueryContext } from "../queries/keymap-query.svelte"
  import { RemapEditor, remapEditorContext } from "./remap-editor.svelte"
  import { BulkMods, bulkModsContext } from "../combos/bulk-mods.svelte"

  const {
    ...props
  }: WithoutChildren<ComponentProps<typeof KeyboardEditor.Root>> = $props()

  const globalState = globalStateContext.get()
  const remapState = remapStateContext.get()
  const displayLayout = displayLayoutContext.get()
  const displayOrder = () => displayLayout.displayKeys.map(({ key }) => key)
  const editor = new RemapEditor(remapState, keymapQueryContext.get(), displayOrder)
  remapEditorContext.set(editor)
  bulkModsContext.set(new BulkMods(remapState, editor))

  // Delete/Backspace: unassign, Ctrl+Z: undo, Ctrl+A: select all,
  // Ctrl+C/Ctrl+V: copy/paste, Esc: deselect
  const onkeydown = (e: KeyboardEvent) => {
    if (globalState.tab !== "remap") return
    const el = e.target
    if (el instanceof Element && el.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return
    const mod = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    if (!mod && (e.key === "Delete" || e.key === "Backspace")) {
      if (remapState.keys.size === 0) return
      e.preventDefault()
      editor.clearSelected()
    } else if (!mod && e.key === "Escape") {
      remapState.keys.clear()
    } else if (mod && k === "z") {
      e.preventDefault()
      editor.undo()
    } else if (mod && k === "a") {
      e.preventDefault()
      for (const key of displayOrder()) remapState.keys.add(key)
    } else if (mod && k === "c") {
      const n = editor.copySelection()
      if (n) toast.success(t("Copied {n} keys", { n }))
    } else if (mod && k === "v") {
      if (remapState.clipboard.length === 0 || remapState.keys.size === 0) return
      e.preventDefault()
      editor.paste()
    }
  }
</script>

<svelte:window {onkeydown} />

<KeyboardEditor.Root {...props}>
  <KeyboardEditor.Pane>
    <RemapKeyboard />
    <RemapMenubar />
  </KeyboardEditor.Pane>
  <KeyboardEditor.Handle />
  <KeyboardEditor.Pane>
    <KeyboardEditor.Container>
      <RemapMenu />
    </KeyboardEditor.Container>
  </KeyboardEditor.Pane>
</KeyboardEditor.Root>
