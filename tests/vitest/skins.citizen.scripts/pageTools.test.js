// @vitest-environment jsdom
/* global document */

const { createPageTools } = require( '../../../resources/skins.citizen.scripts/pageTools.js' );

const TABS = `
	<nav id="p-views" class="citizen-menu mw-portlet mw-portlet-views" aria-label="Views">
		<div class="citizen-menu__heading">Views</div>
		<div class="citizen-menu__content">
			<ul class="citizen-menu__content-list">
				<li id="ca-view" class="mw-list-item selected"><a href="/wiki/Foo" class="citizen-cdx-button--size-large cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet">Read</a></li>
				<li id="ca-ve-edit" class="mw-list-item"><a href="#" class="cdx-button cdx-button--weight-quiet">Edit</a></li>
				<li id="ca-history" class="mw-list-item"><a href="#" class="citizen-cdx-button--size-large cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet">View history</a></li>
			</ul>
		</div>
	</nav>
	<nav id="p-associated-pages" class="citizen-menu mw-portlet" aria-label="Associated">
		<div class="citizen-menu__content">
			<ul class="citizen-menu__content-list">
				<li id="ca-talk" class="mw-list-item"><a href="#" class="new citizen-cdx-button--size-large cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet">Discussion</a></li>
			</ul>
		</div>
	</nav>
`;

const MORE = `
	<div id="citizen-page-more-dropdown">
		<div id="citizen-page-actions-more__card" class="citizen-menu__card">
			<div class="citizen-menu__card-content">
				<nav id="p-cactions"><ul class="citizen-menu__content-list"><li id="ca-move"></li></ul></nav>
			</div>
		</div>
	</div>`;

const BAR = `
<div class="citizen-page-actions">
	<div class="citizen-page-actions__tabs">${ TABS }</div>${ MORE }
</div>`;

// Full-page caches keep serving markup from before the tabs wrapper existed.
const CACHED_BAR = `
<div class="citizen-page-actions">${ TABS }${ MORE }
</div>`;

function makeWindow( matches ) {
	return {
		matchMedia: () => ( { matches, addEventListener: () => {} } ),
		setTimeout: ( fn, ms ) => setTimeout( fn, ms ),
		clearTimeout: ( id ) => clearTimeout( id ),
		MutationObserver: class {
			observe() {}
			disconnect() {}
		}
	};
}

const card = () => document.querySelector( '#citizen-page-actions-more__card .citizen-menu__card-content' );
const barIds = () => Array.from(
	document.querySelectorAll( '.citizen-page-actions > [id], .citizen-page-actions__tabs > [id]' )
).map( ( n ) => n.id );
const cardViewIds = () => Array.from( card().querySelectorAll( 'li' ) ).map( ( n ) => n.id );

