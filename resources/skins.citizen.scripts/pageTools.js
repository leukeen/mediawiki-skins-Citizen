const
	MOBILE_QUERY = '( max-width: 1119.98px )',
	// 语言行只在手机上画得出来：Pagetools.less 把它的 display 开在 mobile
	// 断点（Codex 的 tablet 起点 640，减 0.02）。JS 这边必须拿同一个值，
	// 否则平板（641–1119.98）会把按钮的卡片搬进一条不渲染的行，点了开空壳。
	LANGUAGES_QUERY = '( max-width: 639.98px )',
	BAR_SELECTOR = '.citizen-page-actions',
	CARD_SELECTOR = '#citizen-page-actions-more__card .citizen-menu__card-content',
	VIEWS_ID = 'p-views',
	ASSOCIATED_ID = 'p-associated-pages',
	LIST_SELECTOR = '.citizen-menu__content-list',
	// The actions worth a permanent slot. Both edit ids can be present; the
	// merged-button rule in Pagetools.less decides which of them is drawn.
	// The reading-list bookmark rides along so saving stays one tap away on
	// phones instead of moving into the overflow card. So does the read tab:
	// outside the reader it is the way out of whatever is on screen — an
	// editor, a diff, an old revision — and a way out filed under the overflow
	// card is a dead end. While it is the view being read, Menu.less hides it.
	// Visibility is CSS's call; this list only decides the slot.
	KEEP_SELECTOR = '#ca-ve-edit, #ca-edit, #ca-view, #ca-bookmark',
	// What MenuItemDecorator::addButtonClassesToMenuItems adds. A list, not a
	// prefix match, so nothing else can be taken by mistake.
	BUTTON_CLASSES = [
		'citizen-cdx-button--size-large',
		'cdx-button',
		'cdx-button--fake-button',
		'cdx-button--fake-button--enabled',
		'cdx-button--weight-quiet'
	],
	// The phones-only way into the languages menu, filed among the views.
	LANGUAGES_ITEM_CLASS = 'citizen-menu__languages',
	// Where that row's menu comes from: the portlet's own card, moved in rather
	// than copied. Written structurally so it needs no class of its own and no
	// id — the same lookup works in a test fixture and on a wiki whose portlet
	// markup a gadget has rewritten.
	LANGUAGES_CARD_SELECTOR = '.citizen-page-languages .citizen-menu__card',
	// Worn by the bar's own languages portlet while the row above stands in for
	// it. Pagetools.less draws nothing for it otherwise.
	LANGUAGES_COLLAPSED_CLASS = 'citizen-page-languages--collapsed',
	// The one header position whose bar cannot hold the languages button. Only
	// under it does the row above have a job; both this script and Pagetools.less
	// key off the same class, so the swap exists in exactly one layout.
	// LFCWiki: top is the base state, so this is the opt-out class instead.
	MOBILE_BOTTOM_CLASS = 'citizen-header-position-mobile-bottom',
	// Fallback for a card that closes without reporting its fold. The floor
	// only — the card's own duration is read on top of it, so a slowed-down fold
	// is not cut short (the card would drop to its header height mid-fold).
	CLOSE_AFTER_FOLD_TIMEOUT = 300,
	// Slack after that duration, so the release never lands on the last frame.
	CLOSE_AFTER_FOLD_MARGIN = 200;

const { getLongestTransitionDuration } = require( './transitionDuration.js' );

/**
 * Below tablet the page-actions bar is reduced to the one action worth a
 * permanent slot plus the way to everything else, and the menus it drops are
 * relocated into the overflow card so nothing becomes unreachable.
 *
 * The nodes are moved rather than copied. A copy would duplicate every id in
 * the menu, and `mw.util.addPortletLink( 'p-views', … )` would keep targeting
 * the original — so a gadget's tab would land in whichever of the two the
 * skin happened not to be showing. Moving keeps one DOM and one target.
 *
 * Nothing here runs without script, which is the intended fallback: the bar
 * stays as it renders, and the label fix already makes that legible.
 */
