import { QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router-dom";
import { vi } from "vitest";
import { Providers } from "../app/Providers";

export type Handler = (body: { query?: string; variables?: Record<string, unknown> } | null, url: URL, init?: RequestInit) => unknown;

/**
 * Route fetch() by path, and /graphql by operation name. A handler returning an Error (or a
 * {status, body}) simulates a failure. Every call is recorded for assertions.
 */
export function mockApi(routes: Record<string, Handler | unknown>) {
  const calls: { path: string; op?: string; variables?: Record<string, unknown>; method: string }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const op = body?.query?.match(/(?:query|mutation)\s+(\w+)/)?.[1];
    const key = url.pathname === "/graphql" ? `gql:${op}` : url.pathname;
    calls.push({ path: url.pathname, op, variables: body?.variables, method: init?.method ?? "GET" });
    const h = routes[key] ?? routes[url.pathname];
    if (h === undefined) return new Response(JSON.stringify({ detail: `no mock for ${key}` }), { status: 404 });
    const out = typeof h === "function" ? await (h as Handler)(body, url, init) : h;
    if (out instanceof Error) return new Response(JSON.stringify(url.pathname === "/graphql" ? { errors: [{ message: out.message }] } : { detail: out.message }),
      { status: url.pathname === "/graphql" ? 200 : 500 });
    if (out && typeof out === "object" && "status" in out && "body" in out) {
      const o = out as { status: number; body: unknown };
      return new Response(JSON.stringify(o.body), { status: o.status });
    }
    return new Response(JSON.stringify(url.pathname === "/graphql" ? { data: out } : out), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}

export function testClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } } });
}

/** Render an element inside the real providers and a memory router at `path`. */
export function renderAt(element: ReactElement, { path = "/", route = "/", extra = [] as RouteObject[] } = {}) {
  const client = testClient();
  const router = createMemoryRouter([{ path: route, element }, ...extra, { path: "*", element: <p>elsewhere</p> }], { initialEntries: [path] });
  const utils = render(<Providers client={client}><RouterProvider router={router} /></Providers>);
  return { ...utils, client, router };
}

export { claim } from "./claim";