describe( 'pageTools', () => {
	beforeEach( () => {
		document.body.innerHTML = BAR;
	} );

	it( 'leaves the bar alone above tablet', () => {
		const tools = createPageTools( { document, window: makeWindow( false ) } );

		tools.init();

		expect( barIds() ).toEqual( [ 'p-views', 'p-associated-pages', 'citizen-page-more-dropdown' ] );
		expect( cardViewIds() ).toEqual( [ 'ca-move' ] );
	} );

	it( 'keeps the editor and the read link in the bar below tablet', () => {
		const tools = createPageTools( { document, window: makeWindow( true ) } );

		tools.init();

		const remaining = Array.from(
			document.querySelectorAll( '#p-views .citizen-menu__content-list > li' )
		).map( ( n ) => n.id );
		expect( remaining ).toEqual( [ 'ca-view', 'ca-ve-edit' ] );
	} );

	it( 'moves the displaced views and the associated pages into the card', () => {
		const tools = createPageTools( { document, window: makeWindow( true ) } );

		tools.init();

		expect( cardViewIds() ).toEqual( [ 'ca-history', 'ca-talk', 'ca-move' ] );
		expect( document.getElementById( 'p-associated-pages' ).closest( '.citizen-menu__card' ) ).not.toBeNull();
	} );

	it( 'keeps the read link even while it is the selected view', () => {
		// An editor, a diff or an old revision all leave the action at `view`,
		// so MediaWiki marks the read link `selected`. The slot is still its:
		// Menu.less reveals it there, and hides it on the page being read.
		const tools = createPageTools( { document, window: makeWindow( true ) } );

		tools.init();

		expect( document.querySelector( '#p-views > .citizen-menu__content > .citizen-menu__content-list' )
			.contains( document.getElementById( 'ca-view' ) ) ).toBe( true );
		expect( document.getElementById( 'ca-view' ).classList.contains( 'selected' ) ).toBe( true );
		expect( card().contains( document.getElementById( 'ca-view' ) ) ).toBe( false );
	} );

	it( 'moves the associated pages out of a cached bar without the tabs wrapper', () => {
		document.body.innerHTML = CACHED_BAR;
		const tools = createPageTools( { document, window: makeWindow( true ) } );

		tools.init();

		expect( document.getElementById( 'p-associated-pages' ).closest( '.citizen-menu__card' ) ).not.toBeNull();
	} );

	it( 'gives the displaced views the portlet chrome, without repeating its id', () => {
		const tools = createPageTools( { document, window: makeWindow( true ) } );

		tools.init();

		const shell = document.getElementById( 'ca-history' ).closest( 'nav' );
		expect( shell.id ).toBe( '' );
		expect( shell.getAttribute( 'aria-label' ) ).toBe( 'Views' );
		expect( shell.querySelector( '.citizen-menu__heading' ).textContent.trim() ).toBe( 'Views' );
		expect( document.querySelectorAll( '#p-views' ) ).toHaveLength( 1 );
	} );

	it( 'puts everything back in its original order on the way to desktop', () => {
		const query = { matches: true, addEventListener: () => {} };
		const tools = createPageTools( {
			document,
			window: { matchMedia: () => query, MutationObserver: class {
				observe() {}
			} }
		} );
		tools.init();

		query.matches = false;
		tools.sync();

		expect( barIds() ).toEqual( [ 'p-views', 'p-associated-pages', 'citizen-page-more-dropdown' ] );
		const views = Array.from(
			document.querySelectorAll( '#p-views .citizen-menu__content-list > li' )
		).map( ( n ) => n.id );
		expect( views ).toEqual( [ 'ca-view', 'ca-ve-edit', 'ca-history' ] );
		expect( cardViewIds() ).toEqual( [ 'ca-move' ] );
	} );

	it( 'builds no shell when the editor is the only view', () => {
		document.getElementById( 'ca-view' ).remove();
		document.getElementById( 'ca-history' ).remove();
		const tools = createPageTools( { document, window: makeWindow( true ) } );

		tools.init();

		expect( card().querySelector( 'nav:not( #p-cactions ):not( #p-associated-pages )' ) ).toBeNull();
	} );

	it( 'sends a tab added after the split into the card, not the bar', async () => {
		// A real observer: the whole point of this path is that it fires on a
		// mutation the skin did not make.
		const tools = createPageTools( {
			document,
			window: { matchMedia: () => ( { matches: true, addEventListener: () => {} } ), MutationObserver }
		} );
		tools.init();

		// what mw.util.addPortletLink does, reduced to its effect
		const late = document.createElement( 'li' );
		late.id = 'ca-gadget';
		late.className = 'mw-list-item';
		late.innerHTML = '<a href="#"><span>Gadget tab</span></a>';
		document.querySelector( '#p-views .citizen-menu__content-list' ).appendChild( late );
		await new Promise( ( resolve ) => setTimeout( resolve, 0 ) );

		expect( document.getElementById( 'ca-gadget' ).closest( '.citizen-menu__card' ) ).not.toBeNull();
		const inBar = Array.from(
			document.querySelectorAll( '#p-views .citizen-menu__content-list > li' )
		).map( ( n ) => n.id );
		expect( inBar ).toEqual( [ 'ca-view', 'ca-ve-edit' ] );
	} );

	it( 'leaves a late editor button in the bar', async () => {
		const tools = createPageTools( {
			document,
			window: { matchMedia: () => ( { matches: true, addEventListener: () => {} } ), MutationObserver }
		} );
		tools.init();

		const late = document.createElement( 'li' );
		late.id = 'ca-edit';
		document.querySelector( '#p-views .citizen-menu__content-list' ).appendChild( late );
		await new Promise( ( resolve ) => setTimeout( resolve, 0 ) );

		expect( document.getElementById( 'ca-edit' ).closest( '.citizen-menu__card' ) ).toBeNull();
	} );

	it( 'takes the button chrome off the rows it moves into the card', () => {
		const tools = createPageTools( { document, window: makeWindow( true ) } );

		tools.init();

		const moved = [ ...card().querySelectorAll( 'li > a' ) ]
			.filter( ( a ) => a.closest( 'li' ).id !== 'ca-move' );
		expect( moved.length ).toBeGreaterThan( 0 );
		moved.forEach( ( a ) => {
			expect( a.className ).not.toMatch( /cdx-button/ );
		} );
		// classes the decorator did not add are left alone
		expect( document.querySelector( '#ca-talk > a' ).classList.contains( 'new' ) ).toBe( true );
	} );

	it( 'leaves the button chrome on what stays in the bar', () => {
		const tools = createPageTools( { document, window: makeWindow( true ) } );

		tools.init();

		expect( document.querySelector( '#ca-ve-edit > a' ).className ).toMatch( /cdx-button/ );
	} );

	it( 'puts the button chrome back on the way to desktop', () => {
		const query = { matches: true, addEventListener: () => {} };
		const tools = createPageTools( {
			document,
			window: { matchMedia: () => query, MutationObserver: class {
				observe() {}
			} }
		} );
		const original = document.querySelector( '#ca-history > a' ).className;
		tools.init();

		query.matches = false;
		tools.sync();

		expect( document.querySelector( '#ca-history > a' ).className ).toBe( original );
		expect( document.querySelector( '#ca-talk > a' ).className ).toMatch( /^new / );
	} );

	it( 'survives a viewport with no matchMedia', () => {
		const tools = createPageTools( { document, window: {} } );

		expect( () => tools.init() ).not.toThrow();
		expect( barIds() ).toEqual( [ 'p-views', 'p-associated-pages', 'citizen-page-more-dropdown' ] );
	} );
} );

