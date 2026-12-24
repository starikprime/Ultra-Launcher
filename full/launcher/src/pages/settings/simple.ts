import { gtxPanel } from './gtx10'
import { icons } from '../../controls'
import { ultraIcon } from '../../ultra-icons'
import { t, getLanguage } from '../../i18n'
import { saveTitleSetting } from '../../persistence'
import { settingValue } from '../../render'
import { state } from '../../state'
import { esc, renderSwitch } from '../../ui'
import { views } from '../../views'
import { graphicsPresets, matchesPreset } from '../../graphics-presets'
import type { SettingsTab } from '../../types'

const labels: Record<string, [string, Parameters<typeof ultraIcon>[0]]> = {
  game: ['Игра', 'pad'],
  upscaling: ['Экран', 'pc'],
  graphics: ['Графика', 'layers'],
  controller: ['Управление', 'settings'],
  folders: ['Папки', 'folder'],
  launcher: ['Лаунчер', 'grid'],
  reset: ['Сбросить раздел', 'reset'],
  sync: ['Автосохранение', 'check'],
  draw_scale: ['Дальность прорисовки', 'eye'],
  crowd_density: ['Пешеходы', 'user'],
  traffic_density: ['Транспорт', 'car'],
  texture_detail: ['Текстуры', 'layers'],
  motion_blur: ['Размытие в движении', 'wave'],
  depth_of_field: ['Глубина резкости', 'res'],
  resolution: ['Разрешение', 'res'],
  display_mode: ['Режим экрана', 'pc'],
  frame_rate: ['Лимит FPS', 'speed'],
  hdr: ['HDR', 'star'],
  upscaler: ['Апскейлер', 'layers'],
  frame_generation: ['Генерация кадров', 'wave'],
  useMfgUnlocker: ['MFG Unlocker 1.8.0', 'gpu'],
  frame_generator: ['Генератор кадров', 'gpu'],
  console: ['Профиль консоли', 'pad'],
  gameLanguage: ['Язык игры', 'globe'],
  skipIntro: ['Пропустить заставки', 'go'],
  autoMinimize: ['Свернуть при запуске игры', 'go'],
  perfOverlay: ['Показывать FPS', 'speed'],
  hidePipelineBanner: ['Показывать подготовку шейдеров', 'log'],
  first_person: ['Вид от первого лица', 'eye'],
  dsInput: ['Тип контроллера', 'pad'],
  pad_aim_precision: ['Помощь при прицеливании', 'user'],
  dsHaptics: ['Вибрация', 'wave'],
  dsTriggers: ['Адаптивные курки', 'settings'],
  left_stick_sensitivity: ['Левый стик', 'pad'],
  right_stick_sensitivity: ['Правый стик', 'pad'],
  bindingsButton: ['Назначение клавиш', 'grid'],
  gameDir: ['Папка игры', 'folder'],
  dataDir: ['Профили и сохранения', 'save'],
  cacheDir: ['Кэш шейдеров', 'layers'],
  modules: ['Модули', 'box'],
  logs: ['Журналы', 'log'],
  language: ['Язык интерфейса', 'globe'],
  palette: ['Тема', 'star'],
  rememberWindowState: ['Запоминать размер окна', 'pc'],
  profile: ['Профиль', 'user'],
  prepareMode: ['Подготовка шейдеров', 'layers'],
}

export function glyph(key: string) {
  return labels[key] ? ultraIcon(labels[key][1]) : ''
}

export function wording(ru: string, en: string) {
  return getLanguage() === 'ru' ? ru : t(en)
}

