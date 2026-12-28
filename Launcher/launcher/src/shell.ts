import { ultraIcon } from './ultra-icons'
import { showFirstRun } from './pages/first-run'
import { requiredSetupFailure, syncRunnerControls } from './runner-settings'
import { actionbar, requestPlayAfterFocus, updateActionbar, updateTopbarLiveChip } from './actionbar'
import { applyGraphicsPreset } from './graphics-presets'
import { chooseAutoGraphics } from './auto-graphics'
import { handleFitAction } from './vram-fit'
import { setPlayWhenDone } from './preparation'
import { checkForUpdates, dismissUpdate, drawUpdateUi, guardRepeat, showPreviousVersions, showUpdate, updateLocksClose } from './updates'
import { icons, pathsReady } from './controls'
import { flashCopied, renderNotice, setNotice, updateSyncPill } from './feedback'
import { getLanguage, setLanguage, t } from './i18n'
import { confirmAction } from './confirm'
import { updateCrashCard } from './pages/crash-card'
import { refreshBindings } from './pages/keybinds'
import { logsPage, renderLogActions, runLogAction } from './pages/logs'
import { modsPage, refreshMods, runModAction } from './pages/mods'
import { playHeading, playPage, updateQuickGraphics, updateShaderDrawer } from './pages/play'
import { refreshSaveSources, runSaveAction, savesPage } from './pages/saves'
import {
  applyBestPreset,
  drawSettingsTabContent,
  flushPendingWrites,
  refreshSettingsViewPreservingFocus,
  resetActiveSettingsTab,
  resetSetting,
  selectSettingsSection,
  syncSettingsCounts,
  settingsPage,
} from './pages/settings'
import {
  installRuntimeIds,
  refreshPcChecks,
  refreshRuntimes,
  runSetupAction,
  systemPage,
} from './pages/system'
import {
  CORE_TOKEN_KEYS,
  PALETTE_PRESETS,
  THEME_TOKENS,
  applyThemeToDocument,
  buildThemeForPreset,
  contrastInkForHex,
  detectActivePreset,
  formatCssTokensSnippet,
  getPreset,
  hasCustomTokenOverrides,
  isValidHex,
  normalizeHex,
  resolveEffectiveTokens,
} from './palette'
import { changePath, pickPath, refreshReady } from './paths'
import { refreshSettings, saveConfig, scheduleColorSave } from './persistence'
import {
  dlssFgStackState,
  el,
  isBusyProcess,
  larpRootDir,
  replaceContent,
  selectedRuntimes,
  tx,
} from './render'
import { profileEditBlocked, refreshProfileControls, renderProfileControls, renderProfileSelect, runProfileAction } from './profiles'
import { state } from './state'
import { type ProcessKind, type Tab } from './types'
import { esc } from './ui'
import { connectViews, type Page } from './views'
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'

const pages: Record<Tab, { label: string; icon: string; page: Page }> = {
  Play: { label: 'Play', icon: ultraIcon('home', 19), page: playPage },
  Settings: { label: 'Settings', icon: ultraIcon('settings', 19), page: settingsPage },
  Saves: { label: 'Saves', icon: ultraIcon('folder', 19), page: savesPage },
  Mods: { label: 'Mods', icon: ultraIcon('grid', 19), page: modsPage },
  System: { label: 'System', icon: ultraIcon('pc', 19), page: systemPage },
  Logs: { label: 'Logs', icon: ultraIcon('log', 19), page: logsPage },
}

const app = document.querySelector<HTMLDivElement>('#app')!

function stationLabel(id:string, label:string) {
  const names:Record<string,string> = {Play:'Главная', Settings:'Параметры', Saves:'Прогресс', Mods:'Модули', System:'Компьютер', Logs:'Журнал'}
  return document.documentElement.lang.startsWith('ru') ? names[id] || t(label) : t(label)
}

function getPageTitleHtml(): string {
  return esc(state.tab === 'Play' ? playHeading()[0] : stationLabel(state.tab,state.tab))
}

function getTopbarSubtitle(): string {
  switch (state.tab) {
    case 'Play':
      return playHeading()[1]
    case 'System':
      return ''
    case 'Settings':
      // Launcher writes load at startup; only the in-game F10 menu applies changes live.
      return state.process?.active && state.process.kind === 'play' ? t('Changes here apply the next time you start the game. Press F10 in game to change settings now.') : ''
    case 'Mods':
      return t('Changes apply the next time you play.')
    case 'Saves':
      return t('Ultra backs up your saves before every import or update.')
    case 'Logs':
      return ''
  }
}

