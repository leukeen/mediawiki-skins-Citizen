<?php

declare( strict_types=1 );

namespace MediaWiki\Skins\Citizen\Components;

/**
 * CitizenComponentStickyHeader component
 */
class CitizenComponentStickyHeader implements CitizenComponent {

	private const SHARE_ICON = [
		'id' => 'citizen-share-sticky-header',
		'clickTarget' => '#citizen-share',
		'icon' => 'wikimedia-share'
	];

	private const TALK_ICON = [
		'id' => 'ca-talk-sticky-header',
		'clickTarget' => '#ca-talk:not(.selected) > a',
		'icon' => 'speechBubbles'
	];

	// The view tab is marked `selected` on the page being viewed, where it is
	// kept in the DOM but hidden with a sprite clip trick rather than removed, so
	// target only the unselected view tab — i.e. the "back to the article" link
	// shown on edit/history pages.
	// Exception: VisualEditor keeps `?veaction=edit` on the view action, so the
	// selected view tab is the way out — the read link it points at is the article.
	private const VIEW_ICON = [
		'id' => 'ca-view-sticky-header',
		'clickTarget' => '#ca-view:not(.selected) > a, .ve-active #ca-view > a',
		'icon' => 'eye'
	];

	// The subject/associated page tab id is namespace-specific (ca-nstab-main,
	// ca-nstab-user, ...) and is marked `selected` on the subject page itself, so
	// target any unselected nstab tab — i.e. the "back to the article" link shown
	// on talk pages.
	private const SUBJECT_ICON = [
		'id' => 'ca-subject-sticky-header',
		'clickTarget' => "[id^='ca-nstab-']:not(.selected) > a",
		'icon' => 'article'
	];

	// Same trick as VIEW_ICON: a `selected` tab only points back at the page
	// already open, so target the unselected one.
	private const HISTORY_ICON = [
		'id' => 'ca-history-sticky-header',
		'clickTarget' => '#ca-history:not(.selected) > a',
		'icon' => 'wikimedia-history'
	];

	private const EDIT_VE_ICON = [
		'id' => 'ca-ve-edit-sticky-header',
		'clickTarget' => '#ca-ve-edit:not(.selected) > a',
		'icon' => 'wikimedia-edit'
	];

	private const EDIT_WIKITEXT_ICON = [
		'id' => 'ca-edit-sticky-header',
		'clickTarget' => '#ca-edit:not(.selected) > a',
		'icon' => 'wikimedia-wikiText'
	];

	private const EDIT_PROTECTED_ICON = [
		'id' => 'ca-viewsource-sticky-header',
		'clickTarget' => '#ca-viewsource:not(.selected) > a',
		'icon' => 'wikimedia-editLock'
	];

	// Trails the history tab, the relative order the views menu gives it: both
	// are about this page rather than about changing it, and keeping that one
	// pair in step means the bar and the menu do not teach different habits.
	// Everything else here is ordered by this bar's own logic. A click-through
	// like the rest of them — ReadingLists draws the real bookmark in the views
	// menu, and every entry into it is that one element, the sign-up dialog for
	// logged-out readers included.
	private const BOOKMARK_ICON = [
		'id' => 'ca-bookmark-sticky-header',
		'clickTarget' => '#ca-bookmark > a',
		'icon' => 'bookmarkOutline'
	];

	private const ADD_SECTION_ICON = [
		'id' => 'ca-addsection-sticky-header',
		'clickTarget' => '#ca-addsection > a',
		'icon' => 'speechBubbleAdd'
	];

	public function __construct(
		private readonly bool $visualEditorTabPositionFirst = false,
		private readonly bool $enableShare = true
	) {
	}

	/**
	 * Creates array of Button components in the sticky header
	 */
	private function getIconButtons(): array {
		$icons = [];

		if ( $this->enableShare ) {
			$icons[] = self::SHARE_ICON;
		}

		array_push( $icons,
			self::VIEW_ICON,
			self::SUBJECT_ICON,
			self::HISTORY_ICON,
			self::BOOKMARK_ICON,
			$this->visualEditorTabPositionFirst ? self::EDIT_VE_ICON : self::EDIT_WIKITEXT_ICON,
			$this->visualEditorTabPositionFirst ? self::EDIT_WIKITEXT_ICON : self::EDIT_VE_ICON,
			self::EDIT_PROTECTED_ICON,
			self::ADD_SECTION_ICON,
			self::TALK_ICON
		);
		$iconButtons = [];
		foreach ( $icons as $icon ) {
			$button = new CitizenComponentButton(
				icon: $icon['icon'],
				id: $icon['id'],
				// @phan-suppress-next-line PhanCoalescingAlwaysNullInLoop
				class: $icon['class'] ?? '',
				attributes: [
					'tabindex' => '-1',
					// @phan-suppress-next-line PhanCoalescingNeverNullInLoop
					'data-mw-citizen-click-target' => $icon['clickTarget'] ?? null,
				],
				weight: 'quiet',
				size: 'large',
				iconOnly: true,
			);
			$iconButtons[] = $button->getTemplateData();
		}
		return $iconButtons;
	}

	public function getTemplateData(): array {
		return [
			'array-icon-buttons' => $this->getIconButtons()
		];
	}
}
