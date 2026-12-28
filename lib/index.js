/**
 * Host half of the maid-atelier cover bundle.
 *
 * Owns exactly two things:
 *   - the `Config` the Plugins page edits (every field volatile, so a save is
 *     live and never remounts this plugin), and
 *   - one same-origin prefix route that serves the four image slots out of the
 *     absolute paths that config names.
 *
 * The route never accepts a caller-supplied path: it maps a slot name to the
 * configured file, so there is no traversal surface. Client half lives in
 * ./client.js and only rewrites the skin's backdrop variable and portrait
 * `src` attributes.
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import z from '@deepseek-ai/schemastery';

/** Route prefix the client half builds its image URLs from. */
export const ROUTE_PREFIX = '/maid-cover';

/** Extension whitelist. SVG is deliberately absent: it is an executable document. */
const MEDIA_TYPES = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.avif', 'image/avif'],
  ['.bmp', 'image/bmp'],
]);

/** Slot names the client half addresses, in the order the config declares them. */
const SLOTS = ['bg', 'left', 'right', 'vision'];

/** Refuse anything larger than this instead of streaming it to the browser. */
const MAX_BYTES = 32 * 1024 * 1024;

/** The config field holding one slot's absolute path. */
const PATH_FIELD = {
  bg: 'backgroundPath',
  left: 'leftPath',
  right: 'rightPath',
  vision: 'visionPath',
};

export const Config = z.object({
  showBackground: z.boolean().default(true).volatile()
    .description('Show a backdrop behind the conversation. Turn off to let another background plugin own it.'),
  backgroundPath: z.string().default('').volatile()
    .description('Absolute path of the backdrop image. Empty keeps the skin\'s own backdrop.'),
  showMaids: z.boolean().default(true).volatile()
    .description('Show the two maid portraits. Turn off to leave the stage empty.'),
  leftPath: z.string().default('').volatile()
    .description('Absolute path of the left portrait. Empty keeps the skin\'s own portrait.'),
  rightPath: z.string().default('').volatile()
    .description('Absolute path of the right portrait. Empty keeps the skin\'s own portrait.'),
  visionPath: z.string().default('').volatile()
    .description('Absolute path of the alternate portrait slot. Empty keeps the skin\'s own behavior.'),
});

/**
 * Split a request pathname into its slot and extension. An extension is
 * required: `/maid-cover/bg` is not a slot, only `/maid-cover/bg.png` is.
 * @param pathname - the request path, already known to start with the prefix.
 * @returns the slot and lowercase extension, or undefined for anything else.
 */
function parseRequest(pathname) {
  const rest = pathname.slice(ROUTE_PREFIX.length).replace(/^\//, '');
  const match = /^(bg|left|right|vision)\.([A-Za-z0-9]+)$/.exec(rest);
  if (match === null) return undefined;
  const slot = match[1];
  if (!SLOTS.includes(slot)) return undefined;
  return { slot, extension: `.${match[2].toLowerCase()}` };
}

/** Whether a configured value is usable as an image source. */
function mediaTypeOf(file) {
  return MEDIA_TYPES.get(path.extname(file).toLowerCase());
}

/**
 * Answer one image request.
 * @param config - live config references.
 * @param req - the incoming request.
 * @param res - the response to own.
 */
async function serveImage(config, req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' }).end();
    return;
  }
  const pathname = new URL(req.url ?? '/', 'http://maid-cover.invalid').pathname;
  const parsed = parseRequest(pathname);
  if (parsed === undefined || !MEDIA_TYPES.has(parsed.extension)) {
    res.writeHead(404).end();
    return;
  }
  const file = String(config[PATH_FIELD[parsed.slot]]?.get() ?? '').trim();
  const contentType = mediaTypeOf(file);
  // The URL extension must name the configured file's own type: `/bg.svg` is a
  // different resource from `/bg.png`, and only the latter was declared.
  if (file === '' || contentType === undefined || path.extname(file).toLowerCase() !== parsed.extension) {
    res.writeHead(404).end();
    return;
  }

  let info;
  try {
    info = await stat(file);
  } catch {
    res.writeHead(404).end();
    return;
  }
  if (!info.isFile()) {
    res.writeHead(404).end();
    return;
  }
  if (info.size > MAX_BYTES) {
    res.writeHead(413, { 'content-type': 'text/plain; charset=utf-8' })
      .end('image is larger than the 32 MiB limit\n');
    return;
  }

  // mtime + size: replacing the file in place invalidates the ETag, editing
  // nothing leaves it stable so the browser revalidates into a 304.
  const etag = `"${info.mtimeMs.toString(36)}-${info.size.toString(36)}"`;
  const headers = {
    'content-type': contentType,
    'cache-control': 'no-cache',
    etag,
    'x-content-type-options': 'nosniff',
  };
  if (String(req.headers['if-none-match'] ?? '').includes(etag)) {
    res.writeHead(304, headers).end();
    return;
  }
  if (req.method === 'HEAD') {
    res.writeHead(200, { ...headers, 'content-length': String(info.size) }).end();
    return;
  }

  res.writeHead(200, { ...headers, 'content-length': String(info.size) });
  const stream = createReadStream(file);
  // A client that disconnects mid-image must not keep the descriptor open.
  const close = () => stream.destroy();
  res.on('close', close);
  stream.on('error', () => {
    res.destroy();
  });
  stream.pipe(res);
}

/**
 * @param ctx - owning context; every registration is an effect of it.
 * @param config - resolved config, whose volatile fields stay live references.
 */
export function apply(ctx, config) {
  ctx.inject(['webServer'], (web) => {
    const server = web.get('webServer');
    web.effect(() => server.register({
      kind: 'prefix',
      path: ROUTE_PREFIX,
      handler: (req, res) => serveImage(config, req, res),
    }), 'maid-atelier-cover: image slot route');
  });
}
