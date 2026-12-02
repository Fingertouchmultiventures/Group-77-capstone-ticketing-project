// The pay-for-your-booking panel, used on the event page and on My tickets.
import { api } from './api.js';
import { h, formatNaira, countdown, errorBox, field, toast } from './ui.js';

let configPromise;
const getConfig = () => (configPromise ||= api('GET', '/api/config'));

export async function checkoutPanel(booking, { onPaid, onGone }) {
  const config = await getConfig();
  let method = 'card';
  const error = h('div', { 'aria-live': 'polite' });
  const clock = h('span', { class: 'clock' }, '');
  const payBtn = h('button', { class: 'btn btn-primary', type: 'submit' }, `Pay ${formatNaira(booking.amountKobo)}`);

  const number = h('input', { id: 'cc-number', inputmode: 'numeric', autocomplete: 'cc-number', placeholder: config.testCards.approved, maxlength: '23' });
  const name = h('input', { autocomplete: 'cc-name', placeholder: 'Name on card' });
  const expiry = h('input', { autocomplete: 'cc-exp', placeholder: 'MM/YY', maxlength: '5', inputmode: 'numeric' });
  const cvc = h('input', { autocomplete: 'cc-csc', placeholder: '123', maxlength: '4', inputmode: 'numeric', type: 'password' });

  const cardForm = h('div', { class: 'stack' },
    field('Card number', number, `Mock payment. Use ${config.testCards.approved} to succeed, or ${config.testCards.declined} to see a decline.`),
    field('Name on card', name),
    h('div', { class: 'card-row' }, field('Expiry', expiry), field('CVC', cvc)));

  const transferForm = h('div', { class: 'stack' },
    h('p', { class: 'muted' }, 'Mock bank transfer. Nothing is really sent: pressing Pay confirms the booking as if the transfer arrived.'),
    h('dl', { class: 'bank' },
      h('dt', {}, 'Bank'), h('dd', {}, config.transfer.bankName),
      h('dt', {}, 'Account name'), h('dd', {}, config.transfer.accountName),
      h('dt', {}, 'Account number'), h('dd', {}, config.transfer.accountNumber),
      h('dt', {}, 'Narration'), h('dd', {}, booking.reference)));
  transferForm.hidden = true;

  const tabCard = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'true' }, 'Card');
  const tabBank = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, 'Bank transfer');
  const choose = (m) => {
    method = m;
    tabCard.setAttribute('aria-selected', String(m === 'card'));
    tabBank.setAttribute('aria-selected', String(m === 'transfer'));
    cardForm.hidden = m !== 'card';
    transferForm.hidden = m !== 'transfer';
  };
  tabCard.addEventListener('click', () => choose('card'));
  tabBank.addEventListener('click', () => choose('transfer'));

  const cancelBtn = h('button', { class: 'btn btn-quiet', type: 'button' }, 'Release seats');
  const form = h('form', { class: 'card checkout stack', novalidate: true },
    h('div', { class: 'row' }, h('h3', {}, 'Complete your booking'), h('span', { class: 'ref' }, booking.reference)),
    h('p', {}, `${booking.quantity} × ${booking.tierName} for ${booking.eventTitle}`),
    h('p', { class: 'muted' }, 'Your seats are held for ', clock, '.'),
    h('div', { class: 'tabs', role: 'tablist' }, tabCard, tabBank),
    cardForm, transferForm, error,
    h('div', { class: 'row' }, payBtn, cancelBtn));

  countdown(clock, booking.expiresAt, () => {
    payBtn.disabled = true;
    error.replaceChildren(errorBox({ message: 'Your hold ran out and the seats were released. Start again to book.' }));
    onGone && onGone('expired');
  });

  cancelBtn.addEventListener('click', async () => {
    cancelBtn.disabled = true;
    try {
      await api('POST', `/api/bookings/${booking.reference}/cancel`);
      toast('Seats released.');
      onGone && onGone('cancelled');
    } catch (err) { cancelBtn.disabled = false; error.replaceChildren(errorBox(err)); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.replaceChildren();
    payBtn.disabled = true;
    payBtn.textContent = 'Processing…';
    try {
      const body = method === 'card' ? { method, card: { number: number.value, name: name.value } } : { method };
      const out = await api('POST', `/api/bookings/${booking.reference}/pay`, body);
      onPaid && onPaid(out.booking);
    } catch (err) {
      error.replaceChildren(errorBox(err));
      if (err.code === 'BOOKING_EXPIRED') { onGone && onGone('expired'); return; }
      payBtn.disabled = false;
      payBtn.textContent = `Pay ${formatNaira(booking.amountKobo)}`;
    }
  });
  return form;
}
