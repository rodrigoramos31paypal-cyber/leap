"use client";

import {keyboardIsOpen} from "@/lib/chat-model";
import { useEffect } from "react";

export function ViewportKeyboard() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const editable = "textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]), [contenteditable=true]";
    let restingHeight = Math.max(window.innerHeight, viewport.height);
    let frame = 0;

    const composer = '[data-chat-composer="full"] textarea';
    let settle = 0;
    function update() {
      if (!viewport) return;
      const writing = document.activeElement?.matches(editable);
      if (!writing) restingHeight=Math.max(window.innerHeight,viewport.height);

      // iOS can shrink innerHeight and move the visible viewport on focus.
      // Compare against the height measured before the keyboard opened.
      // A stale iOS offset must not latch keyboard mode after the editor loses focus.
      const open=keyboardIsOpen(restingHeight,viewport.height,!!writing);
      const chat = open && document.activeElement?.matches(composer);
      root.classList.toggle("chat-writing", !!chat);
      if (chat) {
        // A fixed shell is relative to the layout viewport. Page scroll must
        // never move it. During keyboard transitions WebKit can leave a stale
        // offsetTop, so only follow pan also present in the page coordinates.
        const pan = Number.isFinite(viewport.pageTop)
          ? viewport.pageTop - window.scrollY
          : viewport.offsetTop;
        const top = Math.max(0, Math.min(viewport.offsetTop, pan, window.innerHeight - viewport.height));
        root.style.setProperty("--chat-viewport-top", top + "px");
      } else {
        root.style.removeProperty("--chat-viewport-top");
      }

      root.style.setProperty("--keyboard-viewport-height", `${viewport.height}px`);
      root.style.setProperty("--keyboard-viewport-top", `${Math.max(0, viewport.offsetTop)}px`);
      root.classList.toggle("kb-open", open);
    }

    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    // WebKit can pan again after focus or send without a final resize.
    const remeasure = () => {
      schedule();
      window.clearTimeout(settle);
      if (document.activeElement?.matches(composer)) settle=window.setTimeout(schedule,320);
    };
    const chatEvent = () => {
      if(document.activeElement?.matches(composer))remeasure();
    };
    window.addEventListener("scroll",chatEvent);
    window.addEventListener("pageshow",remeasure);
    document.addEventListener("visibilitychange",remeasure);
    document.addEventListener("input",chatEvent);
    document.addEventListener("submit",chatEvent,true);
    update();
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    document.addEventListener("focusin", remeasure);
    document.addEventListener("focusout", schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("focusin", remeasure);
      document.removeEventListener("focusout", schedule);
      window.clearTimeout(settle);
      window.removeEventListener("scroll",chatEvent);
      window.removeEventListener("pageshow",remeasure);
      document.removeEventListener("visibilitychange",remeasure);
      document.removeEventListener("input",chatEvent);
      document.removeEventListener("submit",chatEvent,true);
      root.classList.remove("kb-open","chat-writing");
      root.style.removeProperty("--chat-viewport-top");
      root.style.removeProperty("--keyboard-viewport-height");
      root.style.removeProperty("--keyboard-viewport-top");
    };
  }, []);

  return null;
}
