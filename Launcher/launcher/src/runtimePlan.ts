import type { Hardware, Package } from './types'

export function vendor(gpu?: Hardware): 'nvidia' | 'amd' | 'intel' | 'unknown' {
  switch (gpu?.vendorId) {
    case 0x10de: return 'nvidia'
    case 0x1002: return 'amd'
    case 0x8086: return 'intel'
  }
  const name = gpu?.gpu ?? ''
  if (/nvidia|geforce|rtx|gtx/i.test(name)) return 'nvidia'
  if (/amd|radeon/i.test(name)) return 'amd'
  if (/intel|\barc\b/i.test(name)) return 'intel'
  return 'unknown'
}

export function runtimeDownloadAllowed(id: string): boolean {
  return !['dlss-int8', 'dlss-nr-compat', 'dlss-nr', 'dlss-latewarp'].includes(id)
}

interface Selection {
  upscaler: string
  generator: string
  generation: string
  rr: string


  frameWarp?: string
}

export function runtimePlan(packages: Package[], gpu: Hardware | undefined, selected: Selection, agility = true) {
  packages = packages.filter(pkg => !['dlss-int8', 'dlss-nr-compat'].includes(pkg.id) && (agility || pkg.id !== 'agility'))
  const target = vendor(gpu)
  const rtx = target === 'nvidia'
  const automatic = rtx ? 'dlss' : 'fsr'
  const provider = (value: string) =>
    value === 'default' || (!rtx && value === 'dlss') ? automatic : value
  const up = provider(selected.upscaler)
  const fg = provider(selected.generator)
  const wanted = new Set(agility ? ['agility', 'sdl'] : ['sdl'])
  if (up !== 'off') wanted.add(up)
  if (up === 'dlss') {
    if (selected.rr === 'on') wanted.add('dlss-rr')

  }
  if (rtx && selected.frameWarp === 'on') wanted.add('dlss-latewarp')
  if (!['default', 'off'].includes(selected.generation)) {
    wanted.add(fg)
    if (fg === 'dlss') {
      wanted.add('streamline')

    }
  }
  const recommended = packages.filter(pkg => wanted.has(pkg.id))
  const optional = packages.filter(pkg => !wanted.has(pkg.id))
  const pending = recommended.filter(pkg => pkg.status !== 'Verified')
  return { recommended, optional, pending, verified: recommended.length - pending.length }
}
