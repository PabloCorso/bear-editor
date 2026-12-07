import { useBeforeUnload, useBlocker } from "react-router";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  useEditor,
  useEditorDocumentSession,
  useEditorStore,
} from "~/editor/use-editor-store";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";

type ConfirmationReason = "discard" | "join-room" | "leave-room";

type PendingConfirmation = {
  onConfirm: () => void;
  onCancel: () => void;
  reason: ConfirmationReason;
};

type EditorDocumentGuardContextValue = {
  confirmDiscardChanges: (reason?: ConfirmationReason) => Promise<boolean>;
};

const EditorDocumentGuardContext =
  createContext<EditorDocumentGuardContextValue | null>(null);

export function EditorDocumentGuardProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const store = useEditorStore();
  const documentSession = useEditorDocumentSession();
  const inRoom = useEditor((state) => Boolean(state.collaboration));
  const hasUnsavedPreviousLevel = useEditor(
    (state) =>
      Boolean(state.collaboration?.initialized) &&
      Boolean(state.collaboration?.hasUnsavedPreviousLevel),
  );
  const blocker = useBlocker(documentSession.dirty || inRoom);
  const [pendingActionConfirmation, setPendingActionConfirmation] =
    useState<PendingConfirmation | null>(null);

  useBeforeUnload(
    useCallback(
      (event) => {
        const { documentSession, collaboration } = store.getState();
        const saving = documentSession.saveState === "saving";
        if (
          !documentSession.dirty &&
          !(
            collaboration?.initialized && collaboration.hasUnsavedPreviousLevel
          ) &&
          !(window.bearDesktop && saving)
        )
          return;
        if (window.bearDesktop?.confirmClose(saving)) return;
        event.preventDefault();
        event.returnValue = "";
      },
      [store],
    ),
  );

  const pendingBlockerConfirmation = useMemo<PendingConfirmation | null>(
    () =>
      blocker.state === "blocked"
        ? {
            reason: inRoom ? "leave-room" : "discard",
            onConfirm: () => blocker.proceed(),
            onCancel: () => blocker.reset(),
          }
        : null,
    [blocker, inRoom],
  );

  const pendingConfirmation =
    pendingActionConfirmation ?? pendingBlockerConfirmation;

  const closeDialog = useCallback(() => {
    if (!pendingActionConfirmation && pendingBlockerConfirmation) {
      pendingBlockerConfirmation.onCancel();
      return;
    }

    setPendingActionConfirmation((current) => {
      current?.onCancel();
      return null;
    });
  }, [pendingActionConfirmation, pendingBlockerConfirmation]);

  const confirmDiscardChanges = useCallback(
    (reason: ConfirmationReason = "discard") => {
      if (
        !store.getState().documentSession.dirty &&
        !store.getState().collaboration
      )
        return Promise.resolve(true);

      return new Promise<boolean>((resolve) => {
        setPendingActionConfirmation({
          reason,
          onConfirm: () => resolve(true),
          onCancel: () => resolve(false),
        });
      });
    },
    [store],
  );

  const handleDiscard = useCallback(() => {
    if (!pendingActionConfirmation && pendingBlockerConfirmation) {
      pendingBlockerConfirmation.onConfirm();
      return;
    }

    setPendingActionConfirmation((current) => {
      current?.onConfirm();
      return null;
    });
  }, [pendingActionConfirmation, pendingBlockerConfirmation]);

  const handleCancel = useCallback(() => {
    if (!pendingActionConfirmation && pendingBlockerConfirmation) {
      pendingBlockerConfirmation.onCancel();
      return;
    }

    setPendingActionConfirmation((current) => {
      current?.onCancel();
      return null;
    });
  }, [pendingActionConfirmation, pendingBlockerConfirmation]);

  const value = useMemo(
    () => ({ confirmDiscardChanges }),
    [confirmDiscardChanges],
  );
  const reason = pendingConfirmation?.reason;
  const title =
    reason === "join-room"
      ? "Open the shared level?"
      : reason === "leave-room"
        ? "Leave the room?"
        : "Discard unsaved changes?";
  const description =
    reason === "join-room"
      ? "You can export or return to your current level from the room panel."
      : reason === "leave-room"
        ? hasUnsavedPreviousLevel
          ? "Your previous level has unsaved changes. Export it or return to it from the room panel before leaving."
          : "You’ll disconnect from the room."
        : "You have unsaved changes. If you continue, those edits will be lost.";

  return (
    <EditorDocumentGuardContext.Provider value={value}>
      {children}
      <Dialog
        open={Boolean(pendingConfirmation)}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogDescription>{description}</DialogDescription>
          </DialogBody>
          <DialogFooter>
            <Button
              size="sm"
              variant={reason === "discard" ? "default" : "accent"}
              onClick={handleCancel}
            >
              Keep editing
            </Button>
            <Button
              size="sm"
              variant={reason === "discard" ? "accent" : "default"}
              onClick={handleDiscard}
            >
              {reason === "join-room"
                ? "Open shared level"
                : reason === "leave-room"
                  ? "Leave room"
                  : "Discard changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </EditorDocumentGuardContext.Provider>
  );
}

export function useEditorDocumentGuard() {
  const context = useContext(EditorDocumentGuardContext);
  if (!context) {
    throw new Error(
      "useEditorDocumentGuard must be used within <EditorDocumentGuardProvider />",
    );
  }
  return context;
}
