"use client";

import { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Renders a dialog's overlay into document.body. A `position: fixed` overlay
 * resolves against the nearest ancestor with a transform, filter, containment or
 * container query (an entrance animation, a hero's container), not the viewport,
 * and an `overflow: hidden` ancestor can clip it; at the body neither can trap it.
 */
export function DialogPortal({ children }: { children: ReactNode }) {
    if (typeof document === "undefined") return null;
    return createPortal(children, document.body);
}
