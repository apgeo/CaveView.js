// Where the read-outs of the dials are drawn along the bottom of the view.
//
// The dials are scaled by hudScale about the bottom right corner of the view, but text is
// drawn at the size of the page's text whatever they are scaled to. A read-out centred under
// a dial drawn at half or a quarter of its size is therefore as wide as ever while the dial
// stands nearer the edge, and runs off it. Each read-out is centred under its dial where that
// leaves it inside the view and clear of the read-out to its right, and is otherwise moved
// left until it is - so the row of read-outs is laid out from the right edge inwards.
//
// `labels` are given from the right edge inwards, each as the centre of its dial in the
// units of the scaled group (measured from the right edge, so negative) and the width of its
// text in pixels of the page. The answer is the right end of each on the screen, in pixels
// of the page from the right edge. `margin` is the gap, in pixels of the page, kept from the
// edge and between read-outs.

function layoutHudLabels ( scale, margin, labels ) {

	let limit = - margin;

	return labels.map( label => {

		const right = Math.min( scale * label.centre + label.width / 2, limit );

		limit = right - label.width - margin;

		return right;

	} );

}

// the position, in the units of the widget the label belongs to, that draws the label with
// its right end at `right` on the screen. The widget is placed in the scaled group, the label
// within the widget, and only the point the label is drawn from is scaled.

function labelPositionX ( right, width, scale, widgetX ) {

	return ( right - width ) / scale - widgetX;

}

// the height, in the units of the scaled group, to place a widget at that is drawn `y` up
// from the bottom of the view at full size and reaches `depth` group units below the point
// it is placed at - unless that brings it within `margin` pixels of the page of the read-outs
// below it, whose text reaches `top` pixels of the page up from the bottom, when it is lifted
// clear of them. The read-outs are as tall as ever when the dials are drawn smaller, so it is
// only lifted then.

function heightClearOf ( scale, y, depth, top, margin ) {

	return Math.max( y, ( top + margin ) / scale + depth );

}

export { layoutHudLabels, labelPositionX, heightClearOf };
