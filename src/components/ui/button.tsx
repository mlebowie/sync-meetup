import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium ring-offset-background transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover shadow-button active:scale-[0.98]",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive-hover",
        outline: "border border-foreground/30 bg-transparent text-foreground hover:bg-foreground/10",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
        ghost: "hover:bg-foreground/5 hover:text-foreground",
        link: "text-primary-text underline-offset-4 hover:underline",
        // Main CTA on landing/auth screens: same ruby fill as `default`.
        hero: "bg-primary text-primary-foreground hover:bg-primary-hover active:scale-[0.98]",
        // On the dark hero photo only, where the deeper ruby would sink in.
        heroPhoto: "bg-ruby-bright text-primary-foreground hover:bg-ruby-bright-hover active:scale-[0.98]",
        accent: "gradient-accent text-accent-foreground hover:opacity-90 active:scale-[0.98]",
        attend: "bg-foreground text-background hover:bg-foreground/90 active:scale-[0.98]",
        tag: "bg-muted text-muted-foreground hover:bg-primary/20 hover:text-foreground font-normal",
        tagActive: "bg-foreground text-background font-normal",
      },
      size: {
        default: "h-9 px-4 text-sm",
        sm: "h-8 px-3 text-xs",
        lg: "h-10 px-5 text-sm",
        xl: "h-11 px-6 text-sm",
        icon: "h-9 w-9",
        tag: "h-7 px-3 text-xs",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
