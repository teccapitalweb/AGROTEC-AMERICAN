const dialog = document.querySelector('[data-demo-dialog]');
const frame = dialog.querySelector('[data-demo-frame]');

window.addEventListener('message', (event) => {
  if (!dialog.open || event.origin !== location.origin || event.source !== frame.contentWindow) return;
  if (event.data === 'agrotec-demo:cerrar') dialog.close();
  if (event.data === 'agrotec-demo:inscripcion') {
    dialog.close();
    if (location.hash === '#inscripcion') document.getElementById('inscripcion').scrollIntoView();
    else location.hash = 'inscripcion';
  }
});

for (const link of document.querySelectorAll('[data-abrir-demo]')) {
  link.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey ||
        event.metaKey || event.shiftKey || !dialog.showModal) return;
    event.preventDefault();
    if (!frame.hasAttribute('src')) {
      const url = new URL(link.href);
      url.searchParams.set('vista', 'integrada');
      frame.src = url;
    }
    dialog.showModal();
  });
}
