const
	STICKY_HEADER_ID = 'citizen-sticky-header',
	STICKY_HEADER_VISIBLE_CLASS = 'citizen-sticky-header-visible',
	// Set on the slot while a dropdown card is folding, so the clip stays open.
	DROPDOWN_HELD_CLASS = 'citizen-sticky-header--dropdown-held',
	// Fallback for a card that closes without reporting a transition. The floor
	// only — the bar reads the card's real duration on top of it.
	DROPDOWN_HELD_TIMEOUT = 400,
	// Slack after that duration, so the release never lands on the last frame.
	DROPDOWN_HELD_MARGIN = 200,
	// The events `dropdown.js` dismisses a card by, listened for at the window.
	DROPDOWN_DISMISS_EVENTS = [ 'click', 'mousedown', 'touchstart', 'focusin' ],
	// Kept in step with @max-width-breakpoint-tablet, which is core's
	// @min-width-breakpoint-desktop less the 0.02px it reserves for the seam.
	MOBILE_QUERY = '( max-width: 1119.98px )';

const { initDropdown } = require( './dropdown.js' );
const { getLongestTransitionDuration } = require( './transitionDuration.js' );

/**
 * Copies attribute from an element to another.
 *
 * @param {Element} from
 * @param {Element} to
 * @param {string} attribute
 */
function copyAttribute( from, to, attribute ) {
	const fromAttr = from.getAttribute( attribute );
	if ( fromAttr ) {
		to.setAttribute( attribute, fromAttr );
	}
}

/**
 * Copies button attributes from an element to another.
 *
 * @param {Element} from
 * @param {Element} to
 */
function copyButtonAttributes( from, to ) {
	copyAttribute( from, to, 'title' );
	// Copy button labels
	if ( to.lastElementChild && from.lastElementChild ) {
		to.lastElementChild.textContent = from.lastElementChild.textContent || '';
	}
}

/**
 * Prepare the menu dropdown for the sticky header.
 *
 * @param {HTMLElement} menuDropdown
 * @return {HTMLElement}
 */
function prepareMenuDropdown( menuDropdown ) {
	const
		menuDropdownClone = menuDropdown.cloneNode( true ),
		menuDropdownStickyElementsWithIds = menuDropdownClone.querySelectorAll( '[ id ]' ),
		menuDropdownButton = menuDropdownClone.querySelector( '.citizen-dropdown-summary' );

	// The descendant sweep below never matches the clone root — strip its id
	// explicitly or the page ends up with two elements sharing it.
	menuDropdownClone.removeAttribute( 'id' );

	// A clone taken while the original menu is open would be born expanded,
	// and a born-open <details> never fires toggle, so its dismissal
	// listeners would never bind. Always build the clone closed.
	menuDropdownClone.querySelector( '.citizen-dropdown-details' )?.removeAttribute( 'open' );

	menuDropdownStickyElementsWithIds.forEach( ( stickyElement ) => {
		// Set up the click target to keep JS click handlers working (#1100)
		stickyElement.setAttribute( 'data-mw-citizen-click-target', `#${ stickyElement.id } > a` );
		// Remove the id attribute to prevent duplicate ids
		stickyElement.removeAttribute( 'id' );
	} );

	// Sticky header buttons use Codex large size (44px) instead of Citizen's (40px)
	menuDropdownButton.classList.remove( 'citizen-cdx-button--size-large' );
	menuDropdownButton.classList.add( 'cdx-button--size-large' );
	menuDropdownButton.setAttribute( 'tabindex', '-1' );

	// The copied aria-details points at the original card (the clone's own
	// card just lost its id above). The bar is aria-hidden, so drop the
	// dangling reference rather than remapping it.
	menuDropdownButton.removeAttribute( 'aria-details' );

	return menuDropdownClone;
}

/**
 * Manages the sticky header behavior including show/hide,
 * fake button click delegation, and dropdown initialization.
 */
class StickyHeader {
	constructor( { stickyHeaderElement, document, window, requestIdleCallback } ) {
		this.stickyHeaderElement = stickyHeaderElement;
		this.document = document;
		this.window = window;
		this.requestIdleCallback = requestIdleCallback;
		this.dropdownSources = [];
		this.cloneDropdowns = [];
		this.dropdownsBuilt = false;
		this.dropdownsDirty = false;
		this.lastHeight = null;
		this.slot = null;
		this.slotTimer = null;
		this.handleClick = this.handleClick.bind( this );
		this.handleDropdownClick = this.handleDropdownClick.bind( this );
		this.handleDropdownToggle = this.handleDropdownToggle.bind( this );
		this.handleCardTransitionEnd = this.handleCardTransitionEnd.bind( this );
	}

