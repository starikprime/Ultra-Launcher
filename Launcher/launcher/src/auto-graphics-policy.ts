import type { Hardware } from './types'

export type AutoGraphicsTier = 'city' | 'balanced' | 'quality'
type AutoGraphicsInput = {
  hardware: Hardware
  currentResolution: string
  screen: [number, number]
  resolutions: readonly string[]
  dlssReady: boolean
  fsrReady: boolean
}

export function recommendGraphics(input: AutoGraphicsInput) {
  const { hardware: h } = input
  const videoGiB = (h.vramBytes ?? 0) / 2 ** 30
  const memoryGiB = (h.ramBytes ?? 0) / 2 ** 30
  const rtx = h.vendorId === 0x10de && /\bRTX\s*(?:20|30|40|50)\d{2}\b/i.test(h.gpu ?? '')
  const modernGpu = rtx || (h.vendorId === 0x1002 && ['rdna2', 'rdna3', 'rdna4'].includes(h.arch))
    || (h.vendorId === 0x8086 && h.arch === 'arc')
  if (!modernGpu || videoGiB <= 0) return null
  const entry = /\bRTX\s*(?:3050|4050|5050)\b/i.test(h.gpu ?? '')
  const high = ['ada', 'blackwell', 'rdna3', 'rdna4'].includes(h.arch)
  const tier: AutoGraphicsTier = entry || videoGiB < 9.5 || h.logicalCores < 12 || memoryGiB < 15
    ? 'city' : high && videoGiB >= 11.5 && memoryGiB >= 31 ? 'quality' : 'balanced'
  const upscaler = rtx && input.dlssReady ? 'dlss' : input.fsrReady ? 'fsr' : null
  if (upscaler === null) return null

  const probe = (res: string) => /^(\d+)x(\d+)$/.exec(res)?.slice(1).map(Number)
  const current = probe(input.currentResolution)
  const cap = tier === 'quality' ? [2560, 1440] : [1920, 1080]
  const maxWidth = Math.min(cap[0], input.screen[0] || cap[0])
  const maxHeight = Math.min(cap[1], input.screen[1] || cap[1])
  // Never raise the user's explicit output resolution on the lower tiers.
  const fits = ([w, h]: number[]) => w <= maxWidth && h <= maxHeight
  const heightSorted = input.resolutions
    .map(id => ({ id, size: probe(id) }))
    .filter(item => item.size && fits(item.size))
    .sort((a, b) => b.size![0] * b.size![1] - a.size![0] * a.size![1])
  const resolution = current && fits(current) && input.resolutions.includes(input.currentResolution)
    ? input.currentResolution : heightSorted[0]?.id
  if (!resolution) return null
  return { tier, resolution, upscaler, mode: tier === 'balanced' ? 'balanced' : 'quality' }
}
