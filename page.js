import { ITEMS, TillError, createTill } from './till.js';

const $ = (id) => document.getElementById(id);
const rs = (n) => `Rs ${n.toLocaleString('en-PK')}`;

const tills = { desktop: createTill('desktop'), web: createTill('web'), android: createTill('android') };
const receipts = {}; // last receipt per device
let device = matchMedia('(max-width: 575.98px)').matches ? 'android' : 'desktop';

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function replay(node, className) {
  node.classList.remove(className);
  void node.offsetWidth; // restarts the animation
  node.classList.add(className);
}

// Adds one item by id or barcode and names it on the till, as the POS does.
function scan(code) {
  return attempt('scan-error', (till) => {
    till.add(code);
    const { id, name } = ITEMS.find((i) => i.id === code || i.barcode === code);
    const { qty } = till.state().cart.find((l) => l.id === id);
    $('scan-result').textContent = `${name} × ${qty}`;
    return true;
  });
}

const itemButtons = ITEMS.map((item) => {
  const left = el('small');
  const bars = el('span', { className: 'bars' });
  bars.style.backgroundPositionX = `${item.barcode * 5}px`;
  const button = el('button', { type: 'button', className: 'item' },
    el('span', { className: 'name', textContent: item.name }), ' ', left, ' ', el('b', { textContent: rs(item.price) }), bars);
  button.addEventListener('click', () => {
    if (scan(item.id)) replay(button, 'scanning');
  });
  $('items').append(button);
  return { id: item.id, left };
});

function cartLine(line) {
  const step = (label, sign, change) => {
    const button = el('button', { type: 'button', className: 'btn btn-teal', textContent: sign });
    button.setAttribute('aria-label', `${label} ${line.name}`);
    button.addEventListener('click', () => {
      attempt('cart-error', (till) => till.setQty(line.id, line.qty + change));
      // The bill was redrawn, so put focus back on the same control.
      ([...$('cart').querySelectorAll('button')].find((b) => b.ariaLabel === button.ariaLabel) ?? $('barcode')).focus();
    });
    return button;
  };
  return el('li', { className: 'line' },
    el('span', { textContent: line.name }),
    el('span', { className: 'qty' }, step('One less', '−', -1), el('output', { textContent: line.qty }), step('One more', '+', 1)),
    el('span', { textContent: rs(line.lineTotal) }));
}

function receiptRow(label, value, className = '') {
  return el('tr', { className }, el('th', { scope: 'row', textContent: label }), el('td', { textContent: value }));
}

function drawReceipt() {
  const r = receipts[device];
  $('new-sale').hidden = !r;
  if (!r) {
    $('receipt').replaceChildren(el('p', { className: 'receipt-head mb-0', textContent: 'Your receipt prints here' }));
    return;
  }
  $('receipt').replaceChildren(
    el('p', { className: 'receipt-head' }, 'Sample Traders', el('br'), `Receipt ${r.no}`),
    el('table', {},
      el('caption', { className: 'visually-hidden', textContent: 'Sample receipt' }),
      el('tbody', {}, ...r.lines.map((l) => receiptRow(`${l.qty} x ${l.name}`, l.lineTotal.toLocaleString('en-PK')))),
      el('tfoot', {}, receiptRow('Total', rs(r.total), 'receipt-total'), receiptRow('Cash', rs(r.cash)), receiptRow('Change', rs(r.change)))));
}

function drawInternet(online) {
  $('online').checked = online;
  $('till-section').classList.toggle('offline', !online);
  $('net-toggle').textContent = online ? 'Turn the internet off' : 'Turn the internet on';
  for (const line of document.querySelectorAll('[data-status]')) {
    const selling = online || line.dataset.status !== 'web';
    line.classList.toggle('waiting', !selling);
    line.querySelector('strong').textContent = selling ? 'Selling' : 'Waiting for internet';
  }
}

