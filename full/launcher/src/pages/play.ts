import { activeConsoleProfile } from '../console-profile'
import { backendText } from '../backend-text'
import { ultraIcon } from '../ultra-icons'
import { allowsNative, segmentedTitleControls } from '../controls'
import { updateFrameMetrics } from '../frameMetrics'
import { graphicsPresets, matchesPreset } from '../graphics-presets'
import { getLanguage, t } from '../i18n'
import {
  compactGpuName,
  displayChoice,
  el,
  formatBytes,
  formatChoiceLabel,
  formatDuration,
  frameGenerationOptions,
  getFieldDimState,
  isNvidiaGpu,
  renderResolutionSelectHtml,
  renderSegmentedHtml,
  replaceContent,
  runtimeNote,
  settingValue,
  tx,
} from '../render'
import { playWhenDone, shadersReady } from '../preparation'
import { ShaderStats } from '../shaderStats'
import { state } from '../state'
import { type LogLine, type ProcessKind } from '../types'
import { esc } from '../ui'
import { type Page, views } from '../views'
import { renderFitHint } from '../vram-fit'
import { firstRunSubtitle, renderFirstRunSetup, showFirstRun, updateFirstRunActions } from './first-run'

function resetLiveMetrics(kind: ProcessKind): void {
  state.telemetry = { startedAt: Date.now(), fps: null, frameMs: null }
  if (kind === 'play') state.shaderResult = undefined
  if (kind === 'shaders') {
    state.shaderStats = new ShaderStats()
    state.shaderResult = undefined
  }
}

function ingestLogMetrics(line: LogLine): void {
  const text = line.text
  if (state.process?.active && state.process.kind === 'play') {
    updateFrameMetrics(state.telemetry, text)
  }
  if (state.process?.active && state.process.kind === 'shaders' && state.shaderStats.ingest(text) && !globalThis.document?.hidden) updateShaderDrawer()
}

function updateShaderDrawer(): void {
  const result = el('shader-result')
  const summary = el('shader-result-text')
  if (result && summary) {
    result.hidden = !state.shaderResult || !!state.process?.active || (state.firstRunPending && state.shaderResult.interrupted)
    if (state.shaderResult) summary.textContent = state.shaderStats.summary(state.shaderResult.interrupted, t, getLanguage())
  }
  const drawer = el('shader-drawer')
  const show = !!state.process?.active && state.process.kind === 'shaders'
  if (drawer) drawer.hidden = !show
  const limitEl = el('shader-compile-limit')
  if (limitEl) {
    const limit = show ? state.shaderStats.compileLimit : null
    const notice = !limit ? '' : limit.reason === 'commit'
      ? state.boot?.platform?.requiredChecks.includes('setup')
        ? t('Memory is low. Worker limit reduced to {0}.', limit.workers)
        : t('Windows is near its commit limit. Worker limit reduced to {0}.', limit.workers)
      : t('Available RAM is low. Worker limit reduced to {0}.', limit.workers)
    limitEl.hidden = !notice
    if (limitEl.textContent !== notice) limitEl.textContent = notice
  }
  if (!show || !state.process) return

  const msgEl = el('shader-msg')
  const pctEl = el('shader-pct')
  const track = el('shader-track')
  const fill = el('shader-fill')
  const cTrans = el('shader-c-translated')
  const cCached = el('shader-c-cached')
  const cPipes = el('shader-c-pipelines')
  const cElapsed = el('shader-c-elapsed')

  const label = el('shader-counter-label')
  if (label) label.textContent = t(state.shaderStats.label)
  const done = state.process.done ?? state.shaderStats.done
  const total = state.process.total ?? state.shaderStats.total
  const hasDeterminate = done != null && total != null && total > 0
  const pct = hasDeterminate ? Math.min(100, Math.round((Math.min(done, total) / total) * 100)) : null

  if (msgEl) {
    if (hasDeterminate) {
      msgEl.textContent = state.shaderStats.compatibility ? t('Translating shaders in compatibility mode')
        : done >= total ? t('Finishing…') : t('Preparing shaders')
    } else if (!state.process.message || /^preparing shaders$/i.test(state.process.message.trim()) || /^starting/i.test(state.process.message.trim())) {
      msgEl.textContent = state.firstRunPending ? t('Scanning game shader archives…') : t('Scanning game shader archives (~1–2 min on first pass)…')
    } else {
      msgEl.textContent = backendText(state.process.message)
    }
  }

  if (pctEl) pctEl.textContent = pct != null ? `${pct}%` : '…'
  const eta = el('shader-eta')
  if (eta) {
    const elapsed = state.telemetry.startedAt ? Date.now() - state.telemetry.startedAt : 0
    eta.textContent = hasDeterminate && done > 0 && done < total && elapsed > 0
      ? t('About {0} left', formatDuration(Math.ceil(elapsed * (total - done) / done / 1000) * 1000))
      : hasDeterminate && done >= total ? t('Finishing…') : t('Estimating…')
  }
  if (track && fill) {
    if (pct == null) track.removeAttribute('aria-valuenow')
    else track.setAttribute('aria-valuenow', String(pct))
    track.classList.toggle('indeterminate', !hasDeterminate)
    fill.style.width = pct != null ? `${pct}%` : '34%'
  }

  if (cTrans) {
    cTrans.textContent =
      done != null && total != null ? t('{0} / {1}', done.toLocaleString(getLanguage()), total.toLocaleString(getLanguage())) : done != null ? done.toLocaleString(getLanguage()) : '—'
  }
  if (cCached) cCached.textContent = state.shaderStats.cached != null ? state.shaderStats.cached.toLocaleString(getLanguage()) : '—'
  if (cPipes) cPipes.textContent = state.shaderStats.pipelines != null ? state.shaderStats.pipelines.toLocaleString(getLanguage()) : '—'
  if (cElapsed) {
    cElapsed.textContent = state.telemetry.startedAt ? formatDuration(Date.now() - state.telemetry.startedAt) : '00:00'
  }
}

