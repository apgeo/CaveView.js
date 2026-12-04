// Where the read-outs of the HUD fall on the screen: under the compass ('000°'), under the
// inclination dial ('-90°') and over the inclination colour key (its caption). The dials are
// scaled by hudScale about the bottom right corner of the view, but text is drawn at the size
// of the page's text whatever the dials are scaled to, so a read-out placed where the dial is
// - and as wide as it would be at full size - runs off the right edge of the view. Run with
// `npm run test:unit`; it needs no build and no browser.

import test from 'node:test';
import assert from 'node:assert/strict';

import { heightClearOf, layoutHudLabels } from '../src/js/hud/HudLabelLayout.js';

// the dials as the HUD lays them out, in the units of the group they are scaled in, measured
// from the bottom right corner: a widget 40 across and a margin of 5 between them

const STD_WIDTH = 40;
const STD_MARGIN = 5;
const OFFSET = STD_WIDTH + STD_MARGIN;

const COMPASS_CENTRE = - OFFSET;
const AHI_CENTRE = - 3 * OFFSET;
const ANGLE_SCALE_CENTRE = - 40 - 5;

// widths in pixels of the page, as an 18 pixel sans-serif face draws them, and a few wider
// ones: a larger face, and a long caption of the colour key

const CASES = [
	{ compass: 37, ahi: 43, caption: 80 },
	{ compass: 52, ahi: 60, caption: 120 },
	{ compass: 30, ahi: 34, caption: 160 }
];

const WIDTHS = [ 390, 1440 ];
const SCALES = [ 0.25, 0.5, 1 ];

for ( const viewWidth of WIDTHS ) {

	for ( const scale of SCALES ) {

		for ( const widths of CASES ) {

			test( `read-outs inside a view ${viewWidth} wide at hudScale ${scale}, text ${widths.compass}/${widths.ahi}/${widths.caption}`, () => {

				const [ compass, ahi ] = layoutHudLabels( scale, STD_MARGIN, [
					{ centre: COMPASS_CENTRE, width: widths.compass },
					{ centre: AHI_CENTRE, width: widths.ahi }
				] );

				const [ caption ] = layoutHudLabels( scale, STD_MARGIN, [
					{ centre: ANGLE_SCALE_CENTRE, width: widths.caption }
				] );

				// the answers are the right ends of the strings on the screen, measured from
				// the right edge of the view; the group is placed at that edge

				for ( const [ name, right, width ] of [ [ 'compass', compass, widths.compass ], [ 'inclination', ahi, widths.ahi ], [ 'caption', caption, widths.caption ] ] ) {

					const rightEdge = viewWidth + right;
					const leftEdge = rightEdge - width;

					assert.ok( rightEdge <= viewWidth - STD_MARGIN, `${name} ends at ${rightEdge}, past ${viewWidth - STD_MARGIN}` );
					assert.ok( leftEdge >= 0, `${name} starts at ${leftEdge}, before the left edge` );

				}

				// the two read-outs of the one row do not run into one another

				assert.ok( ahi <= compass - widths.compass - STD_MARGIN, `inclination read-out ends at ${ahi}, over the compass read-out starting at ${compass - widths.compass}` );

			} );

		}

	}

}

test( 'at full size a read-out that fits stays centred under its dial', () => {

	const [ compass, ahi ] = layoutHudLabels( 1, STD_MARGIN, [
		{ centre: COMPASS_CENTRE, width: 37 },
		{ centre: AHI_CENTRE, width: 43 }
	] );

	assert.equal( compass, COMPASS_CENTRE + 37 / 2 );
	assert.equal( ahi, AHI_CENTRE + 43 / 2 );

} );

test( 'a dial drawn smaller keeps its read-out centred under it when there is room', () => {

	// a quarter of the size, the inclination dial stands 34 pixels in from the edge, and
	// its read-out is centred there unless the compass read-out needs the room

	const [ , ahi ] = layoutHudLabels( 0.5, STD_MARGIN, [
		{ centre: COMPASS_CENTRE, width: 20 },
		{ centre: AHI_CENTRE, width: 20 }
	] );

	assert.equal( ahi, 0.5 * AHI_CENTRE + 10 );

} );

// the inclination colour key stands over the dials: at full size where it always stood, and
// when they are drawn smaller lifted clear of their read-outs, which are as tall as ever

const RING_RADIUS = 40;
const ANGLE_SCALE_Y = 3 * OFFSET + STD_MARGIN + 30;
const READOUT_Y = OFFSET + STD_WIDTH + 5;

for ( const scale of SCALES ) {

	for ( const textHeight of [ 16, 32 ] ) {

		test( `inclination colour key clear of the read-outs at hudScale ${scale}, text ${textHeight} high`, () => {

			const readoutTop = scale * READOUT_Y + textHeight;
			const y = heightClearOf( scale, ANGLE_SCALE_Y, RING_RADIUS, readoutTop, STD_MARGIN );

			assert.ok( scale * ( y - RING_RADIUS ) >= readoutTop + STD_MARGIN - 1e-9, `ring reaches down to ${scale * ( y - RING_RADIUS )}, read-outs up to ${readoutTop}` );
			assert.ok( y >= ANGLE_SCALE_Y );

			if ( scale === 1 && textHeight === 16 ) assert.equal( y, ANGLE_SCALE_Y );

		} );

	}

}
