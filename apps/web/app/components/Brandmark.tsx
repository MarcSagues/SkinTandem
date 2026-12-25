/** SkinTandem's logo (public/assets/brand/logo.svg). Always in the brand colour, whatever accent the person picks. */
export const LOGO_VIEWBOX='10 15 115 105';
export const LOGO_PATH='M 110 22 Q 119 22 114 30 L 106 42 L 56 42 Q 53 42 49 46 L 39 57 Q 36 61 40 65 L 62 84 L 35 84 L 17 68 Q 12 63 17 56 L 44 27 Q 48 23 54 23 Z M 73 54 L 96 54 L 117 74 Q 121 78 116 84 L 92 110 Q 88 114 81 114 L 29 114 Q 22 114 26 107 L 34 95 L 80 95 L 96 79 L 80 64 L 67 81 L 56 70 L 69 55 Z';
export const BRAND_COLOR='#ff9d0a';
export default function Brandmark(){return <span className="brandmark" aria-hidden="true"><svg viewBox={LOGO_VIEWBOX} focusable="false"><path fill={BRAND_COLOR} d={LOGO_PATH}/></svg></span>}
