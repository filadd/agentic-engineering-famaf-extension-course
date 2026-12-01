// Models sometimes escape a line break twice, which would show as a literal \n on the canvas
export const modelText = (text: string) => text.replaceAll("\\n", "\n");