function updatePaletteTrigger(): void {
  const active = detectActivePreset(state.config.theme)
  const custom = hasCustomTokenOverrides(state.config.theme)
  const preset = getPreset(active)
  const resolved = resolveEffectiveTokens(state.config.theme)
  const nameEl = el('palette-trigger-name')
  if (nameEl || document.querySelector('.theme-chip[data-preset]')) syncSettingsCounts()
  const swatchesEl = el('palette-trigger-swatches')
  if (nameEl) nameEl.textContent = custom ? t('{0} (Custom)', t(preset.name)) : t(preset.name)
  if (swatchesEl) {
    swatchesEl.innerHTML = [resolved.bg, resolved.surface, resolved.accent]
      .map(c => `<span class="swatch-dot" style="background:${c}"></span>`)
      .join('')
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.theme-chip[data-preset]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.preset === active && !custom))
  }
}

function updateSystemBadge(): void {
  const badge = el('nav-badge-system')
  const tab = el('tab-System')
  if (!badge || !tab) return
  const checks = state.setupChecks.filter(check => check.status === 'bad' || check.status === 'warn').length
  const runtimes = state.runtimesChecked ? selectedRuntimes().pending.length : 0
  badge.hidden = checks + runtimes === 0
  badge.textContent = String(checks + runtimes)
  if (badge.hidden) {
    tab.title = t('System')
    tab.removeAttribute('aria-description')
  } else {
    const detail = t('PC checks needing attention · {0} · Runtimes pending · {1}', checks, runtimes)
    tab.title = t('System') + ' · ' + detail
    tab.setAttribute('aria-description', detail)
  }
}

function updateChrome(): void {
  const profileSelect = el<HTMLSelectElement>('play-profile')
  const profileControls = el<HTMLFieldSetElement>('profile-controls')
  if (profileSelect) profileSelect.disabled = profileEditBlocked()
  if (profileControls) profileControls.disabled = profileEditBlocked()
  const pane = el('pane')
  if (pane) pane.inert = state.editingProfile || state.updateInstalling
  syncRunnerControls()
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.rail-nav [role="tab"][data-tab]')) {
    const selected = btn.dataset.tab === state.tab
    btn.setAttribute('aria-selected', String(selected))
    btn.tabIndex = selected ? 0 : -1
  }

  updateSystemBadge()

  const consoleDot = el('nav-dot-console')
  if (consoleDot) consoleDot.hidden = !state.process?.active

  app.dataset.page = state.tab
  app.classList.toggle('ultra-running', !!state.process?.active || state.starting || state.tab === 'Play' && (showFirstRun() || !!state.process?.crash))
  const coast = el('ultra-coast')
  const dock = el('ultra-launch')
  const actions = document.querySelector<HTMLElement>('.actionbar')
  const group = document.querySelector<HTMLElement>('.launch-group')
  if (coast && dock && actions && group) {
    const home = state.tab === 'Play' && !state.process?.active && !state.process?.crash && !showFirstRun()
    coast.hidden = !home
    app.classList.toggle("on-home",home)
    const host = home ? dock : actions
    if (group.parentElement !== host) host.append(group)
  }
  updateActionbar()
  const titleEl = el('topbar-title')
  const metaEl = el('topbar-meta')
  if (titleEl) titleEl.innerHTML = getPageTitleHtml()
  if (metaEl) metaEl.textContent = getTopbarSubtitle()
  const recheck = el<HTMLButtonElement>('setup-recheck')
  if (recheck) {
    recheck.hidden = state.tab !== 'System'
    recheck.disabled = state.setupLoading || !!state.setupBusy || state.runtimeLoading || state.runtimeBusy
  }
  updatePaletteTrigger()

  updateCrashCard()
  pages[state.tab].page.update?.()
  updateSyncPill()
  drawUpdateUi()

  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-process]')) {
    const kind = btn.dataset.process as ProcessKind
    const valid = pathsReady(kind, state.pathStates) && (kind === 'profile' || !requiredSetupFailure())
    btn.disabled = state.editingProfile || isBusyProcess() || state.runtimeBusy || !!state.setupBusy || state.updateInstalling || !valid
    if (kind === 'shaders') {
      btn.title = valid ? t("Translate and cache the game's shaders ahead of play") : t('Finish setup on the Play page first')
    }
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-runtime]')) {
    btn.disabled = isBusyProcess() || state.runtimeBusy || !!state.setupBusy || state.updateInstalling || btn.dataset.unavailable === 'true'
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-action="install-dlss-fg"]')) {
    btn.disabled = isBusyProcess() || state.runtimeBusy || !!state.setupBusy || state.updateInstalling || !state.config.paths.larpExe
  }
}

