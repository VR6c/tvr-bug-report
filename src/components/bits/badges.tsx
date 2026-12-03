/**
 * BITS — semantic badges for triage classification, workflow status and roles.
 * Token-driven soft palettes (AA contrast in light and dark mode).
 */
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  ROLE_LABELS,
  TRIAGE_LABELS,
  WORKFLOW_LABELS,
  type Role,
  type TriageClassification,
  type WorkflowStatus,
} from "@/lib/types";

const SOFT = {
  warn: "bg-warn-soft text-warn-soft-foreground border-warn-soft-foreground/20",
  danger: "bg-danger-soft text-danger-soft-foreground border-danger-soft-foreground/20",
  success: "bg-success-soft text-success-soft-foreground border-success-soft-foreground/20",
  info: "bg-info-soft text-info-soft-foreground border-info-soft-foreground/20",
  neutral: "bg-neutral-soft text-neutral-soft-foreground border-neutral-soft-foreground/20",
} as const;

export const TRIAGE_STYLES: Record<TriageClassification, string> = {
  PENDING: SOFT.warn,
  BUG: SOFT.danger,
  BY_DESIGN: SOFT.neutral,
  NEED_INFO: SOFT.info,
};

export function TriageBadge({
  value,
  className,
}: {
  value: TriageClassification;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn("border", TRIAGE_STYLES[value], className)}
    >
      {TRIAGE_LABELS[value]}
    </Badge>
  );
}

export const STATUS_STYLES: Record<WorkflowStatus, string> = {
  BLOCK: SOFT.danger,
  FEEDBACK: SOFT.neutral,
  IN_PROGRESS: SOFT.warn,
  READY_FOR_QA: SOFT.info,
  DONE_DEVELOPMENT: SOFT.success,
  DONE_UAT: SOFT.success,
  DONE_PRODUCTION: "bg-muted text-muted-foreground border-border",
};

export function StatusBadge({
  value,
  className,
}: {
  value: WorkflowStatus;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn("border", STATUS_STYLES[value], className)}
    >
      {WORKFLOW_LABELS[value]}
    </Badge>
  );
}

const ROLE_STYLES: Record<Role, string> = {
  REPORTER: SOFT.neutral,
  PRODUCT_QA: SOFT.success,
  DEVELOPER: SOFT.info,
  ADMIN: "bg-primary text-primary-foreground border-primary",
};

export function RoleBadge({
  role,
  className,
}: {
  role: Role;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn("border", ROLE_STYLES[role], className)}
    >
      {ROLE_LABELS[role]}
    </Badge>
  );
}
