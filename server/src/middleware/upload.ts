import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { HttpError } from '../lib/http.js';
import { stripImageMetadata } from '../lib/stripMetadata.js';

export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');

const ALLOWED: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  // Never trust the client filename: generate a random one with an extension from the whitelist.
  filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${ALLOWED[file.mimetype] ?? '.bin'}`),
});

const multerSingle = (field: string) =>
  multer({
    storage,
    limits: { fileSize: config.maxUploadBytes, files: 1, fields: 30 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED[file.mimetype]) return cb(new HttpError(400, 'Only JPEG, PNG, WEBP or GIF images are allowed'));
      cb(null, true);
    },
  }).single(field);

/** Check the file's magic bytes so a renamed non-image is rejected even if its MIME header lies. */
async function sniffImage(filePath: string): Promise<boolean> {
  const fh = await fs.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(12);
    await fh.read(buf, 0, 12, 0);
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isGif = buf.subarray(0, 4).toString('ascii') === 'GIF8';
    const isWebp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    return isJpeg || isPng || isGif || isWebp;
  } finally {
    await fh.close();
  }
}

export function imageUpload(field: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    multerSingle(field)(req, res, async (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          const msg =
            err.code === 'LIMIT_FILE_SIZE'
              ? `Image must be smaller than ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB`
              : err.message;
          return next(new HttpError(400, msg));
        }
        return next(err);
      }
      if (req.file) {
        try {
          if (!(await sniffImage(req.file.path))) {
            await fs.unlink(req.file.path).catch(() => {});
            return next(new HttpError(400, 'Uploaded file is not a valid image'));
          }
          // Remove EXIF/XMP/text metadata (GPS location, device details) before the file is ever served.
          let cleaned: Buffer;
          try {
            cleaned = stripImageMetadata(await fs.readFile(req.file.path));
          } catch {
            await fs.unlink(req.file.path).catch(() => {});
            return next(new HttpError(400, 'Uploaded file is not a valid image'));
          }
          await fs.writeFile(req.file.path, cleaned);
          req.file.size = cleaned.length;
        } catch (e) {
          return next(e);
        }
      }
      next();
    });
  };
}

export const publicUrlFor = (file?: Express.Multer.File) => (file ? `/uploads/${file.filename}` : undefined);

/** Remove a previously uploaded file (only ever inside UPLOAD_DIR). */
export async function removeUpload(url?: string | null) {
  if (!url || !url.startsWith('/uploads/')) return;
  const target = path.resolve(UPLOAD_DIR, path.basename(url));
  if (!target.startsWith(UPLOAD_DIR + path.sep)) return;
  await fs.unlink(target).catch(() => {});
}
