import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRightIcon,
  CheckIcon,
  CopyIcon,
  OpenAiLogoIcon,
  SparkleIcon,
} from "@phosphor-icons/react/dist/ssr";
import { ToolButton } from "~/components/tool-button";
import { IconButton } from "~/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  type DialogProps,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { isUserTyping } from "~/editor/helpers/event-handler";
import { isAiGuideShortcut, AI_GUIDE_SHORTCUT } from "./keyboard-shortcuts";
import { buildAiPrompt } from "./ai-prompt";

const AI_DOCUMENTATION_URL = "https://beareditor.com/llms.txt";
const COPY_FEEDBACK_DURATION = 2000;

const EXAMPLE_REQUESTS = [
  "What can you help me create in Bear Editor?",
  "Turn my attached image into ground polygons.",
  "Create a quick level with few apples.",
];

export function AiGuideControl() {
  const [open, setOpen] = useState(false);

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
      <AiGuideDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

function AiGuideDialog(props: DialogProps) {
  return (
    <Dialog {...props}>
      <DialogContent>
        <DialogHeader showCloseButton>
          <div>
            <DialogTitle>Create with AI</DialogTitle>
            <DialogDescription className="mt-0.5 text-secondary">
              Copy a prompt with the full guide and real reference levels, then paste it into your AI chat. No web retrieval is required. Opening an AI assistant also copies the prompt; paste it into the new chat.
            </DialogDescription>
          </div>
        </DialogHeader>
        <DialogBody className="gap-5 pb-6 text-base">
          <UniversalPrompt />
          <ExampleRequests />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function UniversalPrompt() {
  return (
    <section className="relative rounded-md bg-primary/30 py-2 pr-20 pl-3">
      <p className="text-sm leading-6 select-text">
        <a
          href={AI_DOCUMENTATION_URL}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4"
        >
          Bear Editor AI guide
        </a>
      </p>
      <div className="absolute top-1 right-1 flex gap-1">
        <CopyPromptButton />
        <OpenInAiMenu />
      </div>
    </section>
  );
}

function ExampleRequests() {
  return (
    <section>
      <h2 className="text-sm font-semibold">Try asking</h2>
      <ul className="mt-2 space-y-1.5 text-sm text-secondary">
        {EXAMPLE_REQUESTS.map((request) => (
          <li
            key={request}
            className="relative rounded-md bg-primary/30 py-2 pr-20 pl-3"
          >
            <span className="leading-6 italic select-text">{request}</span>
            <div className="absolute top-1 right-1 flex gap-1">
              <CopyPromptButton
                request={request}
              />
              <OpenInAiMenu request={request} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CopyPromptButton({ request = "" }: { request?: string }) {
  const [status, setStatus] = useState<"" | "copied" | "error">("");
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(function clearCopyFeedbackTimerOnUnmount() {
    return () => window.clearTimeout(resetTimer.current);
  }, []);

  function showFeedback(nextStatus: "copied" | "error") {
    setStatus(nextStatus);
    setTooltipOpen(true);
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => {
      setStatus("");
      setTooltipOpen(false);
    }, COPY_FEEDBACK_DURATION);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(buildAiPrompt(request));
      showFeedback("copied");
    } catch {
      showFeedback("error");
    }
  }

  const label = status === "copied" ? "Copied" : "Copy prompt";
  const tooltipLabel =
    status === "copied"
      ? "Copied!"
      : status === "error"
        ? "Could not copy prompt"
        : "Copy prompt";

  return (
    <>
      <Tooltip
        open={status !== "" || tooltipOpen}
        onOpenChange={setTooltipOpen}
      >
        <TooltipTrigger>
          <IconButton size="sm" aria-label={label} onClick={() => void copy()}>
            {status === "copied" ? <CheckIcon /> : <CopyIcon />}
          </IconButton>
        </TooltipTrigger>
        <TooltipContent side="top">{tooltipLabel}</TooltipContent>
      </Tooltip>
      {status !== "" && (
        <span role="status" className="sr-only">
          {status === "copied" ? "Copied" : "Could not copy prompt"}
        </span>
      )}
    </>
  );
}

function OpenInAiMenu({ request = "" }: { request?: string }) {
  const [copyError, setCopyError] = useState(false);
  const [copied, setCopied] = useState(false);

  function open(href: string) {
    setCopyError(false);
    setCopied(false);
    void navigator.clipboard.writeText(buildAiPrompt(request)).then(
      () => setCopied(true),
      () => setCopyError(true),
    );
    window.open(href, "_blank", "noopener,noreferrer");
  }
  const providers = [
    {
      name: "ChatGPT",
      href: "https://chatgpt.com/",
      icon: <OpenAiLogoIcon weight="fill" />,
    },
    {
      name: "Claude",
      href: "https://claude.ai/new",
      icon: <ClaudeLogo />,
    },
    {
      name: "Gemini",
      href: "https://gemini.google.com/app",
      icon: <GeminiLogo />,
    },
  ];

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger>
        <IconButton
          size="sm"
          aria-label="Copy prompt and open AI assistant"
          title="Copy prompt and open AI assistant"
        >
          <ArrowUpRightIcon />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6}>
        {providers.map((provider) => (
          <DropdownMenuItem
            key={provider.name}
            iconBefore={provider.icon}
            iconAfter={<ArrowUpRightIcon />}
            onClick={() => open(provider.href)}
          >
            {provider.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
    {copied && <span role="status" className="sr-only">Prompt copied. Paste it into your AI chat.</span>}
    {copyError && <span role="alert" className="absolute right-0 top-full z-10 whitespace-nowrap rounded bg-primary px-2 py-1 text-xs">Copy failed. Use the copy button.</span>}
    </>
  );
}

function ClaudeLogo(props: React.ComponentProps<"svg">) {
  return (
    <svg {...props} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#D97757"
        d="M11 2h2l.5 7.3 4.9-5.5 1.4 1.4-5.5 4.9 7.7.9v2l-7.7.9 5.5 4.9-1.4 1.4-4.9-5.5L13 22h-2l-.5-7.3-4.9 5.5-1.4-1.4 5.5-4.9L2 13v-2l7.7-.9-5.5-4.9 1.4-1.4 4.9 5.5L11 2Z"
      />
    </svg>
  );
}

function GeminiLogo(props: React.ComponentProps<"svg">) {
  return (
    <svg {...props} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="gemini-gradient" x1="3" y1="21" x2="21" y2="3">
          <stop stopColor="#4E82EE" />
          <stop offset=".5" stopColor="#A45DEB" />
          <stop offset="1" stopColor="#E75A7C" />
        </linearGradient>
      </defs>
      <path
        fill="url(#gemini-gradient)"
        d="M12 2c.7 5.8 4.2 9.3 10 10-5.8.7-9.3 4.2-10 10-.7-5.8-4.2-9.3-10-10 5.8-.7 9.3-4.2 10-10Z"
      />
    </svg>
  );
}
