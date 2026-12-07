import { Construction } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";

/**
 * An explicit, temporary marker for a route whose backend contract is ready
 * but whose UI lands in a later stage. It never shows fabricated data.
 */
export function ComingInStage({
  stage,
  title,
  description,
  requirements,
}: {
  stage: number;
  title: string;
  description: string;
  requirements?: string[];
}) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col gap-3 py-2">
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Construction aria-hidden="true" className="size-4 text-warning" />
          {title}
        </div>
        <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
        {requirements && requirements.length > 0 ? (
          <ul className="list-inside list-disc space-y-1 text-xs text-muted-foreground">
            {requirements.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
        <p className="text-xs font-medium text-warning">
          Planned for Stage {stage}. No data is shown here yet.
        </p>
      </CardContent>
    </Card>
  );
}