function setPaletteOpen(next: boolean): void {
  state.paletteOpen = next
  const frame = el('app-frame')
  if (frame) frame.inert = next
  const drawer = el('palette-drawer')
  const backdrop = el('drawer-backdrop')
  const trigger = el('palette-trigger')
  if (drawer) {
    drawer.classList.toggle('open', next)
    drawer.setAttribute('aria-hidden', String(!next))
  }
  if (backdrop) backdrop.classList.toggle('open', next)
  if (trigger) trigger.setAttribute('aria-expanded', String(next))

  if (next) {
    drawPaletteDrawer()
    drawer?.querySelector<HTMLElement>('button, input')?.focus()
  } else {
    trigger?.focus()
  }
}

function drawPaletteDrawer(): void {
  const body = el('palette-drawer-body')
  const resetBtn = el<HTMLButtonElement>('palette-reset-btn')
  if (!body) return

  const activePreset = detectActivePreset(state.config.theme)
  const custom = hasCustomTokenOverrides(state.config.theme)
  const resolved = resolveEffectiveTokens(state.config.theme)

  const presetsHtml = PALETTE_PRESETS.filter(preset => preset.id === 'paper').map(preset => {
    const isPressed = preset.id === activePreset && !custom
    return `
      <button type="button" class="preset-card" id="preset-${preset.id}" data-preset="${preset.id}" aria-pressed="${isPressed}">
        <span class="preset-card-left">
          <span class="preset-chip" aria-hidden="true">
            <span style="background:${preset.tokens.bg}"></span>
            <span style="background:${preset.tokens.surface}"></span>
            <span style="background:${preset.tokens.accent}"></span>
          </span>
          <span>
            <span class="preset-name">${tx(preset.name)}</span><br>
            <span class="preset-tagline">${tx(preset.tagline)}</span>
          </span>
        </span>
        <span class="preset-check">${icons.check}</span>
      </button>`
  }).join('')

  const coreHtml = CORE_TOKEN_KEYS.map(key => {
    const meta = THEME_TOKENS.find(t => t.key === key)!
    const val = resolved[key]
    return `
      <div class="swatch-field">
        <span class="swatch-field-label">${tx(meta.label)}</span>
        <div class="swatch-input-row">
          <input type="color" class="swatch-picker" data-swatch-picker="${key}" value="${val}" aria-label="${tx('{0} color picker', t(meta.label))}">
          <input type="text" class="swatch-hex" data-swatch-hex="${key}" value="${val}" maxlength="7" spellcheck="false" aria-label="${tx('{0} hex', t(meta.label))}">
        </div>
      </div>`
  }).join('')

  const allTokensHtml = THEME_TOKENS.map(meta => {
    const val = resolved[meta.key]
    return `
      <div class="token-row">
        <span class="token-row-label" title="--${meta.key}">${tx(meta.label)}</span>
        <input type="color" class="swatch-picker" data-swatch-picker="${meta.key}" value="${val}" aria-label="${tx('{0} picker', t(meta.label))}">
        <input type="text" class="swatch-hex" data-swatch-hex="${meta.key}" value="${val}" maxlength="7" spellcheck="false" aria-label="${tx('{0} hex', t(meta.label))}">
      </div>`
  }).join('')

  replaceContent(body, `
    <div>
      <div class="drawer-section-label">${tx('Color Presets')}</div>
      <div class="preset-list">${presetsHtml}</div>
    </div>
    <div>
      <div class="drawer-section-label">${tx('Quick Swatches')}</div>
      <div class="swatch-grid">${coreHtml}</div>
    </div>
    <details class="tokens-disclosure" id="palette-tokens-disclosure"${state.tokensOpen ? ' open' : ''}>
      <summary>
        <span>${tx('All 14 CSS Tokens')}</span>
        <span class="chevron">${icons.chevron}</span>
      </summary>
      <div class="token-list">${allTokensHtml}</div>
    </details>`)

  if (resetBtn) {
    resetBtn.textContent = custom ? t('Reset Overrides') : t('Reset Default')
    resetBtn.disabled = !custom && activePreset === 'paper'
  }
}

