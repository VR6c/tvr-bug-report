import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Previous / next page buttons, optionally with a "Page x of y" label between them. */
export function Pager({
  page,
  totalPages,
  onPageChange,
  disabled = false,
  showPageLabel = true,
  label = "page",
  className,
  buttonClassName = "size-8",
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
  showPageLabel?: boolean;
  /** Noun used in the buttons' accessible names ("Previous {label}"). */
  label?: string;
  className?: string;
  buttonClassName?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Button
        variant="outline"
        size="icon"
        className={buttonClassName}
        disabled={page <= 1 || disabled}
        onClick={() => onPageChange(Math.max(1, page - 1))}
        aria-label={`Previous ${label}`}
      >
        <ChevronLeft className="size-4" aria-hidden />
      </Button>
      {showPageLabel && (
        <span className="text-xs tabular-nums text-muted-foreground">
          Page {page} of {totalPages}
        </span>
      )}
      <Button
        variant="outline"
        size="icon"
        className={buttonClassName}
        disabled={page >= totalPages || disabled}
        onClick={() => onPageChange(Math.min(totalPages, page + 1))}
        aria-label={`Next ${label}`}
      >
        <ChevronRight className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
