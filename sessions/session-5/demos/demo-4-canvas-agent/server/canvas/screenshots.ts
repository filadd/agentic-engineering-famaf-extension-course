import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { TLSocketRoom } from "@tldraw/sync-core";
import type { TLRecord } from "@tldraw/tlschema";

const TAB_TIMEOUT_MS = 15000;

export type Region = { x: number; y: number; w: number; h: number };

type Answer = { image: Buffer; error: string | null };

// The server has no browser to draw the canvas with, so it asks an open tab: the room sends it a custom message, the
// tab renders the region with tldraw's own export and posts the image back. A tab that fails, does not answer in time,
// or sends nothing for a region the server knows has shapes, is skipped for the next one
export const createScreenshots = (room: TLSocketRoom<TLRecord>, directory: string) => {
	const waiting = new Map<string, (answer: Answer) => void>();

	const fromTab = (sessionId: string, region: Region | undefined) =>
		new Promise<Answer | null>((resolve) => {
			const id = crypto.randomUUID();
			const timer = setTimeout(() => {
				waiting.delete(id);
				resolve(null);
			}, TAB_TIMEOUT_MS);

			waiting.set(id, (answer) => {
				clearTimeout(timer);
				waiting.delete(id);
				resolve(answer);
			});
			room.sendCustomMessage(sessionId, { type: "screenshot", id, region });
		});

	// Resolves an empty buffer only when the region has nothing to draw
	const take = async (region: Region | undefined, hasShapes: boolean) => {
		// The agents' own sessions are sync clients without a screen
		const tabs = room.getSessions().filter(({ isConnected, sessionId }) => isConnected && !sessionId.startsWith("agent-"));
		const where = region == null ? "whole canvas" : JSON.stringify(region);

		for (const { sessionId } of tabs) {
			const answer = await fromTab(sessionId, region);

			if (answer == null || answer.error != null || (answer.image.length === 0 && hasShapes)) {
				console.log(`[screenshot] ${where}: tab ${sessionId} ${answer == null ? "did not answer" : (answer.error ?? "sent an empty image")}`);
				continue;
			}

			// Kept so a person can check what the agents saw
			if (answer.image.length > 0) {
				mkdirSync(directory, { recursive: true });
				writeFileSync(join(directory, `${new Date().toISOString().replaceAll(":", "-")}.webp`), answer.image);
			}

			console.log(`[screenshot] ${where} from tab ${sessionId}: ${Math.round(answer.image.length / 1024)} KB`);

			return answer.image;
		}

		if (!hasShapes) {
			return Buffer.alloc(0);
		}

		throw new Error("No open tab could draw the canvas right now. Try again in a moment; someone needs to have the canvas open in a browser.");
	};

	const receive = (id: string, image: Buffer, error: string | null) => waiting.get(id)?.({ image, error });

	return { take, receive };
};

export type Screenshots = ReturnType<typeof createScreenshots>;
