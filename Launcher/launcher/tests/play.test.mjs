import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { advancedEngineFields, graphicsTabFields, hdrSliderFields, postfxFields, upscalingTabFields, worldFields } from '../src/controls.ts'
import { ShaderStats } from '../src/shaderStats.ts'
import { launcherScript, statements } from './launcher-source.mjs'

// Exercise the actual page logic, mocking only the host, storage and queues.
const names = ['getFieldDimState', 'runAction', 'upscalingPresetLabel', 'applyGraphicsPreset', 'applyBestPreset', 'applyPreset', 'presetOverrides', 'upscalingPreset', 'graphicsPresets',
  'showFirstRun', 'requiredSetupFailure', 'firstRunReady', 'firstRunPlayHint', 'firstRunSubtitle',
  'matchesPreset', 'matchesCompletePreset', 'completePresets', 'detailSettings', 'settingValue', 'formatChoiceLabel', 'beginPreparation', 'finishPreparation',
  'setPlayWhenDone', 'playWhenDone', 'preparationInputs', 'preparationPaths', 'shadersReady', 'isPlaying',
  'playHeading', 'statusText', 'updateTopbarLiveChip', 'updateActionbar', 'updateShaderDrawer', 'runtimeNote', 'dlssFgStackState',
  'requestPlayAfterFocus', 'activeConsoleProfile', 'rtx20Model', 'consoleSettings', 'applyConsoleProfile', 'recommendPreset', 'renderPresetRow']
const variables = ['TITLE_CASE', 'proDetail', 'profiles', 'activeInputs', 'preparedInputs', 'launchAfter', 'focusAfterStart']
const parts = statements.filter(node =>
  (ts.isFunctionDeclaration(node) && names.includes(node.name?.text)) ||
  (ts.isVariableStatement(node) && variables.includes(node.declarationList.declarations[0].name.getText())))
assert.equal(parts.length, names.length + variables.length)
const script = launcherScript(parts.map(node => node.getText().replace(/^export /, '')).join('\n'))

function fixture(nvidia = true) {
  const elements = {}
  const writes = []
  const state = {
    advancedEngineFields, graphicsTabFields, hdrSliderFields, postfxFields, upscalingTabFields, worldFields, elements, writes,
    ready: true, hardwarePending: false, values: { frame_rate: '40' }, pendingSettingWrites: {},
    config: { launch: { console: 'series-s', resolution: '1920x1080' }, paths: { cacheDir: 'cache' } },
    shaderStats: new ShaderStats(), telemetry: { startedAt: 1000 }, Date: { now: () => 11000 },
    setupChecks: [], selectedRuntimes: () => ({ pending: [], recommended: [] }),
    isNvidiaGpu: () => nvidia, compactGpuName: () => 'GPU', refreshSettingsViewPreservingFocus() {},
    el: id => elements[id], icons: { play: 'play', stop: 'stop' }, esc: String, tx: String,
    t: (key, ...values) => key.replace(/\{(\d+)\}/g, (_, index) => values[index]),
    pathsReady: () => true, getLanguage: () => 'en', formatDuration: ms => String(ms),
    saveConfig: async () => { writes.push('config') },
    flushSettingWrites() { writes.push({ ...state.pendingSettingWrites }); state.pendingSettingWrites = {} },
  }
  runInNewContext(script, state)
  return state
}

