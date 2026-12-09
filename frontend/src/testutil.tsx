import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

type Handler = (url: URL, init?: RequestInit) => unknown | Response;

/** Replace fetch with route handlers keyed by pathname; records every call. */
export function mockApi(routes: Record<string, Handler>) {
  const calls: { url: URL; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    calls.push({ url, init });
    const h = routes[url.pathname];
    if (!h) return new Response(JSON.stringify({ detail: "not mocked" }), { status: 404 });
    const out = h(url, init);
    return out instanceof Response ? out : new Response(JSON.stringify(out), { status: 200 });
  }));
  return calls;
}

export const renderAt = (ui: React.ReactElement, path = "/") =>
  render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);
