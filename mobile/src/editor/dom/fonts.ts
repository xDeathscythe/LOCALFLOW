const faces = [[400, require('../../../assets/fonts/Manrope-Regular.ttf')], [600, require('../../../assets/fonts/Manrope-SemiBold.ttf')]] as const;

/** The app's own letters. Until they arrive, and if they cannot, the system's are used. */
export const loadFonts = () => { for (const [weight, uri] of faces) { const face = new FontFace('Manrope', `url("${uri}")`, { weight: String(weight), display: 'swap' }); document.fonts.add(face); face.load().catch(() => undefined); } };
