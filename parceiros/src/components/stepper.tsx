import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const ONBOARDING_STEPS = ["Responsável", "Empresa", "Operação", "Área de atendimento", "Financeiro", "Documentos"];

export function Stepper({ current, steps = ONBOARDING_STEPS, onStep, maxReached }: { current: number; steps?: string[]; onStep?: (i: number) => void; maxReached?: number }) {
  return (
    <ol className="scrollbar-thin flex gap-2 overflow-x-auto pb-1" aria-label="Etapas do cadastro">
      {steps.map((s, i) => {
        const done = i < current; const active = i === current;
        const clickable = onStep && i <= (maxReached ?? current) && i > 0;
        return (
          <li key={s} className="flex min-w-fit items-center gap-2">
            <button type="button" disabled={!clickable} onClick={() => clickable && onStep!(i)} aria-current={active ? "step" : undefined}
              className={cn("flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                active ? "border-primary bg-primary text-primary-fg" : done ? "border-success/30 bg-success-soft text-success" : "border-line text-muted",
                clickable && !active && "hover:border-primary")}>
              <span className={cn("grid size-5 place-items-center rounded-full text-[10px]", active ? "bg-white/20" : done ? "bg-success text-white" : "bg-surface-2")}>{done ? <Check className="size-3" /> : i + 1}</span>
              {s}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
