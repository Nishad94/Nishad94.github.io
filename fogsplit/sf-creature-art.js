const art = {
  Fog: ['#9cebdc', '#6778ad', '<path fill="url(#body)" d="M22 66Q39 29 74 45Q100 46 137 28Q126 58 106 68Q126 74 136 96Q98 84 74 93Q46 105 22 66Z"/><path class="vein" d="M30 68Q58 50 83 61T124 39M41 83Q69 70 98 76L124 88"/><ellipse cx="46" cy="66" rx="5" ry="6" fill="#111a30"/><circle cx="47" cy="64" r="1.7" fill="#fff"/>'],
  Sun: ['#ffdc87', '#dd7957', '<path fill="url(#body)" d="M72 79Q42 109 17 72Q47 82 57 51Q47 39 42 21Q68 29 79 45Q101 21 113 41Q123 52 115 70Q107 88 72 79Z"/><path class="vein" d="M32 83Q62 98 74 67M87 84L70 103H59M106 78L101 98H113M52 32L69 49"/><ellipse cx="102" cy="53" rx="5" ry="6" fill="#382232"/><circle cx="103" cy="51" r="1.7" fill="#fff"/>'],
  Tide: ['#acf1f8', '#337aab', '<path fill="url(#body)" d="M30 71Q50 70 54 42Q59 23 80 23Q107 23 113 46Q115 65 132 72Q112 88 93 76Q80 92 68 77Q48 88 30 71Z"/><path class="vein" d="M44 70Q58 58 66 35M119 70Q104 61 97 35M66 83Q57 101 71 111M85 85Q95 99 82 111M102 82Q105 94 116 99"/><ellipse cx="72" cy="56" rx="4" ry="5" fill="#101d43"/><ellipse cx="92" cy="56" rx="4" ry="5" fill="#101d43"/>'],
  Hill: ['#cdb1e1', '#56657d', '<path fill="url(#body)" d="M31 76L46 52L57 46L67 25L80 38L97 29L109 55Q135 61 126 87L110 95L94 88L67 86L48 98L30 91Z"/><path class="vein" d="M48 55L61 59L77 43L90 61L112 59M43 85L67 67L86 77L104 67"/><ellipse cx="113" cy="73" rx="5" ry="6" fill="#181e30"/><circle cx="114" cy="71" r="1.7" fill="#fff"/>'],
  Neon: ['#ffb6e5', '#8d56d4', '<path fill="url(#body)" d="M42 36Q58 43 66 35L79 17L92 35Q104 44 120 35Q110 52 113 62Q119 89 96 96Q80 109 63 96Q38 87 46 61Q48 48 42 36Z"/><path class="vein" d="M57 48Q53 69 66 86M101 48Q105 70 92 86M79 24V44M79 99V111M61 99L54 107M97 99L105 107"/><ellipse cx="68" cy="65" rx="5" ry="7" fill="#241340"/><ellipse cx="91" cy="65" rx="5" ry="7" fill="#241340"/>']
};

export function renderSfCreatureArt(creature, variant = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const [light, shade, shapes] = art[creature.type];
  const id = `fogdex-art-${creature.name.toLowerCase().replaceAll(' ', '-')}${variant}`;
  svg.setAttribute('viewBox', '0 0 160 124');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('sf-creature-art');
  svg.innerHTML = `<defs><linearGradient id="${id}" x2=".24" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="${light}"/><stop offset="1" stop-color="${shade}"/></linearGradient></defs>
    <circle cx="80" cy="62" r="55" fill="none" stroke="${light}" opacity=".22" stroke-dasharray="1 5"/>
    <path d="M11 62h14m110 0h14M80 4v10m0 96v10" stroke="${light}" opacity=".5"/>
    <g stroke="${light}" stroke-width=".7">${shapes.replaceAll('url(#body)', `url(#${id})`)}</g>`;
  return svg;
}
