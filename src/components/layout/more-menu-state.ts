// Pure state machine for the «المزيد» dropdown (phase 4).
//
// Hover and click used to share one boolean: hovering opened the menu and
// the first click then closed it, so a desktop visitor who hovered and
// clicked (the natural gesture) got a closed menu. Hover-open and
// click-pinned are now separate: the first click on a hover-open menu
// pins it open, the second click closes it, mouse-leave closes only an
// unpinned menu, and touch/keyboard (no hover) opens on the first click.

export type MoreMenuState = {
    hoverOpen: boolean;
    pinnedOpen: boolean;
};

export const moreMenuClosed: MoreMenuState = { hoverOpen: false, pinnedOpen: false };

export function isMoreMenuOpen(state: MoreMenuState): boolean {
    return state.hoverOpen || state.pinnedOpen;
}

export function moreMenuHoverEnter(state: MoreMenuState, hoverCapable: boolean): MoreMenuState {
    return hoverCapable ? { ...state, hoverOpen: true } : state;
}

export function moreMenuHoverLeave(state: MoreMenuState): MoreMenuState {
    return { ...state, hoverOpen: false };
}

export function moreMenuToggleClick(state: MoreMenuState): MoreMenuState {
    if (state.pinnedOpen) return moreMenuClosed;
    // Open by hover only: pin it. Closed (touch/keyboard): open pinned.
    return { hoverOpen: state.hoverOpen, pinnedOpen: true };
}

export function moreMenuClose(): MoreMenuState {
    return moreMenuClosed;
}

/**
 * The focus trap applies only when the menu was opened by click/keyboard
 * (pinned) or focus is already inside it — never for a mere hover, which
 * would hijack Tab from a visitor just passing the mouse over.
 */
export function moreMenuTrapActive(state: MoreMenuState, focusInside: boolean): boolean {
    return isMoreMenuOpen(state) && (state.pinnedOpen || focusInside);
}
