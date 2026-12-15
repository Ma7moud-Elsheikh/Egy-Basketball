"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type TabItem = {
    id: string;
    label: string;
    /** Content of the panel. It can be rendered on the server and passed down. */
    content: ReactNode;
};

type TabsProps = {
    tabs: readonly TabItem[];
    /** Accessible name of the tab list, for example "مجموعات الترتيب". */
    label: string;
    defaultTabId?: string;
    className?: string;
};

// Accessible tabs: roving tabindex, arrow-key navigation and proper ARIA roles.
// All panels stay in the page (the inactive ones are hidden), so switching is instant.
export function Tabs({ tabs, label, defaultTabId, className = "" }: TabsProps) {
    const baseId = useId();
    const [selectedId, setSelectedId] = useState(defaultTabId ?? tabs[0]?.id);
    const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

    if (tabs.length === 0) return null;

    const selected = tabs.find((tab) => tab.id === selectedId) ?? tabs[0];

    function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
        let nextIndex: number;

        switch (event.key) {
            // The site is right to left, so the tab on the visual left is the NEXT one.
            case "ArrowLeft":
                nextIndex = (index + 1) % tabs.length;
                break;
            case "ArrowRight":
                nextIndex = (index - 1 + tabs.length) % tabs.length;
                break;
            case "Home":
                nextIndex = 0;
                break;
            case "End":
                nextIndex = tabs.length - 1;
                break;
            default:
                return;
        }

        event.preventDefault();
        setSelectedId(tabs[nextIndex].id);
        tabRefs.current[nextIndex]?.focus();
    }

    return (
        <div className={className}>
            <div role="tablist" aria-label={label} className="flex gap-2 overflow-x-auto pb-1">
                {tabs.map((tab, index) => {
                    const isSelected = tab.id === selected.id;

                    return (
                        <button
                            key={tab.id}
                            ref={(element) => {
                                tabRefs.current[index] = element;
                            }}
                            type="button"
                            role="tab"
                            id={`${baseId}-tab-${tab.id}`}
                            aria-selected={isSelected}
                            aria-controls={`${baseId}-panel-${tab.id}`}
                            tabIndex={isSelected ? 0 : -1}
                            onClick={() => setSelectedId(tab.id)}
                            onKeyDown={(event) => handleKeyDown(event, index)}
                            className={`min-h-11 shrink-0 whitespace-nowrap rounded-chip px-4 font-medium transition-colors ${
                                isSelected
                                    ? "bg-brand text-navy-900"
                                    : "bg-white/10 text-ink hover:bg-white/15"
                            }`}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {tabs.map((tab) => (
                <div
                    key={tab.id}
                    role="tabpanel"
                    id={`${baseId}-panel-${tab.id}`}
                    aria-labelledby={`${baseId}-tab-${tab.id}`}
                    hidden={tab.id !== selected.id}
                    className="mt-4"
                >
                    {tab.content}
                </div>
            ))}
        </div>
    );
}