test('presets use one batch, preserve resolution and cap, and describe actual GPU choices', () => {
  for (const nvidia of [true, false]) {
    for (const [id, mode, draw, density] of [
      ['performance', 'performance', '60%', '50%'], ['balanced', 'balanced', '80%', '65%'],
      ['quality', 'quality', '100%', '85%'], ['ultra', 'native', '125%', '100%'],
    ]) {
      const s = fixture(nvidia)
      s.applyGraphicsPreset(id)
      const [config, batch] = s.writes.splice(0)
      assert.equal(config, 'config')
      assert.equal(s.writes.length, 0)
      assert.equal(batch.frame_generation, undefined)
      assert.equal(batch.frame_generator, undefined)
      assert.equal(batch.upscaler, nvidia ? 'dlss' : 'fsr')
      assert.equal(batch.upscaler_mode, mode)
      assert.equal(batch.draw_scale, draw)
      assert.equal(batch.crowd_density, density)
      assert.equal(batch.traffic_density, density)
      assert.equal(batch.reflex, nvidia ? 'on' : undefined)
      assert.equal(s.config.launch.useMfgUnlocker, undefined)
      assert.equal(s.config.launch.console, ['quality', 'ultra'].includes(id) ? 'series-x' : 'series-s')
      assert.equal(s.config.launch.resolution, '1920x1080')
      assert.equal(s.values.frame_rate, '40')
      const selected = s.graphicsPresets().find(s.matchesPreset)
      assert.equal(selected.id, id)
      assert.doesNotMatch(selected.description, /FG 2×/)
      assert.ok(selected.description.includes(draw) && selected.description.includes(density))
      assert.doesNotMatch(selected.description, /Gi?B/)
      if (!nvidia) assert.doesNotMatch(selected.description, /Reflex|DLAA|MFG/)
    }
  }
})

test('only quality changes clear the preset and the Settings shortcut remains limited to upscaling', () => {
  const s = fixture()
  s.hardwarePending = true
  s.applyGraphicsPreset('quality')
  assert.deepEqual(s.writes, [])
  s.hardwarePending = false
  s.applyGraphicsPreset('balanced')
  for (const [target, key, value] of [[s.config.launch, 'resolution', 'default'], [s.config.launch, 'console', 'series-x'],
    [s.values, 'frame_rate', '60'], [s.values, 'upscaler', 'fsr'], [s.values, 'motion_blur', 'off'], [s.values, 'reflection_quality', 'high'], [s.values, 'taa', '0']]) {
    const previous = target[key]
    target[key] = value
    assert.equal(s.graphicsPresets().find(s.matchesPreset)?.id, ['motion_blur','reflection_quality'].includes(key) ? undefined : 'balanced', key)
    if (previous == null) delete target[key]
    else target[key] = previous
    assert.equal(s.graphicsPresets().find(s.matchesPreset).id, 'balanced')
  }
  s.applyBestPreset()
  assert.deepEqual(s.writes.at(-1), {
    upscaler: 'dlss', upscaler_mode: 'quality', reflex: 'on',
  })
})

test('Play when done is consumed once and only a successful current run establishes readiness', () => {
  const s = fixture()
  assert.equal(s.shadersReady(), false)
  assert.equal(s.playHeading()[0], 'Play')
  s.beginPreparation()
  s.setPlayWhenDone(true)
  s.process = { kind: 'shaders', active: false }
  s.shaderStats.ingest('prepared 5/5 shaders (3 cached, 2 newly translated, 3 pipelines, 0 skipped)')
  assert.equal(s.finishPreparation(), true)
  assert.equal(s.shadersReady(), true)
  assert.equal(s.playHeading()[0], 'Ready to play')
  assert.equal(s.playWhenDone(), false)
  assert.equal(s.finishPreparation(), false)
  s.values.depth_of_field = 'off'
  assert.equal(s.shadersReady(), false)
})

test('cancelling, failure, compatibility, incomplete output and changed paths never auto-launch', () => {
  for (const change of [
    s => { s.process.cancelled = true }, s => { s.process.failed = true }, s => { s.stopping = true },
    s => { s.shaderStats.compatibility = true }, s => { s.shaderStats.ingest('PROGRESS 3/10') },
    s => { s.config.paths.cacheDir = 'changed' }, s => { s.config.paths.gameDir = 'changed' },
  ]) {
    const s = fixture()
    s.beginPreparation()
    s.setPlayWhenDone(true)
    s.process = { kind: 'shaders', active: false }
    change(s)
    assert.equal(s.finishPreparation(), false)
    assert.equal(s.playWhenDone(), false)
    assert.equal(s.shadersReady(), false)
  }
})

