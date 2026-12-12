import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { label: string };

/** Square 44px touch target used across the KSI shell. */
export const IconButton = forwardRef<HTMLButtonElement, Props>(function IconButton(
  { label, className, children, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "relative grid size-11 shrink-0 place-items-center rounded-sm border border-border bg-panel-raised text-steel transition-colors",
        "hover:border-steel hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        "disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-5",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
});
