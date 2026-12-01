import "./animationFrames.ts";

import { atom } from "@tldraw/state";
import { Store } from "@tldraw/store";
import { TLSyncClient } from "@tldraw/sync-core";
import type { TLSocketRoom } from "@tldraw/sync-core";
import { createUserId, InstancePresenceRecordType } from "@tldraw/tlschema";
import type { TLInstancePresence, TLPageId, TLParentId, TLRecord, TLShape, TLShapeId } from "@tldraw/tlschema";
import { getIndexAbove } from "@tldraw/utils";
import type { IndexKey } from "@tldraw/utils";

import { connectLocally } from "./localSocket.ts";
import { plainText } from "./plainText.ts";
import { schema } from "./schema.ts";
import type { Placement } from "./shapes.ts";

export type ShapeView = {
	id: TLShapeId;
	type: string;
	text: string;
	x: number;
	y: number;
	w: number;
	h: number;
	color?: string;
	frame?: TLShapeId;
	from?: TLShapeId;
	to?: TLShapeId;
	createdBy?: string;
};

export type Person = { userId: string; name: string; cursor: { x: number; y: number } | null; chatMessage: string; selected: TLShapeId[] };

const CURSOR_STEP_MS = 30;
const CURSOR_SPEED = 1.5;

// tldraw fades a collaborator who has not moved for a few seconds, so the agent's presence is refreshed while it is online
const HEARTBEAT_MS = 2000;

const CHAT_SHOWN_MS = 10000;

// Shared by every agent on the canvas, the coordinator and its workers, so one agent's writes never look like a person's
// to another agent's listeners
const agentWrites = new Map<string, string>();

const sizeOf = (shape: TLShape) => {
	const props = shape.props as { w?: number; h?: number; growY?: number; scale?: number; richText?: never };

	if (shape.type === "note") {
		return { w: 200 * (props.scale ?? 1), h: (200 + (props.growY ?? 0)) * (props.scale ?? 1) };
	}

	// A text's height is never stored; its width is once a tab has fitted it, and estimated from its longest line before
	if (shape.type === "text") {
		const lines = plainText(props.richText).split("\n");
		const w = props.w ?? 0;

		return { w: w > 8 ? w * (props.scale ?? 1) : Math.max(...lines.map((line) => line.length)) * 14, h: lines.length * 32 * (props.scale ?? 1) };
	}

	return { w: props.w ?? 0, h: (props.h ?? 0) + (props.growY ?? 0) };
};

// The agent's seat in the room: a sync client like a browser tab, with its own store and presence, so every change it
// makes reaches the other tabs as a peer's change and everyone sees its cursor and chat
export class CanvasPeer {
	readonly store: Store<TLRecord>;
	readonly name: string;
	readonly #presence: ReturnType<typeof atom<TLInstancePresence | null>>;
	#heartbeat: ReturnType<typeof setInterval> | undefined;
	#chatTimer: ReturnType<typeof setTimeout> | undefined;
	#hidden: TLInstancePresence | null = null;

	private constructor(store: Store<TLRecord>, name: string, presence: ReturnType<typeof atom<TLInstancePresence | null>>) {
		this.store = store;
		this.name = name;
		this.#presence = presence;
	}

	static connect = async (room: TLSocketRoom<TLRecord>, { name, color }: { name: string; color: string }) => {
		const store = new Store<TLRecord>({ schema, props: {} as never });
		const presence = atom<TLInstancePresence | null>("agent presence", null);

		await new Promise<void>((resolve, reject) => {
			new TLSyncClient<TLRecord>({
				store,
				socket: connectLocally(room, `agent-${crypto.randomUUID()}`),
				presence,
				presenceMode: atom("presence mode", "full" as const),
				onLoad: () => resolve(),
				onSyncError: (reason) => reject(new Error(`The agent could not join the canvas: ${reason}`)),
			});
		});

		const peer = new CanvasPeer(store, name, presence);
		const pageId = peer.pageId;

		presence.set(
			InstancePresenceRecordType.create({
				id: InstancePresenceRecordType.createId(`agent-${crypto.randomUUID()}`),
				userId: createUserId(`agent-${crypto.randomUUID()}`),
				userName: name,
				color,
				currentPageId: pageId,
				cursor: { x: 0, y: 0, type: "default", rotation: 0 },
				lastActivityTimestamp: Date.now(),
			}),
		);

		peer.#heartbeat = setInterval(() => presence.get() != null && peer.#touch({}), HEARTBEAT_MS);

		return peer;
	};

	get pageId() {
		const page = this.store.allRecords().find((record) => record.typeName === "page");

		if (page == null) {
			throw new Error("The canvas has no page yet");
		}

		return page.id as TLPageId;
	}

	get cursor() {
		return this.#presence.get()?.cursor ?? { x: 0, y: 0 };
	}

