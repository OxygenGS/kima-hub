/** Move only upcoming positions; never mutate the supplied queue or cross the playing item. */
export function moveUpcomingTrack<T>(queue: T[], currentIndex: number, index: number, direction: -1 | 1): T[] {
    const destination = index + direction;
    if (!Number.isInteger(index) || !Number.isInteger(currentIndex) ||
        index < 0 || index >= queue.length || destination < 0 || destination >= queue.length ||
        index <= currentIndex || destination <= currentIndex) return queue;
    const reordered = [...queue];
    [reordered[index], reordered[destination]] = [reordered[destination], reordered[index]];
    return reordered;
}

/**
 * Queue indices in the order they play: the shuffle order when shuffle is on
 * and the order covers the queue, the queue order otherwise.
 */
export function playOrder(length: number, isShuffle: boolean, shuffleIndices: readonly number[]): number[] {
    if (isShuffle && shuffleIndices.length === length) {
        const seen = new Uint8Array(length);
        let valid = true;
        for (const i of shuffleIndices) {
            if (!Number.isInteger(i) || i < 0 || i >= length || seen[i]) { valid = false; break; }
            seen[i] = 1;
        }
        if (valid) return [...shuffleIndices];
    }
    return Array.from({ length }, (_, i) => i);
}

/**
 * Moves the upcoming queue item `index` one place earlier or later in the
 * shuffle order, never across the playing item. Returns `order` itself when
 * the move is not possible.
 */
export function moveUpcomingInOrder(order: number[], currentIndex: number, index: number, direction: -1 | 1): number[] {
    const from = order.indexOf(index);
    const to = from + direction;
    const playing = order.indexOf(currentIndex);
    if (from < 0 || to < 0 || to >= order.length || from <= playing || to <= playing) return order;
    const reordered = [...order];
    [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
    return reordered;
}