function applyTokenColorChange(tokenKey: string, hexValue: string, fromCoreAccent = false): void {
  const normalized = normalizeHex(hexValue)
  if (!isValidHex(normalized)) return

  if (detectActivePreset(state.config.theme) === 'ink') {
    const inkTokens = getPreset('ink').tokens
    state.config.theme.colors = { ...inkTokens, ...state.config.theme.colors }
  }

  state.config.theme.colors[tokenKey] = normalized

  if (fromCoreAccent && tokenKey === 'accent') {
    const autoInk = contrastInkForHex(normalized)
    state.config.theme.colors['accent-fg'] = autoInk
    for (const input of document.querySelectorAll<HTMLInputElement>(
      `[data-swatch-picker="accent-fg"], [data-swatch-hex="accent-fg"]`,
    )) {
      input.value = autoInk
      input.removeAttribute('aria-invalid')
    }
  }

  for (const input of document.querySelectorAll<HTMLInputElement>(
    `[data-swatch-picker="${CSS.escape(tokenKey)}"], [data-swatch-hex="${CSS.escape(tokenKey)}"]`,
  )) {
    if (document.activeElement !== input) input.value = normalized
    input.removeAttribute('aria-invalid')
  }

  applyThemeToDocument(state.config.theme)
  updatePaletteTrigger()

  const activePreset = detectActivePreset(state.config.theme)
  const custom = hasCustomTokenOverrides(state.config.theme)
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.preset-card[data-preset]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.preset === activePreset && !custom))
  }
  const resetBtn = el<HTMLButtonElement>('palette-reset-btn')
  if (resetBtn) {
    resetBtn.textContent = custom ? t('Reset Overrides') : t('Reset Default')
    resetBtn.disabled = !custom && activePreset === 'paper'
  }

  scheduleColorSave()
}

function renderPane(): void {
  const canvas = el('canvas')
  const pane = el('pane')
  if (!canvas || !pane) return
  const profiles = el('settings-profile-bar')
  if (profiles) {
    profiles.hidden = true
    profiles.innerHTML = renderProfileControls()
  }
  const picker = el('play-profile')
  if (picker) picker.parentElement!.outerHTML = renderProfileSelect('play-profile')

  canvas.classList.toggle('is-console', state.tab === 'Logs')
  pane.setAttribute('aria-labelledby', 'tab-' + state.tab)

  const { page } = pages[state.tab]
  const html = page.render()
  if (page.restoreFocus) replaceContent(pane, html)
  else pane.innerHTML = html
  page.mounted?.()

  updateChrome()
}

async function launchProcess(kind: ProcessKind, playAfter = false): Promise<void> {
  if (state.editingProfile || isBusyProcess() || state.setupBusy || state.runtimeBusy || state.modsBusy || state.updateInstalling) return
  if (state.boot?.platform?.importPath || (kind !== 'profile' && requiredSetupFailure())) return
  if (kind === 'profile' && state.boot?.platform?.profile === false) return
  if (!pathsReady(kind, state.pathStates)) return
  state.starting = true
  updateChrome()

  try {
    // Blur starts path validation before Play or Prepare gets the click.
    // That work can still be waiting to enter the config queue.
    const revision = state.updateRevision
    const needsCache = kind !== 'profile'
    if (needsCache && state.cacheEdit && !state.cacheEdit.saved) void changePath('cacheDir', state.cacheEdit.value.trim())
    const edit = needsCache ? state.cacheEdit : undefined
    if (edit && !await edit.saved) {
      if (state.cacheEdit === edit) state.cacheEdit = undefined
      return
    }
    await flushPendingWrites()
    if (needsCache && edit !== state.cacheEdit) return
    if (revision !== state.updateRevision || state.updateInstalling || !pathsReady(kind, state.pathStates)) return
    if (kind !== 'profile' && requiredSetupFailure()) return
    if (kind === 'play') {
      let free: number | null
      try { free = await invoke<number | null>('available_memory_mb', {}) } catch { free = null }
      if (typeof free === 'number' && free >= 0 && free < 8192) {
        const ru = getLanguage() === 'ru'
        const amount = (free / 1024).toFixed(1)
        const message = ru
          ? 'Доступно ' + amount.replace('.', ',') + ' ГБ ОЗУ. При нехватке памяти часть шейдеров может загружаться во время игры и вызывать рывки. Можно закрыть лишние приложения и повторить запуск.'
          : 'Available RAM is ' + amount + ' GB. Low memory may defer shader loading until gameplay and cause stutters. You can close other apps and try again.'
        if (!await confirmAction(ru ? 'Мало свободной памяти' : 'Low available memory',
          '<p>' + esc(message) + '</p>', ru ? 'Всё равно играть' : 'Play anyway', ru ? 'Назад' : 'Back')) return
      }
      if (revision !== state.updateRevision || state.updateInstalling || !pathsReady(kind, state.pathStates) || requiredSetupFailure()) return
    }
    // A rejected blur can finish before this click. Preserve its error and the
    // previous run's counters until launch passes validation. The first active
    // status resets the counters for the new child.
    setNotice()
    if (kind === 'shaders') setPlayWhenDone(playAfter)
    await invoke<void>('start_process', { config: state.config, kind, changes: {} })
  } catch (error) {
    if (kind === 'shaders') setPlayWhenDone(false)
    state.telemetry.startedAt = null
    setNotice(error, true)
  } finally {
    state.starting = false
    updateChrome()
  }
}

