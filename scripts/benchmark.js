// Finding a booking by reference: scanning an array versus a Map.
import { newReference } from '../src/domain/ids.js';

const N = 100_000;
const LOOKUPS = 500;
const bookings = Array.from({ length: N }, (_, i) => ({ reference: newReference(), n: i }));
const index = new Map(bookings.map((b) => [b.reference, b]));
const targets = Array.from({ length: LOOKUPS }, () => bookings[Math.floor(Math.random() * N)].reference);

let t = performance.now();
for (const ref of targets) bookings.find((b) => b.reference === ref);
const arrayMs = performance.now() - t;
t = performance.now();
for (const ref of targets) index.get(ref);
const mapMs = performance.now() - t;
console.log(`${LOOKUPS} lookups among ${N.toLocaleString()} bookings`);
console.log(`Array.find : ${arrayMs.toFixed(2)} ms  (grows with the list: O(n))`);
console.log(`Map.get    : ${mapMs.toFixed(3)} ms  (stays flat: O(1))`);