test('shader drawer distinguishes preparation, compatibility translation and finishing', () => {
  const s = fixture()
  s.firstRunPending = false
  const drawer = {}, message = {}, cached = {}, result = {}, summary = {}
  Object.assign(s.elements, {
    'shader-drawer': drawer, 'shader-msg': message, 'shader-c-cached': cached,
    'shader-result': result, 'shader-result-text': summary,
  })
  s.process = { kind: 'shaders', active: true }
  const log = text => {
    assert.ok(s.shaderStats.ingest(text))
    s.updateShaderDrawer()
  }
  log('PROGRESS 2/5')
  assert.equal(drawer.hidden, false)
  assert.equal(message.textContent, 'Preparing shaders')
  assert.doesNotMatch(cached.textContent, /[0-9%]/)
  log('PROGRESS 5/5')
  assert.equal(message.textContent, 'Finishing…')
  log('prepared 5/5 shaders (3 cached, 2 newly translated, 3 pipelines, 0 skipped)')
  assert.equal(cached.textContent, '3')
  s.process.active = false
  s.shaderResult = { interrupted: false }
  s.updateShaderDrawer()
  assert.equal(drawer.hidden, true)
  assert.equal(result.hidden, false)
  assert.match(summary.textContent, /Cached 3 · Newly translated 2/)

  s.process = { kind: 'shaders', active: true }
  s.shaderResult = undefined
  s.shaderStats = new ShaderStats()
  log('programs 2 translated of 5')
  assert.equal(message.textContent, 'Translating shaders in compatibility mode')
  s.process = { kind: 'play', active: true }
  s.updateShaderDrawer()
  assert.equal(drawer.hidden, true)
})

test('footer has no idle status, can cancel with missing data, and estimates remaining time off Play', () => {
  const s = fixture()
  assert.equal(s.statusText(), '')
  assert.equal(s.playHeading()[0], 'Play')
  s.firstRunPending = true
  assert.deepEqual([...s.playHeading()], ['Set up Ultra', 'Ultra finds most things on its own.'])
  assert.equal(s.statusText(), '')
  s.firstRunPending = false
  s.ready = false
  assert.equal(s.statusText(), 'Finish setup to play')
  s.process = { kind: 'shaders', active: true }
  for (const id of ['topbar-launch', 'launch-more', 'prepare-play', 'shader-progress', 'play-after-label', 'play-after', 'shader-pct', 'shader-eta']) {
    s.elements[id] = { classList: { toggle() {} } }
  }
  s.updateActionbar()
  assert.match(s.elements['topbar-launch'].innerHTML, /Cancel/)
  assert.equal(s.elements['topbar-launch'].disabled, false)
  assert.equal(s.elements['play-after'].disabled, true)
  assert.equal(s.elements['shader-eta'].textContent, 'Estimating…')
  s.shaderStats.ingest('PROGRESS 2/5')
  s.updateActionbar()
  assert.equal(s.elements['shader-pct'].textContent, '40%')
  assert.equal(s.elements['shader-eta'].textContent, 'About 15000 left')
  s.ready = true
  s.process = { kind: 'play', active: true }
  assert.equal(s.playHeading()[1], 'Changes here apply the next time you start the game. Press F10 in game to change settings now.')
  assert.equal(s.statusText(), 'Running · 10000')
  assert.equal(s.playHeading()[0], 'Playing')
  s.process = { kind: 'play', active: false, failed: true, crash: {} }
  assert.deepEqual([...s.playHeading()], ['The game closed unexpectedly', ''])
  s.process.crash = null
  assert.equal(s.playHeading()[0], 'Play')
})

