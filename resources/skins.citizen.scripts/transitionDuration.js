/**
 * The longest `transition-duration` an element declares, in milliseconds.
 *
 * A fallback timer that has to outlast a fold must be derived from the fold
 * itself; a hardcoded value clips the element away mid-transition as soon as
 * `--transition-duration-base` changes, including long durations set to inspect
 * a fold slowly.
 *
 * @param {Window} window
 * @param {HTMLElement|null} element
 * @return {number} Milliseconds; 0 when nothing is declared or measurable.
 */
function getLongestTransitionDuration( window, element ) {
	if ( !element || typeof window.getComputedStyle !== 'function' ) {
		return 0;
	}
	return window.getComputedStyle( element ).transitionDuration
		.split( ',' )
		.reduce( ( longest, value ) => {
			const ms = parseFloat( value ) * ( value.includes( 'ms' ) ? 1 : 1000 );
			return Number.isNaN( ms ) ? longest : Math.max( longest, ms );
		}, 0 );
}

module.exports = { getLongestTransitionDuration };
