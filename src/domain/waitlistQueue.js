// A first-in-first-out queue built from a linked list: joining and leaving
// the front both take constant time, which is what a fair waitlist needs.
class Node {
  constructor(value) {
    this.value = value;
    this.next = null;
  }
}

export class WaitlistQueue {
  #head = null;
  #tail = null;
  #size = 0;

  get size() {
    return this.#size;
  }

  enqueue(value) {
    const node = new Node(value);
    if (this.#tail) this.#tail.next = node;
    else this.#head = node;
    this.#tail = node;
    this.#size += 1;
  }

  dequeue() {
    if (!this.#head) return undefined;
    const { value } = this.#head;
    this.#head = this.#head.next;
    if (!this.#head) this.#tail = null;
    this.#size -= 1;
    return value;
  }

  peek() {
    return this.#head ? this.#head.value : undefined;
  }

  toArray() {
    const out = [];
    for (let n = this.#head; n; n = n.next) out.push(n.value);
    return out;
  }
}