test('first run keeps a secondary menu and keyboard preparation focuses the checkbox only once', () => {
  for (const moved of [false, true]) {
    const s = fixture()
    const doc = s.document = { body: {} }
    for (const id of ['topbar-launch', 'launch-more', 'prepare-play', 'shader-progress', 'play-after-label', 'play-after']) {
      s.elements[id] = { classList: { toggle(key, on) { this[key] = on } }, focus() { doc.activeElement = this } }
    }
    s.ready = false
    s.updateActionbar()
    assert.equal(s.elements['topbar-launch'].disabled, true)
    assert.equal(s.elements['launch-more'].disabled, false)
    assert.equal(s.elements['launch-more'].classList.primary, false)
    s.ready = true
    s.requestPlayAfterFocus()
    s.starting = true
    s.updateActionbar()
    s.setPlayWhenDone(true)
    s.starting = false
    s.updateActionbar()
    const before = doc.activeElement = moved ? {} : doc.body
    s.process = { active: true, kind: 'shaders' }
    s.updateActionbar()
    assert.equal(doc.activeElement, moved ? before : s.elements['play-after'])
    doc.activeElement = doc.body
    s.updateActionbar()
    assert.equal(doc.activeElement, doc.body)
  }
})

test('busy footer identifies the package and percentage regardless of prior failures', () => {
  const s = fixture()
  s.process = { active: false, failed: true }
  s.runtimeBusy = true
  s.packages = [{ id: 'fsr', title: 'AMD FidelityFX FSR' }]
  s.runtimeProgress = { id: 'fsr', message: 'Downloading', bytes: 6, total: 10 }
  assert.equal(s.statusText(), 'Installing · AMD FidelityFX FSR · 60%')
})

test('inline downloads require a known missing runtime and never offer DLSS on another GPU', () => {
  const s = fixture()
  assert.equal(s.runtimeNote('dlss'), '')
  s.runtimesChecked = true
  s.hardware = { gpu: 'GeForce RTX 4070' }
  s.packages = [{ id: 'xess', status: 'Missing' }]
  s.values.frame_generator = 'dlss'
  assert.equal(s.runtimeNote('dlss'), '')
  s.values.frame_generation = '3x'
  assert.match(s.runtimeNote('dlss'), /data-action="install-dlss-fg"/)
  assert.match(s.runtimeNote('xess'), /data-runtime="xess"/)
  s.packages = ['streamline', 'mfg', 'dlss', 'xess'].map(id => ({ id, status: 'Verified' }))
  assert.equal(s.runtimeNote('dlss'), '')
  assert.equal(s.runtimeNote('xess'), '')
  s.hardware = { gpu: 'GeForce RTX 3050' }
  assert.match(s.runtimeNote('dlss'), /Use FSR Frame Generation/)
  assert.doesNotMatch(s.runtimeNote('dlss'), /data-action|MFG/)
  s.isNvidiaGpu = () => false
  s.packages = [{ id: 'mfg', status: 'Missing' }]
  assert.equal(s.runtimeNote('dlss'), '')
})

test('Play and Settings install only missing components and preserve a custom graphics mix', async () => {
  for (const tab of ['Play', 'Settings']) {
    const s = fixture()
    s.tab = tab
    s.hardware = { gpu: 'GeForce RTX 4070' }
    s.runtimesChecked = true
    s.packages = [{ id: 'dlss', status: 'Verified' }, { id: 'mfg', status: 'Installed' }, { id: 'streamline', status: 'Missing' }]
    s.config.launch.useMfgUnlocker = false
    Object.assign(s.values, {
      frame_generation: '3x', frame_generator: 'dlss', upscaler: 'fsr', upscaler_mode: 'performance', reflex: 'off',
    })
    const before = structuredClone([s.config, s.values])
    const installs = []
    s.installRuntimeIds = async ids => {
      installs.push(...ids)
      for (const pkg of s.packages) if (ids.includes(pkg.id)) pkg.status = 'Verified'
    }
    const note = s.runtimeNote('dlss')
    assert.match(note, /official DLSS and Streamline/)
    assert.equal(note.match(/data-action="install-dlss-fg"/g)?.length, 1)
    await s.runAction('install-dlss-fg', { dataset: {} })
    assert.deepEqual(installs, ['streamline'])
    assert.deepEqual([s.config, s.values], before)
    assert.deepEqual(s.writes, [])
    assert.equal(s.runtimeNote('dlss'), '')
    await s.runAction('apply-best-preset')
    assert.equal(s.config.launch.useMfgUnlocker, false)
    assert.equal(s.values.frame_generation, '3x')
    assert.equal(s.writes.length, 1)
  }
})