class PageTools {
	constructor( { document, window } ) {
		this.document = document;
		this.window = window;
		/** @type {{node: Element, parent: Element, next: Node|null}[]} */
		this.moves = [];
		/** @type {WeakMap<Element, string[]>} */
		this.buttonChrome = new WeakMap();
		this.shell = null;
		this.isCollapsed = false;
		this.sync = this.sync.bind( this );
		this.handleLanguagesDismiss = this.handleLanguagesDismiss.bind( this );
		this.handleDropdownToggle = this.handleDropdownToggle.bind( this );
	}

	/**
	 * The narrow-viewport media query, or null where matchMedia is unavailable.
	 *
	 * @return {MediaQueryList|null}
	 */
	getMobileQuery() {
		return typeof this.window.matchMedia === 'function' ?
			this.window.matchMedia( MOBILE_QUERY ) :
			null;
	}

	/**
	 * The breakpoint the languages row is actually drawn at, or null where
	 * matchMedia is unavailable.
	 *
	 * Narrower than the bar's own query on purpose: the bar collapses at
	 * tablet, the row only exists on phones. Anything in between keeps the
	 * button on the bar, card and all.
	 *
	 * @return {MediaQueryList|null}
	 */
	getLanguagesQuery() {
		return typeof this.window.matchMedia === 'function' ?
			this.window.matchMedia( LANGUAGES_QUERY ) :
			null;
	}

	/**
	 * Move a node, remembering where it came from so it can go back. A node
	 * with no parent cannot be put back, so it is not moved either.
	 *
	 * @param {Element} node
	 * @param {Element} parent
	 * @param {Node|null} before
	 */
	moveNode( node, parent, before ) {
		const origin = node.parentElement;
		if ( !origin ) {
			return;
		}
		this.moves.push( { node, parent: origin, next: node.nextSibling } );
		parent.insertBefore( node, before );
	}

	/**
	 * In the bar these links are buttons; in the card they are rows, and
	 * Codex's button styles would set them apart from every row beside them.
	 *
	 * @param {Element} scope
	 */
	undress( scope ) {
		scope.querySelectorAll( 'a' ).forEach( ( link ) => {
			const worn = BUTTON_CLASSES.filter( ( name ) => link.classList.contains( name ) );
			if ( worn.length > 0 ) {
				this.buttonChrome.set( link, worn );
				link.classList.remove( ...worn );
			}
		} );
	}

	/**
	 * Put it back on the way out.
	 *
	 * @param {Element} scope
	 */
	dress( scope ) {
		scope.querySelectorAll( 'a' ).forEach( ( link ) => {
			const worn = this.buttonChrome.get( link );
			if ( worn ) {
				link.classList.add( ...worn );
				this.buttonChrome.delete( link );
			}
		} );
	}

	/**
	 * An empty copy of a portlet's chrome — heading and list, no items and no
	 * id, since the original keeps both.
	 *
	 * @param {Element} portlet
	 * @return {Element}
	 */
	buildShell( portlet ) {
		const shell = this.document.createElement( 'nav' );
		shell.className = portlet.className;
		const label = portlet.getAttribute( 'aria-label' );
		if ( label ) {
			shell.setAttribute( 'aria-label', label );
		}
		const heading = portlet.querySelector( '.citizen-menu__heading' );
		if ( heading ) {
			shell.appendChild( heading.cloneNode( true ) );
		}
		const content = this.document.createElement( 'div' );
		content.className = 'citizen-menu__content';
		const list = this.document.createElement( 'ul' );
		list.className = 'citizen-menu__content-list';
		content.appendChild( list );
		shell.appendChild( content );
		return shell;
	}

	/**
	 * The card's list for the views that no longer fit in the bar, built on
	 * first use — a page whose only view is the editor never needs one.
	 *
	 * @return {Element|null}
	 */
	ensureShell() {
		if ( this.shell ) {
			return this.shell.querySelector( LIST_SELECTOR );
		}
		const views = this.document.getElementById( VIEWS_ID );
		const card = this.document.querySelector( CARD_SELECTOR );
		if ( !views || !card ) {
			return null;
		}
		this.shell = this.buildShell( views );
		card.insertBefore( this.shell, card.firstChild );
		return this.shell.querySelector( LIST_SELECTOR );
	}

