import { ButtonHTMLAttributes, forwardRef } from "react";
import "./Button.css";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "quiet" | "danger" | "icon";
export type ButtonSize = "small" | "medium";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize };

export const Button = forwardRef<HTMLButtonElement, Props>(function Button({ variant = "secondary", size = "medium", className = "", type = "button", ...props }, ref) {
  return <button ref={ref} type={type} className={`ui-button ui-button-${variant} ui-button-${size} ${className}`.trim()} {...props} />;
});