function isPlaying(): boolean {
  return !!state.process?.active && state.process.kind === 'play'
}

function playHeading(): [string, string] {
  if (isPlaying()) return [t('Playing'), t('Changes here apply the next time you start the game. Press F10 in game to change settings now.')]
  if (showFirstRun()) return [t('Set up VODKA'), firstRunSubtitle()]
  if (state.process?.active && state.process.kind === 'shaders') {
    return [t('Preparing shaders'), playWhenDone()
      ? t('The game starts when preparation finishes.')
      : t('You can change settings while shaders are prepared.')]
  }
  if (state.process?.crash) {
    return [t('The game closed unexpectedly'), '']
  }
  const gpu = compactGpuName(state.hardware?.gpu)
  const vram = state.hardware?.vramBytes
  return [shadersReady() ? t('Ready to play') : t('Play'), vram ? t('{0} · {1} video memory', gpu, formatBytes(vram)) : gpu]
}

function recommendPreset(gb: number, threads: number, gpu: string): string | undefined {
  if (!gb) return undefined
  if (/\bRTX\s*20[56]0(?=Super|\b)/i.test(gpu)) return 'performance'
  if (gb < 9.5 || (threads > 0 && threads < 8)) return 'performance'
  if (gb >= 15.5 && threads >= 16 && /RTX\s*[45]0[89]0|RX\s*7900\s*XTX/i.test(gpu)) return 'ultra'
  if (gb >= 11.5 && threads >= 12 && /RTX\s*(?:[45]0[789]0|30[89]0)|RX\s*(?:[67][89]00|9070)/i.test(gpu)) return 'quality'
  return 'balanced'
}

function renderPresetRow(): { hint: string; control: string } {
  const presets = graphicsPresets()
  const current = presets.find(matchesPreset)
  const entry = current ?? presets[0]
  const buttons = presets.map(item => `
    <button type="button" class="seg-btn" role="radio" id="graphics-${item.id}" data-action="graphics-preset"
      data-profile="${item.id}" title="${esc(item.hint + ' · ' + item.description)}" aria-checked="${item === current}"
      tabindex="${item === entry ? 0 : -1}"${state.hardwarePending ? ' disabled' : ''}>${tx(item.label)}</button>`).join('')
  const ru = getLanguage() === 'ru'
  const gb = (state.hardware?.vramBytes ?? 0) / 2 ** 30
  const recommended = recommendPreset(gb, state.hardware?.logicalCores ?? 0, state.hardware?.gpu ?? '')
  const pick = presets.find(p => p.id === recommended)
  const reference = current?.hint ?? (pick
    ? (ru ? 'Начните с «' + pick.label + '» · ' : 'Try ' + pick.label + ' · ') + pick.hint
    : presets.map(p => p.label + ' — ' + p.gpu).join(' · '))
  const hint = (ru ? 'Ориентир для 1080p · ' : '1080p guide · ') + reference
  const warning = gb > 0 && gb < 11.5 && activeConsoleProfile() === 'ps5'
    ? (ru ? 'Для PS5 желательно 12 ГБ видеопамяти. Возможны задержки.' : 'PS5 targets 12 GB VRAM. Stutters are possible.') : ''
  return {
    hint: state.hardwarePending ? t('Detecting…') : warning || hint,
    control: `<div class="segmented" role="radiogroup" aria-label="${tx('Preset')}">${buttons}</div>`,
  }
}

