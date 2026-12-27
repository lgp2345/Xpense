// 浏览器与 Node 共用同一子集。只接受内联矢量图形，拒绝脚本、外链和外部实体。
const tags = new Set([
  "svg",
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "title",
  "desc",
  "defs",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
]);
const attributes = new Set([
  "id",
  "class",
  "version",
  "viewBox",
  "preserveAspectRatio",
  "width",
  "height",
  "d",
  "points",
  "transform",
  "x",
  "y",
  "x1",
  "x2",
  "y1",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "fx",
  "fy",
  "dx",
  "dy",
  "fill",
  "fill-rule",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "opacity",
  "color",
  "clip-path",
  "clip-rule",
  "gradientUnits",
  "gradientTransform",
  "offset",
  "stop-color",
  "stop-opacity",
  "font-size",
  "font-family",
  "font-weight",
  "font-style",
  "text-anchor",
  "dominant-baseline",
  "style",
]);
function safeAttribute(key: string, value: string): boolean {
  if (key === "xmlns") return value === "http://www.w3.org/2000/svg";
  if (key === "xmlns:xlink") return value === "http://www.w3.org/1999/xlink";
  if (!attributes.has(key)) return false;
  if (key === "style") {
    return value.split(";").every((part) => {
      if (!part.trim()) return true;
      const separator = part.indexOf(":");
      const property = part.slice(0, separator).trim();
      return (
        separator > 0 &&
        property !== "style" &&
        attributes.has(property) &&
        safeAttribute(property, part.slice(separator + 1))
      );
    });
  }
  // 允许本图定义的渐变和裁剪路径，拒绝转义、外部引用及 CSS 导入。
  const local = value.replace(/url\(\s*#[\w.-]+\s*\)/gi, "");
  return !/[\\&<>{}@/]|url\s*\(|expression\s*\(|(?:https?|file|data|javascript)\s*:/i.test(local);
}
export function isInlineSvg(content: unknown) {
  if (typeof content !== "string") return false;
  const xml = content
    .trim()
    .replace(/^<\?xml\s+[^<>]*\?>\s*/, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  if (!xml.startsWith("<svg") || !xml.endsWith("</svg>")) return false;
  const token = /<(\/?)([A-Za-z]+)([^<>]*)>|([^<]+)/y;
  const attr = /\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
  const stack: string[] = [];
  while (token.lastIndex < xml.length) {
    const match = token.exec(xml);
    if (!match) return false;
    const [, close, name, tail, text] = match;
    if (text) {
      if (!stack.length || /[{}]|&(?!(?:amp|lt|gt|quot|apos);)/.test(text)) return false;
      continue;
    }
    if (!name || !tags.has(name) || tail === undefined) return false;
    if (close) {
      if (tail.trim() || stack.pop() !== name || (!stack.length && token.lastIndex !== xml.length))
        return false;
      continue;
    }
    if ((stack.length === 0) !== (name === "svg") || stack.length >= 64) return false;
    const selfClosing = tail.endsWith("/");
    const props = (selfClosing ? tail.slice(0, -1) : tail).trimEnd();
    attr.lastIndex = 0;
    const seen = new Set<string>();
    while (attr.lastIndex < props.length) {
      const item = attr.exec(props);
      const key = item?.[1];
      if (!key || !item || seen.has(key) || !safeAttribute(key, item[2] ?? item[3] ?? ""))
        return false;
      seen.add(key);
    }
    if (!selfClosing) stack.push(name);
  }
  return !stack.length;
}
