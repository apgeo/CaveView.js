import { Float32BufferAttribute, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from '../Three';
import { GlyphString } from '../core/GlyphString';
import { labelPositionX } from './HudLabelLayout';

class AngleScale extends Mesh {

	constructor ( hudObject, caption ) {

		const stdWidth  = hudObject.stdWidth;
		const stdMargin = hudObject.stdMargin;
		const materials = hudObject.ctx.materials;

		const pNormal = new Vector3( 1, 0, 0 );

		const radius = 40;
		const geometry = new RingGeometry( 1, radius, 36, 1, Math.PI, Math.PI );

		const hues = materials.colourCache.getColorSet( 'inclination' );

		const vertices = geometry.getAttribute( 'position' );
		const vertexCount = vertices.count;
		const ringColors = new Float32BufferAttribute( vertexCount * 3, 3 );

		const v3 = new Vector3();

		for ( let i = 0; i < vertexCount; i++ ) {

			v3.fromBufferAttribute( vertices, i ).normalize();

			const hueIndex = Math.floor( 127 * 2 * Math.asin( Math.abs( v3.dot( pNormal ) ) ) / Math.PI );
			const hue = hues[ hueIndex ];

			ringColors.setXYZ( i, hue.r, hue.g, hue.b );

		}

		geometry.setAttribute( 'color', ringColors );

		super( geometry, new MeshBasicMaterial( { color: 0xffffff, vertexColors: true } ) );

		this.translateY( 3 * ( stdWidth + stdMargin ) + stdMargin + 30 );
		this.translateX( - radius - 5 );

		// where it stands at full size, and how far below that the ring reaches, for a HUD
		// that lifts it clear of the read-outs when the dials are drawn smaller

		this.baseY = this.position.y;
		this.radius = radius;

		this.dropBuffers();

		this.name = 'CV.AngleScale';

		const material = materials.getLabelMaterial( 'hud' );
		const label = new GlyphString( caption, material, hudObject.ctx );

		label.translateX( - label.getWidth() / 2 );
		label.translateY( 5 );

		this.addStatic( label );

		this.label = label;
		this.visible = false;

	}

	// draw the caption with its right end at `right` pixels of the page from the right edge
	// of the view, when the group it is in is drawn at `scale` - see HudLabelLayout

	placeLabel ( right, scale ) {

		const label = this.label;

		label.position.setX( labelPositionX( right, label.getWidth(), scale, this.position.x ) );
		label.updateMatrix();

	}

}

export { AngleScale };