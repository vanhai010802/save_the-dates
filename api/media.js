import { handleError, HttpError } from './_lib.js';
import { getR2DownloadURL, isMediaKey, r2Storage } from './_r2.js';
import { requireSiteSession } from './_site-access.js';

import { GetObjectCommand } from '@aws-sdk/client-s3';

// Share in-flight work within a warm function. Only retain small derivatives.
const images = new Map();
async function resize(r2, key, width) {
  const { default: sharp } = await import('sharp');
  const { Body } = await r2.client.send(new GetObjectCommand({ Bucket: r2.bucket, Key: key }));
  const transform = sharp({ limitInputPixels: 50000000 }).rotate()
    .resize(width, width * 2, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: width === 320 ? 72 : 82 });
  Body.on('error', err => transform.destroy(err));
  return Body.pipe(transform).toBuffer();
}

async function resizedImage(r2, key, width) {
  const id = width + ':' + key;
  const entry = images.get(id);
  if (entry && entry.expires > Date.now()) return entry.result;
  if (images.size >= 48) images.delete(images.keys().next().value);
  const result = resize(r2, key, width);
  images.set(id, { result, expires: Date.now() + 300000 });
  try {
    const data = await result;
    if (data.length > 512000) images.delete(id);
    return data;
  } catch (err) {
    images.delete(id);
    throw err;
  }
}

export default async function handler(req, res) {
  try {
    await requireSiteSession(req);
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
    const key = new URL(req.url, 'http://localhost').searchParams.get('key');
    if (!isMediaKey(key)) throw new HttpError(400, 'Đường dẫn tệp không hợp lệ');
    const r2 = r2Storage();
    if (!r2) throw new HttpError(503, 'Server chưa cấu hình Cloudflare R2');
    const width = Number(new URL(req.url, 'http://localhost').searchParams.get('w'));
    if (req.method === 'GET' && [320, 640, 1080].includes(width) && /\.(jpe?g|png|webp|avif)$/i.test(key)) {
      try {
        const data = await resizedImage(r2, key, width);
        res.setHeader('Content-Type', 'image/webp');
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(200).end(data);
      } catch {
        // Keep the original available if this image cannot be converted.
      }
    }
    res.setHeader('Location', await getR2DownloadURL(r2, key, req.method));
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(307).end();
  } catch (err) {
    handleError(res, err);
  }
}
