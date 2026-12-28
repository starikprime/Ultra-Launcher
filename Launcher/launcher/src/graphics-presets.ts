import { activeConsoleProfile, proDetail } from './console-profile'
import { getLanguage, t } from './i18n'
import { flushSettingWrites, saveConfig } from './persistence'
import { dlssFgStackState, formatChoiceLabel, isNvidiaGpu, settingValue } from './render'
import { state } from './state'
import { type LaunchOptions, type Values } from './types'
import { views } from './views'

type GraphicsPreset = {
  launch: Partial<LaunchOptions>
  settings: Values
}

const profiles = [
  { id: 'performance', label: 'Low', ru: 'Низкие', console: 'series-s', mode: 'performance', texture: '1 level down', draw: '60%', density: '50%', blur: 'off', gpu: 'RTX 3050', vram: 8, ram: 16 },
  { id: 'balanced', label: 'Medium', ru: 'Средние', console: 'series-s', mode: 'balanced', texture: 'full', draw: '80%', density: '65%', blur: 'default', gpu: 'RTX 3060', vram: 12, ram: 16 },
  { id: 'quality', label: 'High', ru: 'Высокие', console: 'series-x', mode: 'quality', texture: 'full', draw: '100%', density: '85%', blur: 'default', gpu: 'RTX 4070 / 5070', vram: 12, ram: 32 },
  { id: 'ultra', label: 'Ultra', ru: 'Ультра', console: 'series-x', mode: 'native', texture: 'full', draw: '125%', density: '100%', blur: 'default', gpu: 'RTX 4080 / 5080', vram: 16, ram: 32 },
]

// Store the console choice separately. A PS5 profile edited in F10 may
// no longer match most of the original 47 settings.
function detailSettings(tier: string, pro: boolean): Values {
  const values: Values = {}
  const low = tier === 'performance'
  const medium = tier === 'balanced'
  const high = tier === 'quality'
  for (const [k,v] of Object.entries(proDetail)) {
    // Normalize every console-owned field, including stale PS5 overrides.
    values[k] = pro ? v : 'default'
    if (['low','medium','high','ultra'].includes(v)) {
      if (low) values[k] = 'low'
      else if (medium) values[k] = v === 'low' ? 'low' : 'medium'
      else if (high) values[k] = v === 'ultra' ? 'high' : v
      else values[k] = v
    }
  }
  if (low || medium) {
    Object.assign(values, {
      rt_lod_light_shadows: 'off', rt_dynamic_shadows: 'off', shadow_long_shadows: 'off',
      shadow_alpha_tinted_shadows: 'off', shadow_particle_shadows: 'off',
      volumetrics_raymarch_resolution_unclamped: 'off', map_msaa: 'off',
      directional_screen_space_shadow_quality: low ? '0' : '1',
      vehicle_hd_count: '2', ray_reconstruction: 'off',
    })
  } else {
    values.ray_reconstruction = pro && isNvidiaGpu() ? 'on' : 'default'
  }
  return values
}

export function consoleSettings(id: string): Values {
  const pro = id === 'ps5'
  const current = graphicsPresets().find(matchesPreset)
  if (current) return detailSettings(current.id, pro)
  const nvidia = isNvidiaGpu()
  const values: Values = { ...proDetail, ray_reconstruction: nvidia ? 'on' : 'default', reflex: nvidia ? 'boost' : 'default' }
  if (!pro) {
    // A legacy mixed profile may still contain costly PS5 flags after
    // changing the majority of its settings in F10.
    const residue = settingValue('bvh_quality') === 'ultra' &&
      settingValue('rt_dynamic_shadows') === 'on' && settingValue('rt_lod_light_shadows') === 'on'
    if (!residue && activeConsoleProfile() !== 'ps5') return {}
    for (const [k,v] of Object.entries(values)) {
      if (settingValue(k) !== v) delete values[k]
      else values[k] = k === 'reflex' && nvidia ? 'on' : 'default'
    }
  }
  return values
}

export function applyConsoleProfile(id: string): void {
  if (!['series-s', 'series-x', 'ps5'].includes(id)) return
  const launch: Partial<LaunchOptions> = { console: id === 'ps5' ? 'series-x' : id, ps5Detail: id === 'ps5' }
  if (id !== 'series-s' && state.config.launch.resolution === 'default') launch.resolution = '1920x1080'
  applyPreset({ launch, settings: consoleSettings(id) }, id === 'ps5' ? 'PS5' : id === 'series-x' ? 'Series X' : 'Series S')
  views.refreshSettingsViewPreservingFocus()
}