	/**
	 * Update the sticky header height CSS variable, used by other sticky
	 * elements. Root-scoped writes recalc the whole document, so skip
	 * writes when the measured height is unchanged.
	 *
	 * @param {number} value
	 */
	setCSSVariable( value ) {
		if ( value === this.lastHeight ) {
			return;
		}
		this.lastHeight = value;
		this.document.documentElement.style.setProperty( '--height-sticky-header', `${ value }px` );
	}

	/**
	 * Get the target element of a fake button.
	 *
	 * @param {HTMLElement} fakeButton
	 * @return {HTMLElement | null}
	 */
	getClickTarget( fakeButton ) {
		return this.document.querySelector( fakeButton.getAttribute( 'data-mw-citizen-click-target' ) );
	}

	/**
	 * Handle click on a fake button.
	 *
	 * @param {MouseEvent} event
	 */
	handleClick( event ) {
		const fakeButton = event.target.closest( '[data-mw-citizen-click-target]' );
		if ( fakeButton ) {
			const target = this.getClickTarget( fakeButton );
			if ( target !== null ) {
				event.preventDefault();
				event.stopPropagation();
				target.click();
			}
		}
	}

	/**
	 * Unbind event listeners from sticky header.
	 */
	unbind() {
		this.stickyHeaderElement.removeEventListener( 'click', this.handleClick );
	}

	/**
	 * Listen for the presses that dismiss a cloned card, and for the card's own
	 * fold.
	 *
	 * Bound once at init, not from `bind()`: a card is dismissed by pressing
	 * anywhere on the page, which has nothing to do with whether the bar is on
	 * screen. Capturing and on the document, so a press outside the bar reaches
	 * them, and so they run before `dropdown.js` closes the card from its own
	 * window listener (window bubbling comes last).
	 */
	bindDropdownDismissal() {
		DROPDOWN_DISMISS_EVENTS.forEach( ( type ) => {
			this.document.addEventListener( type, this.handleDropdownClick, true );
		} );
		this.document.addEventListener( 'toggle', this.handleDropdownToggle, true );
		this.document.addEventListener( 'transitionend', this.handleCardTransitionEnd, true );
	}

	/**
	 * Hold the slot's clip as a press takes an open dropdown down.
	 *
	 * Listened for on the document: a card is dismissed by pressing anywhere
	 * outside it, and that press never travels through the bar. Doc 8.8.
	 *
	 * @param {MouseEvent|FocusEvent} event
	 */
	handleDropdownClick( event ) {
		if ( !this.document.body.classList.contains( STICKY_HEADER_VISIBLE_CLASS ) ) {
			return;
		}
		const details = this.stickyHeaderElement.querySelectorAll(
			'.citizen-sticky-header-dropdown-container .citizen-dropdown-details'
		);
		if ( !details.length ) {
			return;
		}
		const openDetails = Array.from( details ).find( ( list ) => list.open );
		if ( openDetails ) {
			const summary = openDetails.querySelector( 'summary' );
			if ( summary && summary.contains( event.target ) ) {
				this.holdSlot();
				return;
			}
			// Inside the menu but not on its button: a row, or the card's own
			// space. Both leave the menu alone.
			if ( openDetails.contains( event.target ) ) {
				return;
			}
		}
		// Anywhere else on the page. This runs in the capture phase, so `open` is
		// still set here — `dropdown.js` closes from the window's bubbling
		// listener, which comes last. Holding now therefore lands one step before
		// the card starts to fold. Doc 8.8.
		this.holdSlot();
	}

	/**
	 * Hold the slot's clip when a dropdown closes by any other route.
	 *
	 * `toggle` does not bubble and lands one frame after the state changed, so
	 * this only backs up the press above for closures that bypass it — a
	 * `details.open` write from a gadget, for instance. `beforetoggle` would be
	 * earlier, but Chromium no longer dispatches it here.
	 *
	 * @param {Event & { newState?: string }} event
	 */
	handleDropdownToggle( event ) {
		if (
			( event.newState !== 'closed' && event.newState !== 'open' ) ||
			!this.stickyHeaderElement.contains( event.target )
		) {
			return;
		}
		// Also on `open`: a class, not the `:has( [open] )` selector, has to keep
		// the slot widened — that selector is invalidated a frame late. Doc 8.8.
		this.holdSlot();
	}

	/**
	 * Release the hold when a dropdown card reports the end of its fold.
	 *
	 * @param {TransitionEvent} event
	 */
	handleCardTransitionEnd( event ) {
		if (
			event.propertyName === 'clip-path' &&
			event.target.classList?.contains( 'citizen-menu__card' ) &&
			this.stickyHeaderElement.contains( event.target )
		) {
			this.releaseSlot();
		}
	}