test('N05 presets describe, write and match the effective values with pinned frame generation', () => {
  for (const nvidia of [true, false]) {
    const s = fixture(nvidia)
    s.config.linux = { pins: { frame_generation: 'off' } }
    s.definitions = new Map([['frame_generation', { label: 'Frame generation' }]])
    const feedback = []
    const flush = s.flushSettingWrites
    s.flushSettingWrites = label => { feedback.push(label); flush() }
    s.applyBestPreset()
    s.applyGraphicsPreset('balanced')
    const selected = s.graphicsPresets().find(s.matchesPreset)
    assert.equal(selected.id, 'balanced')
    for (const text of [selected.description, ...feedback]) {
      assert.doesNotMatch(text, /2[×x]/)
      assert.match(text, /Unchanged by preset · Frame generation: Off/)
    }
    assert.equal(feedback.length, 2)
    for (const changes of s.writes.filter(write => typeof write === 'object')) {
      assert.equal('frame_generation' in changes, false)
      assert.equal(changes.upscaler, nvidia ? 'dlss' : 'fsr')
    }
    assert.equal(s.settingValue('frame_generation'), 'off')
    delete s.config.linux.pins.frame_generation
    s.applyBestPreset()
    assert.equal(s.settingValue('frame_generation'), 'default')
    assert.doesNotMatch(feedback.at(-1), /2×/)
  }
})

test('PS5 writes all 47 detail options and leaves no forced shadows when switching back', () => {
  for (const nvidia of [true,false]) {
    const s = fixture(nvidia)
    s.config.launch.cityDrive = true
    s.config.launch.resolution = 'default'
    s.applyConsoleProfile('ps5')
    assert.equal(s.activeConsoleProfile(), 'ps5')
    assert.equal(s.config.launch.console, 'series-x')
    assert.equal(s.config.launch.resolution, '1920x1080')
    assert.equal(s.config.launch.cityDrive, true)
    assert.equal(Object.keys(s.writes.at(-1)).length, 49)
    assert.equal(s.values.rt_dynamic_shadows, 'on')
    assert.equal(s.values.ray_reconstruction, nvidia ? 'on' : undefined)
    s.values.bvh_quality = 'medium'
    s.applyConsoleProfile('series-x')
    assert.equal(s.values.bvh_quality,'medium')
    assert.equal(s.values.rt_dynamic_shadows, undefined)
    assert.equal(s.activeConsoleProfile(), 'series-x')
    s.applyConsoleProfile('ps5')
    s.applyGraphicsPreset('balanced')
    assert.equal(s.values.bvh_quality, 'medium')
    assert.equal(s.activeConsoleProfile(), 'ps5')
    assert.equal(s.graphicsPresets().find(s.matchesPreset).id, 'balanced')
  }
})