// Keep the same backend keys, pin checks and disabled states as the full controls.
function compactChoice(row: HTMLElement, key: string, label: string) {
  const choices = row.querySelector<HTMLElement>('.segmented')
  if (!choices) return
  const select = document.createElement('select')
  select.className = 'select-native'
  select.id = 'setting-' + key
  select.dataset.setting = key
  select.setAttribute('aria-label', label)
  const buttons = [...choices.querySelectorAll<HTMLButtonElement>('[data-seg-value]')]
  select.disabled = buttons.every(b => b.disabled)
  const texture: Record<string, string> = { default: 'Полные', '1 level down': 'На уровень ниже', '2 levels down': 'На два уровня ниже' }
  const aim: Record<string, string> = { default: 'Выкл', low: 'Низкая', medium: 'Средняя', high: 'Высокая' }
  for (const button of buttons) {
    const value = button.dataset.segValue!
    const name = key === 'texture_detail' ? texture[value] : key === 'pad_aim_precision' ? aim[value]
      : key === 'display_mode' && value === 'default' ? 'Без рамки' : undefined
    const option = new Option(getLanguage() === 'ru' && name || button.textContent || value, value, false, button.getAttribute('aria-checked') === 'true')
    option.disabled = button.disabled
    select.add(option)
  }
  const wrapper = document.createElement('div')
  wrapper.className = 'select-wrap'
  wrapper.append(select)
  wrapper.insertAdjacentHTML('beforeend', `<span class="select-chevron">${icons.chevron}</span>`)
  choices.replaceWith(wrapper)
}

function compactRow(row: HTMLElement, key: string, tab: SettingsTab) {
  row.classList.add('ultra-setting-row')
  const description = row.querySelector('.setting-desc')?.textContent?.trim()
  const label = row.querySelector<HTMLElement>('.setting-label')
  if (!label) return
  const title = getLanguage() === 'ru' && labels[key] ? labels[key][0] : label.textContent || ''
  label.textContent = key === 'autoMinimize' && tab === 'game' ? wording('Свернуть лаунчер при запуске', title) : title
  if (description) row.title = description
  row.querySelector('.setting-info')?.insertAdjacentHTML('afterbegin', glyph(key))
  if (['display_mode','frame_rate','frame_generator','upscaler','texture_detail','pad_aim_precision'].includes(key)) {
    compactChoice(row, key, title)
  } else if (key === 'motion_blur' || key === 'depth_of_field') {
    const choices = row.querySelector<HTMLElement>('.segmented')
    if (!choices) return
    const value = settingValue(key)
    const on = (value === 'default' ? state.definitions.get(key)?.defaultDetail : value) !== 'off'
    const disabled = !choices.querySelector('button:enabled')
    choices.outerHTML = renderSwitch('title-switch', key, title, on, disabled)
    const input = row.querySelector<HTMLInputElement>('input')!
    input.removeAttribute('data-title-switch')
    input.onchange = () => {
      if (state.updateInstalling) return
      saveTitleSetting(key, input.checked ? 'on' : 'off')
      views.refreshSettingsViewPreservingFocus()
    }
  } else if (key === 'hidePipelineBanner') {
    const input = row.querySelector<HTMLInputElement>('input')!
    const show = wording('Показывать подготовку шейдеров', 'Show shader preparation')
    label.textContent = show
    input.setAttribute('aria-label', show)
    input.checked = !state.config.launch.hidePipelineBanner
    input.dataset.inverted = 'true'
  }
}

function buttonRow(key: string, en: string, attrs: string, text: string, tooltip = '') {
  return `<div class="setting-row ultra-setting-row" title="${esc(tooltip)}">
    <div class="setting-info">${glyph(key)}<span class="setting-label">${esc(wording(labels[key][0],en))}</span></div>
    <button type="button" class="btn" ${attrs}>${esc(text)}</button>
  </div>`
}

function folders() {
  const { gameDir, dataDir, cacheDir } = state.config.paths
  const browse = wording('Выбрать папку', 'Choose folder')
  const open = t('Open folder')
  return buttonRow('gameDir','Game folder','data-pick="gameDir"',browse,gameDir) +
    buttonRow('dataDir','Profiles & saves',dataDir ? `data-action="saves-open" data-destination="${esc(dataDir)}"` : 'data-pick="dataDir"',dataDir ? open : browse,dataDir) +
    buttonRow('cacheDir','Shader cache','data-pick="cacheDir"',browse,cacheDir) +
    buttonRow('modules','Mods','data-action="mods-open" data-folder="default"',open) +
    buttonRow('logs','Logs','data-action="open-logs"',open) +
    `<div class="ultra-files-note">${icons.shieldCheck}<div><strong>${wording('Сохранения и кэш','Saves and cache')}</strong>
      <p>${wording('Пути к файлам можно проверить и изменить в дополнительных настройках.', 'View and change file paths in advanced settings.')}</p></div></div>`
}

