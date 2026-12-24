import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-sm font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 select-none",
  {
    variants: {
      variant: {
        // 不能点的时候换成灰底，不用淡紫色：淡紫色看着像另一种能点的按钮。
        primary: "bg-primary-solid text-primary-foreground hover:bg-primary-deep dark:hover:bg-primary-solid/85 disabled:bg-text-primary/[0.07] disabled:text-text-muted disabled:opacity-100 dark:disabled:bg-text-primary/10 forced-colors:border",
        outline: "bg-text-primary/[0.07] text-text-primary hover:bg-text-primary/[0.12] dark:bg-text-primary/10 dark:hover:bg-text-primary/[0.16] forced-colors:border",
        ghost: "text-text-secondary hover:bg-text-primary/[0.07] hover:text-text-primary",
        danger: "bg-danger text-danger-foreground hover:bg-danger/90 forced-colors:border",
        "danger-outline": "bg-danger/10 text-danger hover:bg-danger/[0.16] dark:bg-danger/[0.18] dark:hover:bg-danger/25 forced-colors:border",
      },
      size: {
        sm: "h-8 px-3.5 text-xs",
        md: "h-9 px-5",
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