function presetOverrides(): [string, string][] {
  const pins = state.config.linux?.pins
  if (!pins) return []
  return (['upscaler', 'upscaler_mode', 'frame_generation'] as const)
    .flatMap(key => pins[key] ? [[key, pins[key]]] : [])
}

// Exclude workstation names such as RTX 2000 Ada and non-RTX Turing cards.
function rtx20Model(): string | undefined {
  return /\bRTX\s*(20[5-8]0)(?=Ti|Super|\b)/i.exec(state.hardware?.gpu ?? '')?.[1]
}

function upscalingPreset(nvidia: boolean, mode: string): GraphicsPreset {
  const stack = dlssFgStackState()
  const provider = nvidia && (!stack.checked || stack.dlssReady) ? 'dlss' : 'fsr'
  const settings: Values = {
    upscaler: provider, upscaler_mode: mode,
  }
  // Compute the writable subset once. Matching, preview and apply must agree.
  for (const [key] of presetOverrides()) delete settings[key]
  if (nvidia) settings.reflex = 'on'
  return { launch: {}, settings }
}

// The complete presets deliberately start from the same baseline on every click.
// Only output/display, controls, camera and user-selected hardware budgets are external.
function completePresets() {
  const ru = getLanguage() === 'ru'
  const nvidia = isNvidiaGpu()
  const turing = nvidia ? rtx20Model() : undefined
  const gb = (state.hardware?.vramBytes ?? 0) / 2 ** 30
  const limited = gb > 0 && gb < 7.5
  const options = [
    { ...profiles[0], id: 'city', label: 'City', ru: 'Город', mode: 'quality', draw: '50%', density: '40%' },
    ...profiles,
    { ...profiles[2], id: 'ps5', label: 'PS5', ru: 'PS5', density: '100%' },
  ]
  return options.map(base => {
    const city = base.id === 'city'
    const ps5 = base.id === 'ps5'
    const tier = city ? 'performance' : ps5 ? 'quality' : base.id
    const light = tier === 'performance'
    const medium = tier === 'balanced'
    const ultra = tier === 'ultra'
    const tuned = !!turing && base.console === 'series-s'
    const small = limited && light
    const draw = small ? '50%' : base.draw
    const traffic = small ? '40%' : base.density
    const crowd = city ? '25%' : traffic
    const texture = limited && (light || tuned) ? '2 levels down' : tuned ? '1 level down' : base.texture
    const mode = city ? (limited ? 'balanced' : 'quality')
      : tuned ? (light ? (limited ? 'performance' : 'balanced') : 'quality') : base.mode
    const { launch, settings } = upscalingPreset(nvidia, mode)
    const provider = settings.upscaler ?? settingValue('upscaler')
    const dlss = provider === 'dlss' && nvidia
    const grade = light ? 'low' : medium ? 'medium' : ultra ? 'ultra' : 'high'
    Object.assign(launch, {
      console: base.console, ps5Detail: ps5, cityDrive: city,
      dlssPreset: turing ? 'K' : 'default', dlssInt8: 'off', mipBias: null,
    })
    if (base.console === 'series-x' && state.config.launch.resolution === 'default') launch.resolution = '1920x1080'
    // Clear per-object overrides left by F10. A default is an explicit removal
    // in the settings batch, so switching tiers cannot carry old distances.
    const reset = [
      'lod_scale', 'grass_lod', 'small_cull_threshold', 'vehicle_lod_bias', 'manual_mip_bias',
      'graphics_quality_preset', 'tex_lod_scale_global', 'tex_lod_scale_mat_high',
      'tex_lod_scale_mat_med', 'tex_lod_scale_mat_low', 'tex_lod_scale_buildings',
      'tex_lod_scale_objects', 'tex_lod_scale_hd', 'tex_lod_scale_orphan_hd', 'tex_lod_scale_lod',
      'tex_lod_scale_slod1', 'tex_lod_scale_slod2', 'tex_lod_scale_slod3', 'tex_lod_scale_slod4',
      'water_reflection_res_x', 'water_reflection_res_y', 'water_reflection_ssr',
      'lens_flares_screen_res_div_exponent', 'sharpen_intensity', 'ssro_sample_count',
      'world_height_shadow_quality', 'motion_blur_scale', 'motion_blur_limit', 'taa',
      'scaling_mode', 'vignette', 'aim_vignette', 'dark_edges', 'upscaler_sharpener',
      'frame_warp_reach', 'neural_rendering_scale',
    ]
    for (const key of reset) settings[key] = 'default'
    Object.assign(settings, ps5 ? proDetail : detailSettings(tier, false), {
      alpha_transmission: grade, tree_quality: grade, imposter_quality: grade,
      rt_local_shadows: grade, water_tessellation_quality: grade,
      max_tex_upgrades_per_frame: light ? '2' : medium ? '5' : 'default',
      vehicle_hd_count: ultra ? '4' : '2', texture_detail: texture,
      draw_scale: draw, crowd_density: crowd, traffic_density: traffic,
      motion_blur: base.blur, depth_of_field: base.blur, heat_haze: light ? 'off' : 'default',
      upscaler_sharpening: ultra ? '0.2' : '0.4',
      neural_rendering: 'off', frame_warp: 'off',
      ray_reconstruction: ps5 && dlss && !turing ? 'on' : 'off',
      reflex: nvidia ? (ps5 ? 'boost' : 'on') : 'default',
    })
    if (ultra) {
      for (const key of ['reflection_quality', 'lighting_quality', 'mirror_quality', 'texture_quality',
        'volumetrics_quality', 'particle_quality', 'water_quality', 'directional_shadow_quality', 'local_shadow_quality']) {
        settings[key] = 'ultra'
      }
    }
    const label = ru ? base.ru : base.label
    const gpu = tuned ? 'RTX ' + turing : base.gpu
    const memory = tuned && gb ? Math.round(gb) : base.vram
    const hint = gpu + ' · ' + memory + (ru ? ' ГБ видеопамяти · ' : ' GB VRAM · ') + base.ram + (ru ? ' ГБ ОЗУ' : ' GB RAM')
      + (limited && tuned ? (ru ? ' · Экспериментальный режим' : ' · Experimental') : '')
    const scale = settings.upscaler_mode ?? settingValue('upscaler_mode')
    const description = [
      ps5 ? 'PS5' : base.console === 'series-s' ? 'Series S' : 'Series X',
      provider.toUpperCase() + ' ' + (scale === 'native' && !dlss ? t('Native') : formatChoiceLabel(scale)),
      (ru ? 'Дальность ' : 'Distance ') + draw,
      (ru ? 'Пешеходы ' : 'Pedestrians ') + crowd,
      (ru ? 'Транспорт ' : 'Traffic ') + traffic,
    ].join(' · ')
    return { id: base.id, label, launch, settings, gpu, hint, description }
  })
}

