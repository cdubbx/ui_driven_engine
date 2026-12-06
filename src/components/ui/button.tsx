import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx } from "clsx";

const buttonVariants = cva("ui-button", {
  variants: { variant: { default: "ui-primary", outline: "ui-outline", ghost: "ui-ghost" } },
  defaultVariants: { variant: "default" },
});

export function Button({ className, variant, asChild, ...props }:
  React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component type={asChild ? undefined : "button"} className={clsx(buttonVariants({ variant }), className)} {...props} />;
}
