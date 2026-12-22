import type { ReactNode } from "react";

// Small inline SVG icons. They inherit the text color through `currentColor`
// and are hidden from screen readers (the parent control provides the label).

type IconProps = { className?: string };

function Svg({
    className,
    viewBox,
    children,
}: IconProps & { viewBox: string; children: ReactNode }) {
    return (
        <svg
            viewBox={viewBox}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
            className={className}
        >
            {children}
        </svg>
    );
}

// Placeholder logo mark. Replace it when the client's logo file is available.
export function BasketballIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 32 32" className={className}>
            <circle cx="16" cy="16" r="13" />
            <path d="M16 3v26M3 16h26" />
            <path d="M6.2 6.2c4.2 3.2 6.8 6.1 6.8 9.8s-2.6 6.6-6.8 9.8" />
            <path d="M25.8 6.2c-4.2 3.2-6.8 6.1-6.8 9.8s2.6 6.6 6.8 9.8" />
        </Svg>
    );
}

export function MenuIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M4 7h16M4 12h16M4 17h16" />
        </Svg>
    );
}

export function CloseIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M6 6l12 12M18 6L6 18" />
        </Svg>
    );
}

// Search magnifier
export function SearchIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
        </Svg>
    );
}

// Points left, which is the "forward" direction in right-to-left layouts.
export function ArrowLeftIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M19 12H5M11 6l-6 6 6 6" />
        </Svg>
    );
}

// Accordion indicator
export function ChevronDownIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M6 9l6 6 6-6" />
        </Svg>
    );
}

// Team placeholder
export function ShieldIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
        </Svg>
    );
}

// News placeholder
export function NewspaperIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M5 5h12a1 1 0 0 1 1 1v12a2 2 0 0 0 2 2H7a2 2 0 0 1-2-2V5z" />
            <path d="M18 9h3v9a2 2 0 0 1-2 2" />
            <path d="M8 9h6M8 13h6M8 16h4" />
        </Svg>
    );
}

// Generic image placeholder
export function ImageIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <circle cx="9" cy="10" r="1.5" />
            <path d="M21 16l-5-5-8 8" />
        </Svg>
    );
}

// Empty state
export function InboxIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M4 13l2-7h12l2 7" />
            <path d="M4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5h-5l-1 2h-4l-1-2H4z" />
        </Svg>
    );
}

// Error state
export function AlertIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M12 4l9 16H3L12 4z" />
            <path d="M12 10v4M12 17.5v.01" />
        </Svg>
    );
}

// Venue location
export function PinIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11z" />
            <circle cx="12" cy="10" r="2.5" />
        </Svg>
    );
}

// Coaches
export function WhistleIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <circle cx="8" cy="15" r="5" />
            <path d="M12 11l9-3v5h-8" />
            <path d="M8 15v.01" />
        </Svg>
    );
}

// Players
export function UserIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <circle cx="12" cy="8" r="4" />
            <path d="M4 20c0-4 3.6-6 8-6s8 2 8 6" />
        </Svg>
    );
}

// Teams
export function UsersIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <circle cx="9" cy="9" r="3" />
            <path d="M3 19c0-3.3 2.7-5 6-5s6 1.7 6 5" />
            <circle cx="17" cy="8" r="2.5" />
            <path d="M16 14c3 0 5 1.5 5 4" />
        </Svg>
    );
}

// Competitions
export function TrophyIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M8 4h8v5a4 4 0 0 1-8 0V4z" />
            <path d="M8 6H5v2a3 3 0 0 0 3 3M16 6h3v2a3 3 0 0 1-3 3" />
            <path d="M12 13v4M9 20h6M10 17h4" />
        </Svg>
    );
}

// Matches
export function CalendarIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <rect x="4" y="5" width="16" height="15" rx="2" />
            <path d="M4 10h16M9 3v4M15 3v4" />
        </Svg>
    );
}

// Contact: email
export function MailIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M3 7l9 6 9-6" />
        </Svg>
    );
}

// Contact: phone
export function PhoneIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
        </Svg>
    );
}

// Contact: chat (used for WhatsApp)
export function ChatIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M4 5h16v11H9l-5 4V5z" />
        </Svg>
    );
}

// Follow star. `filled` renders a solid star for followed teams/clubs.
export function StarIcon({ className, filled = false }: IconProps & { filled?: boolean }) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill={filled ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
            className={className}
        >
            <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />
        </svg>
    );
}

// Share: arrow leaving a box.
export function ShareIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M12 15V4m0 0L8.5 7.5M12 4l3.5 3.5" />
            <path d="M5 13v6a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6" />
        </Svg>
    );
}

// Edit: pencil.
export function PencilIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1 1-4Z" />
            <path d="m14.5 6.5 3 3" />
        </Svg>
    );
}

// Delete: trash can.
export function TrashIcon({ className }: IconProps) {
    return (
        <Svg viewBox="0 0 24 24" className={className}>
            <path d="M4 7h16M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2" />
            <path d="M6.5 7 7.4 19a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
            <path d="M10 11v6M14 11v6" />
        </Svg>
    );
}
