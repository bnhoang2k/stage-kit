import type { IncomingMessage, ServerResponse } from "node:http";
/** Resolves bare imports in fixture pages. The served root must be the repo root. */
export declare const IMPORT_MAP: {
    imports: {
        three: string;
        "stage-kit": string;
        "stage-kit/embed": string;
    };
};
/** Puts the import map first in <head> (an import map must come before any module script). */
export declare function withImportMap(html: string): string;
export type ServeOpts = {
    /** The address to listen on. Default 127.0.0.1. */
    host?: string;
    /** Called first for every request. Return true when it answered the request itself. */
    intercept?: (req: IncomingMessage, res: ServerResponse) => boolean | Promise<boolean>;
    /** Rewrites a served .html page. `url` is the request URL (path and query). */
    transformHtml?: (html: string, url: URL) => string;
    /** Extra response headers for the file at a URL path. They win over the defaults, so a rule can set `Content-Type` or `Content-Encoding`. */
    headers?: HeadersFor;
};
export type HeadersFor = (pathname: string) => Record<string, string>;
/** Serves `root` as static files on a free port (or `port`), with HTTP Range and an import map in every .html. */
export declare function serve(root: string, port?: number, opts?: ServeOpts): Promise<{
    url: string;
    port: number;
    close(): Promise<void>;
}>;
