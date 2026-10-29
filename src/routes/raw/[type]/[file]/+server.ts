import { THUMBNAIL_PROMISES, generateThumbnail } from '$/lib/server/thumbnails';
import { conn } from '$/lib/server/variables';
import { error } from '@sveltejs/kit';
import { createReadStream, existsSync } from 'fs';
import { stat, writeFile } from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { Readable } from 'stream';
import type { RequestHandler } from './$types';

export const OPTIONS: RequestHandler = async () => {
    return new Response(null, {
        status: 204
    });
};

export const GET: RequestHandler = async ({ params, url, request }) => {
    const { type, file } = params;
    const uploadsDir = path.resolve('uploads');

    const ext = path.extname(file);
    const uuid = path.basename(file, ext);

    if (file.includes('..') || file.includes('/')) {
        throw error(400, 'Invalid filename');
    }

    const originalFilePath = path.join(uploadsDir, file);

    if (!existsSync(originalFilePath)) {
        throw error(404, 'File not found');
    }

    if (type === 'images') {
        let sourceFilePath = originalFilePath;
        let effectiveExt = ext;

        const isVideo = ['.mp4', '.webm', '.avi', '.mov', '.mkv'].includes(ext.toLowerCase());
        if (isVideo) {
            if (file in THUMBNAIL_PROMISES) {
                await THUMBNAIL_PROMISES[file];
            }

            const previewPath = path.join(uploadsDir, `${file}_preview.png`);
            if (!existsSync(previewPath)) {
                await generateThumbnail(file);
            }

            if (existsSync(previewPath)) {
                sourceFilePath = previewPath;
                effectiveExt = '.png';
            } else {
                throw error(404, 'Thumbnail not found');
            }
        }

        const format = url.searchParams.get('format');
        const quality = url.searchParams.get('quality');
        const width = url.searchParams.get('width');

        if (format || quality || width) {
            const q = quality ? parseInt(quality) : 75;
            const w = width ? parseInt(width) : null;
            const f = format || effectiveExt.substring(1).replace('.', '');

            const cacheFilename = `${uuid}_q${q}_w${w || 'orig'}.${f}`;
            const cacheFilePath = path.join(uploadsDir, cacheFilename);

            if (existsSync(cacheFilePath)) {
                const stats = await stat(cacheFilePath);
                const stream = createReadStream(cacheFilePath);
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                return new Response(Readable.toWeb(stream) as any, {
                    headers: {
                        'Content-Type': `image/${f}`,
                        'Content-Length': stats.size.toString(),
                        'Accept-Ranges': 'bytes'
                    }
                });
            }

            let pipeline = sharp(sourceFilePath);
            if (w) {
                pipeline = pipeline.resize(w);
            }

            if (f === 'png') {
                pipeline = pipeline.png({ quality: q });
            } else if (f === 'jpg' || f === 'jpeg') {
                pipeline = pipeline.jpeg({ quality: q });
            } else if (f === 'webp') {
                pipeline = pipeline.webp({ quality: q });
            }

            const buffer = await pipeline.toBuffer();
            await writeFile(cacheFilePath, buffer);

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            return new Response(buffer as any, {
                headers: {
                    'Content-Type': `image/${f}`,
                    'Content-Length': buffer.length.toString(),
                    'Accept-Ranges': 'bytes'
                }
            });
        }
    }

    const stats = await stat(originalFilePath);

    let contentType = 'application/octet-stream';
    const lowerExt = ext.toLowerCase();
    if (lowerExt === '.png') contentType = 'image/png';
    else if (lowerExt === '.jpg' || lowerExt === '.jpeg') contentType = 'image/jpeg';
    else if (lowerExt === '.gif') contentType = 'image/gif';
    else if (lowerExt === '.webp') contentType = 'image/webp';
    else if (lowerExt === '.svg') contentType = 'image/svg+xml';
    else if (lowerExt === '.avif') contentType = 'image/avif';
    else if (lowerExt === '.mp4') contentType = 'video/mp4';
    else if (lowerExt === '.webm') contentType = 'video/webm';
    else if (lowerExt === '.mov') contentType = 'video/quicktime';
    else if (lowerExt === '.mkv') contentType = 'video/x-matroska';
    else if (lowerExt === '.mp3') contentType = 'audio/mpeg';
    else if (lowerExt === '.ogg') contentType = 'audio/ogg';
    else if (lowerExt === '.wav') contentType = 'audio/wav';
    else if (lowerExt === '.m4a') contentType = 'audio/mp4';
    else if (lowerExt === '.flac') contentType = 'audio/flac';
    else if (lowerExt === '.pdf') contentType = 'application/pdf';

    const headers: Record<string, string> = {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes'
    };

    if (type === 'file') {
        const fileRecord = await conn
            .selectFrom('files')
            .select(['original_name'])
            .where('id', '=', uuid)
            .executeTakeFirst();

        const downloadName = fileRecord?.original_name || file;
        const safeName = downloadName.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

        headers['Content-Disposition'] =
            `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`;
    }

    // Handle HTTP Range requests for video/audio streaming and partial downloads
    const rangeHeader = request.headers.get('range');
    if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (match) {
            const start = parseInt(match[1], 10);
            const end = match[2] ? parseInt(match[2], 10) : stats.size - 1;

            if (start >= stats.size || end >= stats.size || start > end) {
                return new Response(null, {
                    status: 416,
                    headers: {
                        ...headers,
                        'Content-Range': `bytes */${stats.size}`
                    }
                });
            }

            const chunkSize = end - start + 1;
            const stream = createReadStream(originalFilePath, { start, end });
            headers['Content-Range'] = `bytes ${start}-${end}/${stats.size}`;
            headers['Content-Length'] = chunkSize.toString();

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            return new Response(Readable.toWeb(stream) as any, {
                status: 206,
                headers
            });
        }
    }

    headers['Content-Length'] = stats.size.toString();
    const stream = createReadStream(originalFilePath);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return new Response(Readable.toWeb(stream) as any, {
        headers
    });
};
