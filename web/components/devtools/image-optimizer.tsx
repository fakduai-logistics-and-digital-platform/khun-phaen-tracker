"use client";

import { ImageDown } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/lib/i18n";
import { RasterOptimizerPanel } from "./raster-optimizer-panel";
import { SvgOptimizerPanel } from "./svg-optimizer-panel";
import { ToolModal } from "./tool-modal";

export function ImageOptimizer({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <ToolModal onClose={onClose} title={t("imageOptimizer__title")} subtitle={t("imageOptimizer__subtitle")} icon={ImageDown}>
      <Tabs defaultValue="raster" className="flex min-h-0 flex-1 flex-col gap-4 pb-2">
        <TabsList>
          <TabsTrigger value="raster">{t("imageOptimizer__tab_raster")}</TabsTrigger>
          <TabsTrigger value="svg">SVG</TabsTrigger>
        </TabsList>
        <TabsContent value="raster" className="flex min-h-0 flex-1 flex-col">
          <RasterOptimizerPanel />
        </TabsContent>
        <TabsContent value="svg" className="flex min-h-0 flex-1 flex-col">
          <SvgOptimizerPanel />
        </TabsContent>
      </Tabs>
    </ToolModal>
  );
}
