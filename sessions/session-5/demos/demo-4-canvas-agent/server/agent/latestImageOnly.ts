import type { Message } from "@earendil-works/pi-ai";

const OMITTED = { type: "text" as const, text: "[An earlier image, left out to keep requests small. Take a new screenshot to see it again.]" };

const hasImage = (message: Message) => Array.isArray(message.content) && message.content.some((part) => part.type === "image");

// Every request sends the whole conversation, so each screenshot taken would be sent again on every later turn and slow
// the model down more and more. Only the newest message with images keeps them; the transcript itself keeps them all
export const latestImageOnly = (messages: readonly Message[]) => {
	const newest = messages.findLastIndex(hasImage);

	return messages.map((message, index) =>
		index === newest || !hasImage(message)
			? message
			: ({ ...message, content: (message.content as { type: string }[]).map((part) => (part.type === "image" ? OMITTED : part)) } as Message),
	);
};
