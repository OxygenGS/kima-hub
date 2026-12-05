/**
 * The search page announces its ?q= on this window event whenever it changes,
 * so the top bar's field follows a search started elsewhere (the command
 * palette's "Search everywhere", Back/Forward between two searches) without
 * the layout reading search params itself.
 */
export const SEARCH_URL_QUERY_EVENT = "kima:search-url-query";

export function announceSearchUrlQuery(query: string): void {
    window.dispatchEvent(new CustomEvent<string>(SEARCH_URL_QUERY_EVENT, { detail: query }));
}
