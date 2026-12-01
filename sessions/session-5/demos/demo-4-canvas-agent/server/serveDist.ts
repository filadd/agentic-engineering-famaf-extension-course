import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".woff2": "font/woff2",
	".json": "application/json",
};

// Text compresses to a third or less; images and fonts are compressed already
const COMPRESSIBLE = new Set([".html", ".js", ".css", ".svg", ".json"]);

type Encoded = { raw: Buffer; br: Buffer; gzip: Buffer };

// Serves the built app from dist/; any path that is not a file gets index.html, since the app has a single page. Text
// files go out compressed, brotli or gzip as the browser accepts: over a tunnel every byte counts, and some tunnels cap
// the data they carry per month. Each file is compressed once and kept in memory
export const serveDist = (directory: string) => {
	const cache = new Map<string, Encoded>();

	const encoded = async (path: string) => {
		if (!cache.has(path)) {
			const raw = await readFile(path);

			cache.set(path, {
				raw,
				br: brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }),
				gzip: gzipSync(raw, { level: 9 }),
			});
		}

		return cache.get(path)!;
	};

	return async (req: IncomingMessage, res: ServerResponse) => {
		const path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname)).replace(/^(\.\.[/\\])+/, "");
		const file = join(directory, path);
		const page = join(directory, "index.html");

		for (const candidate of file.startsWith(directory) && extname(file) !== "" ? [file, page] : [page]) {
			try {
				const type = extname(candidate);
				const accepts = String(req.headers["accept-encoding"] ?? "");
				const body = COMPRESSIBLE.has(type) ? await encoded(candidate) : null;
				const encoding = body == null ? null : accepts.includes("br") ? "br" : accepts.includes("gzip") ? "gzip" : null;

				res.setHeader("content-type", TYPES[type] ?? "application/octet-stream");
				res.setHeader("vary", "accept-encoding");

				if (encoding != null) {
					res.setHeader("content-encoding", encoding);
				}

				res.end(encoding == null ? (body?.raw ?? (await readFile(candidate))) : body![encoding]);

				return;
			} catch {
				// Not a file: the next candidate is the page
			}
		}

		res.statusCode = 404;
		res.end("Run npm run build first.");
	};
};