function matchesCompletePreset({ launch, settings }: GraphicsPreset): boolean {
  if (state.hardwarePending) return false
  return (Object.keys(launch) as (keyof LaunchOptions)[]).every(k => state.config.launch[k] === launch[k])
    && Object.keys(settings).every(k => settingValue(k) === settings[k])
}

function graphicsPresets() {
  const nvidia = isNvidiaGpu()
  const model = nvidia ? rtx20Model() : undefined
  const gb = (state.hardware?.vramBytes ?? 0) / 2 ** 30
  const limited = gb > 0 && gb < 7.5
  return profiles.map(base => {
    const tuned = !!model && base.console === 'series-s'
    const low = base.id === 'performance'
    const profile = !tuned ? base : {
      ...base, gpu: 'RTX ' + model, vram: gb ? Math.round(gb) : 8,
      texture: limited ? '2 levels down' : '1 level down',
      mode: low && limited ? 'performance' : low ? 'balanced' : 'quality',
      draw: low && limited ? '50%' : base.draw,
      density: low && limited ? '40%' : base.density,
    }
    const { launch, settings } = upscalingPreset(nvidia, profile.mode)
    const pro = activeConsoleProfile() === 'ps5'
    const pinnedConsole = state.config.launch.ps5Detail != null || pro
    launch.console = pinnedConsole ? state.config.launch.console : profile.console
    if (pinnedConsole) launch.ps5Detail = pro
    if (state.config.launch.resolution === 'default' && launch.console === 'series-x') launch.resolution = '1920x1080'
    // Initialize missing preferences only. User choices, including F10 and
    // explicit Off, remain independent of graphics quality.
    for (const key of ['upscaler','upscaler_mode','reflex']) {
      const current = settingValue(key)
      if (current === 'dlss' && key === 'upscaler' && settings[key] !== 'dlss') continue
      if (key in settings && current !== 'default') settings[key] = current
    }

    Object.assign(settings, detailSettings(profile.id, pro), {
      lod_scale: 'default', grass_lod: 'default', small_cull_threshold: 'default',
      texture_detail: profile.texture, draw_scale: profile.draw, crowd_density: profile.density,
      traffic_density: profile.density, motion_blur: profile.blur, depth_of_field: profile.blur,
    })
    if (tuned) {
      // Use the stock DLSS model and FSR interpolation on RTX 20, including
      // upgrades from a machine that used neural rendering or a newer DLSS preset.
      launch.dlssInt8 = 'off'
      launch.dlssPreset = 'K'
      Object.assign(settings, { neural_rendering: 'off', ray_reconstruction: 'off', frame_warp: 'off' })
    }
    const scale = settings.upscaler_mode ?? settingValue('upscaler_mode')
    const mode = scale === 'native' && settings.upscaler !== 'dlss' ? t('Native') : formatChoiceLabel(scale)
    const description = [
      pro ? 'PS5' : launch.console === 'series-s' ? 'Series S' : 'Series X',
      ...(presetOverrides().length
        ? [upscalingPresetLabel(nvidia, profile.mode)]
        : [[settings.upscaler.toUpperCase(), mode].join(' ')]),
      t('Textures {0}', formatChoiceLabel(profile.texture)),
      t('Draw distance {0}', profile.draw), t('Crowds and traffic {0}', profile.density),
      t('Motion blur and depth of field {0}', formatChoiceLabel(profile.blur)),
    ].join(' · ')
    const ru = getLanguage() === 'ru'
    const hardwareHint = ru
      ? profile.gpu + ' · ' + profile.vram + ' ГБ видеопамяти · ' + profile.ram + ' ГБ ОЗУ'
      : profile.gpu + ' · ' + profile.vram + ' GB VRAM · ' + profile.ram + ' GB RAM'
    const caution = limited && tuned
      ? (ru ? ' · Меньше 8 ГБ. Экспериментальный режим, возможны задержки.' : ' · Below 8 GB. Experimental, stutters possible.') : ''
    const hint = hardwareHint + caution
    return { id: profile.id, gpu: profile.gpu, label: ru ? profile.ru : profile.label, description, hint, launch, settings }
  })
}

