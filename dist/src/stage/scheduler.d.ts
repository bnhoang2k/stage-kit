import type { Admission, Cost, Decision, Hold, Participant } from "../types.js";
export type Scheduler = {
    register(p: Participant): void;
    unregister(id: string): void;
    setFlag(name: string, v: boolean): void;
    setOn(id: string, on: boolean): void;
    /**
     * The decisions for one frame. `order` (optional) is the order to decide in and to break priority ties in: the ids it names first, in its order,
     * then every other participant in registration order. The stage passes its views in document order, so no tie depends on when a view registered.
     */
    frame(input: {
        visible: Set<string>;
        far: Set<string>;
        hidden: boolean;
        reduced: boolean;
        order?: readonly string[];
    }): Decision[];
    admits(kind: "build" | "engine", id: string): boolean;
    /** True when a hold whose conditions are all true names `id` now. The stage steps a page player only while its id is not held. */
    isHeld(id: string): boolean;
    /** What the scheduler holds now, read-only and copied: the gate's `scheduler` check judges the frame's decisions against it. */
    inspect(): SchedulerSnapshot;
    /**
     * Calls `fn` after a flag or a participant's on state changes value, or a participant goes. The stage listens, so a reading the page hands the scheduler directly
     * (an IntersectionObserver's `setFlag`) wakes a sleeping stage. Optional: a scheduler without it never wakes the stage this way. Returns the remover.
     */
    onChange?(fn: () => void): () => void;
};
/** The rules and the live inputs of a scheduler, as data. */
export type SchedulerSnapshot = {
    maxHeavy: number;
    holds: Hold[];
    admissions: Admission[];
    flags: Record<string, boolean>;
    participants: {
        id: string;
        cost: Cost;
        kind: "view" | "actor";
        on: boolean;
    }[];
};
/**
 * Decides each frame which participants update, hold or park.
 * Holds and admissions are data: every `when` condition must be true for a rule to apply.
 */
export declare function createScheduler(opts: {
    maxHeavy?: number;
    holds?: Hold[];
    admissions?: Admission[];
}): Scheduler;
