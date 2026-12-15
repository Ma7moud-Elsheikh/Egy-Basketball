import type { ElementType, ReactNode } from "react";

type CardProps = {
    /** "glass" blurs what is behind it (use sparingly). "solid" is cheaper and fits long lists and tables. */
    variant?: "glass" | "solid";
    /** HTML element to render. Defaults to a div. */
    as?: ElementType;
    /** Optional ARIA role, for example "alert". */
    role?: string;
    className?: string;
    /** Optional: an empty card is used as a loading placeholder. */
    children?: ReactNode;
};

export function Card({
    variant = "glass",
    as: Tag = "div",
    role,
    className = "",
    children,
}: CardProps) {
    const surface = variant === "glass" ? "glass" : "surface-solid";

    return (
        <Tag role={role} className={`${surface} rounded-card ${className}`}>
            {children}
        </Tag>
    );
}
