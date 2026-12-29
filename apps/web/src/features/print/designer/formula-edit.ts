export const formulaLimit = 514;

export function formulaTokens(text: string) {
  return text.matchAll(
    /"[^"]*"|'[^']*'|Math\.[a-zA-Z]+|[\p{L}_$][\p{L}\p{N}_$]*|\d+(?:\.\d+)?|\s+|./gu,
  );
}

export function appendFormulaField(text: string, code: string) {
  const body = text
    .trim()
    .replace(/^\{|\}$/g, "")
    .trim();
  const next = body ? `{${body} ${code}}` : `{${code}}`;
  return next.length <= formulaLimit ? next : null;
}
