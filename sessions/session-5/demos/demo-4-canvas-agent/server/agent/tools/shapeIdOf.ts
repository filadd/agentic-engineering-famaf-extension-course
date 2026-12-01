import type { TLShapeId } from "@tldraw/tlschema";

// Models often drop the "shape:" prefix of the ids that look prints
export const shapeIdOf = (id: string) => (id.startsWith("shape:") ? id : `shape:${id}`) as TLShapeId;
