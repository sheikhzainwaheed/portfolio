// Demo till logic. Money is whole rupees. No DOM code here.

export const ITEMS = [
  { id: 'rice', name: 'Basmati Rice 5 kg', barcode: '1001', price: 1850, stock: 20 },
  { id: 'flour', name: 'Wheat Flour 10 kg', barcode: '1002', price: 1300, stock: 15 },
  { id: 'sugar', name: 'Sugar 1 kg', barcode: '1003', price: 160, stock: 40 },
  { id: 'oil', name: 'Cooking Oil 1 L', barcode: '1004', price: 560, stock: 24 },
  { id: 'lentils', name: 'Red Lentils 1 kg', barcode: '1005', price: 340, stock: 18 },
  { id: 'tea', name: 'Black Tea 450 g', barcode: '1006', price: 950, stock: 12 },
  { id: 'soap', name: 'Bath Soap', barcode: '1007', price: 120, stock: 36 },
  { id: 'biscuits', name: 'Biscuits Box of 24', barcode: '1008', price: 720, stock: 5 },
];

export class TillError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TillError';
    this.code = code;
  }
}

export function createTill(device) {
  if (!['desktop', 'web', 'android'].includes(device)) throw new Error(`Unknown device: ${device}`);

  const stock = Object.fromEntries(ITEMS.map((i) => [i.id, i.stock]));
  const cart = new Map(); // id -> qty
  let online = true;
  let nextNo = 1;

  const lines = () => [...cart].map(([id, qty]) => {
    const { name, price } = ITEMS.find((i) => i.id === id);
    return { id, name, price, qty, lineTotal: price * qty };
  });
  const total = () => lines().reduce((sum, l) => sum + l.lineTotal, 0);

  function find(idOrBarcode) {
    const item = ITEMS.find((i) => i.id === idOrBarcode || i.barcode === idOrBarcode);
    if (!item) throw new TillError('unknown-item', 'No item matches that code.');
    return item;
  }

  function setQty(id, qty) {
    const item = find(id);
    if (!Number.isInteger(qty) || qty < 0) {
      throw new TillError('bad-qty', 'Enter a whole number, 0 or more.');
    }
    if (qty > stock[item.id]) {
      throw new TillError('out-of-stock', `Only ${stock[item.id]} of ${item.name} in stock.`);
    }
    if (qty === 0) cart.delete(item.id);
    else cart.set(item.id, qty);
  }

  function checkCanSell() {
    if (device === 'web' && !online) {
      throw new TillError('needs-internet', 'The web version needs internet to sell.');
    }
    if (cart.size === 0) throw new TillError('empty-cart', 'Add an item first.');
  }

  function completeSale(payment) {
    const receipt = { no: nextNo++, device, lines: lines(), total: total(), ...payment };
    for (const [id, qty] of cart) stock[id] -= qty;
    cart.clear();
    return receipt;
  }

  return {
    state: () => ({ device, online, cart: lines(), total: total(), stock: { ...stock } }),
    add(idOrBarcode) {
      const { id } = find(idOrBarcode);
      setQty(id, (cart.get(id) ?? 0) + 1);
    },
    setQty,
    setOnline(value) {
      online = value;
    },
    payCash(cash) {
      checkCanSell();
      // Checked as text first, because Number('') is 0.
      const paid = /^\d+$/.test(cash) ? Number(cash) : NaN;
      if (!Number.isSafeInteger(paid)) {
        throw new TillError('bad-cash', 'Enter the cash in whole rupees.');
      }
      if (paid < total()) {
        throw new TillError('short-cash', `Cash is Rs ${(total() - paid).toLocaleString('en-PK')} short.`);
      }
      return completeSale({ cash: paid, change: paid - total() });
    },
  };
}
