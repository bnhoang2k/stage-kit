/** True when the OS asks for reduced motion, or `<html data-motion="reduced">` forces it. */
export declare function isReduced(): boolean;
/** Calls `onChange` each time the reading changes, after the call, never for the reading at the start. Returns the stop function. */
export declare function watchReduced(onChange: (reduced: boolean) => void): () => void;
