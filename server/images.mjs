import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
import { one } from './database.mjs'
import { photos } from '../shared.js'

export async function loadImage(db, id) {
  if (photos.includes(id)) return readFile(new URL('../public/flowers/' + id + '.webp', import.meta.url))
  const image = await one(db, 'SELECT content FROM images WHERE id=$1', [id])
  return image?.content
}

export async function convertImage(bytes) {
  const input = sharp(bytes, { limitInputPixels: 50_000_000 })
  const { format } = await input.metadata()
  if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error('format')
  return input
    .rotate()
    .resize(1000, 1000, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 84 })
    .toBuffer()
}
