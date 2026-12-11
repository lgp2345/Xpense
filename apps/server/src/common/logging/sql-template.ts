// 只保留语法、占位符和常用操作。遇到复杂引号、注释或多语句时仅保留操作名。
const keywords = new Set(
  "SELECT INSERT UPDATE DELETE WITH BEGIN COMMIT ROLLBACK SAVEPOINT RELEASE SET FROM INTO VALUES RETURNING WHERE JOIN INNER LEFT RIGHT FULL ON AS AND OR NOT NULL IS IN EXISTS BETWEEN LIKE ILIKE DISTINCT GROUP BY ORDER ASC DESC HAVING LIMIT OFFSET FOR SKIP LOCKED CONFLICT DO NOTHING UNION ALL CASE WHEN THEN ELSE END COUNT SUM AVG MIN MAX".split(
    " ",
  ),
);
export function sqlTemplate(input: string) {
  const command =
    input
      .trimStart()
      .match(/^[a-z]+\b/i)?.[0]
      ?.toUpperCase() ?? "";
  const fallback = keywords.has(command) ? command : "SQL";
  if (input.length > 65536 || /--|\/\*|\\|;|\$(?![1-9]\d*\b)/.test(input)) return fallback;
  const tokens: string[] =
    input.match(
      /'(?:''|[^'])*'|"(?:""|[^"])*"|\$[1-9]\d*|[a-z_][\w$]*|\d+(?:\.\d+)?|<>|>=|<=|::|[^\s]/gi,
    ) ?? [];
  if (tokens.includes("'") || tokens.includes('"')) return fallback;
  return (
    tokens
      .map((token) => {
        if (/^\$\d+$|^[(),.*=<>+/-]$|^(<>|>=|<=|::)$/.test(token)) return token;
        const word = token.toUpperCase();
        return keywords.has(word) ? word : "?";
      })
      .join(" ") || fallback
  );
}
