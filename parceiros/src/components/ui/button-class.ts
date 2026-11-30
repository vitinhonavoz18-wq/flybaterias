import { cn } from "@/lib/utils";

export type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "success" | "volt" | "outline";
export const btnBase = "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 select-none whitespace-nowrap";
export const btnVariants: Record<BtnVariant, string> = {
  primary: "bg-primary text-primary-fg hover:brightness-110 shadow-sm",
  secondary: "bg-surface-2 text-fg border border-line hover:bg-line/60",
  outline: "border border-line text-fg hover:bg-surface-2",
  ghost: "text-fg hover:bg-surface-2",
  danger: "bg-danger text-white hover:brightness-110",
  success: "bg-success text-white hover:brightness-110",
  volt: "bg-volt text-[#101114] hover:bg-volt-2 shadow-sm",
};
export const btnSizes = { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-base", icon: "h-10 w-10" };

export const buttonClass = (variant: BtnVariant = "primary", size: keyof typeof btnSizes = "md", className?: string) => cn(btnBase, btnVariants[variant], btnSizes[size], className);