// A preset describes image quality, not output resolution, interpolation,
// camera settings, the low-end overlay, or a separately selected upscaler.
function matchesPreset({ settings }: GraphicsPreset): boolean {
  if (state.hardwarePending) return false
  return ['texture_detail','draw_scale','crowd_density','traffic_density','motion_blur',
    'depth_of_field','bvh_quality','reflection_quality','rt_dynamic_shadows','rt_lod_light_shadows',
    'lighting_quality','texture_quality','map_msaa'].every(key => settingValue(key) === settings[key])
}

function applyPreset({ launch, settings }: GraphicsPreset, label?: string): void {
  if (Object.keys(launch).length) {
    Object.assign(state.config.launch, launch)
    void saveConfig().catch(() => undefined) // saveConfig reports the error.
  }
  for (const [key, value] of Object.entries(settings)) {
    state.pendingSettingWrites[key] = value
    if (value === 'default') delete state.values[key]
    else state.values[key] = value
  }
  void flushSettingWrites(label)
}

function applyGraphicsPreset(id: string, complete = false): void {
  if (complete && (state.process?.active || state.starting)) return
  const preset = (complete ? completePresets() : graphicsPresets()).find(item => item.id === id)
  if (!preset || state.hardwarePending) return
  applyPreset(preset, presetOverrides().length ? preset.description : t(preset.label))
  views.refreshSettingsViewPreservingFocus()
}

function upscalingPresetLabel(nvidia: boolean, mode = 'quality'): string {
  const overrides = presetOverrides()
  if (overrides.length) {
    const { settings } = upscalingPreset(nvidia, mode)
    const applied = ['upscaler', 'upscaler_mode']
      .filter(key => key in settings)
      .map(key => t('{0}: {1}', t(state.definitions.get(key)?.label ?? key), formatChoiceLabel(settings[key])))
    if (nvidia) applied.push('Reflex')
    const excluded = overrides.map(([key, value]) =>
      t('{0}: {1}', t(state.definitions.get(key)?.label ?? key), formatChoiceLabel(value)))
    return [...applied, t('Unchanged by preset · {0}', excluded.join(', '))].join(' · ')
  }
  const { settings } = upscalingPreset(nvidia, mode)
  return [settings.upscaler.toUpperCase(), formatChoiceLabel(mode), nvidia ? '+ Reflex' : ''].join(' ').trim()
}

// The Settings shortcut changes only upscaling and Reflex.
function applyBestPreset(): void {
  if (state.hardwarePending) return
  const nvidia = isNvidiaGpu()
  applyPreset(upscalingPreset(nvidia, 'quality'), upscalingPresetLabel(nvidia))
  views.refreshSettingsViewPreservingFocus()
}

export { completePresets, matchesCompletePreset, applyBestPreset, applyGraphicsPreset, applyPreset, graphicsPresets, matchesPreset, presetOverrides, upscalingPresetLabel }