test('1080p guidance uses hardware without selecting frame generation', () => {
  for (const [gpu,gb,cpu,pick,gen] of [
    ['RTX 2060 SUPER',8,8,'performance','fsr'],['RTX 3050',8,8,'performance','fsr'],
    ['RTX 3060',12,12,'balanced','fsr'],['RTX 4070',12,12,'quality','dlss'],
    ['RTX 5070',11.7,16,'quality','dlss'],['RTX 5080',16,16,'ultra','dlss'],
    ['Radeon RX 7800 XT',16,12,'quality','fsr'],['Arc A770',16,12,'balanced','fsr'],
  ]) {
    const s = fixture(gpu.includes('RTX'))
    s.hardware = { gpu, vramBytes: gb*2**30, logicalCores:cpu }
    s.getLanguage = () => 'ru'
    s.runtimesChecked = true
    s.packages = ['dlss','streamline'].map(id => ({id, status:'Verified'}))
    assert.equal(s.recommendPreset(gb,cpu,gpu),pick)
    assert.match(s.renderPresetRow().hint,/1080p/)
    assert.match(s.renderPresetRow().control,/Низкие.*Средние.*Высокие.*Ультра/s)
    s.applyGraphicsPreset(pick)
    assert.equal(s.values.frame_generator,undefined)
    assert.equal(s.values.frame_generation,undefined)
    assert.equal(s.config.launch.useMfgUnlocker,undefined)
    if (gb < 11.5) {
      s.applyConsoleProfile('ps5')
      assert.match(s.renderPresetRow().hint,/12 ГБ/)
    }
  }
})

test('RTX 3050 keeps local MFG opt-in with DLSS and Streamline available', () => {
  const s = fixture(true)
  s.hardware = { gpu: 'GeForce RTX 3050', vramBytes: 8*2**30, logicalCores: 8 }
  s.runtimesChecked = true
  s.packages = ['dlss', 'streamline'].map(id => ({id, status:'Verified'}))
  Object.assign(s.config.launch, { useMfgUnlocker: true, dlssInt8: 'off' })
  s.applyGraphicsPreset('balanced')
  assert.equal(s.config.launch.useMfgUnlocker, true)
  assert.equal(s.values.frame_generation, undefined)
  assert.equal(s.values.frame_generator, undefined)
})

test('RTX 20 presets adapt to VRAM, disable incompatible options and preserve manual output', () => {
  for (const [gpu,gb,id,mode,detail,draw,density] of [
    ['RTX 2050 Laptop GPU',4,'performance','performance','2 levels down','50%','40%'],
    ['NVIDIA GeForce RTX 2060',6,'performance','performance','2 levels down','50%','40%'],
    ['GeForce RTX 2060',12,'performance','balanced','1 level down','60%','50%'],
    ['RTX 2060 SUPER',8,'performance','balanced','1 level down','60%','50%'],
    ['RTX 2070 Max-Q',7.9,'performance','balanced','1 level down','60%','50%'],
    ['NVIDIA GeForce RTX 2080 SUPER',8,'performance','balanced','1 level down','60%','50%'],
    ['RTX 2080Ti',11,'balanced','quality','1 level down','80%','65%'],
  ]) {
    const s = fixture(true)
    s.hardware = { gpu, vramBytes:gb*2**30, logicalCores:12 }
    s.getLanguage = () => 'ru'
    s.runtimesChecked = true
    s.packages = ['dlss','streamline','mfg'].map(id => ({id, status:'Verified'}))
    Object.assign(s.config.launch, { resolution:'1664x936', cityDrive:true, dlssInt8:'m-int8', dlssPreset:'M', useMfgUnlocker:true })
    Object.assign(s.values, { frame_warp:'on', ray_reconstruction:'on', neural_rendering:'on' })
    assert.equal(s.recommendPreset(gb,12,gpu),id)
    assert.equal(s.renderPresetRow().hint.includes('Экспериментальный'),gb<7.5)
    s.applyGraphicsPreset(id)
    assert.equal(s.config.launch.resolution,'1664x936')
    assert.equal(s.config.launch.console,'series-s')
    assert.equal(s.config.launch.cityDrive,true)
    assert.equal(s.config.launch.dlssPreset,'K')
    assert.equal(s.config.launch.dlssInt8,'off')
    assert.equal(s.config.launch.useMfgUnlocker,true)
    assert.equal(s.values.frame_rate,'40')
    assert.equal(s.values.texture_detail,detail)
    assert.equal(s.values.draw_scale,draw)
    assert.equal(s.values.traffic_density,density)
    assert.equal(s.values.crowd_density,density)
    assert.equal(s.values.upscaler_mode,mode)
    assert.equal(s.values.upscaler,'dlss')
    assert.equal(s.values.reflex,'on')
    assert.equal(s.values.frame_generator,undefined)
    assert.equal(s.values.frame_generation,undefined)
    for (const key of ['neural_rendering','ray_reconstruction','frame_warp']) assert.equal(s.values[key],'off')
    assert.equal(s.graphicsPresets().find(s.matchesPreset).id,id)
    s.packages[0].status = 'Missing'
    s.applyGraphicsPreset(id)
    assert.equal(s.values.upscaler,'fsr')
  }
})

