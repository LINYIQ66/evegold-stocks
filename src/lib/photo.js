// Phone photos often exceed the upload limit. Keep ID text legible while reducing the file size.
export async function preparePhoto(file) {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, 2200 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88))
  if (!blob) throw Error('photo')
  return new File([blob], 'id-card.jpg', { type: 'image/jpeg' })
}