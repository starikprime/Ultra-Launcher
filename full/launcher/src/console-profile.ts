import { state } from './state'
import type { Values } from './types'

// Detail list from skuza-oss/vodka v0.8.1 launcher/src/graphics-presets.ts, GPL-3.0.
// Adapted from recompdev/tequila v0.3.0 (49973e7, GPL-3.0) and LMB v0.6.3.
// Baseline before a graphics quality tier is applied.
export const proDetail: Values = {
  bvh_quality: 'ultra',
  rt_directional_shadows: 'low',
  rt_lod_light_shadows: 'on',
  rt_dynamic_shadows: 'on',
  global_illumination_quality: 'high',
  reflection_quality: 'high',
  mirror_quality: 'high',
  directional_shadow_quality: 'high',
  local_shadow_quality: 'high',
  shadow_soft_shadows: 'high',
  directional_screen_space_shadow_quality: '2',
  lighting_quality: 'high',
  particle_quality: 'high',
  subsurface_scatter_quality: 'high',
  tessellation: 'high',
  texture_quality: 'high',
  volumetrics_quality: 'medium',
  water_quality: 'high',
  async_compute_enabled: 'on',
  damage_models_enabled: 'on',
  decal_quality: 'high',
  decoration_resolution_shift: '0',
  deepsurface_quality: 'high',
  fur_display_quality: 'high',
  hair_gpu_memory_budget: 'high',
  hair_simulation_quality: 'high',
  texture_streaming_quality: 'medium',
  ped_max_texture_quality: 'high',
  ped_prop_max_texture_quality: 'high',
  pom_quality: 'high',
  shadow_alpha_shadow_quality: 'high',
  shadow_alpha_tinted_shadows: 'on',
  shadow_grass_shadows: 'high',
  shadow_long_shadows: 'on',
  shadow_particle_shadows: 'on',
  tree_tessellation_enabled: 'off',
  vehicle_max_texture_quality: 'ultra',
  vehicle_hd_count: '2',
  volumetrics_lighting_quality: 'medium',
  volumetrics_raymarch_resolution_unclamped: 'on',
  water_lighting_quality: 'high',
  water_simulation_quality: 'high',
  water_surface_wave_sim_quality: 'high',
  weapon_max_texture_quality: 'medium',
  map_msaa: 'on',
  vrs_enabled: 'on',
  timecycle_quality: 'medium',
}

export function activeConsoleProfile(): string {
  if (state.config.launch.console !== 'series-x') return 'series-s'
  if (state.config.launch.ps5Detail != null) return state.config.launch.ps5Detail ? 'ps5' : 'series-x'
  // Standard High and Ultra tiers share many quality values with PS5.
  if (!['map_msaa', 'rt_dynamic_shadows', 'rt_lod_light_shadows'].some(k =>
    (state.pendingSettingWrites[k] ?? state.values[k]) === 'on')) return 'series-x'
  const entries = Object.entries(proDetail)
  return entries.filter(([k,v]) => (state.pendingSettingWrites[k] ?? state.values[k]) === v).length > entries.length / 2
    ? 'ps5' : 'series-x'
}
