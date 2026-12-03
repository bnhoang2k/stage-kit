import { useContext, useEffect } from "react";
import type { ReactElement, ReactNode } from "react";
import { InStageContext, StageProvider, useStage } from "./index.js";
import type { StageOptions } from "../stage/stage.js";
import type { InputEvent } from "../stage/input-log.js";
import type { SceneDef } from "../types.js";

/** A story's moment: one view at beat `beat`, `t` seconds in; or the whole page at `ms` once page player `player` is on the stage. */
export type StoryMoment = { scene: string; beat: number; t: number } | { player: string; ms: number; log?: readonly InputEvent[] };

/**
 * Seeks to the moment once its view's scene is made or its player is registered (`Stage.ready`), so a view that page code registers after
 * its own async work (imports, a fetch, an engine build) is seeked when it lands, not missed at mount. Nothing happens after unmount.
 */
function Seek({ moment }: { moment: StoryMoment }): null {
  const stage = useStage();
  const key = JSON.stringify(moment);
  useEffect(() => {
    if (!stage) return;
    let live = true;
    const id = "scene" in moment ? moment.scene : moment.player;
    void stage.ready(id).then(() => {
      if (!live) return;
      if ("scene" in moment) stage.seekScene(moment.scene, moment.beat, moment.t);
      else void stage.seek(moment.ms, moment.log ?? []);
    });
    return () => {
      live = false;
    };
    // `moment` is read through `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, key]);
  return null;
}

/**
 * The stage the story seeks: an enclosing provider's when there is one and no `options` are given (one stage per story: a second one
 * would cost a second WebGL context and a second loop), else a provider of its own.
 */
function Scope({ options, children }: { options: StageOptions | undefined; children: ReactNode }): ReactElement {
  const inside = useContext(InStageContext);
  if (inside && !options) return <>{children}</>;
  return <StageProvider {...(options && { options })}>{children}</StageProvider>;
}

/** The decorator `withStage` returns, carrying the moment it seeks to, so a test can check the moment against the scene. */
export type StageDecorator = ((Story: () => ReactElement) => ReactElement) & { readonly moment: StoryMoment };

/**
 * A Storybook decorator: the story shows the real scene at a real moment. It uses the enclosing stage provider (a preview that gives every
 * story one), or mounts its own when there is none or when it is given `options`, and, once the
 * story's view is made (or its page player is registered), seeks it: `seekScene(scene, beat, t)` for a view, or `seek(ms, log)` for the
 * page with a page player (the player has no view to seek alone; its time is the page's). `scene` is the scene's id or its definition.
 * A seek halts the live loop, so the story is a still.
 *
 *     export default { decorators: [withStage({ scene: "track", beat: 1, t: 0.5 })] };
 *     export default { decorators: [withStage({ player: "film", ms: 9000, log: [{ t: 0, kind: "input", owner: "film" }] })] };
 */
export function withStage(
  args: ({ scene: string | SceneDef; beat: number; t: number } | { player: string; ms: number; log?: readonly InputEvent[] }) & { options?: StageOptions },
): StageDecorator {
  const moment: StoryMoment =
    "scene" in args
      ? { scene: typeof args.scene === "string" ? args.scene : args.scene.id, beat: args.beat, t: args.t }
      : { player: args.player, ms: args.ms, ...(args.log && { log: args.log }) };
  const decorator = (Story: () => ReactElement): ReactElement => (
    <Scope options={args.options}>
      <Story />
      <Seek moment={moment} />
    </Scope>
  );
  return Object.assign(decorator, { moment });
}
