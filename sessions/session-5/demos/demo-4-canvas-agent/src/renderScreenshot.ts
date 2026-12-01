import { Box } from "tldraw";
import type { Editor } from "tldraw";

type Request = { type: "screenshot"; id: string; region?: { x: number; y: number; w: number; h: number } };

// Every pixel slows the model down, so a large region is scaled down to fit this, and sent as a WebP at one pixel per
// screen pixel: tldraw exports at twice the density by default, four times the pixels for no gain in what the model reads
const MAX_SIDE = 1200;

// Draws what the server asks for with tldraw's own export, the same rendering people see, and posts the image back. An
// empty body means there was nothing to draw
export const renderScreenshot = async (editor: Editor, { id, region }: Request) => {
	const url = `/api/screenshot?id=${encodeURIComponent(id)}`;

	try {
		const bounds = region == null ? editor.getCurrentPageBounds() : new Box(region.x, region.y, region.w, region.h);
		const shapes = bounds == null ? [] : editor.getCurrentPageShapes().filter((shape) => editor.getShapePageBounds(shape)?.collides(bounds) === true);
		const scale = bounds == null ? 1 : Math.min(1, MAX_SIDE / Math.max(bounds.w, bounds.h));
		const image =
			shapes.length === 0
				? null
				: await editor.toImage(shapes, {
						format: "webp",
						quality: 0.75,
						pixelRatio: 1,
						background: true,
						padding: 16,
						scale,
						...(region == null ? {} : { bounds }),
					});

		await fetch(url, { method: "POST", body: image?.blob ?? "" });
	} catch (error) {
		// The server then asks another tab instead of waiting for this one
		await fetch(url, { method: "POST", headers: { "x-screenshot-error": String(error).slice(0, 200) }, body: "" });
	}
};

export const isScreenshotRequest = (data: unknown): data is Request => (data as Request | null)?.type === "screenshot";
