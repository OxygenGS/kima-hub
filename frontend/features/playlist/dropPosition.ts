/**
 * Where a dragged playlist row lands, as the `afterItemId` the move API takes.
 * The dragged row takes the drop target's place: dragged down, it lands just
 * after the target; dragged up, just before it (null = first position).
 * Returns undefined when nothing should move (unknown ids, or dropped on itself).
 */
export function dropAfterItemId(
    orderedIds: readonly string[],
    draggedId: string,
    targetId: string,
): string | null | undefined {
    if (draggedId === targetId) return undefined;
    const from = orderedIds.indexOf(draggedId);
    const to = orderedIds.indexOf(targetId);
    if (from === -1 || to === -1) return undefined;
    if (from < to) return targetId;
    return to === 0 ? null : orderedIds[to - 1];
}
