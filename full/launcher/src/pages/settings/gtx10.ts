import { invoke } from '@tauri-apps/api/core'
import { state } from '../../state'
import { saveConfig } from '../../persistence'
import { setNotice } from '../../feedback'
import { views } from '../../views'
import { getLanguage } from '../../i18n'
import type { Config } from '../../types'

export function gtxPanel(): HTMLElement {
  const panel = document.createElement('fieldset')
  panel.className = 'ultra-gtx'
  const ru = getLanguage() === 'ru'
  const mode = state.config.gtx10
  const tr = (r:string,e:string) => ru ? r : e
  const busy = () => !!(state.process?.active || state.starting || state.setupBusy || state.runtimeBusy || state.editingProfile || state.updateInstalling)
  panel.disabled = busy()
  panel.innerHTML = `
    <label><span>Ultra Core GTX · GeForce GTX 10 <small>${tr('Экспериментально','Experimental')}</small></span>
      <input id="gtx10-toggle" type="checkbox" role="switch" ${mode ? 'checked' : ''}>
    </label>
    <p>${tr('Для GTX 1050–1080 Ti. Кнопка «Играть» запускает отдельное ядро Ultra Core GTX. У него свои сохранения и кэш. Для RTX оставьте режим выключенным: будет выбрано Ultra Core.','For GTX 1050–1080 Ti. Play uses Ultra Core GTX with separate saves and cache. Leave off for RTX to use Ultra Core.')}</p>
    ${mode ? `<label>AMD FSR<select id="gtx10-scale">
      <option value="quality">${tr('Качество','Quality')}</option>
      <option value="balanced">${tr('Баланс','Balanced')}</option>
      <option value="performance">${tr('Производительность','Performance')}</option>
    </select></label>
    <label>${tr('Снизить нагрузку на процессор','Reduce CPU load')}<input type="checkbox" role="switch" id="gtx10-spare" ${mode.spare ? 'checked' : ''}></label>
    <p>${tr('Series S · 1080p · лимит 30 FPS · без генерации кадров. Шейдеры готовятся при запуске. Остальные настройки графики относятся к Ultra Core.','Series S · 1080p · 30 FPS cap · no frame generation. Shaders prepare on launch. Other graphics settings apply to Ultra Core.')}</p>` : ''}
    <div role="status"></div>`
  const scale = panel.querySelector<HTMLSelectElement>('#gtx10-scale')
  if (scale && mode) scale.value = mode.scale
  panel.addEventListener('change', async event => {
    const field = event.target as HTMLInputElement | HTMLSelectElement
    if (busy()) { views.drawSettingsTabContent(); return }
    const next: Config['gtx10'] = field.id === 'gtx10-toggle'
      ? (field as HTMLInputElement).checked ? {scale:'balanced',spare:true} : undefined
      : mode && {scale:scale!.value, spare:panel.querySelector<HTMLInputElement>('#gtx10-spare')!.checked}
    panel.disabled = true
    state.setupBusy = 'gtx10'
    views.updateChrome()
    try {
      if (!mode && next) {
        panel.querySelector('[role=status]')!.textContent = tr('Проверяем видеокарту и файлы…','Checking adapter and files…')
        await invoke('check_gtx10')
      }
      await saveConfig('GTX 10', {key:'gtx10',value:next})
    } catch (error) {
      setNotice(error, true)
    } finally {
      state.setupBusy = null
      if (state.tab === 'Settings') views.drawSettingsTabContent()
      if (state.tab === 'Play') views.updateQuickGraphics()
      views.updateChrome()
    }
  })
  return panel
}
