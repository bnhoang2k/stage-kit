import type { HeadersFor } from "../checks/serve.js";
export type ProbeServerOpts = {
    root: string;
    port: number;
    host: string;
    outDir: string;
    /** A browser module served as `walk.js` in place of the built default walk. A path; it is read on each request. */
    walk?: string;
    /** Extra response headers by URL path (see `headersFromVercel`). */
    headers?: HeadersFor;
    /** Called after each result is written. */
    onResult?: (file: string, result: Record<string, unknown>) => void;
};
export type ProbeServer = {
    url: string;
    port: number;
    close(): Promise<void>;
};
/** The header rules of a `vercel.json`, as a `headers` option: a rule applies to its exact `source`, or, when the source ends in `(.*)`, to every path under it. */
export declare function headersFromVercel(config: {
    headers?: {
        source: string;
        headers: {
            key: string;
            value: string;
        }[];
    }[];
}): HeadersFor;
/** Lowercase letters and digits joined by single hyphens. */
export declare function slug(text: string): string;
/** A short device name from a User-Agent: iphone, ipad, mac, android or other, then the OS major version when the string has one. */
export declare function deviceFromUserAgent(ua: string): string;
/**
 * The variant tag of a result's file name: each "+"-joined part slugged, empty parts dropped. A walk that measures one page under several
 * switches (a speed sitting) sends `?variant=`, so each variant's result has its own name, not a "-2" of another's.
 */
export declare function variantTag(text: string): string;
/** The stem of a result's file: `<date>-<device>-<page>`, then `.<variant>` when the walk named one. */
export declare function resultStem(date: string, device: string, page: string, variant?: string): string;
/** Serves `root` and accepts `POST /probe`. A page requested with `?probe` gets the walk script injected. */
export declare function createProbeServer(opts: ProbeServerOpts): Promise<ProbeServer>;
