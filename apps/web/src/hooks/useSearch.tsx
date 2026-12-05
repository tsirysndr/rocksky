import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { search } from "../api/search";

export const useCatalogSearch = (input: string) => {
  const query = input.trim();
  const [settled, setSettled] = useState("");

  useEffect(() => {
    if (query.length < 2) return;
    const timer = setTimeout(() => setSettled(query), 180);
    return () => clearTimeout(timer);
  }, [query]);

  // Observe this key immediately so backspacing can display a cached answer.
  // Only a network request needs to wait for typing to settle.
  return useQuery({
    queryKey: ["catalog-search", query],
    queryFn: () => search(query),
    enabled: query.length >= 2 && query === settled,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
};
