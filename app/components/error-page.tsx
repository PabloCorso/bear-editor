import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { Logo } from "~/components/logo";
import { Button } from "~/components/ui/button";

type ErrorPageProps = {
  heading: string;
  description?: string;
  onRetry?: () => void;
  openEditor?: boolean;
  diagnostics?: ReactNode;
};

export function ErrorPage({
  heading,
  description,
  onRetry,
  openEditor,
  diagnostics,
}: ErrorPageProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <main className="grid min-h-dvh w-full place-items-center px-6 py-10">
      <div className="w-full max-w-lg text-center">
        <Logo className="mx-auto mb-5 h-12 w-12" />
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight outline-none sm:text-3xl"
        >
          {heading}
        </h1>
        {description && (
          <p className="mx-auto mt-3 max-w-sm text-sm text-secondary">
            {description}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {onRetry && (
            <Button type="button" variant="accent" onClick={onRetry}>
              Try again
            </Button>
          )}
          {openEditor && (
            <Button
              as={Link}
              to="/"
              replace
              variant={onRetry ? "default" : "accent"}
            >
              Open editor
            </Button>
          )}
        </div>
        {diagnostics}
      </div>
    </main>
  );
}
