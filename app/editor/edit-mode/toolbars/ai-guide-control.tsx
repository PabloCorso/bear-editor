import { lazy, Suspense, useEffect, useState } from "react";
import { SparkleIcon } from "@phosphor-icons/react/dist/ssr";
import { ToolButton } from "~/components/tool-button";
import { isUserTyping } from "~/editor/helpers/event-handler";
import { isAiGuideShortcut, AI_GUIDE_SHORTCUT } from "./keyboard-shortcuts";

const AiGuideDialog = lazy(() =>
  import("./ai-guide-dialog").then((module) => ({ default: module.AiGuideDialog })),
);

export function AiGuideControl() {
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState(false);
  if (open && !requested) setRequested(true);

  useEffect(function registerAiGuideShortcut() {
    const controller = new AbortController();

    window.addEventListener(
      "keydown",
      (event: KeyboardEvent) => {
        if (!isAiGuideShortcut(event)) return;
        if (isUserTyping() || event.repeat) return;

        event.preventDefault();
        setOpen(true);
      },
      { signal: controller.signal },
    );

    return function cleanupAiGuideShortcut() {
      controller.abort();
    };
  }, []);

  return (
    <>
      <ToolButton
        name="Create with AI"
        shortcut={AI_GUIDE_SHORTCUT}
        tooltipSide="right"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <SparkleIcon />
      </ToolButton>
      {(requested || open) && (
        <Suspense fallback={null}>
          <AiGuideDialog open={open} onOpenChange={setOpen} />
        </Suspense>
      )}
    </>
  );
}