	shape = (id: TLShapeId) => this.store.get(id) as TLShape | undefined;

	shapes = (): ShapeView[] => {
		const all = this.store.allRecords();
		const shapes = all.filter((record): record is TLShape => record.typeName === "shape");
		const byId = new Map(shapes.map((shape) => [shape.id, shape]));
		const bindings = all.filter((record) => record.typeName === "binding") as { fromId: TLShapeId; toId: TLShapeId; props: { terminal: string } }[];

		return shapes.map((shape) => {
			const parent = byId.get(shape.parentId as TLShapeId);
			const props = shape.props as { color?: string; richText?: never; name?: string; altText?: string };
			const ends = bindings.filter((binding) => binding.fromId === shape.id);

			return {
				id: shape.id,
				type: shape.type,
				text: shape.type === "frame" ? (props.name ?? "") : shape.type === "image" ? (props.altText ?? "") : plainText(props.richText),
				x: Math.round(shape.x + (parent?.x ?? 0)),
				y: Math.round(shape.y + (parent?.y ?? 0)),
				...sizeOf(shape),
				color: props.color,
				frame: parent?.id,
				from: ends.find((binding) => binding.props.terminal === "start")?.toId,
				to: ends.find((binding) => binding.props.terminal === "end")?.toId,
				createdBy: (shape.meta as { createdBy?: string }).createdBy,
			};
		});
	};

	people = (): Person[] =>
		this.store
			.allRecords()
			.filter((record): record is TLInstancePresence => record.typeName === "instance_presence")
			.map(({ userId, userName, cursor, chatMessage, selectedShapeIds }) => ({
				userId,
				name: userName,
				cursor: cursor == null ? null : { x: Math.round(cursor.x), y: Math.round(cursor.y) },
				chatMessage,
				selected: selectedShapeIds,
			}));

	// Each new shape goes on top of everything already in its parent, the page or a frame
	placement = (parentId: TLParentId = this.pageId): Placement => {
		const top = this.store
			.allRecords()
			.filter((record): record is TLShape => record.typeName === "shape" && record.parentId === parentId)
			.map((shape) => shape.index)
			.sort()
			.at(-1);

		return { parentId, index: getIndexAbove(top as IndexKey | undefined), by: this.name };
	};

	put = (records: TLRecord[]) => {
		records.forEach((record) => agentWrites.set(record.id, JSON.stringify(record)));
		this.store.put(records);
		this.#touch({});
	};

	// Glides the cursor to the point, so the people on the canvas can follow where the agent works
	pointAt = async (x: number, y: number) => {
		const start = this.cursor;
		const steps = Math.max(1, Math.round(Math.hypot(x - start.x, y - start.y) / CURSOR_SPEED / CURSOR_STEP_MS));

		for (let step = 1; step <= steps; step++) {
			const t = step / steps;
			const eased = t * t * (3 - 2 * t);

			this.#touch({ cursor: { x: start.x + (x - start.x) * eased, y: start.y + (y - start.y) * eased, type: "default", rotation: 0 } });
			await new Promise((resolve) => setTimeout(resolve, CURSOR_STEP_MS));
		}
	};

	// The room sends an agent's writes back to every store as remote changes, so the listeners that wait for people's
	// changes skip a record that is still exactly what an agent wrote
	isAgentWrite = (record: TLRecord) => agentWrites.get(record.id) === JSON.stringify(record);

	// The message stays on the agent's cursor for a while, as a person's sent message does
	say = (chatMessage: string) => {
		clearTimeout(this.#chatTimer);
		this.#touch({ chatMessage });
		this.#chatTimer = setTimeout(() => this.#touch({ chatMessage: "" }), CHAT_SHOWN_MS);
	};

	// Removes shapes and the bindings that tie arrows to them; the room tells every tab
	remove = (ids: string[]) => {
		const removed = new Set(ids);
		const bindings = this.store
			.allRecords()
			.filter(
				(record) => record.typeName === "binding" && (removed.has((record as { fromId: string }).fromId) || removed.has((record as { toId: string }).toId)),
			)
			.map(({ id }) => id);

		this.store.remove([...bindings, ...ids] as TLRecord["id"][]);
		this.#touch({});
	};

	// A worker that finished leaves the canvas until its next task, when its next move brings its cursor back
	leave = () => {
		this.#hidden = this.#presence.get() ?? this.#hidden;
		this.#presence.set(null);
	};

	close = () => {
		clearInterval(this.#heartbeat);
		clearTimeout(this.#chatTimer);
	};

	#touch = (changes: Partial<TLInstancePresence>) => {
		const current = this.#presence.get() ?? this.#hidden;

		if (current != null) {
			this.#presence.set({ ...current, ...changes, lastActivityTimestamp: Date.now() });
		}
	};
}