	collapse() {
		if ( this.isCollapsed ) {
			return;
		}
		const
			bar = this.document.querySelector( BAR_SELECTOR ),
			card = this.document.querySelector( CARD_SELECTOR );
		// No card means no sink, and the bar is then the only place these menus
		// exist. Leaving it whole is the right failure: it is the bar this
		// change replaces, not a broken one, and nothing is unreachable.
		if ( !bar || !card ) {
			return;
		}
		this.isCollapsed = true;

		// Rendered inside the tabs strip, but directly in the bar in markup a
		// full-page cache kept from before the strip existed.
		const associated = this.document.getElementById( ASSOCIATED_ID );
		if ( associated && bar.contains( associated ) && !card.contains( associated ) ) {
			this.moveNode( associated, card, card.firstChild );
			this.undress( associated );
		}

		const views = this.document.getElementById( VIEWS_ID );
		const list = views && views.querySelector( LIST_SELECTOR );
		if ( !list ) {
			return;
		}
		// Read the whole list before moving any of it: children is live.
		const spare = Array.from( list.children )
			.filter( ( item ) => !item.matches( KEEP_SELECTOR ) );
		// The selected view is hidden by CSS, so a card section holding nothing
		// else would be a heading with no visible items under it.
		if ( spare.every( ( item ) => item.classList.contains( 'selected' ) ) ) {
			return;
		}
		spare.forEach( ( item ) => this.adopt( item ) );

		// The languages button has no card of its own to move into — its menu is
		// what the row in that list opens — so the bar simply stops drawing it.
		// Sinking it here rather than in a stylesheet is what makes the swap
		// visible, the same way the views are seen leaving the bar, and it rides
		// the one switch restore() already owns.
		// But only if the row is really drawn, menu and all: the portlet's menu is
		// not a card on every wiki, and the row only renders on phones. A bar
		// button that goes away without a stand-in — or whose card is filed into a
		// row nobody can see, which is the tablet case — would leave that width
		// with no way into the languages at all.
		this.syncLanguages();
	}

	/**
	 * Send one view into the card.
	 *
	 * @param {Element} item
	 */
	adopt( item ) {
		const target = this.ensureShell();
		if ( target ) {
			this.moveNode( item, target, null );
			this.undress( item );
		}
	}

	restore() {
		if ( !this.isCollapsed ) {
			return;
		}
		this.isCollapsed = false;
		// The bar draws its own languages button again, and the row that stood
		// in for it goes back to being hidden here.
		this.document
			.querySelectorAll( `.${ LANGUAGES_COLLAPSED_CLASS }` )
			.forEach( ( portlet ) => {
				portlet.classList.remove( LANGUAGES_COLLAPSED_CLASS );
			} );
		// Reverse order, so each node's remembered next sibling is back in
		// place before it is reinserted.
		this.moves.reverse().forEach( ( { node, parent, next } ) => {
			this.dress( node );
			parent.insertBefore( node, next );
		} );
		this.moves = [];
		if ( this.shell ) {
			this.shell.remove();
			this.shell = null;
		}
	}

	sync() {
		const query = this.getMobileQuery();
		if ( query && query.matches ) {
			this.collapse();
		} else {
			this.restore();
		}
		// 行自己的断点比栏窄一档：平板与手机横屏都不画它，卡得留在按钮下面。
		// 这一步幂等，重复调用不会把已经归位的卡再搬一次。
		this.syncLanguages();
	}

