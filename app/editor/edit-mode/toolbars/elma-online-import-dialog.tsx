import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { parseElmaOnlineLevelReference } from "~/levels/elma-online-levels";

export function ElmaOnlineImportDialog({
  onImport,
  onClose,
}: {
  onImport: (id: number, signal: AbortSignal) => Promise<boolean>;
  onClose: () => void;
}) {
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  function close() {
    pending.current?.abort();
    onClose();
  }

  async function handleImport() {
    if (pending.current) return;
    const id = parseElmaOnlineLevelReference(reference);
    if (id === null) {
      setError("Enter a valid Elma Online level ID or URL.");
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(null);

    try {
      const imported = await onImport(id, controller.signal);
      if (controller.signal.aborted) return;
      if (imported) onClose();
      else setError("The current level changed. Try again.");
    } catch (error) {
      if (!controller.signal.aborted)
        setError(
          error instanceof Error ? error.message : "Could not import the level.",
        );
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader showCloseButton>
          <DialogTitle>Elma Online</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleImport();
          }}
        >
          <DialogBody>
            <label className="flex flex-col gap-2 text-sm">
              Level ID or URL
              <Input
                value={reference}
                placeholder="1234 or https://elma.online/levels/1234"
                onChange={(event) => {
                  setReference(event.target.value);
                  setError(null);
                }}
                disabled={busy}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={!!error}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-red-500">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="accent"
              disabled={busy || !reference.trim()}
            >
              {busy ? "Importing…" : "Import"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
