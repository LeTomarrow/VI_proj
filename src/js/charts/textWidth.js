// Width of an SVG text, measured once per class and string. Reading a width right after writing
// text forces a layout of the whole page; doing it for every label on every hover made each
// hover in View B take about 60 ms. A label's font depends only on its classes (style.css).

const cache = new Map();

export function textWidth(node, text) {
  const key = `${node.getAttribute("class") ?? ""}|${text}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  const shown = node.textContent;
  node.textContent = text;
  const width = node.getComputedTextLength();
  node.textContent = shown;
  // A hidden node measures 0: measure it again once it is shown.
  if (width > 0 || !text) cache.set(key, width);
  return width;
}

// The text, shortened with an ellipsis until it fits maxWidth (the tooltip has the full name).
export function fitText(node, text, maxWidth, minLength = 1) {
  let cut = text;
  let shown = text;
  while (cut.length > minLength && textWidth(node, shown) > maxWidth) {
    cut = cut.slice(0, -1);
    shown = `${cut.trimEnd()}…`;
  }
  node.textContent = shown;
}