	/**
	 * File the languages entry among the views, ahead of history.
	 *
	 * On phones the bar cannot hold the languages button, but its menu still
	 * has to be reachable, so the button itself stays put and is only made
	 * invisible (Pagetools.less). This row is the way in instead.
	 *
	 * It goes into the views list rather than the card directly: the collapse
	 * moves that whole list into the card in order, so the row lands under
	 * 「查看」、just above history without any second rule; wide screens move it
	 * back and CSS keeps it hidden there.
	 *
	 * The row is a dropdown of its own, so its menu opens under the row the
	 * same way the button opens it under itself, instead of folding away the
	 * card it sits in. That menu is the button's own card, moved in rather
	 * than copied — see adoptLanguagesCard().
	 *
	 * The summary is built here rather than reused, and that is the one part
	 * that cannot be shared: the bar's own carries ULS's click handler on the
	 * node, the language-count badge in its ::after, and the icon-only class
	 * that hides its label. None of those come off by renaming a class, and a
	 * click that opens the ULS panel on top of this row's own dropdown is not
	 * something a stylesheet can fix. The label and the icon are read off it,
	 * because asking mw.message() for the label comes back empty: that message
	 * never reaches script.
	 */
	ensureLanguagesItem() {
		// Only the sticky-bar layout takes the languages button off the bar. In
		// every other header position the button stays where it is, so this row
		// would be a second way into the same menu, sitting right above the first.
		if (
			this.document.documentElement.classList.contains(
				MOBILE_BOTTOM_CLASS
			)
		) {
			return;
		}
		const button = this.document.querySelector(
			'.citizen-page-languages .citizen-dropdown-summary'
		);
		const views = this.document.getElementById( VIEWS_ID );
		const list = views && views.querySelector( LIST_SELECTOR );
		if ( !button || !list || list.querySelector( `.${ LANGUAGES_ITEM_CLASS }` ) ) {
			return;
		}
		const container = button.closest( '.citizen-page-languages' );
		const card = container && container.querySelector( '.citizen-menu__card' );
		if ( !card ) {
			return;
		}
		const item = this.document.createElement( 'li' );
		item.className = `mw-list-item citizen-dropdown ${ LANGUAGES_ITEM_CLASS }`;

		const details = this.document.createElement( 'details' );
		details.className = 'citizen-dropdown-details';
		const summary = this.document.createElement( 'summary' );
		// Not `.citizen-dropdown-summary`: that class is the icon-only button,
		// and it hides every text span inside its label.
		summary.className = 'citizen-menu__languages-toggle';
		const icon = button.querySelector( '.citizen-ui-icon' );
		if ( icon ) {
			summary.appendChild( icon.cloneNode( true ) );
		}
		const label = this.document.createElement( 'span' );
		label.textContent = button.textContent.trim();
		summary.appendChild( label );
		details.appendChild( summary );

		// The card keeps its heading: it names what the rows below are, and
		// because the card is moved whole, any grouping the button's own menu
		// grows later arrives with it instead of running into these rows.
		item.append( details );
		// First in the group. The bar draws the languages button ahead of the
		// whole tabs strip, so in the card it takes the top of the "views"
		// section rather than a slot picked by any one neighbour; an empty list
		// appends, which is the same place.
		list.insertBefore( item, list.firstElementChild );

		// 卡归谁不在这里定：此刻行还在 #p-views 里、还没被折叠搬进卡片，
		// 也就还没画出来，搬卡与否只能等 layout 落定后再判。init() 紧接着的
		// sync() 会跑 syncLanguages()，由它按「行有没有画出来」决定去向。
	}

	/**
	 * Move the portlet's own menu into the row, once.
	 *
	 * Moved, not copied, for the reason the class header gives for the views: a
	 * copy duplicates `citizen-languages__card`, the bar's summary keeps
	 * pointing `aria-details` at the one the skin is not showing, and ULS keeps
	 * rewriting that one. One DOM, one target — and the row's own dropdown then
	 * holds the same links the button does, not a second copy that a new
	 * language variant would have to be applied to twice.
	 *
	 * moveNode() remembers where the card came from, so restore() hands it back
	 * with everything else it moved. The row is left standing when the card
	 * leaves: hidden on a wide screen, and the next collapse fills it again.
	 *
	 * @return {boolean} Whether the row now holds the menu.
	 */
	adoptLanguagesCard() {
		const row = this.document.querySelector( `.${ LANGUAGES_ITEM_CLASS }` );
		if ( !row ) {
			return false;
		}
		// 行只在手机上画得出来。平板把按钮留在栏上，卡搬进一条 display: none
		// 的行只剩空壳：按钮点开，卡在看不见的地方，语言就再也进不去了。
		const query = this.getLanguagesQuery();
		if ( !query || !query.matches ) {
			return false;
		}
		if ( row.querySelector( '.citizen-menu__card' ) ) {
			return true;
		}
		const card = this.document.querySelector( LANGUAGES_CARD_SELECTOR );
		if ( !card ) {
			return false;
		}
		this.moveNode( card, row, null );
		return true;
	}

