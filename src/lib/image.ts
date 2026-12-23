/** Shrinks a photo in the browser, cutting out `area` first if given, and returns it as a data URL plus its size. */
export async function compressImage(file: Blob, max: number, area?: { x: number; y: number; w: number; h: number }) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('This file is not a photo we can read')
  })
  const { x, y, w: sw, h: sh } = area ?? { x: 0, y: 0, w: bitmap.width, h: bitmap.height }
  const scale = Math.min(1, max / Math.max(sw, sh))
  const width = Math.max(1, Math.round(sw * scale))
  const height = Math.max(1, Math.round(sh * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(bitmap, x, y, sw, sh, 0, 0, width, height)
  bitmap.close()
  let quality = 0.82
  let data = canvas.toDataURL('image/webp', quality)
  // Safari cannot write WebP and would return a huge PNG instead.
  const type = data.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg'
  do {
    data = canvas.toDataURL(type, quality)
    quality -= 0.12
  } while (data.length > 2_600_000 && quality > 0.3)
  return { data, width, height }
}