async function stopProcess(): Promise<void> {
  if (state.stopping || !state.process?.active) return
  setPlayWhenDone(false)
  state.stopping = true
  updateChrome()
  try {
    await invoke<void>('stop_process')
  } catch (error) {
    state.stopping = false
    setNotice(error, true)
    updateChrome()
  }
}

function normalizeTab(value: string): Tab {
  switch (value) {
    case 'Setup':
    case 'Runtimes': return 'System'
    case 'Console': return 'Logs'
    case 'Play':
    case 'Settings':
    case 'Saves':
    case 'Mods':
    case 'System':
    case 'Logs': return value
    default: return 'Play'
  }
}

function selectTab(destination: string, focus = false): void {
  const next = normalizeTab(destination)
  if (state.tab !== next) {
    state.tab = next
    if (state.tab === 'Mods') state.mods = undefined
    if (state.notice && !state.notice.error) setNotice()
    renderPane()
    const canvas = el('canvas')
    if (canvas) canvas.scrollTop = 0
    if (state.tab === 'Settings' || state.tab === 'Play') void refreshSettings()
    if (state.tab === 'System') {
      void refreshPcChecks().then(updateSystemBadge)
      if (!state.runtimeBusy) void refreshRuntimes()
    }
    if (state.tab === 'Saves') void refreshSaveSources()
    if (state.tab === 'Mods') void refreshMods()
  }
  if (focus) el('tab-' + next)?.focus()
  if (destination === 'Runtimes') el('runtime-section')?.scrollIntoView({ block: 'start' })
  if (destination === 'Setup') {
    const canvas = el('canvas')
    if (canvas) canvas.scrollTop = 0
  }
}

