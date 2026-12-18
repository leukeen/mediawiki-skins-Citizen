<?php

declare( strict_types=1 );

namespace MediaWiki\Skins\Citizen\Components;

use MediaWiki\Cache\GenderCache;
use MediaWiki\Html\Html;
use MediaWiki\Language\Language;
use MediaWiki\Language\MessageLocalizer;
use MediaWiki\Languages\LanguageConverterFactory;
use MediaWiki\Output\OutputPage;
use MediaWiki\Skin\SkinComponentUtils;
use MediaWiki\Title\Title;
use MediaWiki\User\Registration\UserRegistrationLookup;
use MediaWiki\User\User;
use MediaWiki\User\UserFactory;
use MediaWiki\User\UserIdentityLookup;
use MediaWiki\Utils\MWTimestamp;
use Wikimedia\IPUtils;

/**
 * CitizenComponentPageHeading component
 * FIXME: Need unit test
 */
class CitizenComponentPageHeading implements CitizenComponent {

	public function __construct(
		private readonly UserFactory $userFactory,
		private readonly GenderCache $genderCache,
		private readonly UserIdentityLookup $userIdentityLookup,
		private readonly UserRegistrationLookup $userRegistrationLookup,
		private readonly LanguageConverterFactory $languageConverterFactory,
		private readonly Language $lang,
		private readonly MessageLocalizer $localizer,
		private readonly OutputPage $out,
		private readonly Title $title,
		private readonly string $titleData
	) {
	}

	/**
	 * Return new User object based on username or IP address.
	 * Based on MinervaNeue
	 *
	 * @return User|null
	 */
	private function buildPageUserObject(): ?User {
		$titleText = $this->title->getText();

		if ( IPUtils::isIPAddress( $titleText ) ) {
			return $this->userFactory->newFromName( $titleText );
		}

		$userIdentity = $this->userIdentityLookup->getUserIdentityByName( $titleText );
		if ( $userIdentity && $userIdentity->isRegistered() ) {
			return $this->userFactory->newFromId( $userIdentity->getId() );
		}

		return null;
	}

	/**
	 * Return user tagline message
	 *
	 * @return string
	 */
	private function buildUserTagline(): string {
		$user = $this->buildPageUserObject();
		if ( !$user ) {
			return '';
		}

		$taglineContent = $this->buildGenderTagline( $user ) .
			$this->buildEditCountTagline( $user ) .
			$this->buildRegistrationDateTagline( $user );

		if ( $taglineContent === '' ) {
			return '';
		}

		return Html::rawElement(
			'div',
			[ 'id' => 'citizen-tagline-user' ],
			$taglineContent
		);
	}

	/**
	 * Builds the HTML for the user's gender.
	 *
	 * @param User $user
	 * @return string
	 */
	private function buildGenderTagline( User $user ): string {
		$gender = $this->genderCache->getGenderOf( $user, __METHOD__ );
		$msgGender = match ( $gender ) {
			'male' => '♂',
			'female' => '♀',
			default => '',
		};

		if ( $msgGender ) {
			return Html::rawElement(
				'span',
				[
					'id' => 'citizen-tagline-user-gender',
					'data-user-gender' => $gender,
				],
				$msgGender
			);
		}
		return '';
	}

	/**
	 * Builds the HTML for the user's edit count.
	 *
	 * @param User $user
	 * @return string
	 */
	private function buildEditCountTagline( User $user ): string {
		$editCount = $user->getEditCount();
		if ( !$editCount ) {
			return '';
		}
		$msgEditCount = $this->localizer->msg( 'usereditcount' )
			->numParams( $editCount )
			->text();
		$editCountHref = SkinComponentUtils::makeSpecialUrlSubpage( 'Contributions', $user->getName() );
		$link = Html::element( 'a', [ 'href' => $editCountHref ], $msgEditCount );

		return Html::rawElement(
			'span',
			[
				'id' => 'citizen-tagline-user-editcount',
				'data-user-editcount' => (string)$editCount
			],
			$link
		);
	}

	/**
	 * Builds the HTML for the user's registration date.
	 *
	 * @param User $user
	 * @return string
	 */
	private function buildRegistrationDateTagline( User $user ): string {
		$regDate = $this->userRegistrationLookup->getRegistration( $user );
		if ( !is_string( $regDate ) ) {
			return '';
		}

		$regDateTs = wfTimestamp( TS_ISO_8601, $regDate );
		$regDateHtml = Html::rawElement(
			'time',
			[
				'class' => 'citizen-user-regdate',
				'datetime' => $regDateTs,
			],
			$this->lang->userDate( new MWTimestamp( $regDate ), $this->out->getUser() )
		);

		$msgRegDate = $this->localizer->msg( 'citizen-tagline-user-regdate', $regDateHtml )->parse();

		return Html::rawElement(
			'span',
			[
				'id' => 'citizen-tagline-user-regdate',
				'data-user-regdate' => $regDateTs
			],
			$msgRegDate
		);
	}

