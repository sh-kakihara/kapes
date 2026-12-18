"use client";

import { useEffect } from "react";

// トップ画面の「戻る」で、ログイン前や以前に開いた画面へ戻らないようにする
export function BlockBack() {
  useEffect(() => {
    const url = window.location.href;
    // state を引き継がないと、戻った先で Next.js がページを再読み込みする
    const stay = () => window.history.pushState(window.history.state, "", url);
    stay();
    window.addEventListener("popstate", stay);
    return () => window.removeEventListener("popstate", stay);
  }, []);
  return null;
}
