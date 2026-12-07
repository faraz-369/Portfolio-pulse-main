import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  XCircle,
} from "lucide-react";

import type { SubmissionStatus } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const STATUS_CONFIG: Record<
  string,
  { label: string; className: string; icon: typeof Clock }
> = {
  submitted: {
    label: "Submitted",
    className: "bg-secondary text-secondary-foreground",
    icon: Clock,
  },
  processing: {
    label: "Processing",
    className: "bg-info-soft text-info",
    icon: Loader2,
  },
  pending_review: {
    label: "Pending review",
    className: "bg-warning-soft text-warning",
    icon: Eye,
  },
  validation_failed: {
    label: "Validation failed",
    className: "bg-danger-soft text-danger",
    icon: AlertTriangle,
  },
  approved: {
    label: "Approved",
    className: "bg-success-soft text-success",
    icon: CheckCircle2,
  },
  rejected: {
    label: "Rejected",
    className: "bg-danger-soft text-danger",
    icon: XCircle,
  },
  superseded: {
    label: "Superseded",
    className: "bg-muted text-muted-foreground",
    icon: Archive,
  },
};

export function StatusBadge({
  status,
  className,
}: {
  status: SubmissionStatus | string;
  className?: string;
}) {
  const config = STATUS_CONFIG[status] ?? {
    label: status.replace(/_/g, " "),
    className: "bg-secondary text-secondary-foreground",
    icon: Clock,
  };
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        config.className,
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3" />
      {config.label}
    </span>
  );
}
