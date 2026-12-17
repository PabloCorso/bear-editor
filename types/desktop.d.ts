interface DesktopUpdateNotice {
  version: string;
  action: "download" | "restart";
}

interface Window {
  bearDesktop?: {
    development: boolean;
    confirmClose(saving: boolean): boolean;
    appVersion(): Promise<string | null>;
    updateReady(): Promise<DesktopUpdateNotice | null>;
    onUpdateReady(callback: (update: DesktopUpdateNotice) => void): () => void;
    applyUpdate(): void;
  };
}