	/**
	 * Open the slot's clip until the closing card has finished folding.
	 */
	holdSlot() {
		// Nothing to hold while the bar is off screen — and an open slot would let
		// the parked bar show below it, since the slot only clips while closed.
		if ( !this.document.body.classList.contains( STICKY_HEADER_VISIBLE_CLASS ) ) {
			return;
		}
		const slot = this.stickyHeaderElement.closest( '.citizen-sticky-header-container' );
		if ( !slot ) {
			return;
		}
		this.slot = slot;
		clearTimeout( this.slotTimer );
		slot.classList.add( DROPDOWN_HELD_CLASS );
		this.slotTimer = this.window.setTimeout( () => this.releaseSlot(), this.getHoldTimeout() );
	}

	/**
	 * How long the slot has to stay open, in milliseconds: the fallback must
	 * outlast the fold, or it clips the card away mid-fold.
	 *
	 * @return {number}
	 */
	getHoldTimeout() {
		const longest = getLongestTransitionDuration(
			this.window,
			this.stickyHeaderElement.querySelector( '.citizen-menu__card' )
		);
		return Math.max( DROPDOWN_HELD_TIMEOUT, longest + DROPDOWN_HELD_MARGIN );
	}

	/**
	 * Hand the clip back to the slot.
	 */
	releaseSlot() {
		clearTimeout( this.slotTimer );
		if ( !this.slot ) {
			return;
		}
		// A card that is still open keeps the slot open too. Its fold reports the
		// end, except when no fold runs at all (no motion, or a clip already at
		// its end) — so keep a timer armed rather than trust the event alone.
		if ( this.stickyHeaderElement?.querySelector( '.citizen-dropdown-details[open]' ) ) {
			this.slotTimer = this.window.setTimeout(
				() => this.releaseSlot(),
				DROPDOWN_HELD_TIMEOUT
			);
			return;
		}
		this.slot.classList.remove( DROPDOWN_HELD_CLASS );
		this.slot = null;
	}

	/**
	 * Bind event listeners to sticky header.
	 */
	bind() {
		this.stickyHeaderElement.addEventListener( 'click', this.handleClick );
	}

	/**
	 * Show the sticky header.
	 */
	show() {
		// Rebuilds only if a menu mutated since the last build;
		// otherwise a boolean check.
		this.ensureDropdowns();
		this.document.body.classList.add( STICKY_HEADER_VISIBLE_CLASS );
		this.setCSSVariable( this.stickyHeaderElement.getBoundingClientRect().height );
		this.bind();
	}

	/**
	 * Hide the sticky header. The height variable stays — visibility is
	 * gated by the body class.
	 */
	hide() {
		// Scrolling away dismisses the cloned menus; closing the <details>
		// unbinds their window listeners via the toggle handler.
		this.cloneDropdowns.forEach( ( dropdown ) => dropdown.dismiss() );
		this.releaseSlot();
		this.document.body.classList.remove( STICKY_HEADER_VISIBLE_CLASS );
		this.unbind();
	}

	/**
	 * Initialize fake buttons in sticky header.
	 */
	initFakeButtons() {
		const fakeButtons = this.stickyHeaderElement.querySelectorAll( '.cdx-button[data-mw-citizen-click-target]' );

		fakeButtons.forEach( ( fakeButton ) => {
			const target = this.getClickTarget( fakeButton );

			if ( !target ) {
				fakeButton.remove();
				return;
			}

			copyButtonAttributes( target, fakeButton );
			fakeButton.classList.add( 'citizen-sticky-header-fake-button' );
		} );
	}

	/**
	 * Update edit icon if visual editor is not present.
	 */
	updateEditIcon() {
		// If the visual editor is not present, the source editor becomes the primary
		// edit button and should use the 'edit' icon instead of the 'wikiText' icon.
		const sourceEditButton = this.document.getElementById( 'ca-edit-sticky-header' );
		const visualEditButton = this.document.getElementById( 'ca-ve-edit-sticky-header' );

		if ( sourceEditButton && !visualEditButton ) {
			const icon = sourceEditButton.querySelector( '.citizen-ui-icon' );
			if ( icon ) {
				icon.classList.remove( 'mw-ui-icon-wikimedia-wikiText' );
				icon.classList.add( 'mw-ui-icon-wikimedia-edit' );
			}
		}
	}

