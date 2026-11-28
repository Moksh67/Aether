import fs from 'node:fs';
import { Readable } from 'node:stream';

const MIME_BY_EXT = Object.freeze({
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
});

export function registerAudioProtocol({ protocol, musicLibraryService }) {
  protocol.handle('aether-audio', async (request) => {
    try {
      const parsed = new URL(request.url);
      if (parsed.hostname !== 'track') {
        return new Response('Not found', { status: 404 });
      }

      const trackId = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
      const info = musicLibraryService.getTrackFileInfo(trackId);
      if (!info) {
        return new Response('Track not found', { status: 404 });
      }

      let stat;
      try {
        stat = await fs.promises.stat(info.filePath);
      } catch {
        return new Response('Audio file missing', { status: 404 });
      }

      if (!stat.isFile()) {
        return new Response('Not a file', { status: 404 });
      }

      const mime = MIME_BY_EXT[info.ext] || 'application/octet-stream';
      const totalSize = stat.size;
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (match) {
          const start = match[1] ? Number(match[1]) : 0;
          const end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1;

          if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= totalSize) {
            return new Response('Requested Range Not Satisfiable', {
              status: 416,
              headers: { 'Content-Range': `bytes */${totalSize}` },
            });
          }

          const nodeStream = fs.createReadStream(info.filePath, { start, end });
          const webStream = Readable.toWeb(nodeStream);
          return new Response(webStream, {
            status: 206,
            headers: {
              'Content-Type': mime,
              'Content-Length': String(end - start + 1),
              'Content-Range': `bytes ${start}-${end}/${totalSize}`,
              'Accept-Ranges': 'bytes',
            },
          });
        }
      }

      const nodeStream = fs.createReadStream(info.filePath);
      const webStream = Readable.toWeb(nodeStream);
      return new Response(webStream, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(totalSize),
          'Accept-Ranges': 'bytes',
        },
      });
    } catch (error) {
      return new Response(`Audio stream error: ${error.message}`, { status: 500 });
    }
  });
}
