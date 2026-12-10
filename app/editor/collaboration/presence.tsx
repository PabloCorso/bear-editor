import { CursorIcon } from "@phosphor-icons/react";
import { getRideView } from "./ride-view";
import { useEffect, useState } from "react";
import type { RefObject } from "react";
import {
  canFollowCamera,
  getSpectatedRider,
  stopFollowingCamera,
} from "./follow-camera";
import { useEditorStore } from "../use-editor-store";
import type { RoomSession } from "./session";
import type { Participant } from "./types";
import { getViewportWorldRectFromOffset } from "../render/world-geometry";
import { hexToRgb } from "../render/webgl-render-context";
import { captureDraft } from "./drafts";

type Cursor = { id: number; x: number; y: number; color: string; name: string };

function CursorMarker({ cursor }: { cursor: Cursor }) {
  const [red, green, blue] = hexToRgb(cursor.color).map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  const whiteContrast = 1.05 / (luminance + 0.05);
  const foreground = whiteContrast >= 4.5 ? "#fff" : "#000";

  return (
    <div
      className="absolute motion-safe:transition-transform motion-safe:duration-80 motion-safe:ease-out"
      style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
    >
      <CursorIcon
        className="absolute -top-[3px] -left-[3px] drop-shadow-sm"
        size={24}
        weight="fill"
        color={cursor.color}
        stroke={foreground}
        strokeWidth={20}
        strokeLinejoin="round"
        paintOrder="stroke"
      />
      <span
        className="absolute top-5 left-5 rounded border border-current px-1.5 py-0.5 text-xs font-medium whitespace-nowrap shadow"
        style={{ backgroundColor: cursor.color, color: foreground }}
      >
        {cursor.name}
      </span>
    </div>
  );
}

export function RoomPresence({
  session,
  canvasRef,
}: {
  session: RoomSession;
  canvasRef: RefObject<HTMLCanvasElement | null>;
}) {
  const store = useEditorStore();
  const [cursors, setCursors] = useState<Cursor[]>([]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let applyingCamera = false;
    const stop = () => stopFollowingCamera(store);
    const key = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.defaultPrevented ||
        (target instanceof Element &&
          target.closest(
            'input, textarea, select, [contenteditable], [role="dialog"], [role="menu"]',
          ))
      )
        return;
      if (
        event.key === "Escape" &&
        store.getState().collaboration?.following !== undefined
      ) {
        stop();
        event.preventDefault();
        event.stopPropagation();
      }
    };
    canvas.addEventListener("pointerdown", stop, true);
    canvas.addEventListener("wheel", stop, true);
    window.addEventListener("keydown", key, true);
    const unsubscribe = store.subscribe((state, previous) => {
      if (
        !applyingCamera &&
        (state.zoom !== previous.zoom ||
          state.viewPortOffset !== previous.viewPortOffset ||
          state.isPlayMode !== previous.isPlayMode)
      )
        stop();
    });
    const tick = () => {
      const rect = canvas.getBoundingClientRect();
      const state = store.getState();
      const room = state.collaboration;
      if (!room) return;
      const target = room.participants.find((p) => p.id === room.following);
      const spectator = getSpectatedRider(room);
      if (target && !spectator) {
        if (!canFollowCamera(target) || state.isPlayMode) stop();
        else {
          applyingCamera = true;
          store.setState({
            zoom: target.camera.zoom,
            viewPortOffset: {
              x: rect.width / 2 - target.camera.center.x * target.camera.zoom,
              y: rect.height / 2 - target.camera.center.y * target.camera.zoom,
            },
          });
          applyingCamera = false;
        }
      }
      const current = store.getState();
      const following = current.collaboration?.following;
      const camera: Participant["camera"] = {
        center: {
          x: (rect.width / 2 - current.viewPortOffset.x) / current.zoom,
          y: (rect.height / 2 - current.viewPortOffset.y) / current.zoom,
        },
        zoom: current.zoom,
      };
      const draft =
        room.status === "active" && !current.isPlayMode && !spectator
          ? captureDraft(
              current,
              getViewportWorldRectFromOffset({
                width: rect.width,
                height: rect.height,
                offsetX: current.viewPortOffset.x,
                offsetY: current.viewPortOffset.y,
                zoom: current.zoom,
              }),
              store.history.getActiveBefore()?.content,
            )
          : undefined;
      const ride = current.isPlayMode ? getRideView(store) : undefined;
      session.publishView(
        {
          mode: current.isPlayMode ? "riding" : "editing",
          following,
          camera:
            following !== undefined ? undefined : (ride?.camera ?? camera),
          ride: ride?.ride,
          rideTime: ride?.time,
          rideRevision: ride?.revision,
          collectedApples: ride?.apples.capture(),
          cursor:
            current.mouseOnCanvas && !current.isPlayMode && !spectator
              ? current.mousePosition
              : undefined,
        },
        draft,
      );
      setCursors(
        current.isPlayMode || spectator
          ? []
          : room.participants.flatMap((p) => {
              if (!p.cursor || p.mode !== "editing") return [];
              const x = p.cursor.x * current.zoom + current.viewPortOffset.x;
              const y = p.cursor.y * current.zoom + current.viewPortOffset.y;
              return x >= 0 && y >= 0 && x < rect.width && y < rect.height
                ? [
                    {
                      id: p.id,
                      name: p.name,
                      color: p.color,
                      x: rect.left + x,
                      y: rect.top + y,
                    },
                  ]
                : [];
            }),
      );
    };
    tick();
    const interval = setInterval(tick, 100);
    return () => {
      clearInterval(interval);
      unsubscribe();
      canvas.removeEventListener("pointerdown", stop, true);
      canvas.removeEventListener("wheel", stop, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [canvasRef, session, store]);
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden
    >
      {cursors.map((cursor) => (
        <CursorMarker key={cursor.id} cursor={cursor} />
      ))}
    </div>
  );
}
