"use client";

import { useTokenStore } from "@/stores/token-store";
import { switcherModes, systemModeId } from "@/lib/mode-display";
import { cn } from "@/lib/utils";

export function ModeSwitcher() {
  const activeCollection = useTokenStore((s) => s.activeCollection);
  const activeModeId = useTokenStore((s) => s.activeModeId);
  const setActiveMode = useTokenStore((s) => s.setActiveMode);
  const modes = activeCollection ? switcherModes(activeCollection.modes) : [];
  const selectedModeId = systemModeId(activeModeId);

  if (modes.length <= 1) {
    return null;
  }

  return (
    <div className="flex h-8 items-center gap-1 rounded-lg border bg-muted/50 p-0.5">
      {modes.map((mode) => (
        <button
          key={mode.modeId}
          onClick={() => setActiveMode(mode.modeId)}
          className={cn(
            "h-7 rounded-md px-3 text-xs font-medium cursor-pointer",
            "transition-[color,background-color,box-shadow] duration-200 ease",
            selectedModeId === mode.modeId
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {mode.name}
        </button>
      ))}
    </div>
  );
}