	/**
	 * Return the modified page heading HTML
	 */
	private function getPageHeading(): string {
		return self::formatParenthesis( $this->title, $this->titleData );
	}

	/**
	 * Wrap the trailing parenthesis of a title in `.mw-page-title-parenthesis`,
	 * which drops it to heading-4 and the subtle colour.
	 *
	 * Shared with the sticky header: its title is core's `html-title`, which never
	 * passes through this component, so the parenthesis there would otherwise keep
	 * the title's own colour and size.
	 *
	 * The parenthesis must be the last thing in the string, so anchor on the
	 * closing tag or the end of the string: `</span>` for a plain title, `</h1>`
	 * for a displaytitle, and nothing at all when the caller hands over the inner
	 * HTML of `html-title` rather than the whole heading.
	 */
	public static function formatParenthesis( Title $title, string $html ): string {
		if ( !$title->isContentPage() ) {
			return $html;
		}

		// 前后都不补空格：标题文字常被整段选中当作页面名或链接粘贴，多一个空格就落到不存在的页面
		$pattern = '/(\p{Ps}(?:[^\p{Ps}\p{Pe}]++|(?1))*+\p{Pe})(?=<\/(?:span|h1)>|\s*$)/u';
		$replacement = '<span class="mw-page-title-parenthesis">$1</span>';

		// PCRE 出错时 preg_replace 返回 null，退回原文，别让标题把整页打挂
		return preg_replace( $pattern, $replacement, $html ) ?? $html;
	}

	/**
	 * Determine the tagline for the current page based on various conditions:
	 * - If the namespace text is empty, check for specific tagline messages and return accordingly
	 * - If a custom tagline message exists for the namespace, return it
	 * - If the page is a special page or talk page, return specific messages
	 * - If it is a top-level user page, build and return the user tagline
	 * - Otherwise, fallback to the site tagline
	 */
	private function determineTagline(): string {
		$title = $this->title;

		if ( $title->isSpecialPage() ) {
			// No tagline if special page
			return '';
		}

		if ( $title->isTalkPage() ) {
			return $this->getCitizenTagline( 'citizen-tagline-ns-talk' );
		}

		if ( $this->isUserPage() ) {
			// Build user tagline if it is a top-level user page
			return $this->buildUserTagline();
		}

		if ( $title->getNsText() ) {
			$nsMsgKey = 'citizen-tagline-ns-' . strtolower( $title->getNsText() );
			if ( !$this->localizer->msg( $nsMsgKey )->isDisabled() ) {
				return $this->localizer->msg( $nsMsgKey )->parse();
			}
		}

		return $this->getCitizenTagline( 'citizen-tagline' );
	}

	private function isUserPage(): bool {
		return ( $this->title->inNamespace( NS_USER ) || $this->isSocialProfilePage() ) && !$this->title->isSubpage();
	}

	private function isSocialProfilePage(): bool {
		if ( !defined( 'NS_USER_WIKI' ) || !defined( 'NS_USER_PROFILE' ) ) {
			return false;
		}

		// @phan-suppress-next-line PhanTypeMismatchArgument NS constants from SocialProfile extension
		if ( !$this->title->inNamespaces( [ NS_USER_WIKI, NS_USER_PROFILE ] ) ) {
			return false;
		}

		return true;
	}

	private function getCitizenTagline( string $msgKey ): string {
		$msg = $this->localizer->msg( $msgKey );
		if ( $msg->isDisabled() ) {
			$msg = $this->localizer->msg( 'tagline' );
		}
		return $msg->parse();
	}

	/**
	 * Return the page tagline based on the current page
	 */
	private function getTagline(): string {
		// Use short description if there is any
		// from Extension:ShortDescription
		$shortdesc = $this->out->getProperty( 'shortdesc' );
		if ( $shortdesc ) {
			$tagline = htmlspecialchars( $shortdesc, ENT_QUOTES );
		} else {
			$tagline = $this->determineTagline();
		}

		if ( $tagline !== '' ) {
			// Apply language variant conversion
			$langConv = $this->languageConverterFactory->getLanguageConverter( $this->lang );
			$tagline = $langConv->convert( $tagline );
		}

		return $tagline;
	}

	/**
	 * @inheritDoc
	 */
	public function getTemplateData(): array {
		return [
			'html-tagline' => $this->getTagline(),
			'html-title-heading' => $this->getPageHeading()
		];
	}
}
