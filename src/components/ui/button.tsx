import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "md" | "lg";

const baseClasses =
    "inline-flex items-center justify-center gap-2 rounded-chip font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";

const variantClasses: Record<ButtonVariant, string> = {
    // Dark navy text on orange keeps the contrast ratio above 4.5:1
    primary: "bg-brand text-navy-900 hover:bg-brand-hover",
    secondary: "border border-white/15 bg-white/10 text-ink hover:bg-white/15",
    ghost: "text-ink hover:bg-white/10",
};

// Both sizes keep a touch target of at least 44px.
const sizeClasses: Record<ButtonSize, string> = {
    md: "min-h-11 px-5 text-base",
    lg: "min-h-12 px-7 text-lg",
};

/** Class names of a button, for custom elements that must look like one. */
export function buttonClasses(
    variant: ButtonVariant = "primary",
    size: ButtonSize = "md",
    className = "",
): string {
    return `${baseClasses} ${variantClasses[variant]} ${sizeClasses[size]} ${className}`;
}

type CommonProps = {
    variant?: ButtonVariant;
    size?: ButtonSize;
    className?: string;
    children: ReactNode;
};

type ButtonElementProps = CommonProps &
    Omit<ComponentProps<"button">, keyof CommonProps> & { href?: undefined };

// Internal links only. External links should use a plain <a> with rel="noopener noreferrer".
type LinkElementProps = CommonProps &
    Omit<ComponentProps<typeof Link>, keyof CommonProps | "href"> & { href: string };

export type ButtonProps = ButtonElementProps | LinkElementProps;

// Renders a <Link> when `href` is given, otherwise a <button>.
export function Button(props: ButtonProps) {
    if (props.href !== undefined) {
        const { variant, size, className, children, ...linkProps } = props;
        return (
            <Link {...linkProps} className={buttonClasses(variant, size, className)}>
                {children}
            </Link>
        );
    }

    const { variant, size, className, children, ...buttonProps } = props;
    return (
        <button type="button" {...buttonProps} className={buttonClasses(variant, size, className)}>
            {children}
        </button>
    );
}
