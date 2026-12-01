import type { TLPersistentClientSocket, TLSocketRoom, TLSocketStatusChangeEvent } from "@tldraw/sync-core";
import type { TLRecord } from "@tldraw/tlschema";

type Listener = (event: { data: string }) => void;

// The agent's peer lives in the same process as the room, so its socket hands messages straight to the room instead of
// going through a WebSocket. tldraw's ClientWebSocketAdapter also reads window and document, which Node lacks.
export const connectLocally = (room: TLSocketRoom<TLRecord>, sessionId: string): TLPersistentClientSocket => {
	const fromClient = new Set<Listener>();
	const toClient = new Set<(message: object) => void>();
	const status = new Set<(event: TLSocketStatusChangeEvent) => void>();

	const serverSide = {
		readyState: 1,
		send: (data: string) => queueMicrotask(() => toClient.forEach((listener) => listener(JSON.parse(data)))),
		close: () => status.forEach((listener) => listener({ status: "offline" })),
		addEventListener: (type: string, listener: Listener) => {
			if (type === "message") {
				fromClient.add(listener);
			}
		},
		removeEventListener: (type: string, listener: Listener) => {
			if (type === "message") {
				fromClient.delete(listener);
			}
		},
	};

	room.handleSocketConnect({ sessionId, socket: serverSide });

	return {
		connectionStatus: "online",
		sendMessage: (message) => {
			const data = JSON.stringify(message);
			queueMicrotask(() => fromClient.forEach((listener) => listener({ data })));
		},
		onReceiveMessage: (listener) => {
			toClient.add(listener);

			return () => toClient.delete(listener);
		},
		onStatusChange: (listener) => {
			status.add(listener);

			return () => status.delete(listener);
		},
		restart: () => {},
		close: () => serverSide.close(),
	};
};
