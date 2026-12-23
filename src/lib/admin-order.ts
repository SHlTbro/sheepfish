export const MAX_SORT_ORDER = 9999;

export function sortByOrderAndId<T extends { id: number; sortOrder: number }>(
  list: readonly T[]
): T[] {
  return [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

export function computeNextSortOrder(list: readonly { sortOrder: number }[]): number {
  if (list.length === 0) return 10;
  const maxOrder = Math.max(...list.map((item) => item.sortOrder));
  return Math.min(MAX_SORT_ORDER, maxOrder + 10);
}

export function computeSwapSortOrders(params: {
  currentOrder: number;
  neighborOrder: number;
  direction: -1 | 1;
}): { nextCurrentOrder: number; nextNeighborOrder: number } {
  if (params.currentOrder !== params.neighborOrder) {
    return {
      nextCurrentOrder: params.neighborOrder,
      nextNeighborOrder: params.currentOrder,
    };
  }

  if (params.direction === -1) {
    if (params.neighborOrder > 0) {
      return {
        nextCurrentOrder: params.neighborOrder - 1,
        nextNeighborOrder: params.currentOrder,
      };
    }
    return {
      nextCurrentOrder: 0,
      nextNeighborOrder: 1,
    };
  }

  if (params.neighborOrder < MAX_SORT_ORDER) {
    return {
      nextCurrentOrder: params.neighborOrder + 1,
      nextNeighborOrder: params.currentOrder,
    };
  }
  return {
    nextCurrentOrder: MAX_SORT_ORDER,
    nextNeighborOrder: MAX_SORT_ORDER - 1,
  };
}

export function parseSortOrderInput(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(MAX_SORT_ORDER, Math.max(0, parsed));
}