async function runAction(name: string, triggerBtn?: HTMLButtonElement): Promise<void> {
  if (name === 'manage-profiles') {
    const bar = el('settings-profile-bar')
    if (bar) {
      bar.hidden = !bar.hidden
      if (!bar.hidden) el('settings-profile')?.focus()
    }
    return
  }
  if (name.startsWith('profile-')) return runProfileAction(name)
  switch (name) {
    case 'auto-graphics-select':
      await chooseAutoGraphics()
      break
    case 'mods-refresh':
    case 'mods-open':
    case 'mods-clear':
    case 'mods-browse':
      await runModAction(name, triggerBtn)
      break
    case 'dismiss-shader-result':
      state.shaderResult = undefined
      updateShaderDrawer()
      break
    case 'dismiss-notice':
      setNotice()
      break
    case 'view-crash':
      state.capturingBind = null
      selectTab('Play')
      el('crash-card')?.focus()
      break
    case 'notice-open-setup':
      state.capturingBind = null
      selectTab('Setup', true)
      break
    case 'notice-open-runtimes':
      state.capturingBind = null
      selectTab('Runtimes', true)
      el(state.boot?.platform?.agility === false ? 'runtime-section' : 'package-agility')?.scrollIntoView({ block: 'nearest' })
      break
    case 'notice-pick-game':
      if (state.capturingBind) {
        state.capturingBind = null
        drawSettingsTabContent()
      }
      await pickPath('gameDir')
      break
    case 'notice-open-graphics':
      selectSettingsSection('graphics', selectTab)
      break
    case 'prepare-play':
      if (!state.ready || isBusyProcess()) return
      await launchProcess('shaders', true)
      break
    case 'hero-play':
    case 'topbar-launch':
      if (state.process?.active) await stopProcess()
      else await launchProcess('play')
      break
    case 'stop-process':
      await stopProcess()
      break
    case 'rail-status':
      if (state.runtimeBusy) {
        const id = state.runtimeProgress?.id
        selectTab('System', true)
        const row = (id && el('progress-' + id)?.closest('.runtime-row')) || el('runtime-section')
        row?.scrollIntoView({ block: 'center' })
      } else if (state.process?.active || state.process?.failed) selectTab('Logs')
      else selectTab('Play')
      break
    case 'open-palette':
      setPaletteOpen(!state.paletteOpen)
      break
    case 'close-palette':
      setPaletteOpen(false)
      break
    case 'win-min':
      await getCurrentWindow().minimize()
      break
    case 'win-max':
      await getCurrentWindow().toggleMaximize()
      await syncWindowMaxState()
      break
    case 'win-close':
      if (!updateLocksClose()) await getCurrentWindow().close()
      break
    case 'palette-reset': {
      const activePreset = detectActivePreset(state.config.theme)
      const custom = hasCustomTokenOverrides(state.config.theme)
      state.config.theme = custom ? buildThemeForPreset(activePreset) : buildThemeForPreset('paper')
      applyThemeToDocument(state.config.theme)
      drawPaletteDrawer()
      updatePaletteTrigger()
      await saveConfig()
      break
    }
    case 'palette-copy': {
      const css = formatCssTokensSnippet(state.config.theme)
      await navigator.clipboard.writeText(css)
      if (triggerBtn) flashCopied(triggerBtn, 1600)
      break
    }
    case 'clear-search': {
      state.search = ''
      const inp = el<HTMLInputElement>('setting-search')
      if (inp) {
        inp.value = ''
        inp.focus()
      }
      drawSettingsTabContent()
      break
    }
    case 'trim-fit':
    case 'undo-fit':
    case 'dismiss-fit':
      handleFitAction(name)
      break
    case 'graphics-preset':
      applyGraphicsPreset(triggerBtn?.dataset.profile ?? '')
      break
    case 'apply-best-preset':
      applyBestPreset()
      break
    case 'install-dlss-fg':
      await installRuntimeIds(dlssFgStackState().missingIds)
      break
    case 'reload-settings':
      await refreshSettings(true)
      break
    case 'reload-bindings':
      state.capturingBind = null
      await refreshBindings(true)
      break
    case 'reset-tab':
      await resetActiveSettingsTab({ changeLanguage, changePath })
      break
    case 'reset-setting':
      if (triggerBtn?.dataset.revertKey) await resetSetting(triggerBtn.dataset.revertKey, { changeLanguage, changePath })
      break
    case 'changed-filter':
      state.changedOnly = !state.changedOnly
      drawSettingsTabContent()
      el('canvas')?.scrollTo(0, 0)
      break
    case 'refresh-runtimes':
      await refreshRuntimes()
      break
    case 'copy-runtime-dir': {
      const dir = larpRootDir()
      if (!dir) break
      await navigator.clipboard.writeText(dir)
      setNotice(t('Copied runtime directory path.'))
      break
    }
    case 'copy-diagnostics':
    case 'jump-latest':
    case 'copy-logs':
    case 'clear-logs':
      await runLogAction(name, triggerBtn)
      break
    case 'open-cache': {
      if (state.updateInstalling) return
      const revision = state.updateRevision
      if (state.cacheEdit && !state.cacheEdit.saved) void changePath('cacheDir', state.cacheEdit.value.trim())
      const edit = state.cacheEdit
      if (edit) {
        const saved = await edit.saved
        if (state.cacheEdit !== edit || revision !== state.updateRevision || state.updateInstalling) return
        state.cacheEdit = undefined
        if (!saved || state.config.paths.cacheDir !== edit.value) return
      } else if (state.cacheWrite) {
        try { await state.cacheWrite.done } catch { return }
        await refreshReady()
        if (state.pathStates.cacheDir.state !== 'ok') return
        if (state.cacheEdit || revision !== state.updateRevision || state.updateInstalling) return
      }
      if (triggerBtn?.isConnected === false) return
      await invoke<void>('open_cache', { path: state.config.paths.cacheDir })
      break
    }
    case 'open-logs':
      await invoke<void>('open_logs')
      break
    case 'open-link':
      await invoke<void>('open_link', { name: triggerBtn?.dataset.link ?? '' })
      break
    case 'setup-recheck':
    case 'setup-pagefile':
    case 'setup-fix':
    case 'setup-apply-all':
      await runSetupAction(name, triggerBtn)
      updateSystemBadge()
      break
    case 'show-saves':
      if (state.pathStates.dataDir.state !== 'ok') {
        selectSettingsSection('folders', selectTab, 'dataDir')
      } else {
        selectTab('Saves')
        el('saves-heading')?.focus()
        el('saves-heading')?.scrollIntoView({ block: 'start' })
      }
      break
    case 'saves-refresh':
    case 'saves-backup':
    case 'saves-restore':
    case 'saves-open':
    case 'saves-browse':
    case 'saves-import':
      await runSaveAction(name, triggerBtn)
      break
    case 'previous-versions':
      await showPreviousVersions()
      break
    case 'check-update':
      await checkForUpdates(true)
      break
    case 'review-update':
      showUpdate()
      break
    case 'dismiss-update':
      dismissUpdate()
      break
  }
}

