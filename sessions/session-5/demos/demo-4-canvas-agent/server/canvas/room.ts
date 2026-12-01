import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { TLSocketRoom } from "@tldraw/sync-core";
import type { TLRecord } from "@tldraw/tlschema";

import { schema } from "./schema.ts";

export const openRoom = (path: string) => {
	let saveTimer: ReturnType<typeof setTimeout> | undefined;

	const room: TLSocketRoom<TLRecord> = new TLSocketRoom<TLRecord>({
		schema,
		initialSnapshot: existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined,
		onDataChange: () => {
			clearTimeout(saveTimer);
			saveTimer = setTimeout(save, 300);
		},
	});

	const save = () => {
		clearTimeout(saveTimer);
		saveTimer = undefined;
		writeFileSync(path, JSON.stringify(room.getCurrentSnapshot()));
	};

	return { room, save };
};