test('RTX 20 tuning excludes workstations, GTX and newer cards', () => {
  const s = fixture(true)
  for (const gpu of ['RTX 2000 Ada Generation', 'GTX 1660 Super', 'RTX 3050', 'RTX 5070', 'Radeon RX 7900']) {
    s.hardware = {gpu}
    assert.equal(s.rtx20Model(),undefined)
  }
})

test('PS5 and low work in either order with a fixed upscaler and low-end mode', () => {
  for (const first of [true, false]) {
    const s = fixture()
    s.config.launch.cityDrive = true
    const saved = { upscaler:'fsr', upscaler_mode:'quality', frame_generator:'fsr', frame_generation:'2x' }
    Object.assign(s.values, saved)
    if (first) s.applyConsoleProfile('ps5')
    s.applyGraphicsPreset('performance')
    if (!first) s.applyConsoleProfile('ps5')
    assert.equal(s.activeConsoleProfile(), 'ps5')
    assert.equal(s.config.launch.ps5Detail, true)
    for (const id of ['ps5','series-s','series-x']) {
      s.applyConsoleProfile(id)
      assert.equal(s.activeConsoleProfile(),id)
      assert.equal(s.graphicsPresets().find(s.matchesPreset).id,'performance')
      assert.equal(s.config.launch.cityDrive,true)
      assert.equal(s.values.vehicle_hd_count,'2')
      for (const [k,v] of Object.entries(saved)) assert.equal(s.values[k],v)
      for (const k of ['bvh_quality','reflection_quality','lighting_quality']) assert.equal(s.values[k],'low')
      for (const k of ['rt_dynamic_shadows','rt_lod_light_shadows','ray_reconstruction','map_msaa']) assert.equal(s.values[k],'off')
    }
  }
})

test('legacy F10 edits do not leave PS5 flags when selecting Series S and Low', () => {
  const s = fixture()
  s.applyConsoleProfile('ps5')
  delete s.config.launch.ps5Detail
  for (const key of Object.keys(s.values)) if (s.values[key] === 'high') s.values[key] = 'low'
  assert.equal(s.activeConsoleProfile(),'series-x')
  s.applyConsoleProfile('series-s')
  assert.equal(s.values.rt_dynamic_shadows,undefined)
  s.applyGraphicsPreset('performance')
  assert.equal(s.values.bvh_quality,'low')
  assert.equal(s.values.map_msaa,'off')
  assert.equal(s.values.rt_lod_light_shadows,'off')
})
test('automatic Xbox high tiers stay Xbox and preserve explicit disabled interpolation', () => {
  const s = fixture()
  s.values.frame_generation = 'off'
  for (const id of ['quality','ultra']) {
    s.applyGraphicsPreset(id)
    assert.equal(s.activeConsoleProfile(),'series-x')
    assert.equal(s.values.frame_generation,'off')
  }
})

