import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap border border-transparent text-sm transition-[background-color,border-color,color] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 select-none",
  {
    variants: {
      variant: {
        primary: "bg-primary-solid font-bold text-primary-foreground hover:bg-primary-solid/90",
        outline: "border-border-strong text-text-primary hover:border-text-primary",
        ghost: "text-text-secondary hover:bg-surface-hover hover:text-text-primary",
        danger: "bg-danger font-bold text-danger-foreground hover:bg-danger/90",
        "danger-outline": "border-danger/60 text-danger hover:border-danger hover:bg-danger/8",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4",
        icon: "h-8 w-8 p-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);
Button.displayName = "Button";

export interface IconButtonProps
  extends Omit<ButtonProps, "children" | "aria-label"> {
  label: string;
  icon: React.ReactNode;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, icon, ...props }, ref) => (
    <Button ref={ref} {...props} size="icon" type="button" aria-label={label}>
      {icon}
    </Button>
  ),
);
IconButton.displayName = "IconButton";