async function syncWindowMaxState(): Promise<void> {
  try {
    const maximized = await getCurrentWindow().isMaximized()
    const frame = el('app-frame')
    if (frame) frame.classList.toggle('is-maximized', maximized)
    const btn = el<HTMLButtonElement>('win-max-btn')
    if (btn) {
      btn.innerHTML = maximized ? icons.winRestore : icons.winMax
      btn.setAttribute('aria-label', maximized ? t('Restore window') : t('Maximize window'))
      btn.title = maximized ? t('Restore') : t('Maximize')
    }
  } catch {
    // Ignore when running outside Tauri window context
  }
}

function mountShell(): void {
  state.tab = normalizeTab(state.tab)
  app.innerHTML = `
    <div class="app-frame" id="app-frame">
      <div class="ultra-support" data-tauri-drag-region>
        <span class="ultra-credit" dir="auto">${tx('By Starik · Development assisted by Codex (OpenAI)')}</span>
        <button type="button" class="ultra-support-link" data-action="open-link" data-link="ultra-vpn"
                title="Открыть ultravpn.uk в браузере">
          <span>Создано при поддержке <strong>Ultra VPN</strong></span>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor"
               stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M7 4h5v5M12 4 5 11"/>
          </svg>
        </button>
      </div>
      <div class="titlebar" data-tauri-drag-region>
        <div class="ultra-brand" data-tauri-drag-region dir="ltr" aria-label="Ultra Launcher"><svg viewBox="0 0 50 42" width="52" height="46"><path fill="#42f8eb" d="M8 3H20L12 28H0ZM25 3H31L23 28H17Z"/><path fill="#ff459a" d="M36 3H48L39 31Q36 40 25 40H10L1 32H24Q27 32 28 29Z"/></svg><div class="word">ULTRA<small>LAUNCHER</small></div></div>
        <nav class="rail-nav" role="tablist" aria-orientation="horizontal" aria-label="${tx('Primary views')}">
            ${Object.entries(pages).map(
              ([id, item]) => `
              <button type="button" class="nav-item" id="tab-${id}" role="tab"
                data-tab="${id}" title="${esc(stationLabel(id,item.label))}" aria-controls="pane" aria-selected="${id === state.tab}">
                ${item.icon}
                <span class="nav-label">${esc(stationLabel(id,item.label))}</span>
                <span class="nav-meta">
                  ${id === 'System' ? '<span class="nav-pill" id="nav-badge-system" aria-hidden="true" hidden>0</span>' : ''}
                  ${id === 'Logs' ? '<span class="dot live" id="nav-dot-console" hidden></span>' : ''}
                </span>
              </button>`,
            ).join('')}
          </nav>
        <div class="ultra-profile"><button class="ultra-avatar" data-action="manage-profiles" aria-label="${tx('Manage profiles')}" title="${tx('Manage profiles')}">${ultraIcon('user')}</button>${renderProfileSelect('play-profile')}</div>
        <div class="win-controls" role="group" aria-label="${tx('Window controls')}">
          <button type="button" class="win-btn" data-action="win-min" title="${tx('Minimize')}" aria-label="${tx('Minimize window')}">${icons.winMin}</button>
          <button type="button" class="win-btn" id="win-max-btn" data-action="win-max" title="${tx('Maximize')}" aria-label="${tx('Maximize window')}">${icons.winMax}</button>
          <button type="button" class="win-btn close" data-action="win-close" title="${tx('Close')}" aria-label="${tx('Close window')}">${icons.winClose}</button>
        </div>
      </div>

      <div class="shell">
        <div class="workspace">
          <main class="canvas" id="canvas">
            <div class="canvas-inner">
              <header class="page-head">
                <div class="coast" id="ultra-coast" hidden>
                  <span class="game-name" aria-label="Grand Theft Auto VI"></span>
                  <div id="ultra-launch"></div>
                </div>
                <h1 class="page-title" id="topbar-title">${tx('Play')}</h1>
                <p class="page-meta" id="topbar-meta"></p>
                ${renderLogActions()}
                <button type="button" class="btn sm" id="setup-recheck" data-action="setup-recheck" hidden>${icons.refresh}<span>${tx('Recheck all')}</span></button>
              </header>
              <div class="notice" id="notice" role="status" hidden></div>
              <div id="pane" role="tabpanel"></div>
            </div>
          </main>
          <div id="settings-profile-bar" hidden></div>
        </div>
      </div>

      <div class="station">
          
        ${actionbar()}
      </div>
      <div class="update-banner" id="update-progress" role="status" hidden></div>
    </div>

    <div class="drawer-backdrop" id="drawer-backdrop"></div>
    <aside class="palette-drawer" id="palette-drawer" role="dialog" aria-modal="true" aria-label="${tx('Palette Studio')}" aria-hidden="true">
      <div class="drawer-head">
        <span class="drawer-head-title">${icons.palette}<span>${tx('Palette Studio')}</span></span>
        <button type="button" class="btn sm icon-only ghost" data-action="close-palette" aria-label="${tx('Close Palette Studio')}">${icons.close}</button>
      </div>
      <div class="drawer-body" id="palette-drawer-body"></div>
      <div class="drawer-foot">
        <button type="button" class="btn sm" id="palette-reset-btn" data-action="palette-reset">${tx('Reset')}</button>
        <button type="button" class="btn sm primary" data-action="palette-copy">${icons.copy}<span>${tx('Copy CSS Tokens')}</span></button>
      </div>
    </aside>`

  el<HTMLInputElement>('play-after')!.onchange = event => {
    setPlayWhenDone((event.target as HTMLInputElement).checked)
    updateChrome()
  }
  for (const menu of app.querySelectorAll<HTMLElement>('.action-menu')) {
    menu.onclick = event => {
      const button = (event.target as Element).closest('button')
      if (button && button.id !== 'menu-check') {
        menu.hidePopover()
        if (button.id === 'prepare-play' && event.detail === 0) requestPlayAfterFocus()
        el(menu.id === 'update-menu' ? 'rail-update-btn' : 'launch-more')?.focus({ preventScroll: true })
      }
    }
  }
  app.onkeydown = event => {
    if ((event.target as Element).closest('#update-menu, #rail-update-btn, #update-banner, [data-action="previous-versions"]')) guardRepeat(event)
  }
}

