export interface ConditionFilterItem {
  condition?: (index?: number) => boolean
}

export function arrayFilter<T>(arr: (T & ConditionFilterItem)[]): T[] {
  return arr.filter((item, index) => {
    if (typeof item.condition === 'function') {
      return item.condition(index)
    } else {
      return true
    }
  })
}

const legacyAssetBase =
  'https://cdn.imlazy.ink:233/img/%E8%A1%A8%E6%83%85%E5%8C%85/%E7%8C%AB%E7%BE%BD%E9%9B%AB/'

const brandAssetMap: Record<string, string> = {
  '015.png': 'https://s3.yokina.moe/previews/monaka/gif_custom/3d274070e7e70875-160.gif',
  '017.png': 'https://s3.yokina.moe/previews/monaka/suit/bed1f6b8dddf6120-240.webp',
  '020.png': 'https://s3.yokina.moe/previews/miya/miya_pajamas/12265bbc81f1a665-240.webp',
  '022.png': 'https://s3.yokina.moe/previews/miya/miya_fans/183e0e33b2371d64-240.webp',
  '023.png': 'https://s3.yokina.moe/previews/miya/miya_mi_cat/0418f3a8039b0964-240.webp',
  '035.png': 'https://s3.yokina.moe/previews/monaka/suit/279a7e5f04313a8b-240.webp',
  '041.png': 'https://s3.yokina.moe/previews/miya/miya_2025/19171bd1f9b7143f-240.webp',
  '044.png': 'https://s3.yokina.moe/previews/miya/miya_fans/02d0efefc3af3992-240.webp',
  '054.png': 'https://s3.yokina.moe/previews/miya/miya_2025/071a004936d47299-240.webp',
  '058.png': 'https://s3.yokina.moe/previews/monaka/suit/b0e0221038d220ac-240.webp',
  '069.png': 'https://s3.yokina.moe/previews/monaka/gif_custom/1e92829ce3e9ede8-160.gif',
  '072.png': 'https://s3.yokina.moe/previews/miya/miya_mi_cat/092b6d48590ca8f3-240.webp',
  '079.png': 'https://s3.yokina.moe/previews/monaka/suit/b0e0221038d220ac-240.webp',
  '086.png': 'https://s3.yokina.moe/previews/miya/miya_fans/05d94c83f6f2aa86-240.webp'
}

export const brandAssetUrl = (asset: unknown) => {
  if (typeof asset !== 'string' || asset.trim() === '') return brandAssetMap['023.png']
  if (/^https?:\/\//.test(asset)) return asset
  return brandAssetMap[asset] ?? `${legacyAssetBase}${asset}`
}
