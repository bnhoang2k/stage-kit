import type { Page } from "playwright";
/**
 * What broke on the pages a run opened, one line each: the gate must not say "passed" for a page that lost a part of itself while no check looked at it.
 * `failures`: an error the page threw and nothing caught, an error the kit or three.js logged (a scene, a hand-off or a binding that broke and was taken
 * down, a shader that does not compile), and a part of the page (a script, a picture, a font, a film, a model) that it asks the gate's own server for and
 * that is not there. `warnings`: what may be meant so: an error the page logged itself, data it fetched and may do without, and a file from another server.
 */
export declare class Heard {
    #private;
    /** Listens to `page` from now on. `own`: the address of the gate's server. `reduced`: the page is opened as a visitor who wants less motion. */
    listen(page: Page, own: string, reduced: boolean): void;
    get failures(): string[];
    get warnings(): string[];
}
