"use client";
import { useEffect, useState } from "react";
import s from "./choices.module.css";
export function useCreatorGuard() {
  const [hidden, hide] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function blur() {
      hide(true);
    }
    function focus() {
      hide(false);
    }
    function key(event: KeyboardEvent) {
      if (
        event.key === "PrintScreen" ||
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p")
      ) {
        event.preventDefault();
        blur();
        clearTimeout(timer);
        timer = setTimeout(() => hide(!document.hasFocus()), 1800);
      }
    }
    window.addEventListener("blur", blur);
    window.addEventListener("focus", focus);
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("blur", blur);
      window.removeEventListener("focus", focus);
      window.removeEventListener("keydown", key);
    };
  }, []);
  return s.guard + (hidden ? " conceal" : "");
}