test('complete presets replace mixed F10 settings in one batch and preserve display and controls', () => {
  const s = fixture()
  s.hardware = { gpu:'RTX 3050', vramBytes:8*2**30, logicalCores:8 }
  s.runtimesChecked = true
  s.packages = ['dlss','streamline','mfg'].map(id => ({id, status:'Verified'}))
  Object.assign(s.values,{pad_aim_precision:'medium',hdr:'off',first_person_fov:'75',upscaler_mode:'ultra performance',
    frame_generation:'off',neural_rendering:'on',tex_lod_scale_objects:'0.25',manual_mip_bias:'2'})
  s.config.launch.resolution='1664x936'
  for (const [id,mode,quality] of [['ps5','quality','high'],['city','quality','low'],['ultra','native','ultra'],
    ['performance','performance','low'],['quality','quality','high'],['balanced','balanced','medium']]) {
    s.applyGraphicsPreset(id,true)
    assert.equal(s.writes.length,2)
    assert.ok(Object.keys(s.writes.pop()).length>85)
    assert.equal(s.writes.pop(),'config')
    assert.equal(s.completePresets().filter(s.matchesCompletePreset).length,1)
    assert.equal(s.completePresets().find(s.matchesCompletePreset).id,id)
    assert.equal(s.activeConsoleProfile(),id==='ps5'?'ps5':['quality','ultra'].includes(id)?'series-x':'series-s')
    assert.equal(s.config.launch.cityDrive,id==='city')
    assert.equal(s.config.launch.resolution,'1664x936')
    assert.equal(s.values.upscaler_mode,mode)
    assert.equal(s.values.reflection_quality,quality)
    assert.equal(s.values.frame_generation,'off')
    assert.equal(s.values.frame_generator,undefined)
    assert.equal(s.values.upscaler,'dlss')
    assert.equal(s.values.neural_rendering,'off')
    assert.equal(s.values.manual_mip_bias,undefined)
    assert.equal(s.values.tex_lod_scale_objects,undefined)
    assert.equal(s.values.pad_aim_precision,'medium')
    assert.equal(s.values.first_person_fov,'75')
    assert.equal(s.values.frame_rate,'40')
    assert.equal(s.values.hdr,'off')
    if(id==='city') assert.deepEqual([s.values.draw_scale,s.values.crowd_density,s.values.traffic_density],['50%','25%','40%'])
    s.values.upscaler_mode='ultra performance'
    assert.equal(s.completePresets().find(s.matchesCompletePreset),undefined)
  }
})
test('full presets adapt to hardware and preserve pins, with a separate quality-only mode', () => {
  for (const gpu of ['RTX 2060','RTX 3050','RTX 4070','RTX 5080','RX 6600']) {
    const s = fixture(gpu.includes('RTX'))
    s.hardware = {gpu, vramBytes:6*2**30}
    s.runtimesChecked=true
    s.packages=['dlss','streamline'].map(id=>({id,status:'Verified'}))
    s.applyGraphicsPreset('city',true)
    assert.equal(s.values.frame_generator,undefined)
    assert.equal(s.values.texture_detail,'2 levels down')
    assert.equal(s.values.upscaler,gpu.includes('RTX')?'dlss':'fsr')
    assert.equal(s.values.ray_reconstruction,'off')
    s.definitions = new Map()
    s.config.linux={pins:{frame_generation:'off',upscaler_mode:'quality'}}
    s.applyGraphicsPreset('ultra',true)
    for (const key of ['frame_generation','upscaler_mode']) assert.ok(!(key in s.writes.at(-1)))
    s.qualityOnly = true
    assert.doesNotMatch(s.renderPresetRow().control,/graphics-city/)
    s.qualityOnly = false
    assert.doesNotMatch(s.renderPresetRow().control,/graphics-city/)
    assert.ok(s.completePresets().some(p => p.id === 'city'))
    s.process={active:true,kind:'play'}
    const count=s.writes.length
    s.applyGraphicsPreset('city',true)
    assert.equal(s.writes.length,count)
  }
})
