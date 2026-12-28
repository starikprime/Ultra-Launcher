import { setNotice } from '../feedback'
import { renderMods, type ModChange, type ModList } from '../mods'
import { saveConfig } from '../persistence'
import { getLanguage } from '../i18n'
import { icons } from '../controls'
import { ultraIcon } from '../ultra-icons'
import { esc } from '../ui'
import { refreshRuntimes, drawRuntimeProgress } from './system'
import { el, settingValue, isBusyProcess, tx, larpRootDir } from '../render'
import { state } from '../state'
import { type Page, views } from '../views'
import { invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'

function modsLocked(): boolean {
  return state.modsBusy || isBusyProcess() || state.stopping || state.runtimeBusy || state.updateInstalling
}

async function refreshMods(): Promise<void> {
  if (state.tab === 'Mods' && !state.runtimesChecked && !state.runtimeBusy && !state.runtimeLoading && state.config.paths.larpExe) {
    void refreshRuntimes()
  }
  const id = ++state.modsRequest
  const root = state.config.paths.larpExe
  const extra = state.config.paths.modsDir
  try {
    const next = await invoke<ModList>('list_mods', { config: state.config })
    if (id !== state.modsRequest || root !== state.config.paths.larpExe || extra !== state.config.paths.modsDir) return
    state.mods = next
    if (state.tab === 'Mods') views.renderPane()
  } catch (error) {
    if (id === state.modsRequest && state.tab === 'Mods') setNotice(error, true)
  }
}

async function changeMods(action: () => Promise<unknown>): Promise<void> {
  if (modsLocked()) { views.renderPane(); return }
  state.modsBusy = true
  ++state.modsRequest
  const focusId = document.activeElement?.id
  if (state.tab === 'Mods') views.renderPane()
  try {
    await action()
  } catch (error) {
    setNotice(error, true)
  } finally {
    state.modsBusy = false
    await refreshMods()
    if (state.tab === 'Mods' && focusId && document.activeElement === document.body) el(focusId)?.focus({ preventScroll: true })
  }
}

async function setMod(change: ModChange, enabled: boolean): Promise<void> {
  switch (change.kind) {
    case 'native': {
      const previous = state.config.launch.disableNativeMods
      state.config.launch.disableNativeMods = !enabled
      try { await saveConfig('Native mods') }
      catch (error) { state.config.launch.disableNativeMods = previous; throw error }
      break
    }
    case 'file':
      await invoke('toggle_mod', { config: state.config, path: change.path, enabled })
      break
    case 'vise':
      await invoke('toggle_vise', { config: state.config, enabled })
      break
    case 'plugin':
    case 'script':
      await invoke('toggle_vise_item', { config: state.config, kind: change.kind, name: change.name, enabled })
  }
}

async function chooseModFolder(clear: boolean): Promise<void> {
  const old = state.config.paths.modsDir
  const selected = clear ? '' : await open({ directory: true, multiple: false, defaultPath: old || undefined })
  if (typeof selected !== 'string') return
  state.config.paths.modsDir = selected ? await invoke<string>('check_mods_dir', { config: state.config, path: selected }) : ''
  try { await saveConfig('Extra mods folder') }
  catch (error) { state.config.paths.modsDir = old; throw error }
}

let nativeOpen = false

function renderModsPage(): string {
  const ru = getLanguage() === 'ru'
  const root = larpRootDir()
  const disabled = !root || state.runtimeLoading || modsLocked()
  const mfgHint = () => {
    if (!state.config.launch.useMfgUnlocker) return ru ? 'Выключен · Параметры → Экран' : 'Off · Settings → Display'
    if (settingValue('frame_generator') !== 'dlss' || !['2x','3x','4x'].includes(settingValue('frame_generation')))
      return ru ? 'Неактивен · В разделе «Экран» выберите генератор DLSS и 2×, 3× или 4×' : 'Inactive · Select DLSS frame generation at 2×, 3× or 4× in Display'
    if (!state.packages.some(p => p.id === 'streamline' && p.status === 'Verified'))
      return ru ? 'Проверьте Streamline' : 'Verify Streamline first'
    return ru ? 'Включён в настройках · Меню Backspace после запуска игры' : 'Enabled in settings · Backspace in game'
  }
  const packages = [
    ['dlss', 'NVIDIA DLSS', ru ? 'Масштабирование изображения' : 'Image upscaling', ultraIcon('layers',26)],
    ['fsr', 'AMD FSR', ru ? 'Генерация кадров и масштабирование' : 'Frame generation and image upscaling', ultraIcon('wave',26)],
    ['streamline', 'NVIDIA Streamline', ru ? 'Поддержка функций NVIDIA' : 'NVIDIA features', ultraIcon('gpu',26)],
    ['mfg', 'Universal MFG Unlocker', ru ? 'Сторонний модуль для RTX 20/30/40' : 'Third-party module for RTX 20/30/40', ultraIcon('wave',26)],
    ['xess', 'Intel XeSS', ru ? 'Масштабирование изображения' : 'Image upscaling', ultraIcon('box',26)],
    ['agility', 'Direct3D 12 Agility SDK', ru ? 'Среда выполнения Direct3D 12' : 'Direct3D 12 runtime', ultraIcon('gpu',26)],
    ['sdl', 'SDL3', ru ? 'Окно игры и геймпад' : 'Game window and controller', ultraIcon('box',26)],
    ['dlss-rr', 'NVIDIA DLSS Ray Reconstruction', ru ? 'Снижение шума в отражениях и освещении' : 'Denoising for reflections and lighting', ultraIcon('layers',26)],
    ['dlss-latewarp', 'NVIDIA Reflex 2 Frame Warp', ru ? 'Снижение задержки камеры · импорт nvngx_latewarp.dll' : 'Camera latency reduction · import nvngx_latewarp.dll', ultraIcon('wave',26)],
  ]
  const rows = packages.map(([id, name, detail, icon]) => {
    const pkg = state.packages.find(candidate => candidate.id === id)
    if (!pkg) return ''
    const repair = pkg.status === 'Installed'
    const verified = pkg.status === 'Verified'
    const version = pkg.title.match(/\b\d+\.\d+(?:\.\d+)?\b/)?.[0] ?? ''
    const status = verified ? (ru ? 'Установлен' : tx('Verified')) : repair ? tx('Needs repair') : tx('Not installed')
    return `<article class="ut-row" title="${esc(pkg.title)}">
      <div class="ut-icon">${icon}</div>
      <div><p>${detail}</p><h3>${name} ${esc(version)}</h3>
        ${id === 'mfg' && verified ? '<p>' + esc(mfgHint()) + '</p>' : ''}
        ${pkg.missing.length ? '<p>' + tx('Missing: {0}', pkg.missing.join(', ')) + '</p>' : ''}
        ${pkg.mismatched.length ? '<p>' + tx('SHA-256 differs: {0}', pkg.mismatched.join(', ')) + '</p>' : ''}
        <div class="runtime-progress-slot" id="progress-${id}" hidden role="status">
          <div class="runtime-progress-meta"><span id="progress-label-${id}"></span><span id="progress-pct-${id}"></span></div>
          <div class="progress-track indeterminate" id="progress-track-${id}"><div class="progress-fill" id="progress-fill-${id}"></div></div>
        </div>
      </div>
      <div class="ut-module-state">
        <span class="ut-status" id="badge-${id}" data-status="${pkg.status}">${status}</span>
        ${verified ? '' : id === 'dlss-latewarp'
          ? `<button class="btn ut-outline" data-runtime="import" data-package="${id}" data-unavailable="${disabled}" aria-label="${tx('Import file…')} nvngx_latewarp.dll">${icons.upload}${tx('Import file…')}</button>`
          : `<button class="btn ut-outline" data-runtime="${id}" data-unavailable="${disabled}" aria-label="${repair ? tx('Repair') : tx('Install')} ${name}">${icons.download}${repair ? tx('Repair') : tx('Install')}</button>`}
      </div></article>`
  }).join('')
  return `<section class="ut-panel ut-modules">
    <div class="ut-title"><h1>${ru ? 'Модули' : tx('Mods')}</h1>
      <button class="btn ut-outline" id="verify-runtimes" data-action="refresh-runtimes"${disabled ? ' disabled' : ''}>${ultraIcon('reset',19)}${ru ? 'Проверить ещё раз' : tx('Verify all runtimes')}</button>
    </div>
    <h2 class="ut-heading">${ru ? 'Графика и плавность' : 'Graphics and performance'}</h2>
    ${rows || `<div class="ut-row"><p>${state.runtimeLoading ? tx('Checking…') : root ? tx('No components found. Recheck all to try again.') : (ru ? 'Укажите ядро в параметрах папок.' : 'Select the core in folder settings.')}</p></div>`}
    <details class="ut-expand" id="ut-mod-files"${nativeOpen ? ' open' : ''}>
      <summary>${ru ? 'Моды и плагины' : 'Mods and plugins'}</summary>
      ${renderMods(state.mods, state.config.paths.modsDir, state.config.launch.disableNativeMods, modsLocked())}
      <button type="button" class="btn ut-link" data-tab="Runtimes">${tx('Runtimes')}${icons.arrowRight}</button>
    </details>
    <footer class="ut-foot"><span class="ut-status">${icons.check}${ru ? 'Автосохранение' : 'Autosave'}</span>
      <button class="btn ut-link" data-open-runtime-folder=""${root ? '' : ' disabled'}>${tx('Open folder')}${ultraIcon('folder',19)}</button>
    </footer>
  </section>`
}

const modsPage: Page = {
  render: renderModsPage, restoreFocus: true,
  mounted() {
    const files = el<HTMLDetailsElement>('ut-mod-files')
    if (files) files.ontoggle = () => { if (files.isConnected) nativeOpen = files.open }
    drawRuntimeProgress()
  },
}

async function runModAction(name: string, triggerBtn?: HTMLButtonElement): Promise<void> {
  switch (name) {
    case 'mods-refresh':
      await refreshMods()
      break
    case 'mods-open':
      await invoke('open_mods_folder', { config: state.config, kind: triggerBtn?.dataset.folder })
      break
    case 'mods-clear':
    case 'mods-browse':
      await changeMods(() => chooseModFolder(name === 'mods-clear'))
      break
  }
}

export { changeMods, modsPage, refreshMods, runModAction, setMod }
