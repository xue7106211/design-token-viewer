"use client";

import { useTokenStore } from "@/stores/token-store";
import { TokenGrid } from "@/components/features/token-grid";
import { TokenList } from "@/components/features/token-list";
import { ViewToggle } from "@/components/features/view-toggle";
import { ModeSwitcher } from "@/components/features/mode-switcher";
import { ExportDialog } from "@/components/features/export-dialog";
import { ThemeToggle } from "@/components/features/theme-toggle";
import { Notice } from "@/components/features/notice";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileJson } from "lucide-react";

const COMPONENT_TOKEN_NOTICE = "仅 MIUIX 组件私有 Token，请勿调用。";

export function MainView() {
  const viewMode = useTokenStore((s) => s.viewMode);
  const activeCollection = useTokenStore((s) => s.activeCollection);
  const filteredTokenIds = useTokenStore((s) => s.filteredTokenIds);
  const searchQuery = useTokenStore((s) => s.searchQuery);

  return (
    <main className="flex flex-1 flex-col min-w-0">
      {/* Toolbar */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <FileJson className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">
              {activeCollection?.name ?? "Design Tokens"}
            </h2>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {filteredTokenIds.length} 个 Token
            {searchQuery && " (已过滤)"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <ModeSwitcher />
          <ViewToggle />
          <ExportDialog />
          <ThemeToggle />
        </div>
      </div>

      {activeCollection?.name === "Component Token" && (
        <Notice>{COMPONENT_TOKEN_NOTICE}</Notice>
      )}

      {/* Content: min-h-0 让 flex 子项可收缩；列表模式不用 ScrollArea（其 Viewport inline style 会 clip 横向），由 TokenList 自身 overflow:auto 处理双轴滚动 */}
      {viewMode === "grid" ? (
        <ScrollArea className="min-h-0 flex-1">
          <TokenGrid />
        </ScrollArea>
      ) : (
        <TokenList />
      )}
    </main>
  );
}
