import { defineTool } from "@earendil-works/pi-durable";
import { num, obj, opt, str } from "@earendil-works/pi-schema";

import type { PeerOf } from "./peerOf.ts";
import { textResult } from "./textResult.ts";

export const sayTool = (peerOf: PeerOf) =>
	defineTool({
		name: "say",
		description:
			"Write a message in your cursor chat, the way people talk on this canvas. Pass a point to move your cursor there first, such as next to the person or the shape you are talking about. Keep it short: it shows for a few seconds.",
		parameters: obj({ message: str(), x: opt(num()), y: opt(num()) }),
		executionMode: "sequential",
		execute: async ({ message, x, y }, api, context) => {
			const peer = await peerOf(api, context);

			if (x != null && y != null) {
				await peer.pointAt(x, y);
			}

			peer.say(message);

			return textResult("Said it.");
		},
	});
