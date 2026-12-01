import type { Editor, TLShape } from "tldraw";

const isAgents = (shape: TLShape) => (shape.meta as { createdBy?: string }).createdBy?.startsWith("Agent") === true;

// When a person types, tldraw measures the text in the browser and grows the shape to hold it. The agents write their
// shapes from the server, where there is nothing to measure with, so each tab runs tldraw's own fitting on the agents'
// shapes as they arrive. Every tab computes the same size, and the fitted shape changes nothing a second time
export const fitAgentShapes = (editor: Editor) => {
	const fit = (previous: TLShape | undefined, next: TLShape) => {
		const util = editor.getShapeUtil(next);
		const fitted = previous == null ? util.onBeforeCreate?.(next) : util.onBeforeUpdate?.(previous, next);

		if (fitted != null && fitted !== next) {
			editor.run(() => editor.updateShape(fitted), { history: "ignore" });
		}
	};

	// Shapes drawn while no tab was open arrive with the page, not as changes
	editor
		.getCurrentPageShapes()
		.filter(isAgents)
		.forEach((shape) => fit(undefined, shape));

	editor.store.listen(
		({ changes }) => {
			Object.values(changes.added)
				.filter((record): record is TLShape => record.typeName === "shape" && isAgents(record))
				.forEach((shape) => fit(undefined, shape));

			Object.values(changes.updated)
				.filter((pair): pair is [TLShape, TLShape] => pair[1].typeName === "shape" && isAgents(pair[1] as TLShape))
				.forEach(([previous, next]) => fit(previous, next));
		},
		{ source: "remote", scope: "document" },
	);
};