	/**
	 * Follow the page's bookmark.
	 *
	 * It is the one fake button whose source moves: saving swaps the page's
	 * outline icon for a filled one and rewrites its tooltip. ReadingLists
	 * announces each change on `readingLists.bookmark.edit`, so the bar
	 * re-reads the source there instead of keeping the copy
	 * `initFakeButtons` took once at init. No bookmark on the page means this
	 * button was already dropped, and nothing here has a source to follow.
	 */
	syncBookmark() {
		const button = this.document.getElementById( 'ca-bookmark-sticky-header' );
		const source = this.document.querySelector( '#ca-bookmark > a' );
		if ( !button || !source ) {
			return;
		}
		const icon = button.querySelector( '.citizen-ui-icon' );
		const follow = () => {
			const saved = source.dataset.mwSaved === '1';
			copyButtonAttributes( source, button );
			[ [ 'bookmark', saved ], [ 'bookmarkOutline', !saved ] ].forEach( ( [ name, on ] ) => {
				icon?.classList.toggle( `mw-ui-icon-${ name }`, on );
				icon?.classList.toggle( `mw-ui-icon-wikimedia-${ name }`, on );
			} );
		};
		follow();
		this.window.mw?.hook( 'readingLists.bookmark.edit' ).add( follow );
	}

	/**
	 * Register the page-tools dropdowns to be mirrored into the sticky header.
	 *
	 * Cloning is deferred: a MutationObserver marks the mirror dirty when a
	 * gadget mutates an original, and ensureDropdowns() builds at idle; dirty
	 * rebuilds happen on the next show() — after gadgets have loaded, off the
	 * scroll path.
	 */
	initDropdowns() {
		const sources = [
			[ 'citizen-page-more-dropdown', 'citizen-sticky-header-more' ],
			[ 'citizen-page-languages-dropdown', 'citizen-sticky-header-languages' ]
		];

		const menuObserver = new this.window.MutationObserver( ( records ) => {
			// The original's own open/close is not a content change — clones are
			// always built closed, so rebuilding over it would be pure waste.
			const isMeaningful = records.some( ( record ) => !(
				record.type === 'attributes' &&
				record.attributeName === 'open' &&
				record.target.classList.contains( 'citizen-dropdown-details' )
			) );
			if ( isMeaningful ) {
				this.dropdownsDirty = true;
			}
		} );

		sources.forEach( ( [ originalId, containerId ] ) => {
			const original = this.document.getElementById( originalId );
			const container = this.document.getElementById( containerId );
			if ( !original || !container ) {
				return;
			}
			this.dropdownSources.push( { original, container } );
			menuObserver.observe( original, {
				childList: true,
				subtree: true,
				attributes: true,
				characterData: true
			} );
		} );

		if ( this.dropdownSources.length > 0 ) {
			// Prebuild off the critical path so the first show() finds the
			// clones ready instead of paying for them mid-scroll. If a lazy
			// build already happened by the time idle fires, leave dirty
			// rebuilds to show() rather than snapping an in-use clone shut.
			this.requestIdleCallback( () => {
				if ( !this.dropdownsBuilt ) {
					this.ensureDropdowns();
				}
			} );
		}
	}

	/**
	 * Build the cloned dropdowns if missing or stale.
	 * A boolean check when the existing clones are current.
	 */
	ensureDropdowns() {
		if ( this.dropdownsBuilt && !this.dropdownsDirty ) {
			return;
		}

		this.dropdownsBuilt = true;
		this.dropdownsDirty = false;

		if ( this.dropdownSources.length === 0 ) {
			return;
		}

		const isPointerDevice = this.window.matchMedia( '(hover: hover) and (pointer: fine)' ).matches;

		this.cloneDropdowns.forEach( ( dropdown ) => dropdown.destroy() );
		this.cloneDropdowns = [];

		this.dropdownSources.forEach( ( { original, container } ) => {
			container.replaceChildren();
			const clone = prepareMenuDropdown( original );
			container.appendChild( clone );
			const dropdown = initDropdown( clone, {
				window: this.window,
				document: this.document,
				isPointerDevice
			} );
			if ( dropdown ) {
				this.cloneDropdowns.push( dropdown );
			}
		} );
	}

	/**
	 * Initialize sticky header.
	 */
	init() {
		this.initFakeButtons();
		this.updateEditIcon();
		this.syncBookmark();
		this.initDropdowns();
		this.bindDropdownDismissal();
		// Pre-measure at idle: the hidden bar is laid out and measurable,
		// and the tree-wide recalc of the first variable write happens off
		// the scroll path.
		this.requestIdleCallback( () => {
			this.setCSSVariable( this.stickyHeaderElement.getBoundingClientRect().height );
		} );
	}
}

module.exports = {
	MOBILE_QUERY,
	STICKY_HEADER_ID,
	STICKY_HEADER_VISIBLE_CLASS,
	StickyHeader
};
