import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open } from '@tauri-apps/plugin-dialog'
import './gtx.css'

export async function showGtx() {
  const app = document.getElementById('app')!
  document.title = 'Ultra Launcher 1.5.0 · Ultra Core GTX · Экспериментальная версия'
  app.innerHTML = `<div id="gtx">
    <header data-tauri-drag-region>
      <div class="ultra-brand" data-tauri-drag-region dir="ltr" aria-label="Ultra Launcher"><svg viewBox="0 0 50 42" width="52" height="46"><path fill="#42f8eb" d="M8 3H20L12 28H0ZM25 3H31L23 28H17Z"/><path fill="#ff459a" d="M36 3H48L39 31Q36 40 25 40H10L1 32H24Q27 32 28 29Z"/></svg><div class="word">ULTRA<small>LAUNCHER</small></div></div>
      <strong data-tauri-drag-region>Ultra Core GTX &nbsp; / &nbsp; ЭКСПЕРИМЕНТАЛЬНАЯ ВЕРСИЯ</strong>
      <button id="gmin" aria-label="Свернуть">−</button><button id="gmax" aria-label="Развернуть">□</button><button id="gclose" aria-label="Закрыть">×</button>
    </header>
    <main>
      <section id="gposter"><button id="gplay" disabled>▶ &nbsp; Играть</button></section>
      <section id="goptions">
        <small>ULTRA LAUNCHER &nbsp; 1.5.0 &nbsp; / &nbsp; PASCAL</small>
        <h1>Ultra Core GTX</h1>
        <p>GTX 1050, 1060, 1070 и 1080, включая Ti. Рекомендуется от 6 ГиБ видеопамяти. Работа на вашей карте не гарантирована.</p>
        <div id="gstatus" role="status">Ultra Core GTX: проверяем компоненты и Direct3D 12…</div>
        <label for="gpath">Папка игры</label>
        <div id="gdir"><input id="gpath" readonly placeholder="Выберите папку с игрой"><button id="gchoose">Обзор</button></div>
        <div class="grow"><label for="gscale">AMD FSR</label><select id="gscale"><option value="quality">Качество</option><option value="balanced" selected>Баланс</option><option value="performance">Производительность</option></select></div>
        <div class="grow"><label for="gspare">Снизить нагрузку на процессор</label><input id="gspare" type="checkbox" checked></div>
        <p>На процессорах с 6 и более логическими потоками обработка графических команд использует на один рабочий поток меньше.</p>
        <div class="grow"><b>Series S · 1080p · лимит 30 FPS</b><span>Генерация выкл.</span></div>
        <p>Отдельные сохранения и кэш в папке сборки. Журнал в Pascal-Logs.</p>
        <button id="gcheck">Проверить ещё раз</button>
      </section>
    </main></div>`
  const button = (id: string) => document.getElementById(id) as HTMLButtonElement
  const path = document.getElementById('gpath') as HTMLInputElement
  const scale = document.getElementById('gscale') as HTMLSelectElement
  const spare = document.getElementById('gspare') as HTMLInputElement
  const status = document.getElementById('gstatus')!
  const win = getCurrentWindow()
  button('gmin').onclick = () => void win.minimize()
  button('gmax').onclick = () => void win.toggleMaximize()
  button('gclose').onclick = () => void win.close()
  path.value = localStorage.getItem('gtx.folder') ?? ''
  let ready = false
  let busy = false
  function redraw() {
    button('gplay').disabled = busy || !ready || !path.value
    button('gcheck').disabled = button('gchoose').disabled = scale.disabled = spare.disabled = busy
  }
  button('gchoose').onclick = async () => {
    const folder = await open({directory:true, multiple:false, title:'Папка игры'})
    if (typeof folder === 'string') {
      path.value = folder
      localStorage.setItem('gtx.folder',folder)
      redraw()
    }
  }
  async function run(play: boolean) {
    if (busy || (play && (!ready || !path.value))) return
    busy = true
    redraw()
    status.classList.remove('err')
    status.textContent = play ? 'Ultra Core GTX: повторная проверка и запуск. Дождитесь закрытия игры.' : 'Проверяем компоненты и Direct3D 12…'
    try {
      status.textContent = await invoke<string>('pascal_run', {game:play ? path.value : null,scale:scale.value,spare:spare.checked})
      ready = true
    } catch (e) {
      status.classList.add('err')
      status.textContent = String(e)
      if (!play) ready = false
    } finally { busy = false; redraw() }
  }
  button('gcheck').onclick = () => void run(false)
  button('gplay').onclick = () => void run(true)
  await run(false)
}
