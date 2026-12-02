// A hand-written merge sort. It is stable: items that compare as equal keep
// their original order, which matters when two events start at the same time
// and the list must not jump around between refreshes.
export function mergeSort(items, compare) {
  if (items.length <= 1) return items.slice();
  const middle = Math.floor(items.length / 2);
  const left = mergeSort(items.slice(0, middle), compare);
  const right = mergeSort(items.slice(middle), compare);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    // `<= 0` takes from the left on ties: that is what makes it stable.
    if (compare(left[i], right[j]) <= 0) out.push(left[i++]);
    else out.push(right[j++]);
  }
  while (i < left.length) out.push(left[i++]);
  while (j < right.length) out.push(right[j++]);
  return out;
}

export const byNumber = (pick) => (a, b) => pick(a) - pick(b);
export const byText = (pick) => (a, b) => pick(a).localeCompare(pick(b));
