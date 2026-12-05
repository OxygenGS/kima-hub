"use client";

import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useMediaSession } from "@/hooks/useMediaSession";
import { useSleepTimerExpiry } from "@/hooks/useSleepTimer";

/**
 * Invisible component that registers keyboard shortcuts and Media Session API
 * Should be placed at the root level of the app
 */
export function MediaControlsHandler() {
  useKeyboardShortcuts();
  useMediaSession();
  // The sleep timer pauses from here, so it works whichever player surface is open.
  useSleepTimerExpiry();

  return null; // This component doesn't render anything
}
