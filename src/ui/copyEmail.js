// One Copy-email behaviour for the garden (Contact popover, info panel) and /website/.
// Honest feedback: "Copied" only when the browser really copied the text; otherwise
// the address is selected on screen and the note says how to copy it by hand.

function selectNode(node) {
  const r = document.createRange();
  r.selectNodeContents(node);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

// 'copied' | 'selected'
export async function copyText(text, node) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    // older browsers / insecure pages: copy the selected address; execCommand reports
    // false when the browser refused, so a failure is never shown as success
    if (node) {
      selectNode(node);
      try { if (document.execCommand('copy')) return 'copied'; } catch { /* refused */ }
      selectNode(node); // keep it selected for a manual copy
    }
    return 'selected';
  }
}

export const COPIED_NOTE = 'Email address copied.';
export const SELECTED_NOTE = 'Selected: press Ctrl+C (or long-press) to copy.';

// Wires a Copy button: `label` is the element whose text becomes "Copied", `note` a
// role="status" element for the message, `addr` the element showing the address.
export function bindCopy(button, { email, label, note, addr, idle = 'Copy email', ms = 2600 }) {
  let timer = 0;
  button.addEventListener('click', async () => {
    const r = await copyText(email, addr);
    clearTimeout(timer);
    label.textContent = r === 'copied' ? 'Copied' : idle;
    button.classList.toggle('is-copied', r === 'copied');
    note.textContent = r === 'copied' ? COPIED_NOTE : SELECTED_NOTE;
    timer = setTimeout(() => { label.textContent = idle; note.textContent = ''; button.classList.remove('is-copied'); }, ms);
  });
}
