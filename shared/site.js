const filters = [...document.querySelectorAll('[data-filter]')];
const cards = [...document.querySelectorAll('[data-category]')];
const dialog = document.querySelector('dialog');
const inquiry = document.querySelector('.inquiry');

for (const filter of filters) {
  filter.addEventListener('click', () => {
    for (const button of filters) button.setAttribute('aria-pressed', button === filter);
    for (const card of cards) {
      card.hidden = Boolean(filter.dataset.filter) && card.dataset.category !== filter.dataset.filter;
    }
  });
}

if (dialog) {
  const items = JSON.parse(dialog.dataset.items);
  const photo = dialog.querySelector('img');
  for (const trigger of document.querySelectorAll('[data-detail]')) {
    trigger.addEventListener('click', () => {
      const [title, description] = items[Number(trigger.dataset.detail)];
      photo.src = trigger.closest('article').querySelector('img').src;
      dialog.querySelector('h2').textContent = title;
      dialog.querySelector('.description').textContent = description;
      dialog.showModal();
    });
  }

  dialog.querySelector('a').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

if (inquiry) {
  inquiry.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(inquiry);
    inquiry.querySelector('.feedback').textContent = 'Consulta de prueba preparada para ' + data.get('nombre') + '.';
  });
}
