import { recommendGraphics } from './auto-graphics-policy'
import { confirmAction } from './confirm'
import { setNotice } from './feedback'
import { applyPreset, completePresets } from './graphics-presets'
import { getLanguage, t } from './i18n'
import { refreshRuntimes } from './pages/system'
import { formatChoiceLabel, settingValue } from './render'
import { state } from './state'
import { esc } from './ui'
import { views } from './views'

function available(): boolean {
  return !state.hardwarePending && !!state.hardware?.gpu && state.settingsLoaded
    && !state.config.gtx10 && !state.config.linux && !state.boot.platform?.importPath
    && !state.process?.active && !state.starting && !state.editingProfile && !state.updateInstalling
}

let pending = false

export async function chooseAutoGraphics(): Promise<void> {
  const ru = getLanguage() === 'ru'
  if (pending || !available()) {
    if (!pending) setNotice(ru ? 'Дождись определения ПК и закрой игру перед подбором графики.'
      : 'Wait for hardware detection and close the game before tuning graphics.', true)
    return
  }
  pending = true
  try {
    if (!state.runtimesChecked || state.runtimeLoading) await refreshRuntimes(false)
    const h = state.hardware
    const def = state.definitions.get('resolution')
    if (!available() || !h || !def) return
    const ready = (id: string) => state.runtimesChecked && !state.runtimeLoading
      && state.packages.some(pkg => pkg.id === id && pkg.status === 'Verified')
    const dpr = window.devicePixelRatio || 1
    const proposal = recommendGraphics({
      hardware: h, currentResolution: state.config.launch.resolution,
      screen: [Math.round(window.screen.width * dpr), Math.round(window.screen.height * dpr)],
      resolutions: def.choices, dlssReady: ready('dlss'), fsrReady: ready('fsr'),
    })
    const base = proposal && completePresets().find(preset => preset.id === proposal.tier)
    if (!proposal || !base) {
      setNotice(ru ? 'Не удалось подобрать настройки: проверь распознавание видеокарты и наличие DLSS или FSR в разделе «Модули».'
        : 'Could not recommend settings. Check GPU detection and verify DLSS or FSR in Modules.', true)
      return
    }
    const settings: Record<string, string> = { ...base.settings, upscaler: proposal.upscaler, upscaler_mode: proposal.mode, resolution: proposal.resolution }
    delete settings.frame_generator
    delete settings.frame_generation
    const launch = { ...base.launch, resolution: 'default', useMfgUnlocker: state.config.launch.useMfgUnlocker }
    const profile = state.config.activeProfile
    const dataDir = state.config.paths.dataDir
    const valuesSnapshot = JSON.stringify(state.values)
    const capability = JSON.stringify(state.packages)
    const launchSnapshot = JSON.stringify(state.config.launch)
    const n = (v?: number | null) => v ? (v / 2 ** 30).toLocaleString(getLanguage(), { maximumFractionDigits: 1 }) : '—'
    const suggestion = proposal.upscaler.toUpperCase() + ' ' + formatChoiceLabel(proposal.mode)
    const line = (label: string, value: string) => '<li>' + esc(label) + ': <strong>' + esc(value) + '</strong></li>'
    const changes = Object.entries(settings).filter(([k, v]) => v !== settingValue(k))
      .map(([k, v]) => line(t(state.definitions.get(k)?.label ?? k), formatChoiceLabel(v)))
    const ok = await confirmAction(ru ? 'Подбор графики под ПК' : 'Graphics setup for this PC',
      '<p>' + esc(h.gpu ?? '') + ' · ' + n(h.vramBytes) + (ru ? ' ГиБ VRAM · ' : ' GiB VRAM · ')
      + esc(h.cpuName ?? (h.logicalCores + (ru ? ' потоков' : ' threads'))) + ' · ' + n(h.ramBytes) + (ru ? ' ГиБ ОЗУ' : ' GiB RAM') + '</p>'
      + '<ul>' + line(ru ? 'Профиль графики' : 'Graphics profile', base.label + ' · ' + (launch.console === 'series-x' ? 'Series X' : 'Series S'))
      + line(ru ? 'Разрешение' : 'Resolution', proposal.resolution)
      + line(ru ? 'Масштабирование' : 'Upscaling', suggestion)
      + line(ru ? 'Генерация кадров' : 'Frame generation', ru ? 'Без изменений' : 'Unchanged') + '</ul>'
      + '<p>' + (ru ? 'Набор заменит графические параметры активного профиля. Сохранения, кэш и управление не меняются. Это стартовая рекомендация, а не замер FPS.'
        : 'This replaces graphics settings in the active profile. Saves, cache and controls are unchanged. This is a starting point, not an FPS benchmark.') + '</p>'
      + (changes.length ? '<details><summary>' + (ru ? 'Какие параметры изменятся' : 'View changed settings') + '</summary><ul>' + changes.join('') + '</ul></details>' : ''),
      ru ? 'Применить' : 'Apply')
    if (!ok) return
    if (!available() || JSON.stringify(state.values) !== valuesSnapshot
      || profile !== state.config.activeProfile || dataDir !== state.config.paths.dataDir
      || launchSnapshot !== JSON.stringify(state.config.launch) || capability !== JSON.stringify(state.packages)) {
      setNotice(ru ? 'Профиль изменился. Запусти автоподбор заново.' : 'The profile changed. Run the recommendation again.', true)
      return
    }
    applyPreset({ launch, settings }, ru ? 'Автоподбор графики' : 'Graphics recommendation')
    views.updateQuickGraphics()
  } finally {
    pending = false
  }
}
