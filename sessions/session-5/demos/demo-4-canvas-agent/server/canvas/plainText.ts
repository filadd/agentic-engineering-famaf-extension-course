import type { TLRichText } from "@tldraw/tlschema";

type Node = { type?: string; text?: string; content?: Node[] };

const textOf = (node: Node): string => node.text ?? (node.content ?? []).map(textOf).join("");

export const plainText = (richText: TLRichText | undefined) => (richText == null ? "" : ((richText as Node).content ?? []).map(textOf).join("\n"));
