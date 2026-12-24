import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const compile = async path => {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
  }}).outputText
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
}
const { recommendGraphics } = await compile('../src/auto-graphics-policy.ts')
const gib = 2 ** 30
const input = {
  hardware: { vendorId: 0x10de, gpu: 'NVIDIA GeForce RTX 3050', arch: 'ampere',
    vramBytes: 8042 * 2 ** 20, logicalCores: 8, ramBytes: 16 * gib },
  currentResolution: '1664x936', screen: [2560, 1440],
  resolutions: ['1280x720', '1664x936', '1920x1080', '2560x1440'],
  fsrReady: true, dlssReady: true,
}
test('i3 / RTX 3050 keeps explicit resolution without selecting FG', () => {
  assert.deepEqual(recommendGraphics(input), { tier: 'city', resolution: '1664x936', upscaler: 'dlss',
    mode: 'quality' })
})
test('does not enable FG if runtime or capacity has not been established', () => {
  assert.equal(Object.hasOwn(recommendGraphics({...input, fsrReady: false}), 'generation'), false)
  assert.equal(Object.hasOwn(recommendGraphics({...input, hardware: {...input.hardware, ramBytes: undefined}}), 'generation'), false)
  assert.equal(recommendGraphics({...input, fsrReady: false, dlssReady: false}), null)
})
test('Pascal is not treated as compatible with the normal core', () => {
  assert.equal(recommendGraphics({...input, hardware: {...input.hardware, gpu: 'GTX 1070 Ti', arch: 'unknown'}}), null)
})
test('high-tier AMD uses FSR and clamps output to screen dimensions', () => {
  const plan = recommendGraphics({...input, currentResolution: 'default', screen: [1920, 1080],
    hardware: { vendorId: 0x1002, gpu: 'Radeon RX 7900', arch: 'rdna3', vramBytes: 20 * gib,
      logicalCores: 16, ramBytes: 32 * gib }})
  assert.equal(plan.tier, 'quality')
  assert.equal(plan.upscaler, 'fsr')
  assert.equal(plan.resolution, '1920x1080')
})

// Exercise the actual home action, including the confirmation and the state guard.
const { Script } = await import('node:vm')
const { launcherScript, statements } = await import('./launcher-source.mjs')
const handlerSource = statements.filter(node => ts.isFunctionDeclaration(node)
  && ['available', 'chooseAutoGraphics'].includes(node.name?.text))
  .map(node => node.getText().replace(/^export /, '')).join('\n')
const action = new Script(launcherScript('let pending = false\n' + handlerSource))

function actionFixture(confirm, profile = 'Profile 1') {
  const applied = [], notices = [], previews = []
  const vm = {
    hardware: input.hardware, settingsLoaded: true, values: { frame_generator: 'dlss' },
    config: { activeProfile: profile, launch: { resolution: '1664x936', useMfgUnlocker: true },
      paths: { dataDir: 'example-data' } },
    boot: {}, runtimesChecked: true,
    packages: [{ id: 'fsr', status: 'Verified' }, { id: 'dlss', status: 'Verified' }],
    definitions: new Map([['resolution', { choices: input.resolutions }]]),
    window: { devicePixelRatio: 1, screen: { width: 2560, height: 1440 } },
    getLanguage: () => 'ru', t: v => v, formatChoiceLabel: v => v,
    esc: v => String(v), settingValue: key => vm.values[key],
    recommendGraphics,
    completePresets: () => [{ id: 'city', label: 'Город',
      launch: { console: 'series-s', useMfgUnlocker: true }, settings: { crowd_density: '25%' } }],
    updateQuickGraphics() {},
    async confirmAction(...dialog) { previews.push(dialog); return confirm(vm) },
    applyPreset(preset) { applied.push(preset) },
    setNotice(...notice) { notices.push(notice) },
  }
  action.runInNewContext(vm)
  return { vm, applied, notices, previews }
}

test('home button previews without writing; Cancel is a no-op', async () => {
  const { vm, applied, previews } = actionFixture(() => false)
  await vm.chooseAutoGraphics()
  assert.match(previews[0][1], /Без изменений/)
  assert.equal(applied.length, 0)
  assert.equal(vm.config.launch.useMfgUnlocker, true)
})

test('home confirmation preserves manual FG and MFG; stale profile is declined', async () => {
  const first = actionFixture(() => true)
  await first.vm.chooseAutoGraphics()
  assert.equal(first.applied.length, 1)
  assert.equal(Object.hasOwn(first.applied[0].settings, 'frame_generator'), false)
  assert.equal(Object.hasOwn(first.applied[0].settings, 'frame_generation'), false)
  assert.equal(first.applied[0].launch.useMfgUnlocker, true)
  const stale = actionFixture(vm => { vm.config.activeProfile = 'Profile 2'; return true })
  await stale.vm.chooseAutoGraphics()
  assert.equal(stale.applied.length, 0)
  assert.equal(stale.notices.length, 1)
})

test('home handler does not overwrite settings while a game starts', async () => {
  const { vm, applied } = actionFixture(vm => { vm.starting = true; return true })
  await vm.chooseAutoGraphics()
  assert.equal(applied.length, 0)
})
