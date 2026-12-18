<?php

declare( strict_types=1 );

namespace MediaWiki\Skins\Citizen\Tests\Unit\Components;

use MediaWiki\Skins\Citizen\Components\CitizenComponentPageHeading;
use MediaWiki\Title\Title;
use MediaWikiUnitTestCase;

/**
 * @group Citizen
 * @group Components
 * @coversDefaultClass \MediaWiki\Skins\Citizen\Components\CitizenComponentPageHeading
 */
class CitizenComponentPageHeadingTest extends MediaWikiUnitTestCase {

	/**
	 * @covers ::getTemplateData
	 */
	public function testGetTemplateData() {
		// TODO: Add tests
		$this->expectNotToPerformAssertions();
	}

	/**
	 * @covers ::formatParenthesis
	 * @dataProvider provideFormatParenthesis
	 */
	public function testFormatParenthesis( bool $isContentPage, string $html, string $expected ) {
		$title = $this->createMock( Title::class );
		$title->method( 'isContentPage' )->willReturn( $isContentPage );

		$this->assertSame(
			$expected,
			CitizenComponentPageHeading::formatParenthesis( $title, $html )
		);
	}

	public static function provideFormatParenthesis(): array {
		$span = static fn ( string $inner ): string =>
			'<span class="mw-page-title-parenthesis">' . $inner . '</span>';

		return [
			'plain title' => [
				true,
				'<span class="mw-page-title-main">GodofMoments（剧情内）</span>',
				'<span class="mw-page-title-main">GodofMoments' . $span( '（剧情内）' ) . '</span>',
			],
			'displaytitle heading' => [
				true,
				'<h1 id="firstHeading">Foo (bar)</h1>',
				'<h1 id="firstHeading">Foo ' . $span( '(bar)' ) . '</h1>',
			],
			'inner title HTML, no closing tag' => [
				true,
				'Foo（bar）',
				'Foo' . $span( '（bar）' ),
			],
			'nested parenthesis wraps as a whole' => [
				true,
				'A（b（c））',
				'A' . $span( '（b（c））' ),
			],
			'trailing whitespace' => [
				true,
				'Foo（bar） ',
				'Foo' . $span( '（bar）' ) . ' ',
			],
			'parenthesis is not at the end' => [
				true,
				'Foo（bar） baz',
				'Foo（bar） baz',
			],
			'no parenthesis' => [
				true,
				'Foo',
				'Foo',
			],
			'not a content page' => [
				false,
				'Foo（bar）',
				'Foo（bar）',
			],
		];
	}
}