	/**
	 * 把语言卡从行里搬回按钮下面。
	 *
	 * 只在行不再画出来时用它（平板、手机横屏、拉宽窗口）：折叠那一步会把卡
	 * 搬进行，行一隐，卡就跟着不见了。restore() 走的是同一份 moves，但只有
	 * 跨过平板断点才会整批回放；行自己的断点变化得由这里补。
	 *
	 * @return {boolean} Whether a card was put back.
	 */
	releaseLanguagesCard() {
		const index = this.moves.findIndex( ( { node: candidate } ) => candidate.classList &&
			candidate.classList.contains( 'citizen-menu__card' ) &&
			candidate.closest( `.${ LANGUAGES_ITEM_CLASS }` ) );
		if ( index === -1 ) {
			return false;
		}
		const [ { node, parent, next } ] = this.moves.splice( index, 1 );
		this.dress( node );
		parent.insertBefore( node, next );
		return true;
	}

	/**
	 * 语言入口归谁，跟着行有没有画出来走；每次断点变化都重判一次。
	 *
	 * 行在，卡就进行、栏上的按钮收起；行不在，卡回按钮下面、按钮放出来。
	 * 幂等，可以反复调用。
	 */
	syncLanguages() {
		const row = this.document.querySelector( `.${ LANGUAGES_ITEM_CLASS }` );
		if ( !row ) {
			return;
		}
		const query = this.getLanguagesQuery();
		const drawn = !!( query && query.matches );
		if ( drawn ) {
			this.adoptLanguagesCard();
		} else {
			this.releaseLanguagesCard();
		}
		this.document
			.querySelectorAll( `${ BAR_SELECTOR } .citizen-page-languages` )
			.forEach( ( portlet ) => {
				portlet.classList.toggle( LANGUAGES_COLLAPSED_CLASS, drawn );
			} );
	}

	/**
	 * Close an open languages menu when the press lands outside its own row.
	 *
	 * dropdown.js only watches the dropdowns that existed when it started, and
	 * this row is built afterwards, so it needs its own way out. Presses inside
	 * the row are left alone: the summary toggles itself and the links
	 * navigate.
	 *
	 * A press outside the card closes the card instead, and that card folds with
	 * `clip-path` over its still-open contents. Folding the row at the same
	 * moment makes those contents reflow while the card is still standing there:
	 * every row below jumps up, the card then folds, and the close reads as two
	 * separate flashes. So that case is left to `handleDropdownToggle`, which
	 * waits for the fold to finish.
	 *
	 * @param {MouseEvent} event
	 */
	handleLanguagesDismiss( event ) {
		this.document
			.querySelectorAll( `.${ LANGUAGES_ITEM_CLASS } .citizen-dropdown-details[ open ]` )
			.forEach( ( details ) => {
				const row = details.closest( `.${ LANGUAGES_ITEM_CLASS }` );
				if ( !row || row.contains( event.target ) ) {
					return;
				}
				const card = details.closest( '.citizen-menu__card' );
				const opener = card && card.previousElementSibling;
				const folding = opener && opener.matches( '.citizen-dropdown-details' ) &&
					opener.open && !card.contains( event.target );
				if ( folding ) {
					return;
				}
				details.open = false;
			} );
	}

	/**
	 * A card that closes takes the menus nested in it along.
	 *
	 * The languages row sits in the card, which is a sibling of the details
	 * that opens that card, so closing the card leaves the row expanded — and
	 * the next time the card opens it would already be showing its languages.
	 *
	 * It is closed only after the card has finished folding. Until then the
	 * card is still on screen, and reflowing its contents under the clip shows
	 * through as a jump — the same two-flash close that dismissing the row
	 * early produces.
	 *
	 * @param {Event} event
	 */
	handleDropdownToggle( event ) {
		// The listener sits on the document, so the event type alone says nothing
		// about where it came from; a `toggle` only ever comes from a details.
		const details = /** @type {HTMLDetailsElement} */ ( event.target );
		if ( details.open || details.tagName !== 'DETAILS' || typeof details.closest !== 'function' ) {
			return;
		}
		const container = details.closest( '.citizen-dropdown' );
		if ( !container ) {
			return;
		}
		const nested = /** @type {HTMLDetailsElement[]} */ (
			Array.from(
				container.querySelectorAll( `.${ LANGUAGES_ITEM_CLASS } .citizen-dropdown-details[ open ]` )
			)
		);
		if ( nested.length === 0 ) {
			return;
		}
		const card = /** @type {HTMLElement|null} */ ( details.nextElementSibling );
		if ( !card || !card.classList.contains( 'citizen-menu__card' ) ) {
			nested.forEach( ( item ) => {
				item.open = false;
			} );
			return;
		}
		this.closeAfterFold( card, nested );
	}

