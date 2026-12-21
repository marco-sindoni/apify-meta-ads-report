import type { Place } from '../../data/types.js';
import type { GroupSort, ListSort } from './params.js';

export type Order = 'asc' | 'desc';

/** Fields of a group used for sorting (the indicators of research R3). */
export interface SortableGroup {
    key: string;
    label: string;
    count: number;
    avgRating: number | null;
    totalReviews: number;
    medianReviews: number | null;
    websiteShare: number | null;
    claimedShare: number | null;
}

const byText = (a: string, b: string) => a.localeCompare(b, 'en');

/** Compares two nullable numbers in the given order, nulls always last. */
function byValue(a: number | null, b: number | null, order: Order): number {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return order === 'desc' ? b - a : a - b;
}

/** Group order (research R4): chosen indicator, nulls last; ties by count, total reviews, label, key. */
export function compareGroups(sort: GroupSort, order: Order) {
    return (a: SortableGroup, b: SortableGroup): number => {
        const first =
            sort === 'name' ? (order === 'desc' ? -1 : 1) * byText(a.label, b.label) : byValue(a[sort], b[sort], order);
        return (
            first ||
            b.count - a.count ||
            b.totalReviews - a.totalReviews ||
            byText(a.label, b.label) ||
            byText(a.key, b.key)
        );
    };
}

/** List order (research R4): rating, reviews or name, nulls last; ties by reviews, name, id. */
export function comparePlaces(sort: ListSort, order: Order) {
    return (a: Place, b: Place): number => {
        const first =
            sort === 'name'
                ? (order === 'desc' ? -1 : 1) * byText(a.name, b.name)
                : sort === 'rating'
                  ? byValue(a.rating, b.rating, order)
                  : byValue(a.reviewsCount, b.reviewsCount, order);
        return first || byValue(a.reviewsCount, b.reviewsCount, 'desc') || byText(a.name, b.name) || byText(a.id, b.id);
    };
}