function quickSelect(key: string, label: string, options: [string, string][], value: string, disabled = false) {
  const attr = key === 'scaler' ? 'data-ultra-scaler' : `data-setting="${key}"`
  return `<div class="select-wrap"><select class="select-native" id="quick-${key}" aria-label="${esc(label)}" ${attr}${disabled ? ' disabled' : ''}>
    ${options.map(([id,text]) => `<option value="${esc(id)}"${id === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}
    </select><span class="select-chevron">${ultraIcon('down',16)}</span></div>`
}

function scalerSelect(label: string) {
  const provider = settingValue('upscaler')
  const mode = displayChoice('upscaler_mode')
  const { console: profile, resolution } = state.config.launch
  const options: [string,string][] = [['default|default',t('Auto')],['off|default','TAAU']]
  const modes = state.definitions.get('upscaler_mode')?.choices ?? ['native','ultra quality','quality','balanced','performance','ultra performance']
  for (const backend of ['dlss','fsr','xess','default']) {
    if (backend === 'dlss' && !isNvidiaGpu() && provider !== backend) continue
    const name = backend === 'default' ? t('Auto') : backend === 'xess' ? 'XeSS' : backend.toUpperCase()
    for (const m of new Set(['default',...modes])) {
      if (backend === 'default' && m === 'default') continue
      if (m === 'native' && !allowsNative(profile,resolution,backend,isNvidiaGpu())) continue
      options.push([backend+'|'+m, name + ' · ' + (m === 'default' ? t('Auto') : formatChoiceLabel(m))])
    }
  }
  const value = provider+'|'+(provider === 'off' ? 'default' : mode)
  if (!options.some(([k])=>k === value)) options.push([value,provider.toUpperCase()+' · '+formatChoiceLabel(mode)])
  const pins = state.config.linux?.pins
  return quickSelect('scaler', label, options, value, !!pins?.upscaler || !!pins?.upscaler_mode || getFieldDimState('upscaler').disabled)
}

function renderQuickGraphicsInner(): string {
  const ru = getLanguage() === 'ru'
  const mode = state.config.gtx10
  if (mode) return `<div class="ultra-meta">${ultraIcon('gpu',19)}<strong>GTX 10 · ${ru ? 'Экспериментально' : 'Experimental'}</strong></div>
    <div class="ultra-row"><span>${ru ? 'Ядро' : 'Core'}</span><b>Ultra Core GTX · Series S</b></div>
    <div class="ultra-row"><span>AMD FSR</span><b>${esc(mode.scale)} · 1920 × 1080</b></div>
    <div class="ultra-row"><span>${ru ? 'Лимит FPS' : 'FPS cap'}</span><b>30</b></div>
    <p class="quick-runtime">${ru ? 'Отдельные сохранения и кэш. Шейдеры готовятся при запуске игры.' : 'Separate saves and cache. Shaders prepare at startup.'}</p>
    <button class="link-btn" data-jump-settings="graphics">${ru ? 'Настроить GTX 10' : 'GTX 10 settings'} →</button>`
  const preset = renderPresetRow()
  const gpu = compactGpuName(state.hardware?.gpu)
  const vram = state.hardware?.vramBytes
  const ram = vram ? (Math.round(vram/2**30*10)/10).toLocaleString(getLanguage()) + (ru ? ' ГБ видеопамяти' : ' GB VRAM') : ''
  const row = (key: Parameters<typeof ultraIcon>[0], label: string, control: string) =>
    `<div class="ultra-row"><span>${ultraIcon(key)}${esc(label)}</span>${control}</div>`
  const choice = (key: string, label: string) => {
    const current = settingValue(key)
    const opts = segmentedTitleControls[key]
    const value = opts.find(o=>o.matches?.includes(current))?.value ?? current
    const items: [string,string][] = opts.map(o=>[o.value, t(o.label)])
    if (!items.some(([k])=>k === value)) items.push([value,formatChoiceLabel(value)])
    return quickSelect(key,label,items,value,getFieldDimState(key).disabled)
  }
  const display = ru ? 'Режим экрана' : t('Window mode')
  const fps = ru ? 'Лимит FPS' : t('FPS cap')
  const up = ru ? 'Апскейлер' : t('Upscaler')
  const gen = settingValue('frame_generator')
  const runtime = gen === 'xess' || settingValue('upscaler') === 'xess' ? runtimeNote('xess') : runtimeNote('dlss')
  return `<div class="ultra-meta">${ultraIcon('cpu',19)}<strong>${esc(gpu || t('Detecting…'))}</strong><span>${esc(ram)}</span></div>
  <div class="ultra-row"><span>${ru ? 'Ядро' : 'Core'}</span><b>Ultra Core</b></div>
  <div class="ultra-auto-graphics">
    <button class="btn sm" type="button" data-action="auto-graphics-select">${ru ? 'Подобрать графику под ПК' : 'Recommend graphics for this PC'}</button>
  </div>
  <div class="ultra-presets" title="${esc(preset.hint)}">
    <strong>${ru ? 'Качество графики' : t('Graphics quality')}</strong>${preset.control}
  </div>
  ${row('res', t('Resolution'),renderResolutionSelectHtml('quick-resolution'))}
  ${row('pc', display,choice('display_mode',display))}
  ${row('layers',up,scalerSelect(up))}
  ${row('wave',t('Frame generation'),renderSegmentedHtml('setting','frame_generation',settingValue('frame_generation'),frameGenerationOptions()))}
  ${row('speed',fps,choice('frame_rate',fps))}
  ${runtime}${renderFitHint()}`
}

function updateQuickGraphics(): void {
  const host = el('quick-graphics-body')
  if (host) {
    const open = host.querySelector('details')?.open
    replaceContent(host, renderQuickGraphicsInner())
    if (open) host.querySelector('details')?.setAttribute('open','')
  }
  views.updateChrome()
}

function renderPlay(): string {
  const setup = showFirstRun()
  // Prepare can run before the data folder is ready for Play.
  return `
    <div class="play-stack">
      <section id="crash-card" tabindex="-1" aria-labelledby="crash-title" hidden></section>
      ${setup ? renderFirstRunSetup() : ''}
      <div class="update-banner" id="update-banner" role="region" aria-label="${tx('VODKA update')}" hidden></div>
      <div class="callout" id="shader-result" hidden>
        <p class="callout-text" id="shader-result-text" role="status"></p>
        <button type="button" class="btn sm ghost" data-action="dismiss-shader-result">${tx('Dismiss')}</button>
      </div>
      <div class="shader-drawer" id="shader-drawer" aria-label="${tx('Shader preparation')}" hidden>
        <div class="shader-drawer-top">
          <div class="shader-drawer-title">
            <span class="shader-drawer-msg" id="shader-msg">${tx('Starting…')}</span>
          </div>
        </div>
        <p class="callout-text" id="shader-compile-limit" role="status" hidden></p>
        <dl class="shader-counters">
          <div class="shader-counter"><dt id="shader-counter-label">${tx('Processed')}</dt><dd id="shader-c-translated">—</dd></div>
          <div class="shader-counter"><dt>${tx('Cached')}</dt><dd id="shader-c-cached">—</dd></div>
          <div class="shader-counter"><dt>${tx('Pipelines')}</dt><dd id="shader-c-pipelines">—</dd></div>
          <div class="shader-counter"><dt>${tx('Elapsed')}</dt><dd id="shader-c-elapsed">00:00</dd></div>
        </dl>
      </div>

      ${!setup ? `<section class="quick-card ultra-graphics" aria-label="${tx('Quick graphics settings')}">
        <div class="section-head">
          <h2 class="section-title">${tx('Graphics')}</h2>

          <button type="button" class="link-btn" data-jump-settings="graphics">
            <span>${tx('All settings')}</span>${ultraIcon('go',19)}
          </button>
        </div>
        <div id="quick-graphics-body">${renderQuickGraphicsInner()}</div>
        <div class="ultra-foot">
          <span id="settings-sync-pill" class="sync-pill" role="status" hidden></span>
          <span class="ultra-saved">${ultraIcon('check',19)}${getLanguage()==='ru'?'Автосохранение':'Autosave'}</span>
          <button type="button" class="link-btn" data-action="manage-profiles">${getLanguage()==='ru'?'Профили':tx('Manage profiles')}${ultraIcon('go',19)}</button>
        </div>
      </section>` : ''}
    </div>`
}

const playPage: Page = {
  render: renderPlay, restoreFocus: true,
  update() {
    if (showFirstRun()) updateFirstRunActions()
    const quick = el('quick-graphics-body')
    if (quick) {
      quick.classList.toggle('playing', isPlaying())
    }
    const intro = el<HTMLInputElement>('option-skipIntro')
    if (intro) {
      intro.disabled = isPlaying()
      intro.checked = state.config.launch.skipIntro
    }
    if (!state.process?.active || state.process.kind !== 'shaders') updateShaderDrawer()
  },
}

export {
  recommendPreset,
  renderPresetRow,
  ingestLogMetrics,
  playPage,
  resetLiveMetrics,
  playHeading,
  updateQuickGraphics,
  updateShaderDrawer,
}
