import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * A callback whose identity never changes but which always runs the latest
 * `fn`. For event handlers passed to memoized lists, so a page re-render does
 * not re-render every row. Do not call it during render.
 */
export function useLatestCallback<Args extends unknown[], Result>(
    fn: (...args: Args) => Result,
): (...args: Args) => Result {
    const ref = useRef(fn);
    useLayoutEffect(() => {
        ref.current = fn;
    });
    return useCallback((...args: Args) => ref.current(...args), []);
}
