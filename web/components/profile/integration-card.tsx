import { Button } from "@/components/ui/button";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type IntegrationCardProps = {
  icon: React.ReactNode;
  name: string;
  description: string;
  connected: boolean;
  actionLabel: string;
  onOpen: () => void;
};

export function IntegrationCard({ icon, name, description, connected, actionLabel, onOpen }: IntegrationCardProps) {
  return (
    <Card className="gap-4 shadow-none">
      <CardHeader>
        <div className="flex size-10 items-center justify-center rounded-lg bg-muted">{icon}</div>
        <CardAction>
          <Button
            variant="outline"
            size="sm"
            className={cn(connected && "border-primary bg-primary/10 text-primary hover:bg-primary/20")}
            onClick={onOpen}
          >
            {actionLabel}
          </Button>
        </CardAction>
      </CardHeader>
      <CardHeader>
        <CardTitle>{name}</CardTitle>
        <CardDescription className="break-words">{description}</CardDescription>
      </CardHeader>
    </Card>
  );
}
