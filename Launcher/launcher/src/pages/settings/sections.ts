import {
  advancedEngineFields, advancedOverrideFields, dualsenseFields, gameTabLaunchFields,
  gameTabPathKeys, graphicsTabFields, keybindGroups, postfxFields, settingsTabs, stickFields, upscalingTabFields, worldFields,
} from '../../controls'
import type { Definition, SettingsTab } from '../../types'
import { bindingDefaults } from './bindings'
import { getLanguage, t } from '../../i18n'

export type Section = { id: SettingsTab; label: string; keys: string[] }

export const simpleTabs: SettingsTab[] = ['game', 'upscaling', 'graphics', 'controller', 'folders', 'launcher']
const names: Partial<Record<SettingsTab, [string, string]>> = {
  game: ['Игра', 'Game'], upscaling: ['Экран', 'Display'], graphics: ['Графика', 'Graphics'],
  controller: ['Управление', 'Controls'], folders: ['Папки', 'Folders'], launcher: ['Лаунчер', 'Launcher'],
  quality: ['Экран и масштабирование', 'Display & Upscaling'],
}

export function tabLabel(id: SettingsTab): string {
  const pair = names[id]
  if (pair) return getLanguage() === 'ru' ? pair[0] : t(pair[1])
  return t(settingsTabs.find(item => item.id === id)!.label)
}

const primaryDisplay = ['resolution', 'display_mode', 'frame_rate', 'hdr', 'upscaler', 'upscaler_mode', 'frame_generation', 'frame_generator', 'useMfgUnlocker']
const game = ['console', ...gameTabLaunchFields, 'perfOverlay', 'hidePipelineBanner', 'first_person']
const graphics = [...worldFields, 'motion_blur', 'depth_of_field']

export function settingsSections(definitions: Iterable<Definition>, overrides: readonly string[] = []): Section[] {
  const sections: Record<SettingsTab, string[]> = {
    graphics,
    upscaling: primaryDisplay,
    quality: [...graphicsTabFields, ...upscalingTabFields].filter(key => !game.includes(key) && !primaryDisplay.includes(key)),
    effects: postfxFields.filter(key => !game.includes(key) && !graphics.includes(key)),
    keybinds: [...Object.keys(bindingDefaults), ...keybindGroups.flatMap(group => group.actions.map(action => action.key))],
    controller: [...dualsenseFields, ...stickFields],
    game: [...game, ...overrides.map(id => 'runner-' + id)],
    launcher: ['language', 'uiScale', 'theme', 'palette', 'version', 'rememberWindowState', 'desktopShortcut', 'prepareMode'],
    folders: [...gameTabPathKeys, 'importSaves', 'driverProfile'],
    advanced: [...advancedEngineFields.filter(key => key !== 'prepareMode'), ...advancedOverrideFields, 'shaderReplace'],
    experimental: [...definitions].filter(def => def.advanced).map(def => def.key),
  }
  return settingsTabs.map(({ id }) => ({ id, label: tabLabel(id), keys: sections[id] }))
}

// Only When::Start settings must wait for another launch. When::Reset
// settings can also take effect when the game recreates its renderer.
export const startOnly = new Set([
  'resolution', 'hdr', 'depth_of_field', 'vignette', 'aim_vignette', 'dark_edges',
  'heat_haze', 'reflection_quality', 'prompts',
])