describe( 'languages shortcut', () => {
	const MOBILE_BOTTOM = 'citizen-header-position-mobile-bottom';
	afterEach( () => {
		document.documentElement.classList.remove( MOBILE_BOTTOM );
	} );

	const LANGUAGES = `
		<div class="citizen-page-languages citizen-page-actions__item citizen-dropdown">
			<details class="citizen-dropdown-details">
				<summary class="citizen-dropdown-summary cdx-button" title="更多语言"><span class="citizen-ui-icon mw-ui-icon-wikimedia-language"></span><span>更多语言</span></summary>
			</details>
			<div class="citizen-menu__card"><div class="citizen-menu__card-content"><div class="citizen-menu__heading">语言变体</div><ul><li><a href="#zh-mo">中文（澳門）</a></li></ul></div></div>
		</div>`;
	const MORE_DETAILS = `
		<div id="citizen-page-more-dropdown" class="citizen-dropdown">
			<details class="citizen-dropdown-details">
				<summary class="citizen-dropdown-summary cdx-button">More</summary>
			</details>
			<div id="citizen-page-actions-more__card" class="citizen-menu__card">
				<div class="citizen-menu__card-content">
					<nav id="p-cactions"><ul class="citizen-menu__content-list"><li id="ca-move"></li></ul></nav>
				</div>
			</div>
		</div>`;

	const fill = ( extra = LANGUAGES ) => {
		// LFCWiki: the row belongs to the sticky-bar (top) layout, which is now
		// the classless default, so nothing has to be stamped here.
		document.body.innerHTML = `
			<div class="citizen-page-actions">
				<div class="citizen-page-actions__tabs">${ TABS }</div>${ MORE_DETAILS }${ extra }
			</div>`;
	};
	const entry = ( scope ) => scope.querySelector( '.citizen-menu__languages' );

	it( 'files the row first among the views', () => {
		fill();
		createPageTools( { document, window: makeWindow( false ) } ).init();

		const list = document.querySelector( '#p-views .citizen-menu__content-list' );
		const row = entry( list );

		expect( row ).not.toBeNull();
		expect( list.firstElementChild ).toBe( row );
	} );

	it( 'borrows the label and icon from the button', () => {
		fill();
		createPageTools( { document, window: makeWindow( false ) } ).init();

		const toggle = entry( document ).querySelector( '.citizen-menu__languages-toggle' );

		expect( toggle.textContent.trim() ).toBe( '更多语言' );
		expect( toggle.querySelector( '.citizen-ui-icon' ) ).not.toBeNull();
	} );

	it( 'moves the button\'s own menu into the row, rather than copying it', () => {
		fill();
		createPageTools( { document, window: makeWindow( true ) } ).init();

		const row = entry( document );

		// The card has to sit right after the details: that pair is the unit
		// Dropdown.less animates.
		expect( row.querySelector( 'details' ).nextElementSibling.matches( '.citizen-menu__card' ) )
			.toBe( true );
		expect( row.querySelector( '.citizen-menu__card' ).innerHTML )
			.toContain( '中文（澳門）' );
		// The heading comes along: it says what the rows below are, and keeps
		// a second group from the same card from bleeding into this one.
		expect( row.querySelector( '.citizen-menu__heading' ).textContent.trim() )
			.toBe( '语言变体' );
		// One card, not two. A copy would leave `citizen-languages__card` twice in
		// the document — one of them hidden — and `aria-details`, ULS and any
		// gadget holding the id would all keep reaching for the hidden one.
		expect( document.querySelectorAll( '.citizen-menu__card' ) ).toHaveLength( 2 );
		expect( row.querySelectorAll( '.citizen-menu__card' ) ).toHaveLength( 1 );
	} );

	it( 'leaves the menu under its button while the bar still draws it', () => {
		fill();
		createPageTools( { document, window: makeWindow( false ) } ).init();

		// The row exists at both widths, but only a phone needs it: moving the
		// card out here would leave the button on the bar opening nothing, since
		// nothing hands the card back until the first collapse.
		expect( entry( document ) ).not.toBeNull();
		expect( entry( document ).querySelector( '.citizen-menu__card' ) ).toBeNull();
		expect( document.querySelector( '.citizen-page-languages .citizen-menu__card' ) )
			.not.toBeNull();
	} );

	it( 'rides into the card with the rest of the group, same order', () => {
		fill();
		createPageTools( { document, window: makeWindow( true ) } ).init();

		const row = entry( card() );

		expect( row ).not.toBeNull();
		expect( card().querySelector( '.citizen-menu__content-list' ).firstElementChild ).toBe( row );
	} );

	it( 'sinks the bar\'s own button below tablet and brings it back above', () => {
		fill();
		const query = { matches: true, addEventListener: () => {} };
		const tools = createPageTools( {
			document,
			window: { matchMedia: () => query, MutationObserver: class {
				observe() {}
			} }
		} );
		tools.init();

		const portlet = document.querySelector( '.citizen-page-actions > .citizen-page-languages' );
		expect( portlet.classList.contains( 'citizen-page-languages--collapsed' ) ).toBe( true );

		query.matches = false;
		tools.sync();

		expect( portlet.classList.contains( 'citizen-page-languages--collapsed' ) ).toBe( false );
	} );

	it( 'keeps the menu on the button where the row cannot be drawn', () => {
		// 栏在平板就折叠，行要到手机才画得出来。两条断点之间的宽度（平板、
		// 手机横屏）里，按钮还在栏上，卡就必须跟着它：搬进一条不渲染的行，
		// 按钮点开的就是个看不见的壳。
		document.documentElement.classList.remove( MOBILE_BOTTOM );
		fill();
		const barQuery = { matches: true, addEventListener: () => {} };
		const rowQuery = { matches: false, addEventListener: () => {} };
		const tools = createPageTools( {
			document,
			window: {
				matchMedia: ( query ) => ( query.includes( '639.98' ) ? rowQuery : barQuery ),
				MutationObserver: class {
					observe() {}
				}
			}
		} );
		tools.init();

		const portlet = document.querySelector( '.citizen-page-actions > .citizen-page-languages' );
		expect( portlet.classList.contains( 'citizen-page-languages--collapsed' ) ).toBe( false );
		expect( document.querySelector( '.citizen-page-languages .citizen-menu__card' ) )
			.not.toBeNull();

		// 缩到手机：行出现，卡跟进行里，栏上的按钮让位。
		rowQuery.matches = true;
		tools.sync();

		expect( entry( document ).querySelector( '.citizen-menu__card' ) ).not.toBeNull();
		expect( portlet.classList.contains( 'citizen-page-languages--collapsed' ) ).toBe( true );

		// 再放宽回去：卡搬回按钮下面，按钮放出来。
		rowQuery.matches = false;
		tools.sync();

		expect( entry( document ).querySelector( '.citizen-menu__card' ) ).toBeNull();
		expect( document.querySelector( '.citizen-page-languages .citizen-menu__card' ) )
			.not.toBeNull();
		expect( portlet.classList.contains( 'citizen-page-languages--collapsed' ) ).toBe( false );
	} );

	it( 'adds nothing on a page with no languages button', () => {
		fill( '' );
		createPageTools( { document, window: makeWindow( true ) } ).init();

		expect( entry( document ) ).toBeNull();
	} );

	it( 'adds nothing outside the sticky-bar layout', () => {
		// Any other header position keeps the button on the bar, so a stand-in
		// row here would be a second way into the same menu. LFCWiki: bottom is
		// the opt-out, so that is the class to stamp.
		fill();
		document.documentElement.classList.add( MOBILE_BOTTOM );
		createPageTools( { document, window: makeWindow( true ) } ).init();

		expect( entry( document ) ).toBeNull();
		expect( document.querySelector( '.citizen-page-languages--collapsed' ) ).toBeNull();
	} );

	it( 'expands its own menu in place instead of folding the card', () => {
		fill();
		createPageTools( { document, window: makeWindow( true ) } ).init();
		const overflow = document.querySelector( '#citizen-page-more-dropdown details' );
		const nested = entry( card() ).querySelector( 'details' );
		overflow.open = true;

		// Opening the row is the browser's own toggle, so the only thing that
		// could fold the card is a handler of ours — none may fire.
		nested.open = true;
		entry( card() ).querySelector( '.citizen-menu__languages-toggle' )
			.dispatchEvent( new Event( 'mousedown', { bubbles: true } ) );

		expect( nested.open ).toBe( true );
		expect( overflow.open ).toBe( true );
	} );

	it( 'closes the row menu when the press lands outside it', () => {
		fill();
		createPageTools( { document, window: makeWindow( true ) } ).init();
		const nested = entry( card() ).querySelector( 'details' );
		nested.open = true;

		document.body.dispatchEvent( new Event( 'mousedown', { bubbles: true } ) );

		expect( nested.open ).toBe( false );
	} );

	it( 'holds the row menu open while the card it lives in is still folding', () => {
		fill();
		createPageTools( { document, window: makeWindow( true ) } ).init();
		const overflow = document.querySelector( '#citizen-page-more-dropdown details' );
		const cardEl = document.querySelector( '#citizen-page-actions-more__card' );
		const nested = entry( card() ).querySelector( 'details' );
		overflow.open = true;
		nested.open = true;

		// 卡片外按下：卡片开始收，里面的行先不动，否则下面的行会在卡片还站着
		// 的时候整片跳上去，看起来像关了两次。
		document.body.dispatchEvent( new Event( 'mousedown', { bubbles: true } ) );
		expect( nested.open ).toBe( true );

		overflow.open = false;
		overflow.dispatchEvent( new Event( 'toggle' ) );
		expect( nested.open ).toBe( true );

		const folded = new Event( 'transitionend', { bubbles: true } );
		Object.defineProperty( folded, 'propertyName', { value: 'clip-path' } );
		cardEl.dispatchEvent( folded );

		expect( nested.open ).toBe( false );
	} );
} );
