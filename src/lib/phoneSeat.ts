/** How far a phone sits from the front one, going the short way round. */
export const seat = (i: number, front: number, n = 5) => {
  const d = (((i - front) % n) + n) % n;
  return d > n / 2 ? d - n : d;
};
