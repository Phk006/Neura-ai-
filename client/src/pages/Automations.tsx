import { EmptyState, Panel } from "@/components/neura/Brand";
import { Workflow } from "lucide-react";
import { Link } from "wouter";

export default function Automations() {
  return (
    <div className="stagger mx-auto max-w-4xl space-y-4">
      <h1 className="font-display text-2xl font-semibold text-white">Automations</h1>
      <Panel>
        <EmptyState icon={<Workflow className="h-6 w-6" />} title="Scheduled automations are not implemented yet">
          Multi-step workflows already run on demand: describe the workflow in the{" "}
          <Link href="/assistant" className="text-[#5B9BFF] hover:underline">AI Assistant</Link> and NEURA AI plans and executes it, asking for approval on sensitive steps.
          Saved, recurring automations are on the roadmap.
        </EmptyState>
      </Panel>
    </div>
  );
}