async function changeLanguage(value: string): Promise<void> {
  const revision = state.updateRevision
  const scroll = el('canvas')?.scrollTop ?? 0
  const preference = await setLanguage(value, state.boot.systemLanguage)
  if (!preference || revision !== state.updateRevision) return
  state.config.language = preference
  state.saveFlashText = ''
  if (state.notice && !state.notice.error) state.notice = undefined
  state.paletteOpen = false
  mountShell()
  renderPane()
  renderNotice()
  void syncWindowMaxState()
  const canvas = el('canvas')
  if (canvas) canvas.scrollTop = scroll
  el('launcher-language')?.focus({ preventScroll: true })
  void saveConfig().catch(() => { /* saveConfig already reports errors. */ })
}

connectViews({
  renderPane,
  refreshProfileControls,
  updateChrome,
  updateTopbarLiveChip,
  updateQuickGraphics,
  drawSettingsTabContent,
  syncSettingsCounts,
  refreshSettingsViewPreservingFocus,
})

export {
  app,
  applyTokenColorChange,
  changeLanguage,
  checkForUpdates,
  drawPaletteDrawer,
  drawUpdateUi,
  getTopbarSubtitle,
  launchProcess,
  mountShell,
  renderPane,
  runAction,
  selectTab,
  setPaletteOpen,
  syncWindowMaxState,
  updateChrome,
  updatePaletteTrigger,
  updateSystemBadge,
  updateTopbarLiveChip,
}