	/**
	 * Close `nested` once `card` reports the end of its fold.
	 *
	 * The `transitionend` is the real signal; the timer is only there for a
	 * card that closes without transitioning (reduced motion, a display
	 * change), where nothing would ever release it.
	 *
	 * @param {HTMLElement} card
	 * @param {HTMLDetailsElement[]} nested
	 */
	closeAfterFold( card, nested ) {
		let timer = 0;
		const close = () => {
			if ( timer && typeof this.window.clearTimeout === 'function' ) {
				this.window.clearTimeout( timer );
			}
			timer = 0;
			card.removeEventListener( 'transitionend', onFoldEnd );
			nested.forEach( ( item ) => {
				item.open = false;
			} );
		};
		function onFoldEnd( event ) {
			if ( event.target === card && event.propertyName === 'clip-path' ) {
				close();
			}
		}
		// A bare `window` shim has no timers; the transition still reports.
		if ( typeof this.window.setTimeout === 'function' ) {
			timer = this.window.setTimeout( close, this.getFoldTimeout( card ) );
		}
		card.addEventListener( 'transitionend', onFoldEnd );
	}

	/**
	 * How long to wait for a card's fold, in milliseconds.
	 *
	 * We must not close the nested menus before the card has folded: the card
	 * snaps to the shorter height while its `clip-path` is still running.
	 *
	 * @param {HTMLElement} card
	 * @return {number}
	 */
	getFoldTimeout( card ) {
		const longest = getLongestTransitionDuration( this.window, card );
		return Math.max( CLOSE_AFTER_FOLD_TIMEOUT, longest + CLOSE_AFTER_FOLD_MARGIN );
	}

	/**
	 * A gadget calling addPortletLink after this has run would drop a tab back
	 * into the bar, which is the one thing the collapse is for.
	 */
	observeLateViews() {
		const views = this.document.getElementById( VIEWS_ID );
		const list = views && views.querySelector( LIST_SELECTOR );
		// Bound to a local first: a guard on the property does not narrow the
		// type at the construction site.
		const Observer = this.window.MutationObserver;
		if ( !list || typeof Observer !== 'function' ) {
			return;
		}
		const observer = new Observer( ( records ) => {
			if ( !this.isCollapsed ) {
				return;
			}
			records.forEach( ( record ) => {
				record.addedNodes.forEach( ( node ) => {
					if (
						node.nodeType === 1 &&
						!node.matches( KEEP_SELECTOR ) &&
						( this.shell || !node.classList.contains( 'selected' ) )
					) {
						this.adopt( /** @type {Element} */ ( node ) );
					}
				} );
			} );
		} );
		observer.observe( list, { childList: true } );
	}

	init() {
		this.ensureLanguagesItem();
		this.sync();
		this.observeLateViews();
		// Capture, and on press rather than click: a menu that closed after the
		// press would swallow the click that opened it.
		this.document.addEventListener( 'mousedown', this.handleLanguagesDismiss, true );
		this.document.addEventListener( 'toggle', this.handleDropdownToggle, true );
		const query = this.getMobileQuery();
		if ( query && typeof query.addEventListener === 'function' ) {
			query.addEventListener( 'change', this.sync );
		}
		// 栏一档、行一档：手机横竖屏来回切只动后者，跨不过平板断点，
		// 所以那条 sync 不会响，语言入口得自己盯一次。
		const languagesQuery = this.getLanguagesQuery();
		if ( languagesQuery && typeof languagesQuery.addEventListener === 'function' ) {
			languagesQuery.addEventListener( 'change', this.sync );
		}
	}
}

/**
 * @param {Object} deps
 * @param {Document} deps.document
 * @param {Window} deps.window
 * @return {PageTools}
 */
function createPageTools( { document, window } ) {
	return new PageTools( { document, window } );
}

module.exports = { createPageTools };