export function presetButtons() {
  const presets = graphicsPresets()
  const active = presets.find(matchesPreset)
  const first = active ?? presets[0]
  return `<div class="segmented" role="radiogroup" aria-label="${esc(wording('Качество графики','Graphics quality'))}">
    ${presets.map(item => `<button type="button" class="seg-btn" role="radio" id="graphics-${item.id}"
      data-action="graphics-preset" data-profile="${item.id}" title="${esc(item.hint + ' · ' + item.description)}"
      aria-checked="${active === item}" tabindex="${item === first ? 0 : -1}"${state.hardwarePending ? ' disabled' : ''}>
        ${esc(t(item.label))}</button>`).join('')}
  </div>`
}

export function groupControls(block: HTMLElement, tab: SettingsTab) {
  const panel = document.createElement('div')
  panel.className = 'ultra-primary'
  function title(ru: string, en: string) {
    panel.insertAdjacentHTML('beforeend', `<h3>${esc(wording(ru, en))}</h3>`)
  }
  function move(...keys: string[]) {
    for (const key of keys) {
      const row = block.querySelector<HTMLElement>(`[data-row-key="${key}"]`)
      if (!row) continue
      compactRow(row,key,tab)
      panel.append(row)
    }
  }
  switch(tab) {
    case 'graphics':
      panel.insertAdjacentHTML('beforeend', `<div class="ultra-presets"><h3>${wording('Качество графики','Graphics quality')}</h3>${presetButtons()}</div>`)
      move('draw_scale','crowd_density','traffic_density','texture_detail','motion_blur','depth_of_field')
      break
    case 'upscaling': {
      title('Изображение','Picture')
      move('resolution','display_mode','frame_rate','hdr')
      title('Плавность','Performance')
      move('upscaler','frame_generation','frame_generator')
      if (!state.config.linux && /RTX/i.test(state.hardware?.gpu ?? '')) {
        move('useMfgUnlocker')
        const note = document.createElement('p')
        note.className = 'quick-runtime'
        note.textContent = wording(
          'Для MFG выбери DLSS как генератор и перезапусти игру. Множитель выбирай в F10 или Backspace. С FSR и XeSS модуль не загружается.',
          'Select DLSS as the generator and restart the game. Choose the multiplier in F10 or Backspace. MFG stays inactive with FSR or XeSS.')
        panel.append(note)
      }
      const mode = block.querySelector<HTMLElement>('[data-row-key="upscaler_mode"]')
      const cell = panel.querySelector<HTMLElement>('[data-row-key="upscaler"] .setting-control-cell')
      if (mode && cell) {
        const select = mode.querySelector('.select-wrap')
        if (select) {
          cell.append(select)
          cell.classList.add('ultra-upscale')
          mode.remove()
        }
      }
      break
    }
    case 'controller':
      title('Геймпад','Controller')
      move('dsInput','pad_aim_precision','dsHaptics','dsTriggers')
      title('Чувствительность','Sensitivity')
      move('left_stick_sensitivity','right_stick_sensitivity')
      panel.insertAdjacentHTML('beforeend', buttonRow('bindingsButton','Mouse & Keyboard','data-jump-settings="keybinds"',wording('Настроить','Configure')))
      break
    case 'game':
      title('Запуск','Launch')
      move('console','gameLanguage','skipIntro','autoMinimize')
      title('Во время игры','In game')
      move('perfOverlay','hidePipelineBanner','first_person')
      break
    case 'folders':
      title('Игра и файлы','Game & files')
      panel.insertAdjacentHTML('beforeend',folders())
      break
    case 'launcher':
      title('Оформление','Appearance')
      move('language','palette','rememberWindowState')
      title('Запуск','Launch')
      move('autoMinimize')
      panel.insertAdjacentHTML('beforeend',buttonRow('profile','Profile','data-action="manage-profiles"',state.config.activeProfile === 'Default' ? t('Default') : state.config.activeProfile.replace(/^Profile (\d+)$/,(_,n)=>t('Profile {0}',n))))
      move('prepareMode')
      break
  }
  const more = document.createElement('div')
  more.className = 'ultra-more'
  more.append(...block.childNodes)
  if (tab === 'graphics' && !state.config.linux) block.append(gtxPanel())
  block.append(panel, more)
}