function draw() {
  const s = tills[device].state();
  $('till').dataset.device = device;
  drawInternet(s.online);
  $('net-status').textContent = s.online ? 'Internet on' : device === 'web' ? 'Needs internet' : 'Internet off, still selling';
  for (const { id, left } of itemButtons) left.textContent = `${s.stock[id]} left`;
  $('cart').replaceChildren(...(s.cart.length ? s.cart.map(cartLine) : [el('li', { className: 'empty', textContent: 'Bill is empty' })]));
  $('total').textContent = rs(s.total);
}

function clearErrors() {
  for (const id of ['scan-error', 'cart-error', 'pay-error']) $(id).textContent = '';
  $('scan-result').textContent = '';
}

// Runs one till action, shows a rejection beside its field, then redraws.
function attempt(errorId, action) {
  clearErrors();
  let result;
  try {
    result = action(tills[device]);
  } catch (e) {
    if (!(e instanceof TillError)) throw e;
    $(errorId).textContent = e.message;
  }
  draw();
  return result;
}

function sell(action) {
  const r = attempt('pay-error', action);
  if (!r) return;
  receipts[device] = r;
  $('cash').value = '';
  drawReceipt();
  replay($('receipt'), 'printing');
  $('live').textContent = `Receipt ${r.no} printed. Total ${rs(r.total)}. Change ${rs(r.change)}.`;
  $('new-sale').focus(); // also scrolls the receipt into view on phones
}

$('scan-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (scan($('barcode').value.trim())) $('barcode').value = '';
  $('barcode').focus();
});
$('cash-form').addEventListener('submit', (e) => {
  e.preventDefault();
  sell((till) => till.payCash($('cash').value.trim()));
});
$('new-sale').addEventListener('click', () => {
  delete receipts[device];
  drawReceipt();
  $('barcode').focus();
});
function setInternet(online) {
  for (const till of Object.values(tills)) till.setOnline(online);
  clearErrors();
  draw();
}
$('online').addEventListener('change', () => setInternet($('online').checked));
$('net-toggle').addEventListener('click', () => setInternet(!$('online').checked));
$('device-picker').addEventListener('change', (e) => {
  device = e.target.value;
  $('cash').value = '';
  clearErrors();
  $('receipt').classList.remove('printing');
  draw();
  drawReceipt();
  replay($('till'), 'switching');
});

// Real screens. The phone set has no selling picture, so Android opens on the cash book.
const PLATFORMS = { desktop: 'Windows and Linux', web: 'the web', android: 'Android' };
const chosen = (name) => document.querySelector(`[name="${name}"]:checked`).value;
function drawView() {
  const platform = chosen('view');
  const phone = platform === 'android';
  $('screen-sell').disabled = phone;
  if (phone && $('screen-sell').checked) $('screen-cashbook').checked = true;
  const screen = chosen('screen');
  $('view-frame').dataset.view = platform;
  Object.assign($('view-image'), {
    src: `images/pos/${phone ? 'phone' : 'desk'}-${screen}.webp`,
    width: phone ? 720 : 1600,
    height: phone ? 1558 : 1000,
    alt: `${document.querySelector(`[for="screen-${screen}"]`).textContent} screen on ${PLATFORMS[platform]}`,
  });
}
for (const id of ['view-platform', 'view-screen']) {
  $(id).addEventListener('change', () => { drawView(); replay($('view-frame'), 'switching'); });
}

// The hero screen leans a little toward the mouse.
if (matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
  $('hero').addEventListener('pointermove', (e) => {
    $('hero-stage').style.setProperty('--ry', `${(e.clientX / innerWidth - 0.5) * 9}deg`);
    $('hero-stage').style.setProperty('--rx', `${(0.5 - e.clientY / innerHeight) * 6}deg`);
  });
}

// Set here too, because browsers may restore an old choice on reload.
document.querySelector(`#device-picker [value="${device}"]`).checked = true;
$(`view-${device}`).checked = true;
drawView();
draw();
drawReceipt();
