import styled from "@emotion/styled";
import { useInfiniteQuery } from "@tanstack/react-query";
import { privateRequest, type Page } from "../api/personalSpaces";
import { API_URL } from "../consts";

export const Panel = styled.section`
  display: grid;
  gap: 18px;
  padding: 18px 0;
  color: var(--color-text);
  h2,
  h3,
  p {
    margin: 0;
  }
  h2 {
    font-size: 20px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  h3 {
    font-size: 16px;
  }
  p,
  small {
    color: var(--color-text-muted);
    line-height: 1.5;
  }
  [role="alert"] {
    color: var(--color-text);
    border-left: 3px solid var(--color-primary);
    padding-left: 12px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .entry {
    padding: 12px 0;
    border-bottom: 1px solid var(--color-menu-hover);
    overflow-wrap: anywhere;
  }
  .entry > div {
    flex: 1;
    min-width: 120px;
  }
  button,
  input {
    color: inherit;
    font: inherit;
    padding: 9px 12px;
    border: none;
    border-radius: 9px;
    background: var(--color-menu-hover);
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    font-weight: 600;
  }
  button:hover,
  button[aria-pressed="true"] {
    background: color-mix(in srgb, var(--color-primary) 23%, transparent);
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  a {
    color: inherit;
  }
  form {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  input {
    min-width: 0;
  }
`;

export function useRecords<T>(did: string, kind: "history" | "playlists") {
  return useInfiniteQuery({
    queryKey: ["personal-space", did, kind],
    queryFn: ({ pageParam }) =>
      privateRequest<Page<T>>(
        did,
        kind + (pageParam ? "?cursor=" + encodeURIComponent(pageParam) : ""),
      ),
    initialPageParam: "",
    getNextPageParam: (page) => page.cursor,
    retry: false,
    gcTime: 0,
  });
}

export function SpaceAccess({
  handle,
  refresh,
}: {
  handle: string;
  refresh: () => void;
}) {
  return (
    <div className="row">
      <a
        href={API_URL + "/login?spaces=1&handle=" + encodeURIComponent(handle)}
      >
        Connect Spaces access
      </a>
      <button onClick={refresh}>Refresh</button>
    </div>
  );
}
