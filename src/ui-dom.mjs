// Safe DOM helpers & file download utilities (zero innerHTML HTML-injection surface).

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = String(v);
    else if (k.startsWith('data-')) node.setAttribute(k, String(v));
    else if (k === 'onClick') node.addEventListener('click', v);
    else node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    if (typeof child === 'string') node.appendChild(document.createTextNode(child));
    else node.appendChild(child);
  }
  return node;
}

export function clearEl(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function maskSsn(ssn, reveal = false) {
  const d = String(ssn ?? '').replace(/\D/g, '');
  if (d.length !== 9) return String(ssn ?? '');
  if (reveal) return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
  return `***-**-${d.slice(5)}`;
}

export function formatEin(ein) {
  const d = String(ein ?? '').replace(/\D/g, '');
  if (d.length !== 9) return String(ein ?? '');
  return `${d.slice(0, 2)}-${d.slice(2)}`;
}

export function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
