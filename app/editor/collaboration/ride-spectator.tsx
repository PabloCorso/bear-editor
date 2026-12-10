import { useEffect, useRef, useState } from "react";
import { Toolbar } from "~/components/ui/toolbar";
import { useLgrAssets } from "~/components/use-lgr-assets";
import { elmaLevelFromEditorState } from "../helpers/level-parser";
import { GAME_TIME_PER_SECOND } from "../play-mode/engine/core/constants";
import { convertLevelToGameData } from "../play-mode/level-converter";
import { PLAY_MODE_PIXELS_PER_METER } from "../play-mode/play-settings";
import { PlayModeSceneRenderer } from "../play-mode/scene/play-mode-scene-renderer";
import { useEditor, useEditorStore } from "../use-editor-store";
import { formatTime } from "../play-mode/engine/game/game-loop";
import { ShareButton } from "./controls";
import { getSpectatedRider } from "./follow-camera";
import { FollowCameraBorder, ParticipantStack } from "./participant-controls";
import { RideApples } from "./ride-apples";
import { RideMotion, rideBikeItem } from "./ride-view";

export default function RideSpectator() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const store = useEditorStore();
  const { lgr } = useLgrAssets();
  const [unavailable, setUnavailable] = useState(false);
  const rideTime = useEditor(
    (state) => getSpectatedRider(state.collaboration)?.rideTime,
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !lgr) return;
    let level;
    let renderer;
    try {
      level = convertLevelToGameData(
        elmaLevelFromEditorState(store.getState()),
      );
      renderer = new PlayModeSceneRenderer(canvas, lgr);
    } catch (error) {
      console.error("Failed to open the ride:", error);
      const errorFrame = requestAnimationFrame(() => setUnavailable(true));
      return () => cancelAnimationFrame(errorFrame);
    }

    const apples = new RideApples(level.objects);
    let motion = new RideMotion();
    let previousRideTime: number | undefined;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const observer = new ResizeObserver(() => renderer.resize());
    renderer.resize();
    observer.observe(canvas);
    let drewFrame = false;
    let frame: number;
    const render = (now: number) => {
      const { collaboration, playSettings, testStarts } = store.getState();
      const rider = getSpectatedRider(collaboration);
      if (rider) {
        apples.apply(rider.collectedApples);
        if (
          rider.rideTime !== undefined &&
          previousRideTime !== undefined &&
          rider.rideTime < previousRideTime
        )
          motion = new RideMotion();
        previousRideTime = rider.rideTime;
        const { camera, ride } = motion.update(
          { camera: rider.camera, ride: rider.ride },
          now,
          reducedMotion.matches ? 0 : undefined,
        );
        renderer.renderFrame(
          {
            level,
            camera: {
              x: camera.center.x,
              y: -camera.center.y,
              zoom: camera.zoom / PLAY_MODE_PIXELS_PER_METER,
            },
            gameTime: ((rider.rideTime ?? 0) / 100) * GAME_TIME_PER_SECOND,
          },
          playSettings,
          { ...rideBikeItem(ride), outlineColor: rider.color },
          { testStarts },
        );
        // Reveal the canvas in the same frame as its first draw.
        if (!drewFrame) {
          canvas.style.visibility = "visible";
          drewFrame = true;
        }
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.style.visibility = "";
      renderer.destroy();
    };
  }, [lgr, store]);

  return (
    <div
      className="absolute inset-0 z-20"
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvasRef} className="invisible block size-full" />
      <FollowCameraBorder />
      <div className="pointer-events-none absolute top-4 right-4 left-4 z-10 flex flex-col items-end gap-3 sm:flex-row sm:items-center sm:justify-end">
        <Toolbar className="pointer-events-auto gap-2 sm:order-last">
          <ShareButton separator />
          <ParticipantStack className="pl-2" />
        </Toolbar>
        {rideTime !== undefined && (
          <span
            aria-label={`Ride time ${formatTime(rideTime)}`}
            className="text-right font-mono text-2xl font-bold whitespace-nowrap text-primary tabular-nums"
          >
            {formatTime(rideTime)}
          </span>
        )}
      </div>
      {unavailable && (
        <div
          role="status"
          className="absolute inset-0 grid place-items-center text-sm"
        >
          Ride view unavailable
        </div>
      )}
    </div>
  );
}
