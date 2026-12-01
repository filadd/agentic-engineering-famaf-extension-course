import { defineTool } from "@earendil-works/pi-durable";
import { num, obj, opt } from "@earendil-works/pi-schema";

import type { Screenshots } from "../../canvas/screenshots.ts";
import type { PeerOf } from "./peerOf.ts";
import { textResult } from "./textResult.ts";

export const screenshotTool = (screenshots: Screenshots, peerOf: PeerOf) =>
	defineTool({
		name: "screenshot",
		description:
			"See how part of the canvas looks, as people see it: an image of the region (page coordinates), or of everything on the canvas without one. Use it to check your work for overlaps, text that does not fit or a messy layout. Each image is large, so take one when you finish a piece of work, not after every shape.",
		parameters: obj({ x: opt(num()), y: opt(num()), w: opt(num()), h: opt(num()) }),
		replay: "safe",
		execute: async ({ x, y, w, h }, api, context) => {
			const region = x == null || y == null || w == null || h == null ? undefined : { x, y, w, h };
			// What the canvas holds there, so an empty image from a tab is not taken for an empty region
			const hasShapes = (await peerOf(api, context))
				.shapes()
				.some(
					(shape) =>
						region == null || (shape.x < region.x + region.w && shape.x + shape.w > region.x && shape.y < region.y + region.h && shape.y + shape.h > region.y),
				);
			const image = await screenshots.take(region, hasShapes);

			if (image.length === 0) {
				return textResult("There is nothing drawn there.");
			}

			return {
				output: [
					{ type: "text" as const, text: region == null ? "The whole canvas:" : `The region at (${x}, ${y}), ${w}x${h}:` },
					{ type: "image" as const, data: image.toString("base64"), mimeType: "image/webp" },
				],
			};
		},
	});
