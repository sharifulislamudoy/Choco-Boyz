/** Shrinks a photo in the browser and returns it as a data URL plus its size. */
export async function compressImage(file: Blob, max: number, square = false) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('This file is not a photo we can read')
  })
  const side = Math.min(bitmap.width, bitmap.height)
  const sw = square ? side : bitmap.width
  const sh = square ? side : bitmap.height
  const scale = Math.min(1, max / Math.max(sw, sh))
  const width = Math.max(1, Math.round(sw * scale))
  const height = Math.max(1, Math.round(sh * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - sw) / 2, (bitmap.height - sh) / 2, sw, sh, 0, 0, width, height)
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
