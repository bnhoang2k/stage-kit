// The slow watch: says whether frames are running slow while a view moves, so a costly effect can take fewer samples (`s.slow`). It reads the
// governor's numbers but counts hand-off frames too: the governor's average leaves them out, and a film can be one long hand-off. It is pure: it
// reads no clock. The stage hands it each frame's length.
import { GOVERNOR } from "./governor.js";
export function createSlowWatch() {
    let moving = false;
    let run = 0;
    let slow = false;
    return {
        frame(ms, now) {
            if (!now || !moving) {
                moving = now;
                run = 0;
                slow = false;
            }
            else if (ms > 0 && ms <= GOVERNOR.ignoreOver) {
                run = ms > GOVERNOR.slow ? run + 1 : 0;
                if (run >= GOVERNOR.slowRun)
                    slow = true;
            }
            return slow;
        },
    };
}
