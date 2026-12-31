"use client";
import { useEffect, useState } from "react";
import { request } from "@/lib/client";
import type { RevealCatalogueItem } from "@/modules/reveals/public";
export function useOpening(scope?: string, letterId?: string) {
  const [choice, set] = useState<{
    scope: string;
    key: string;
    item?: RevealCatalogueItem;
    applied?: string;
  }>();
  const [checked, mark] = useState<string>();
  useEffect(() => {
    if (!scope) return;
    let active = true;
    try {
      const key = sessionStorage.getItem("dearly:opening:" + scope);
      if (!key) {
        queueMicrotask(() => {
          if (active) mark(scope);
        });
        return;
      }
      const applied =
        sessionStorage.getItem("dearly:applied:" + scope) ?? undefined;
      const base = { scope, key, applied };
      void request<{ items: RevealCatalogueItem[] }>("/api/reveals", "GET")
        .then(({ items }) => {
          if (active) {
            set({ ...base, item: items.find((i) => i.key === key) });
            mark(scope);
          }
        })
        .catch(() => {
          if (active) {
            set(base);
            mark(scope);
          }
        });
    } catch {
      queueMicrotask(() => {
        if (active) mark(scope);
      });
    }
    return () => {
      active = false;
    };
  }, [scope]);
  const current = choice?.scope === scope ? choice : undefined;
  return {
    choice: current,
 select:(item?:RevealCatalogueItem)=>{
 if(!scope)return;
 sessionStorage.removeItem("dearly:applied:"+scope);
 if(item)sessionStorage.setItem("dearly:opening:"+scope,item.key);
 else sessionStorage.removeItem("dearly:opening:"+scope);
 set(item?{scope,key:item.key,item}:undefined);
 },
    checking: !!scope && checked !== scope,
    confirmed: Boolean(letterId && current?.applied === letterId),
    update: (id?: string) => {
      if (!current) return;
      try {
        if (id) sessionStorage.setItem("dearly:applied:" + scope, id);
        else {
          sessionStorage.removeItem("dearly:opening:" + scope);
          sessionStorage.removeItem("dearly:applied:" + scope);
        }
      } catch {}
      set(id ? { ...current, applied: id } : undefined);
    },
  };
}
