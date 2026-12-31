import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

export function Notice({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <Alert className={cn("rounded-none border-x-0 border-t-0 bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-50", className)}>
      <TriangleAlert />
      <AlertDescription className="text-amber-950 dark:text-amber-50">
        {children}
      </AlertDescription>
    </Alert>
  );
}
