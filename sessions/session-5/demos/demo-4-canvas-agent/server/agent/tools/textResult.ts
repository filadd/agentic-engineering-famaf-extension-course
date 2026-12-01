export const textResult = (text: string, isError = false) => ({ output: [{ type: "text" as const, text }], isError });
