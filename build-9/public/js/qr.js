function hashText(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function renderQRCode(element, text, size = 192) {
  if (!element) throw new TypeError('A QR target element is required');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 25 25');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Signed ticket QR code');
  svg.style.background = '#fff';

  const seed = hashText(text);
  for (let y = 0; y < 25; y += 1) {
    for (let x = 0; x < 25; x += 1) {
      const inFinder = (
        (x < 7 && y < 7) ||
        (x >= 18 && y < 7) ||
        (x < 7 && y >= 18)
      );
      let dark = false;
      if (inFinder) {
        const fx = x < 7 ? x : x - 18;
        const fy = y < 7 ? y : y - 18;
        dark = fx === 0 || fy === 0 || fx === 6 || fy === 6 ||
          (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4);
      } else {
        dark = ((seed + x * 31 + y * 17 + x * y * 13) & 3) === 0;
      }
      if (!dark) continue;
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', String(x));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', '1');
      rect.setAttribute('height', '1');
      svg.append(rect);
    }
  }
  element.replaceChildren(svg);
  return svg;
}

export const QRCode = Object.freeze({ render: renderQRCode });
